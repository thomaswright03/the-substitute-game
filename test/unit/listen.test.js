// The microphone's two ways of listening (src/listen.js): the browser's recogniser on the web
// page, and the one that runs on the player's machine in the desktop application. Whoever is
// listening is told the same things the same way.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---- stand-ins for the browser: its recogniser, the microphone, the audio thread ---- */

const browser = { started: 0 };
class BrowserRecognition {
  start() { browser.started++; browser.latest = this; }
  abort() {}
  stop() {}
}

const mic = { opened: 0, stopped: 0, refuse: null, taps: [] };
const mediaDevices = {
  async getUserMedia() {
    if (mic.refuse) throw Object.assign(new Error('no'), { name: mic.refuse });
    mic.opened++;
    const track = { stop() { mic.stopped++; }, addEventListener() {} };
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  },
};
Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices }, configurable: true });
globalThis.AudioContext = class {
  constructor({ sampleRate }) { this.sampleRate = sampleRate; this.state = 'running'; this.audioWorklet = { addModule: async () => {} }; }
  createMediaStreamSource() { return { connect() {} }; }
  async close() { this.state = 'closed'; }
};
globalThis.AudioWorkletNode = class {
  constructor() { this.port = { onmessage: null }; mic.taps.push(this); }
};
/** The microphone picks something up: a tenth of a second of it reaches the recogniser. */
const sound = () => mic.taps.at(-1).port.onmessage({ data: new Float32Array(1600) });

// Vosk, as the game uses it: one recogniser, which says what it is told to say
const vosk = { made: [], grammar: null, fed: 0, flushed: 0, listeners: {}, midSentence: '' };
const Vosk = {
  async createModel(url) {
    vosk.made.push(url);
    return {
      setLogLevel() {},
      KaldiRecognizer: class {
        constructor(rate, grammar) { vosk.rate = rate; vosk.grammar = JSON.parse(grammar); }
        on(event, fn) { vosk.listeners[event] = fn; }
        acceptWaveformFloat() { vosk.fed++; }
        // (told to finish, it answers with whatever it was in the middle of, a moment later)
        retrieveFinalResult() {
          vosk.flushed++;
          const text = vosk.midSentence;
          vosk.midSentence = '';
          setTimeout(() => vosk.listeners.result({ result: { text } }), 1);
        }
      },
    };
  },
};
const partial = (text) => vosk.listeners.partialresult({ result: { partial: text } });
const final = (text) => vosk.listeners.result({ result: { text } });

function page(desktop) {
  globalThis.window = { SpeechRecognition: BrowserRecognition, Vosk, ...(desktop ? { substituteDesktop: desktop } : {}) };
  globalThis.document = {
    documentElement: { lang: 'en' },
    createElement: () => ({}),
    head: { appendChild: (script) => setTimeout(() => script.onload(), 0) },
  };
}
const speech = { script: 'speech/vosk.js', models: { en: 'speech/vosk-model-small-en-us-0.15.tar.gz' } };

const { canListen, isListening, startListening, stopListening } = await import('../../src/listen.js');

describe('on the web page', () => {
  beforeEach(() => { page(null); stopListening(); });

  test('the browser’s recogniser does the listening', () => {
    const before = browser.started;
    assert.equal(canListen(), true);
    startListening('en-US', () => {}, () => {});
    assert.equal(browser.started, before + 1);
    assert.equal(browser.latest.lang, 'en-US');
    assert.equal(isListening(), true);
    stopListening();
    assert.equal(isListening(), false);
  });
});

describe('in the desktop application', () => {
  beforeEach(async () => { stopListening(); await tick(5); mic.refuse = null; });

  test('the browser’s recogniser is never used, even with no speech model to listen with', async () => {
    page({ speech: null });
    const before = browser.started;
    assert.equal(canListen(), false);
    const failed = [];
    startListening('en-US', () => {}, (reason) => failed.push(reason));
    await tick(5);
    assert.deepEqual(failed, ['unavailable']);
    assert.equal(browser.started, before);
    assert.equal(isListening(), false);
  });

  test('a language there is no model for cannot be listened to', async () => {
    page({ speech });
    const failed = [];
    startListening('fr-FR', () => {}, (reason) => failed.push(reason));
    await tick(5);
    assert.deepEqual(failed, ['unavailable']);
  });

  test('a microphone the player refuses is “denied”', async () => {
    page({ speech });
    mic.refuse = 'NotAllowedError';
    const failed = [];
    startListening('en-US', () => {}, (reason) => failed.push(reason));
    await tick(5);
    assert.deepEqual(failed, ['denied']);
    assert.equal(isListening(), false);
  });

  test('what is said comes back as it is made out, then whole; words it didn’t know are left out', async () => {
    page({ speech });
    assert.equal(canListen(), true);
    const heard = [];
    startListening('en-US', (readings, done) => heard.push([readings, done]), () => assert.fail('the microphone failed'));
    await tick(20);
    assert.deepEqual(vosk.made, [speech.models.en]);
    assert.equal(vosk.rate, 16000);
    // it was told the class's names, and that anything else is unknown
    assert.ok(vosk.grammar.includes('mike oxlong') && vosk.grammar.at(-1) === '[unk]');
    sound();
    assert.equal(vosk.fed, 1);
    partial('mike');
    partial('mike');
    partial('mike ox long');
    final('[unk] mike ox long [unk]');
    final('');
    final('[unk]');
    assert.deepEqual(heard, [[['mike'], false], [['mike ox long'], false], [['mike ox long'], true]]);
  });

  test('stopping lets go of the microphone and drops what was being said; the model is loaded once', async () => {
    page({ speech });
    const heard = [];
    const stoppedBefore = mic.stopped, flushedBefore = vosk.flushed;
    startListening('en-US', (readings, done) => heard.push([readings, done]), () => {});
    await tick(20);
    sound();
    partial('ben');
    vosk.midSentence = 'ben dover';
    stopListening();
    assert.equal(mic.stopped, stoppedBefore + 1);
    assert.equal(vosk.flushed, flushedBefore + 1);
    // the recogniser's last word on what it was in the middle of arrives after the next start
    startListening('en-US', (readings, done) => heard.push([readings, done]), () => {});
    await tick(20);
    sound();
    final('steve');
    assert.deepEqual(heard, [[['ben'], false], [['steve'], true]]);
    assert.equal(vosk.made.length, 1);
  });
});

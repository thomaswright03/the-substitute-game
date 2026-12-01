// Sound and the pause (src/audio.js, src/voice.js): a pause stops every sound of the period where
// it is and a resume carries them on; a new period or the menu throws all of them away. The
// browser's audio is stood in for by a graph that only records what was built and what was asked
// of it, so "can this still be heard?" is a question about the graph: does the source still have
// a path to the loudspeaker?
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

/* ---------------- a stand-in for Web Audio ---------------- */

class Param {
  constructor() { this.value = 0; }

  setValueAtTime(v) { this.value = v; return this; }

  linearRampToValueAtTime() { return this; }

  exponentialRampToValueAtTime() { return this; }

  setTargetAtTime(v) { this.value = v; return this; }

  setValueCurveAtTime(curve, at, over) {
    this.curves = [...(this.curves || []), { from: curve[0], to: curve.at(-1), at, over }];
    return this;
  }

  cancelScheduledValues() { return this; }
}

class Node {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.outs = new Set();
    for (const p of ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param();
  }

  connect(dest) {
    if (dest instanceof Node) this.outs.add(dest);
    return dest;
  }

  disconnect() { this.outs.clear(); }

  start(at, offset) {
    this.at = at;
    this.offset = offset;
    this.ctx.started.push(this);
  }

  // (a stop asked for later on is the sound's own ending, not a silencing: the clock here never moves)
  stop(at) { if (at === undefined || at <= this.ctx.currentTime) this.stopped = true; }
}

/** @type {Context[]} every context made, in order: the period's first, the interface's second */
const contexts = [];
/** @type {((buffer: object) => void)[]} recordings being decoded, to be finished by the test */
const decoding = [];

class Context {
  constructor() {
    this.state = 'running';
    this.currentTime = 0;
    this.sampleRate = 8000;
    this.destination = new Node(this, 'destination');
    /** @type {Node[]} */
    this.started = [];
    this.asked = [];
    contexts.push(this);
  }

  createGain() { return new Node(this, 'gain'); }

  createOscillator() { return new Node(this, 'oscillator'); }

  createBufferSource() { return new Node(this, 'buffer'); }

  createBiquadFilter() { return new Node(this, 'filter'); }

  createDynamicsCompressor() { return new Node(this, 'limiter'); }

  createStereoPanner() { return new Node(this, 'panner'); }

  createBuffer(channels, length, sampleRate) {
    const data = new Float32Array(length);
    return { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, getChannelData: () => data };
  }

  decodeAudioData() { return new Promise((done) => decoding.push(done)); }

  suspend() {
    this.asked.push('suspend');
    this.state = 'suspended';
    return Promise.resolve();
  }

  resume() {
    this.asked.push('resume');
    this.state = 'running';
    return Promise.resolve();
  }
}

/** Whether a node still has a way to its context's loudspeaker. */
function reaches(node, seen = new Set()) {
  if (node === node.ctx.destination) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  return [...node.outs].some((next) => reaches(next, seen));
}

/** The sources started on a context that can still be heard. */
const heardOn = (ctx) => ctx.started.filter((node) => !node.stopped && reaches(node));

/* ---------------- a stand-in for the speech voice ---------------- */

const speech = {
  asked: [],
  speaking: false,
  pending: false,
  paused: false,
  getVoices: () => [],
  addEventListener() {},
  speak(u) { this.asked.push('speak:' + u.text); this.speaking = true; this.last = u; },
  cancel() { this.asked.push('cancel'); this.speaking = false; },
  pause() { this.asked.push('pause'); this.paused = true; },
  resume() { this.asked.push('resume'); this.paused = false; },
};

const listeners = {};
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = {
  AudioContext: Context,
  speechSynthesis: speech,
  location: { search: '' },
  addEventListener: (type, fn) => { listeners[type] = fn; },
};
globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
// (one cue has a recording, so that a sound can be caught waiting for it to be read)
globalThis.fetch = async (url) => (String(url).endsWith('manifest.json')
  ? { ok: true, json: async () => ({ sounds: { knock: ['knock.mp3'], laughBig: ['laughBig.mp3'] } }) }
  : { ok: true, arrayBuffer: async () => new ArrayBuffer(8) });

const tick = (ms = 0) => new Promise((done) => setTimeout(done, ms));

describe('sound, paused and thrown away', () => {
  /** @type {typeof import('../../src/audio.js')} */
  let audio;
  /** @type {typeof import('../../src/voice.js')} */
  let voice;
  /** @type {Context} */
  let main;
  /** @type {Context} */
  let side;

  before(async () => {
    audio = await import('../../src/audio.js');
    voice = await import('../../src/voice.js');
    audio.setupAudio();
    await tick(5); // (the list of recordings is read)
    listeners.pointerdown(); // the first click: sound starts
    [main, side] = contexts;
  });

  test('the first gesture makes two graphs: the period’s, and the interface’s for use during a pause', () => {
    assert.equal(contexts.length, 2);
    assert.equal(audio.audioStarted(), true);
    assert.deepEqual(audio.audioState(), { context: 'running', time: 0, held: false, period: 0, refused: 0, loops: [], interface: 'running' });
  });

  test('a sound of the period is heard on the period’s graph', () => {
    audio.play('hit', { from: { x: 1, z: 1 }, who: 'steve' });
    assert.ok(heardOn(main).length > 0);
    assert.equal(heardOn(side).length, 0);
  });

  test('a pause stops the period’s graph, with everything on it still in place', () => {
    const before = heardOn(main).length;
    audio.setLoop('crowd', { gain: 0.5, pan: 0, cutoff: 900 });
    assert.equal(audio.loopNow('crowd')?.sounding, true);
    const playing = heardOn(main).length;
    assert.ok(playing > before, 'the loop is going round');

    audio.holdSounds(true);
    assert.equal(main.state, 'suspended');
    assert.deepEqual(main.asked, ['suspend']);
    assert.equal(side.state, 'running', 'the interface can still be heard');
    assert.equal(heardOn(main).length, playing, 'nothing was taken off it: it is all there to carry on');
    assert.equal(audio.audioState().held, true);
  });

  test('while paused nothing of the period’s is started, and a click on a menu does not wake it', () => {
    const playing = main.started.length;
    audio.play('slap');
    audio.play('laughBig', { from: { x: 0, z: 0 }, loop: true, dur: 30 });
    audio.setLoop('cry#steve', { gain: 0.2, pan: 0, cutoff: 20000 });
    assert.equal(audio.playBuffer(main.createBuffer(1, 800, 8000)), null);
    assert.equal(main.started.length, playing);
    assert.equal(side.started.length, 0);
    assert.equal(audio.audioState().refused, 3);
    assert.equal(audio.loopNow('cry#steve')?.sounding, false);
    listeners.pointerdown();
    listeners.keydown();
    assert.equal(main.state, 'suspended');
    assert.deepEqual(main.asked, ['suspend']);
  });

  test('...but the interface’s own sounds are, on the graph that is still running', () => {
    audio.play('bell', { long: true, ui: true });
    assert.ok(heardOn(side).length > 0);
    const source = audio.playBuffer(side.createBuffer(1, 800, 8000), { ui: true, from: { x: 3, z: 3 } });
    assert.ok(source && source.ctx === side && reaches(source));
    assert.equal(main.started.filter((n) => n.ctx !== main).length, 0);
    assert.equal(audio.audioState().refused, 3, 'they were not refused');
  });

  test('resuming starts the same graph again: every sound carries on from where it stopped', () => {
    const playing = heardOn(main).length;
    audio.holdSounds(false);
    assert.equal(main.state, 'running');
    assert.deepEqual(main.asked, ['suspend', 'resume']);
    assert.equal(heardOn(main).length, playing);
    assert.equal(audio.audioState().held, false);
    // and the period makes new sounds again
    audio.play('slap');
    assert.ok(heardOn(main).length > playing);
  });

  test('a pause and a resume in the same breath end with the sound running', () => {
    audio.holdSounds(true);
    audio.holdSounds(false);
    assert.equal(main.state, 'running');
    assert.equal(main.asked.at(-1), 'resume');
    audio.play('hit');
    assert.equal(audio.audioState().refused, 3);
  });

  test('a new period from a pause: everything the pause was holding is cut off before it is heard again', () => {
    audio.play('laughBig', { from: { x: 0, z: 0 }, loop: true, dur: 60 });
    audio.setLoop('cry#steve', { gain: 0.2, pan: 0, cutoff: 20000 });
    assert.ok(heardOn(main).length > 0);
    assert.deepEqual(audio.audioState().loops, ['crowd', 'cry#steve']);
    audio.holdSounds(true);
    const period = audio.audioState().period;

    audio.dropSounds();
    assert.equal(heardOn(main).length, 0, 'not one of the old period’s sounds has a way to the loudspeaker');
    assert.deepEqual(audio.audioState().loops, []);
    assert.equal(audio.loopNow('crowd'), null);
    assert.equal(audio.audioState().period, period + 1);
    assert.equal(audio.audioState().held, false);
    assert.equal(main.state, 'running', 'and the sound is running again for the new one');
    // the new period's bell is heard, and its loops start again from nothing
    audio.play('bell');
    const fresh = heardOn(main).length;
    assert.ok(fresh > 0);
    audio.setLoop('crowd', { gain: 0.5, pan: 0, cutoff: 900 });
    assert.ok(heardOn(main).length > fresh);
  });

  test('back to the menu in full flight: what was sounding is faded out and taken off', async () => {
    audio.play('laughBig', { from: { x: 0, z: 0 }, loop: true, dur: 60 });
    const before = heardOn(main).length;
    assert.ok(before > 0);
    audio.dropSounds();
    await tick(200); // (a quick fade, then it is gone)
    assert.equal(heardOn(main).length, 0);
    assert.deepEqual(audio.audioState().loops, []);
  });

  test('a sound that was waiting for its recording when the period ended is never made', async () => {
    // (the knock has a recording, still being decoded: the cue waits for it)
    const started = main.started.length;
    audio.play('knock');
    assert.equal(main.started.length, started, 'it is waiting');
    audio.dropSounds();
    // (each recording comes out 8.9 seconds long: the length of the class's big laugh)
    for (const done of decoding.splice(0)) done(main.createBuffer(1, 71200, 8000));
    await tick(20);
    assert.equal(main.started.length, started, 'the period it was for has gone');
    // in the next period the recording is ready, and plays
    audio.play('knock');
    assert.equal(main.started.length, started + 1);
    assert.ok(heardOn(main).includes(main.started.at(-1)));
  });

  test('a bed of laughter: three voices from the body of the recording, as loud together as one, and no loop', async () => {
    const before = main.started.length;
    const bed = audio.startBed('laughBig', [{ x: -2.6, z: -1.7 }, { x: 0, z: -1.7 }, { x: 2.6, z: -1.7 }], 0.8);
    assert.deepEqual(audio.bedsNow().at(-1), { name: 'laughBig', lanes: 3, level: 0.8, pieces: audio.bedsNow().at(-1).pieces, over: false });
    const first = main.started.slice(before);
    assert.ok(first.length >= 2, `${first.length} pieces scheduled at the start`);
    for (const piece of first) {
      assert.equal(piece.kind, 'buffer');
      assert.equal(piece.loop, undefined, 'nothing goes round and round');
      assert.ok(reaches(piece));
      // read from the body of the recording: not its attack, not its tail
      assert.ok(piece.offset >= 0.89 && piece.offset < 6.94 - 3, `read from ${piece.offset}`);
      assert.ok(piece.playbackRate.value >= 0.96 && piece.playbackRate.value <= 1.04);
      // faded in and out on curves, not switched on and off
      const shape = [...piece.outs][0];
      assert.equal(shape.gain.curves.length, 2);
      assert.ok(Math.abs(shape.gain.curves[0].from) < 1e-6 && Math.abs(shape.gain.curves[1].to) < 1e-6);
      assert.ok(shape.gain.curves[1].over >= 1, 'a second or more to die away');
      // ...into its lane, which carries a third of the power
      const lane = [...shape.outs][0];
      assert.ok(Math.abs(lane.gain.value - 0.8 / Math.sqrt(3)) < 1e-6);
    }
    assert.equal(new Set(first.map((p) => p.offset.toFixed(3))).size, first.length, 'each from a different place');
    assert.equal(new Set(first.map((p) => [...[...p.outs][0].outs][0])).size, first.length, 'each in a lane of its own');

    // the clock moves on, and more pieces are laid down ahead of it
    main.currentTime += 6;
    await tick(320);
    const later = main.started.slice(before);
    assert.ok(later.length >= first.length + 4, `${later.length} pieces after six seconds`);
    assert.ok(audio.bedsNow().at(-1).pieces >= later.length);

    // its level follows the scene
    bed.set(1.1);
    assert.equal(audio.bedsNow().at(-1).level, 1.1);
    const lanes = new Set(later.map((p) => [...[...p.outs][0].outs][0]));
    assert.equal(lanes.size, 3);
    for (const lane of lanes) assert.ok(Math.abs(lane.gain.value - 1.1 / Math.sqrt(3)) < 1e-6);

    // a pause: the clock stands still, and nothing more is laid down however long it lasts
    audio.holdSounds(true);
    const paused = main.started.length;
    await tick(600);
    assert.equal(main.started.length, paused);
    audio.holdSounds(false);

    // it ends when it is told to: every voice faded down together, and nothing new after
    bed.stop(0.5);
    assert.equal(audio.bedsNow().at(-1).over, true);
    for (const lane of lanes) assert.equal(lane.gain.value, 0);
    main.currentTime += 6;
    await tick(320);
    assert.equal(main.started.length, paused);
    bed.set(1); // (too late to matter)
    assert.equal(audio.bedsNow().at(-1).level, 1.1);
  });

  test('a bed is thrown away with its period, and one asked for during a pause is not begun', async () => {
    const bed = audio.startBed('laughBig', [{ x: 0, z: 0 }, { x: 1, z: 0 }]);
    assert.equal(audio.bedsNow().at(-1).over, false);
    assert.ok(heardOn(main).length > 0);
    audio.dropSounds();
    assert.equal(audio.bedsNow().at(-1).over, true);
    await tick(200); // (a quick fade, then it is gone)
    assert.equal(heardOn(main).length, 0);
    const after = main.started.length;
    main.currentTime += 6;
    await tick(320);
    assert.equal(main.started.length, after, 'nothing of it is laid down in the new period');
    bed.stop(1); // (harmless)

    audio.holdSounds(true);
    const refused = audio.audioState().refused;
    const never = audio.startBed('laughBig', [{ x: 0, z: 0 }]);
    assert.equal(main.started.length, after);
    assert.equal(audio.audioState().refused, refused + 1);
    never.set(0.5);
    never.stop();
    audio.holdSounds(false);
    // and nobody to laugh is no bed at all
    audio.startBed('laughBig', []);
    assert.equal(main.started.length, after);
  });

  test('a line being said by the browser’s voice pauses mid-word and carries on', () => {
    assert.equal(voice.speak('steve', 'It wasn’t me.'), true);
    assert.equal(speech.asked.at(-1), 'speak:It wasn’t me.');
    speech.asked.length = 0;

    voice.holdVoices(true);
    assert.deepEqual(speech.asked, ['pause']);
    // nothing of the period's is said meanwhile: not a student's line, not a shout from outside
    assert.equal(voice.speak('benDover', 'Can I go?', { priority: 9 }), false);
    assert.equal(voice.heckle('Down with homework!', 0, { x: 9, z: 0 }, 1), false);
    assert.deepEqual(speech.asked, ['pause']);

    voice.holdVoices(false);
    assert.deepEqual(speech.asked, ['pause', 'resume'], 'the same utterance goes on: it was never cancelled');
    assert.equal(speech.paused, false);
  });

  test('a voice that was speaking when the pause came is never cancelled by the resume, whoever started it', () => {
    voice.forgetVoices();
    speech.speaking = true; // (something this module is not keeping track of)
    speech.asked.length = 0;
    voice.holdVoices(true);
    voice.holdVoices(false);
    assert.deepEqual(speech.asked, ['pause', 'resume']);
    speech.speaking = false;
  });

  test('the Voice studio can still play a line back during a pause', () => {
    speech.asked.length = 0;
    voice.holdVoices(true);
    assert.equal(voice.speak('steve', 'Here.', { priority: 3, ui: true }), true);
    assert.ok(speech.asked.includes('speak:Here.'));
    assert.equal(speech.paused, false, 'a voice left paused would hold that line too');
    voice.holdVoices(false);
  });

  test('closing the Voice studio during a pause stops its own line, not the one the pause is holding', () => {
    voice.speak('steve', 'Is it “loser”?');
    voice.holdVoices(true);
    speech.asked.length = 0;
    voice.silenceVoices();
    assert.deepEqual(speech.asked, [], 'the period’s line is still where the pause left it');
    voice.holdVoices(false);
    assert.deepEqual(speech.asked, ['resume']);
  });

  test('a new period or the menu silences a line the pause was holding', () => {
    voice.speak('steve', 'I forgot what I was going to say.');
    voice.holdVoices(true);
    speech.asked.length = 0;
    voice.forgetVoices();
    voice.holdVoices(false);
    assert.equal(speech.asked[0], 'cancel');
    assert.equal(speech.asked.at(-1), 'resume');
    assert.equal(speech.speaking, false);
    assert.equal(speech.paused, false);
    // and the next line is said as usual
    assert.equal(voice.speak('steve', 'Present.'), true);
    assert.equal(speech.asked.at(-1), 'speak:Present.');
  });
});

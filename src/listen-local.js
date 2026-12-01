// One of the two ways the game listens (listen.js chooses): a recogniser that runs on the
// player's own machine, which is what the desktop application uses. The microphone's sound goes
// to a speech model inside the page (Vosk, compiled to WebAssembly: desktop/README has where it
// comes from) and nowhere else: no service, no key, nothing sent.
//
// The recogniser is told what to listen for (vocabulary.js): the class's names the way they are
// misheard, the lines the teacher reads out, the words of the game's own text and everyday
// words. That is why it gets "Mike Oxlong" right where a recogniser that knows the whole
// language writes "my cocks long" on a good day; and why it is quick: what is being said comes
// back word by word, and the sentence about half a second after it ends.
//
// The desktop application says where the recogniser and its models are, in
// window.substituteDesktop.speech (desktop/preload.cjs). On the web page there is no such thing,
// and offered() is false.
import { vocabulary } from './vocabulary.js';

/** What the model works at (Hz): the microphone is resampled to it. */
const RATE = 16000;
// A microphone that drops out (unplugged, taken by another program) is opened again. One that
// drops out as soon as it is opened, this many times running, isn't going to work.
const QUICK_END_MS = 1500;
const QUICK_ENDS_ALLOWED = 4;

/** @returns {SubstituteDesktop | null} */
function desktop() {
  return (typeof window !== 'undefined' && window.substituteDesktop) || null;
}

/** Whether this is the build that listens this way (the desktop application), microphone or no. */
export function offered() {
  return !!desktop();
}

/** Whether there is a recogniser to listen with. */
export function canListen() {
  const speech = desktop()?.speech;
  return !!speech && Object.keys(speech.models).length > 0
    && typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof AudioWorkletNode !== 'undefined';
}

/* ---------------- the recogniser: loaded once, and kept ---------------- */

/** @type {Promise<void> | null} */
let library = null;

/** The recogniser's code, loaded the first time it is wanted. @param {string} src */
function loadLibrary(src) {
  if (!library) {
    library = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('the recogniser could not be loaded'));
      document.head.appendChild(script);
    });
  }
  return library;
}

/**
 * A language's recogniser, and what is going on with it.
 * @typedef {object} Ear
 * @property {VoskModel} model
 * @property {string} list what the recogniser was told to listen for
 * @property {VoskRecogniser} recogniser
 * @property {number} stale how many times it has been told to forget what it was in the middle of, and hasn't answered yet
 * @property {boolean} fed whether it has been given anything to listen to since it was last told to forget
 */
/** @type {Map<string, Promise<Ear>>} */
const ears = new Map();

/**
 * The recogniser for a language: its model loaded and the game's words given to it. (That takes
 * a second or two the first time, so it is started as soon as the game is up: warmUp().)
 * @param {string} language 'en', 'es', 'fr'
 * @returns {Promise<Ear>}
 */
function earFor(language) {
  let made = ears.get(language);
  if (made) return made;
  made = (async () => {
    const speech = desktop()?.speech;
    const model = speech && speech.models[language];
    if (!speech || !model) throw new Error('no speech model for ' + language);
    await loadLibrary(speech.script);
    if (!window.Vosk) throw new Error('the recogniser did not start');
    const loaded = await window.Vosk.createModel(model, -1);
    // (it would otherwise warn, once each, about the words on the list it doesn't know)
    loaded.setLogLevel(-2);
    /** @type {Ear} */
    const ear = { model: loaded, list: '', recogniser: /** @type {any} */ (null), stale: 0, fed: false };
    tell(ear, language);
    return ear;
  })();
  ears.set(language, made);
  // (a model that would not load is tried again the next time it is wanted)
  made.catch(() => ears.delete(language));
  return made;
}

/**
 * Tells a recogniser what to listen for (again, if the list has changed since it was last told:
 * the player has taught the game another spelling of a name, in Settings).
 * @param {Ear} ear
 * @param {string} language
 */
function tell(ear, language) {
  const list = JSON.stringify([...vocabulary(language), '[unk]']);
  if (list === ear.list) return;
  if (ear.recogniser) ear.recogniser.remove();
  const recogniser = new ear.model.KaldiRecognizer(RATE, list);
  recogniser.on('partialresult', (message) => { if (ear.recogniser === recogniser) heard(ear, message.result.partial, false); });
  recogniser.on('result', (message) => { if (ear.recogniser === recogniser) heard(ear, message.result.text, true); });
  Object.assign(ear, { recogniser, list, stale: 0, fed: false });
}

/* ---------------- one stretch of listening ---------------- */

/**
 * From startListening() to stopListening().
 * @typedef {object} Session
 * @property {string} who whose listening it is (listen.js): 'class' while a period runs, or the settings' own
 * @property {string} language
 * @property {(readings: string[], final: boolean) => void} onHeard
 * @property {(reason: 'denied' | 'unavailable') => void} onFail
 * @property {Ear | null} ear
 * @property {MediaStream | null} stream
 * @property {AudioContext | null} context
 * @property {number} openedAt
 * @property {number} quickEnds
 * @property {string} partial what is being said, as far as it was last made out
 * @property {ReturnType<typeof setTimeout> | null} again
 */
/** @type {Session | null} */
let session = null;

/** What the recogniser wrote, without its mark for a word it didn't know. @param {unknown} text */
function tidy(text) {
  return String(text || '').replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * The recogniser has made out some more, or (final) a whole sentence.
 * @param {Ear} ear
 * @param {unknown} text
 * @param {boolean} final
 */
function heard(ear, text, final) {
  // what it was in the middle of when it was last told to stop: not wanted
  if (ear.stale > 0) {
    if (final) ear.stale--;
    return;
  }
  const s = session;
  if (!s || s.ear !== ear) return;
  const said = tidy(text);
  if (final) {
    s.partial = '';
    if (said) s.onHeard([said], true);
  } else if (said && said !== s.partial) {
    s.partial = said;
    s.onHeard([said], false);
  }
}

/** Lets go of the microphone. @param {Session} s */
function release(s) {
  if (s.again) clearTimeout(s.again);
  s.again = null;
  const { stream, context, ear } = s;
  s.stream = null;
  s.context = null;
  if (stream) for (const track of stream.getTracks()) track.stop();
  if (context) context.close().catch(() => { /* it had already closed */ });
  // the recogniser forgets what it was in the middle of
  if (ear && ear.fed) {
    ear.fed = false;
    ear.stale++;
    ear.recogniser.retrieveFinalResult();
  }
}

/** @param {Session} s @param {'denied' | 'unavailable'} reason */
function fail(s, reason) {
  if (session !== s) return;
  session = null;
  release(s);
  s.onFail(reason);
}

/** The microphone has gone (unplugged, or taken away): it is opened again, unless it keeps going. @param {Session} s */
function dropped(s) {
  if (session !== s || s.again) return;
  s.quickEnds = performance.now() - s.openedAt < QUICK_END_MS ? s.quickEnds + 1 : 0;
  release(s);
  if (s.quickEnds >= QUICK_ENDS_ALLOWED) {
    fail(s, 'unavailable');
    return;
  }
  s.again = setTimeout(() => {
    s.again = null;
    if (session === s) open(s);
  }, 300 + 400 * s.quickEnds);
}

// The microphone the player chose in Settings (micsettings.js keeps the choice under this name).
// The browser's recogniser cannot be told which one to use; this one can.
const DEVICE_KEY = 'substitute.micDevice';

/** Opens the chosen microphone, or the system's own if there is no choice or it has gone. */
async function microphone() {
  // (the browser takes the game's own sound back out of what the microphone picks up, and evens
  // out how loud the player is)
  const how = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
  let chosen = '';
  try { chosen = localStorage.getItem(DEVICE_KEY) || ''; } catch { /* storage blocked: the default */ }
  if (chosen) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...how, deviceId: { exact: chosen } } });
    } catch (err) {
      // (unplugged since it was chosen: the default will do. Refused is refused)
      if (!(err instanceof Error) || err.name !== 'OverconstrainedError') throw err;
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: how });
}

/** @param {Session} s */
async function open(s) {
  /** @type {MediaStream} */
  let stream;
  try {
    stream = await microphone();
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    fail(s, name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
    return;
  }
  if (session !== s) {
    for (const track of stream.getTracks()) track.stop();
    return;
  }
  s.stream = stream;
  try {
    const ear = await earFor(s.language);
    tell(ear, s.language);
    const context = new AudioContext({ sampleRate: RATE });
    await context.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url).href);
    if (session !== s || s.stream !== stream) {
      context.close().catch(() => { /* it had already closed */ });
      return;
    }
    s.ear = ear;
    s.context = context;
    const tap = new AudioWorkletNode(context, 'mic-tap', { numberOfOutputs: 0 });
    tap.port.onmessage = (e) => {
      if (session !== s || s.context !== context) return;
      ear.fed = true;
      ear.recogniser.acceptWaveformFloat(e.data, context.sampleRate);
    };
    context.createMediaStreamSource(stream).connect(tap);
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => dropped(s));
    s.openedAt = performance.now();
    if (context.state === 'suspended') await context.resume();
  } catch {
    fail(s, 'unavailable');
  }
}

/**
 * Starts listening, and keeps listening until stopListening(): see listen.js.
 * @param {string} locale e.g. 'en-US'
 * @param {(readings: string[], final: boolean) => void} onHeard
 * @param {(reason: 'denied' | 'unavailable') => void} onFail
 * @param {string} [who]
 */
export function startListening(locale, onHeard, onFail, who = 'class') {
  stopListening();
  const s = session = {
    who, language: locale.slice(0, 2).toLowerCase(), onHeard, onFail,
    ear: null, stream: null, context: null, openedAt: 0, quickEnds: 0, partial: '', again: null,
  };
  if (!canListen() || !desktop()?.speech?.models[s.language]) {
    // (not at once: whoever asked is still in the middle of asking)
    setTimeout(() => fail(s, 'unavailable'), 0);
    return;
  }
  open(s);
}

/**
 * Stops listening (with `who`: only if the listening is theirs). What was being said at that
 * moment is dropped.
 * @param {string} [who]
 */
export function stopListening(who) {
  const s = session;
  if (!s || (who !== undefined && s.who !== who)) return;
  session = null;
  release(s);
}

/** Whether the microphone is open or being opened (with `who`: and the listening is theirs). @param {string} [who] */
export function isListening(who) {
  return !!session && (who === undefined || session.who === who);
}

/**
 * Gets a language's recogniser ready before it is wanted, so that the first period doesn't
 * start with the class unable to hear for a second or two.
 * @param {string} language
 */
export function warmUp(language) {
  if (canListen() && desktop()?.speech?.models[language]) earFor(language).catch(() => { /* said when it is wanted */ });
}

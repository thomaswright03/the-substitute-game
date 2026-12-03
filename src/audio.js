// Sound: short cues synthesised with the Web Audio API, so there are no audio files to download.
// Nothing is created until the player's first tap, click or key press (browsers keep audio
// suspended until then anyway). The mute switch and the volume are remembered between visits.
// A sound made somewhere in the room is heard from there (ears.js): louder close to, louder
// looked at, and to the side it is on.
import { STUDENTS } from './data.js';
import { LOUD, heardAt } from './ears.js';
import { bedPiece, bedPlan, fadeCurve, pieceStart } from './bed.js';

const PREFS_KEY = 'substitute.audio';
// (`music` is the menu music's own level, a share of the volume: quiet by default, under everything else)
const DEFAULT_PREFS = { muted: false, volume: 0.7, voices: true, music: 0.35 };

/** @typedef {{muted: boolean, volume: number, voices: boolean, music: number}} AudioPrefs */

/**
 * The audio graph, once the first gesture has created it: the context, the master volume every
 * cue goes through, the `bus` the sounds of the period in play are mixed on (it is thrown away
 * with them when the period is: see dropSounds), and a second of white noise the noisy cues filter.
 * `front` is a second bus, made the first time it is wanted, for the one sound that is played
 * over everything else: while it sounds, `bus` is turned down under it (a cue's `duck`).
 * @typedef {{ctx: AudioContext, master: GainNode, bus: GainNode, noise: AudioBuffer, front?: GainNode | null}} Engine
 */
/** @type {Engine | null} */
let engine = null;
/** @type {Engine | null} a second graph, for the sounds of the interface while the first is stopped by a pause */
let aside = null;
let held = false; // the game is paused: the period's sounds are stopped where they were
let waking = false; // ...and has just been told to carry on (the context takes a moment to say it is running)
let wakes = 0;
let period = 0; // goes up each time a period's sounds are thrown away
let refused = 0; // sounds asked for while the game was paused, and not made (for tests and diagnostics)
const prefs = loadPrefs();
/** @type {((prefs: AudioPrefs) => void)[]} */
const listeners = [];

/** @type {string[]} The names of the cues played so far this session, newest last (for tests and diagnostics). */
export const playedCues = [];
/** @type {Map<string, number>} how loud each cue was last asked for (`level`: see CueOptions), for tests */
export const cueLevels = new Map();
/** @type {Map<string, number>} ...and how far each was last asked to turn the rest down under it (`duck`) */
export const cueDucks = new Map();
const DUCK_DOWN = 0.03; // seconds the rest takes to drop under a sound played over it
const DUCK_BACK = 0.25; // ...and to come back up after it

/* ---------------- where sounds come from ---------------- */

/** A point on the floor plan (a student's position will do: the sound then moves with them). @typedef {{x: number, z: number}} Place */
/** A sound still playing from somewhere in the room. @typedef {{from: Place, level: GainNode, side: StereoPannerNode | null, boost: number, until: number}} Placed */

/** @type {import('./ears.js').Ears} */
const ears = { x: 0, z: 0, fx: 0, fz: -1 };
/** @type {Placed[]} */
const placed = [];
const loudKid = STUDENTS.find((s) => s.loud)?.id ?? null;
const SETTLE = 0.08; // seconds for a playing sound to follow the teacher's head

/**
 * How a sound from `from`, made by `who`, reaches the teacher right now: `gain` multiplies its
 * volume and `pan` places it; `loud` is whether the loud kid made it.
 * @param {Place | null | undefined} from
 * @param {string | null | undefined} who
 */
export function heard(from, who) {
  const loud = !!who && who === loudKid;
  const h = from ? heardAt(ears, from.x, from.z) : { gain: 1, pan: 0 };
  return { gain: h.gain * (loud ? LOUD.gain : 1), pan: h.pan, loud };
}

/**
 * Where the teacher's head is and which way it faces (fx, fz: a unit vector on the floor plan).
 * Called every frame; the sounds still playing follow it.
 * @param {number} x
 * @param {number} z
 * @param {number} fx
 * @param {number} fz
 */
export function setEars(x, z, fx, fz) {
  ears.x = x;
  ears.z = z;
  const len = Math.hypot(fx, fz) || 1;
  ears.fx = fx / len;
  ears.fz = fz / len;
  const a = engine;
  if (!a || !placed.length) return;
  const now = a.ctx.currentTime;
  for (let i = placed.length - 1; i >= 0; i--) {
    const p = placed[i];
    if (now > p.until) {
      placed.splice(i, 1);
      continue;
    }
    const h = heardAt(ears, p.from.x, p.from.z);
    p.level.gain.setTargetAtTime(h.gain * p.boost, now, SETTLE);
    if (p.side) p.side.pan.setTargetAtTime(h.pan, now, SETTLE);
  }
}

/** @returns {AudioPrefs} */
function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      return {
        muted: saved.muted === true,
        voices: saved.voices !== false,
        volume: Number.isFinite(saved.volume) ? Math.min(1, Math.max(0, saved.volume)) : DEFAULT_PREFS.volume,
        music: Number.isFinite(saved.music) ? Math.min(1, Math.max(0, saved.music)) : DEFAULT_PREFS.music,
      };
    }
  } catch { /* storage blocked or corrupt: use the defaults */ }
  return { ...DEFAULT_PREFS };
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch { /* storage blocked: the setting lasts for this visit only */ }
}

export function audioPrefs() {
  return { ...prefs };
}

/** @param {(prefs: AudioPrefs) => void} fn */
export function onAudioPrefsChange(fn) {
  listeners.push(fn);
}

function applyPrefs() {
  if (engine) engine.master.gain.setTargetAtTime(prefs.muted ? 0 : prefs.volume, engine.ctx.currentTime, 0.02);
  // (the first graph may be stopped by a pause, and hears of it when it starts again; the second is set at once)
  if (aside) aside.master.gain.value = prefs.muted ? 0 : prefs.volume;
  savePrefs();
  for (const fn of listeners) fn(audioPrefs());
}

/** @param {boolean} muted */
export function setMuted(muted) {
  prefs.muted = !!muted;
  applyPrefs();
}

/** @param {boolean} on whether the students speak their lines aloud */
export function setVoices(on) {
  prefs.voices = !!on;
  applyPrefs();
}

/** @param {number} volume 0 to 1 */
export function setVolume(volume) {
  prefs.volume = Math.min(1, Math.max(0, volume));
  if (prefs.volume > 0) prefs.muted = false;
  applyPrefs();
}

/** @param {number} level 0 to 1: how loud the menu's music is, as a share of the volume (music.js) */
export function setMusicVolume(level) {
  prefs.music = Math.min(1, Math.max(0, level));
  applyPrefs();
}

export function audioStarted() {
  return !!engine;
}

/** A new audio graph: a context, its master volume behind a limiter, and its noise. */
function createEngine() {
  // older Safari has only the prefixed constructor
  /** @type {typeof AudioContext | undefined} */
  const Ctor = window.AudioContext || /** @type {{webkitAudioContext?: typeof AudioContext}} */ (window).webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();
  const master = ctx.createGain();
  master.gain.value = prefs.muted ? 0 : prefs.volume;
  // (a limiter: the loud kid, close to and looked at, would otherwise clip)
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  master.connect(limiter).connect(ctx.destination);
  const bus = ctx.createGain();
  bus.connect(master);
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return { ctx, master, bus, noise };
}

// Creates (or wakes) the audio graph. Only ever called from a user gesture.
function unlock() {
  if (!engine) {
    engine = createEngine();
    if (!engine) return;
    decodeRecorded();
  }
  // (a click on the pause menu is not a reason for the paused period to be heard again)
  if (!held && engine.ctx.state === 'suspended') engine.ctx.resume().catch(() => { /* retried on the next gesture */ });
  // the second graph, for the interface's sounds during a pause, is made on a gesture too: some
  // browsers start a context nowhere else
  if (!aside) aside = createEngine();
  if (aside && aside.ctx.state === 'suspended') aside.ctx.resume().catch(() => { /* retried on the next gesture */ });
}

/* ---------------- pausing, and starting afresh ---------------- */

// Every sound of the period in play is made on the one audio context, so stopping that context
// stops all of them exactly where they are (recordings, synthesized cues, loops, lines being
// said, and whatever was scheduled to follow), and starting it again carries every one of them on
// from there. While it is stopped, nothing of the period's is started: only a sound asked for
// as the interface's own (`ui`) is made, on a second context of its own.

/**
 * The game is paused (`on`), or goes on again.
 * @param {boolean} on
 */
export function holdSounds(on) {
  held = on;
  const a = engine;
  if (!a) return;
  if (on) {
    waking = false;
    a.ctx.suspend().catch(() => { /* a context that won't stop is one the pause can't quiet */ });
  } else wake(a);
}

// (Always asked, even of a context that still says it is running: a pause a moment ago may not
// have taken effect yet, and would otherwise be the last word.)
/** @param {Engine} a */
function wake(a) {
  const mine = ++wakes;
  waking = true;
  const done = () => { if (wakes === mine) waking = false; };
  a.ctx.resume().then(done, done);
  setTimeout(done, 1500); // (a context that never answers is not waited on for ever)
}

/** Whether the period's sounds can be made right now. @param {Engine} a */
function sounding(a) {
  return !held && (a.ctx.state === 'running' || waking);
}

/**
 * The period is over and done with (a new one is starting, or it is back to the menu): every
 * sound of it stops and is thrown away, the ones a pause had stopped and the ones still to come
 * included. Whatever is played next starts from silence.
 */
export function dropSounds() {
  period++;
  held = false;
  placed.length = 0;
  const a = engine;
  for (const loop of loops.values()) {
    if (loop.nodes && a) try { loop.nodes.stop(a.ctx.currentTime); } catch { /* it had not started */ }
  }
  loops.clear();
  for (const end of [...beds]) end();
  if (!a) return;
  const old = a.bus;
  a.bus = a.ctx.createGain();
  a.bus.connect(a.master);
  // (what was being played over everything goes with the rest, and nothing is left turned down under it)
  if (a.front) {
    const front = a.front;
    a.front = null;
    front.gain.setTargetAtTime(0, a.ctx.currentTime, 0.012);
    setTimeout(() => front.disconnect(), 120);
  }
  if (a.ctx.state === 'running') {
    // still sounding: a quick fade, not a click
    old.gain.setTargetAtTime(0, a.ctx.currentTime, 0.012);
    setTimeout(() => old.disconnect(), 120);
  } else old.disconnect(); // (stopped by a pause: not another sample of it is heard)
  wake(a);
}

/** The second graph, for what the interface has to say during a pause (see unlock). */
function interfaceEngine() {
  return aside && aside.ctx.state === 'running' ? aside : null;
}

/** What the sound is doing (for tests and diagnostics). */
export function audioState() {
  return {
    context: engine ? engine.ctx.state : null,
    time: engine ? engine.ctx.currentTime : 0,
    held,
    period,
    refused,
    loops: [...loops.keys()],
    interface: aside ? aside.ctx.state : null,
  };
}

/* ---------------- recorded sounds ---------------- */

// A cue is synthesized (below) unless assets/sfx/manifest.json lists recordings for it: then one
// of those plays instead. See assets/sfx/README.md.
/**
 * One recording of a cue: its file, the bytes of it once fetched (which starts as soon as the page
 * knows of it), and the sound itself once the audio graph exists to decode it.
 * @typedef {{url: string, bytes: Promise<ArrayBuffer | null>, buffer: AudioBuffer | null, ready: Promise<void> | null}} Take
 */
/** @type {Map<string, Take[]>} */
const recorded = new Map();
const SOUND_FILE = /^[\w.-]+\.(mp3|ogg|wav|m4a)$/i;
let listed = false; // the list of recordings has been read (or there turned out to be none)
const FADE = 0.45; // seconds a recording cut short takes to die away
const RECORDING_WAIT = 1200; // ms a cue waits for its recording to be decoded before settling for the synthesized sound

// Decodes the recordings (once sound has started: decoding needs the audio graph).
function decodeRecorded() {
  const a = engine;
  if (!a) return;
  for (const takes of recorded.values()) {
    for (const take of takes) {
      if (take.ready) continue;
      take.ready = take.bytes
        .then((data) => (data ? a.ctx.decodeAudioData(data) : null))
        .then((buffer) => { take.buffer = buffer; })
        .catch(() => { /* unreadable: the synthesized sound stays */ });
    }
  }
}

/** @param {string} url */
function fetchBytes(url) {
  return fetch(url).then((res) => (res.ok ? res.arrayBuffer() : null)).catch(() => null);
}

async function findRecordedSounds() {
  try {
    const res = await fetch('assets/sfx/manifest.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const sounds = (await res.json()).sounds;
    for (const [cue, files] of Object.entries(sounds && typeof sounds === 'object' ? sounds : {})) {
      if (!Array.isArray(files)) continue;
      const takes = files.filter((f) => typeof f === 'string' && SOUND_FILE.test(f)).map((f) => ({ url: 'assets/sfx/' + f, bytes: fetchBytes('assets/sfx/' + f), buffer: null, ready: null }));
      if (takes.length) recorded.set(cue, takes);
    }
    decodeRecorded();
  } catch { /* no recordings: everything is synthesized */ }
  listed = true;
}

/**
 * Plays a recording of a cue, if there is one ready. Returns whether it did.
 * @param {Engine} a
 * @param {string} name
 * @param {Where} where
 * @param {number} at
 * @param {CueOptions} opts
 * @param {GainNode} cut what it plays through (see play)
 */
function playRecorded(a, name, where, at, opts, cut) {
  const ready = (recorded.get(name) || []).filter((take) => take.buffer);
  if (!ready.length) return false;
  const source = a.ctx.createBufferSource();
  const take = /** @type {AudioBuffer} */ (ready[Math.floor(Math.random() * ready.length)].buffer);
  // (one that goes round and round is joined to itself first, so that it has no seam)
  const buffer = opts.loop ? seamless(a, take) : take;
  source.buffer = buffer;
  const gain = a.ctx.createGain();
  // (a sound that is coming closer starts quiet)
  gain.gain.value = opts.loud === undefined ? 1 : 0.25 + 0.75 * opts.loud;
  // (a recording of a voice is played faster or slower to suit whose it is)
  const rate = opts.rate || 1;
  source.playbackRate.value = rate;
  const whole = buffer.duration / rate, level = gain.gain.value;
  // (played round and round, it lasts as long as it is asked to)
  source.loop = !!opts.loop;
  let length = opts.loop && opts.dur ? opts.dur : whole;
  const clipped = !!opts.dur && (opts.loop || opts.dur < whole);
  if (clipped) length = /** @type {number} */ (opts.dur);
  if (opts.fadeIn) {
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + opts.fadeIn);
  }
  if (clipped || opts.fadeOut) {
    // cut short (or asked to): it fades over its last moments
    const fade = Math.min(length, opts.fadeOut || FADE);
    gain.gain.setValueAtTime(level, at + length - fade);
    gain.gain.linearRampToValueAtTime(0, at + length);
  }
  if (opts.duck !== undefined && a === engine) {
    // over everything else: on a bus of its own, with the rest turned down under it until it is done
    if (!a.front) {
      a.front = a.ctx.createGain();
      a.front.connect(a.master);
    }
    source.connect(gain).connect(cut).connect(a.front);
    const rest = a.bus.gain;
    rest.cancelScheduledValues(at);
    rest.setTargetAtTime(Math.max(0, Math.min(1, opts.duck)), at, DUCK_DOWN);
    rest.setTargetAtTime(1, at + length, DUCK_BACK);
  } else source.connect(gain).connect(cut).connect(output(a, where, at + length));
  // (`skip`: picked up this far into the recording, when its beginning has been missed)
  source.start(at, Math.min(opts.skip || 0, Math.max(0, buffer.duration - 0.05)));
  if (clipped) source.stop(at + length);
  return true;
}

export function setupAudio() {
  findRecordedSounds();
  const opts = { capture: true };
  window.addEventListener('pointerdown', unlock, opts);
  window.addEventListener('keydown', unlock, opts);
}

/* ---------------- building blocks ---------------- */

/**
 * A gain envelope: a fast rise to `peak`, held until `hold`, then an exponential fall.
 * @param {Engine} a
 * @param {number} at
 * @param {number} peak
 * @param {number} attack
 * @param {number} hold
 * @param {number} release
 */
function envelope(a, at, peak, attack, hold, release) {
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.setValueAtTime(peak, at + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
  return g;
}

/**
 * Where a sound goes on its way to the master volume: `from` a place in the room (then `who`
 * made it, for the loud kid), or else `pan` from -1 (left) to 1 (right).
 * @typedef {{pan?: number, from?: Place | null, who?: string | null}} Where
 */

/**
 * @param {Engine} a
 * @param {Where} where
 * @param {number} [until] when the sound is over (the context's clock): it is followed until then
 * @returns {AudioNode}
 */
function output(a, { pan = 0, from = null, who = null }, until = a.ctx.currentTime + 8) {
  // (only the period's own sounds come from somewhere in the room)
  if (from && a === engine) {
    const h = heard(from, who);
    const level = a.ctx.createGain();
    level.gain.value = h.gain;
    const side = a.ctx.createStereoPanner ? a.ctx.createStereoPanner() : null;
    if (side) {
      side.pan.value = h.pan;
      level.connect(side).connect(a.bus);
    } else level.connect(a.bus);
    placed.push({ from, level, side, boost: h.loud ? LOUD.gain : 1, until: until + 0.5 });
    if (!h.loud) return level;
    const bass = a.ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = LOUD.below;
    bass.gain.value = LOUD.bass;
    bass.connect(level);
    return bass;
  }
  if (!pan || !a.ctx.createStereoPanner) return a.bus;
  const p = a.ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(a.bus);
  return p;
}

/**
 * @param {Engine} a
 * @param {AudioNode} dest
 * @param {number} at
 * @param {{type?: OscillatorType, freq: number, to?: number, dur: number, peak?: number, attack?: number, hold?: number}} options
 */
function tone(a, dest, at, { type = 'sine', freq, to, dur, peak = 0.3, attack = 0.005, hold = 0 }) {
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = envelope(a, at, peak, attack, hold, Math.max(0.01, dur - attack - hold));
  o.connect(g).connect(dest);
  o.start(at);
  o.stop(at + dur + 0.05);
  return o;
}

/**
 * @param {Engine} a
 * @param {AudioNode} dest
 * @param {number} at
 * @param {{dur: number, peak?: number, filter?: BiquadFilterType, freq?: number, to?: number, q?: number, attack?: number, hold?: number}} options
 */
function noise(a, dest, at, { dur, peak = 0.3, filter = 'bandpass', freq = 1000, to, q = 1, attack = 0.003, hold = 0 }) {
  const src = a.ctx.createBufferSource();
  src.buffer = a.noise;
  src.loop = true;
  const f = a.ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, at);
  if (to) f.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = envelope(a, at, peak, attack, hold, Math.max(0.01, dur - attack - hold));
  src.connect(f).connect(g).connect(dest);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.05);
}

/**
 * A voiced sound: a buzzing glottal tone at `pitch` Hz, bent along `contour` (multiples of the
 * pitch over the sound's length), shaped into a vowel by two formant filters, with some breath.
 * @param {Engine} a
 * @param {AudioNode} dest
 * @param {number} at
 * @param {{pitch: number, contour: number[], dur: number, vowel?: [number, number], peak?: number, attack?: number, breath?: number}} options
 */
function voiced(a, dest, at, { pitch, contour, dur, vowel = [640, 1190], peak = 0.5, attack = 0.02, breath = 0.15 }) {
  // a higher voice has shorter vocal tract, so its formants sit higher
  const scale = pitch > 170 ? 1.17 : 1;
  const mix = a.ctx.createGain();
  mix.gain.value = 1;
  const g = envelope(a, at, peak, attack, dur * 0.35, Math.max(0.02, dur * 0.65 - attack));
  mix.connect(g).connect(dest);
  for (const [freq, q, level] of [[vowel[0] * scale, 6, 1], [vowel[1] * scale, 8, 0.55]]) {
    const f = a.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const lvl = a.ctx.createGain();
    lvl.gain.value = level * 3;
    f.connect(lvl).connect(mix);
    const o = a.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(pitch * contour[0], at);
    contour.forEach((k, i) => {
      if (i) o.frequency.linearRampToValueAtTime(pitch * k, at + dur * i / (contour.length - 1));
    });
    o.connect(f);
    o.start(at);
    o.stop(at + dur + 0.05);
  }
  if (breath) noise(a, dest, at, { dur, peak: breath * peak, freq: vowel[1] * scale, q: 1.2, attack: attack * 2 });
}

/* ---------------- the cues ---------------- */

/**
 * `ui`: a sound of the interface's own, not of the period in play: it is made even while the game is paused.
 * `level`: how loud this one is played, as a share of the cue's own loudness (1 when not given).
 * `duck`: this one is played over everything else: for as long as it sounds, every other sound of
 * the period is turned down to this share of itself (0.2: a fifth), and comes back when it ends.
 * @typedef {{long?: boolean, pitch?: number, delay?: number, loud?: number, rate?: number, dur?: number, loop?: boolean, fadeIn?: number, fadeOut?: number, ui?: boolean, skip?: number, level?: number, duck?: number}} CueOptions
 */
/** @typedef {(a: Engine, dest: AudioNode, at: number, options: CueOptions) => void} Cue */
/** @type {Record<string, Cue>} */
const CUES = {
  // an electric school bell: a metallic chord hammered about 22 times a second
  bell(a, dest, at, { long = false }) {
    const dur = long ? 2.2 : 1.4;
    const hammer = a.ctx.createGain();
    hammer.gain.value = 0.5;
    const lfo = a.ctx.createOscillator();
    lfo.frequency.value = 22;
    const depth = a.ctx.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth).connect(hammer.gain);
    hammer.connect(dest);
    for (const [ratio, peak] of [[1, 0.22], [2.76, 0.1], [5.4, 0.05], [8.93, 0.025]]) {
      tone(a, hammer, at, { type: 'triangle', freq: 820 * ratio, dur, peak, attack: 0.01, hold: dur - 0.45 });
    }
    lfo.start(at);
    lfo.stop(at + dur + 0.05);
  },
  // The teacher's desk phone, ringing. There is a recording (assets/sfx/phoneRing.mp3: a desk
  // phone's bell, twice); this is what is heard without it: two bursts of a ringing tone.
  phoneRing(a, dest, at) {
    for (const start of [0, 1.5]) {
      for (const freq of [440, 480]) tone(a, dest, at + start, { freq, dur: 1.0, peak: 0.09, attack: 0.02, hold: 0.9 });
    }
  },
  // What the buffet does to whoever ate from it. There are recordings (assets/sfx/fart-1.mp3 to
  // fart-7.mp3, one drawn each time); this is what is heard without them: one
  // of four, drawn each time, so that a run of them is not the one sound over and over (short
  // and high, long and low, a stutter, and one that trails off upward). Several recordings listed
  // under "fart" in assets/sfx/manifest.json take its place, a take at random each time.
  fart(a, dest, at) {
    const [freq, to, dur, flutter] = [[150, 110, 0.28, 34], [78, 52, 0.85, 22], [110, 95, 0.5, 13], [70, 135, 0.6, 28]][Math.floor(Math.random() * 4)];
    const out = a.ctx.createGain();
    out.gain.value = 0.6;
    const lfo = a.ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = flutter * (0.85 + Math.random() * 0.3);
    const depth = a.ctx.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth).connect(out.gain);
    out.connect(dest);
    tone(a, out, at, { type: 'sawtooth', freq: freq * (0.9 + Math.random() * 0.2), to, dur, peak: 0.3, attack: 0.02, hold: dur * 0.6 });
    noise(a, out, at, { dur, peak: 0.1, filter: 'lowpass', freq: 420, attack: 0.02, hold: dur * 0.6 });
    lfo.start(at);
    lfo.stop(at + dur + 0.1);
  },
  // PLACEHOLDER (synthesized: no recording yet). A chicken, or a student who thinks they are one:
  // a short "bok", pitched to whoever it is.
  cluck(a, dest, at, { pitch = 130 }) {
    const f = pitch * 3.4;
    tone(a, dest, at, { type: 'sawtooth', freq: f, to: f * 1.5, dur: 0.07, peak: 0.12, attack: 0.004 });
    tone(a, dest, at + 0.06, { type: 'sawtooth', freq: f * 1.5, to: f * 0.8, dur: 0.09, peak: 0.1, attack: 0.004 });
    noise(a, dest, at, { dur: 0.05, peak: 0.08, filter: 'bandpass', freq: 1800, q: 2, attack: 0.002 });
  },
  // A very large engine being revved, close by. There is a recording (assets/sfx/engine.mp3); this
  // is what is heard without it.
  engine(a, dest, at) {
    tone(a, dest, at, { type: 'sawtooth', freq: 55, to: 190, dur: 1.5, peak: 0.16, attack: 0.25, hold: 0.9 });
    tone(a, dest, at, { type: 'square', freq: 82, to: 285, dur: 1.5, peak: 0.05, attack: 0.25, hold: 0.9 });
    noise(a, dest, at, { dur: 1.5, peak: 0.16, filter: 'lowpass', freq: 260, to: 900, attack: 0.3, hold: 0.9 });
  },
  // a student winding up to throw: a rising whoosh and a creak of the chair
  windup(a, dest, at) {
    noise(a, dest, at, { dur: 0.75, peak: 0.35, freq: 300, to: 1800, q: 2.5, attack: 0.35, hold: 0.15 });
    tone(a, dest, at + 0.05, { type: 'sawtooth', freq: 140, to: 95, dur: 0.25, peak: 0.05 });
  },
  // hit by a wad of paper: a soft thump and a crumple
  hit(a, dest, at) {
    tone(a, dest, at, { freq: 150, to: 55, dur: 0.22, peak: 0.55 });
    noise(a, dest, at, { dur: 0.18, peak: 0.35, filter: 'lowpass', freq: 2500, to: 600 });
  },
  // caught it: a quick slap into the palm
  caught(a, dest, at) {
    noise(a, dest, at, { dur: 0.06, peak: 0.5, filter: 'highpass', freq: 1800, q: 0.7 });
    tone(a, dest, at, { type: 'triangle', freq: 520, to: 380, dur: 0.08, peak: 0.2 });
  },
  // a slap across the face: a sharp crack, then a wobbling "boing" as the head rings
  slap(a, dest, at) {
    noise(a, dest, at, { dur: 0.09, peak: 0.7, filter: 'highpass', freq: 2200, q: 0.7 });
    tone(a, dest, at, { type: 'triangle', freq: 700, to: 300, dur: 0.12, peak: 0.3 });
    tone(a, dest, at + 0.08, { type: 'sine', freq: 420, to: 260, dur: 0.45, peak: 0.16 });
  },
  // something thrown bounces off Triple T, or off the class pet: a hollow wooden thunk
  bonk(a, dest, at) {
    tone(a, dest, at, { freq: 330, to: 150, dur: 0.16, peak: 0.55 });
    noise(a, dest, at, { dur: 0.05, peak: 0.3, freq: 900, q: 2 });
  },
  // something the teacher threw lands on the floor, a desk or a wall (effects.js): recordings
  // (assets/sfx/drop-1.mp3, drop-2.mp3, one drawn each time); without them, a light footfall
  drop(a, dest, at) {
    CUES.footstep(a, dest, at, { loud: 0.3 });
  },
  // something the teacher threw reaches a student: a recording the owner had made for it
  // (assets/sfx/thud.mp3), played the moment it lands on them; without it, the thunk
  thud(a, dest, at) {
    CUES.bonk(a, dest, at, {});
  },
  // the office intercom: bing, bong, and a crackle of static
  intercom(a, dest, at) {
    tone(a, dest, at, { type: 'sine', freq: 784, dur: 0.5, peak: 0.22, attack: 0.01, hold: 0.1 });
    tone(a, dest, at + 0.38, { type: 'sine', freq: 622, dur: 0.7, peak: 0.22, attack: 0.01, hold: 0.15 });
    noise(a, dest, at + 0.9, { dur: 0.35, peak: 0.08, filter: 'highpass', freq: 3200, q: 0.5 });
  },
  // the keypad says no: two flat buzzes
  buzz(a, dest, at) {
    for (const when of [0, 0.16]) tone(a, dest, at + when, { type: 'square', freq: 130, dur: 0.12, peak: 0.16, attack: 0.004 });
  },
  // the emergency alarm: a klaxon that climbs and falls, three times over
  alarm(a, dest, at) {
    for (const when of [0, 0.75, 1.5, 2.25, 3.0, 3.75]) {
      tone(a, dest, at + when, { type: 'sawtooth', freq: 380, to: 760, dur: 0.6, peak: 0.16, attack: 0.05, hold: 0.45 });
      tone(a, dest, at + when, { type: 'square', freq: 190, to: 380, dur: 0.6, peak: 0.07, attack: 0.05, hold: 0.45 });
    }
  },
  // the roof tearing loose: a long grinding rumble with timbers cracking in it
  rumble(a, dest, at) {
    noise(a, dest, at, { dur: 3.4, peak: 0.7, filter: 'lowpass', freq: 140, to: 320, attack: 0.5, hold: 2.2 });
    tone(a, dest, at, { type: 'sine', freq: 38, to: 60, dur: 3.2, peak: 0.5, attack: 0.4, hold: 2.2 });
    for (const when of [0.5, 1.1, 1.5, 2.2, 2.6]) noise(a, dest, at + when, { dur: 0.09, peak: 0.45, filter: 'highpass', freq: 1800, q: 0.6 });
  },
  // a flute, played by someone who has had three lessons: a tune that wanders
  flute(a, dest, at, { dur = 8 }) {
    const notes = [784, 880, 698, 784, 932, 880, 659, 784, 587, 698, 880, 784];
    for (let i = 0; i * 0.42 < dur; i++) {
      const freq = notes[i % notes.length] * (i % 5 === 3 ? 1.04 : 1);
      tone(a, dest, at + i * 0.42, { type: 'sine', freq, to: freq * 1.01, dur: 0.4, peak: 0.16, attack: 0.05, hold: 0.22 });
      noise(a, dest, at + i * 0.42, { dur: 0.12, peak: 0.03, filter: 'bandpass', freq: 3000, q: 1.5, attack: 0.01 });
    }
  },
  // something soft and rotten, landing
  splat(a, dest, at) {
    noise(a, dest, at, { dur: 0.22, peak: 0.5, filter: 'lowpass', freq: 900, to: 220, q: 0.8, attack: 0.004 });
    tone(a, dest, at, { type: 'sine', freq: 140, to: 60, dur: 0.14, peak: 0.3, attack: 0.004 });
  },
  // a spell being cast: a shimmer that climbs, with sparkles on it
  spell(a, dest, at) {
    [523, 659, 784, 1047, 1319, 1568].forEach((freq, i) => {
      tone(a, dest, at + i * 0.22, { type: 'sine', freq, to: freq * 1.02, dur: 0.9, peak: 0.12, attack: 0.03, hold: 0.25 });
      tone(a, dest, at + i * 0.22 + 0.04, { type: 'triangle', freq: freq * 2, dur: 0.35, peak: 0.05, attack: 0.01 });
    });
    noise(a, dest, at, { dur: 1.9, peak: 0.08, filter: 'bandpass', freq: 3000, to: 7000, q: 3, attack: 0.4, hold: 1.0 });
  },
  // something dropped into lava: a thump, and a long hiss of steam
  sizzle(a, dest, at) {
    tone(a, dest, at, { type: 'sine', freq: 120, to: 45, dur: 0.4, peak: 0.5, attack: 0.005 });
    noise(a, dest, at, { dur: 1.6, peak: 0.4, filter: 'highpass', freq: 2500, to: 5200, q: 0.7, attack: 0.02, hold: 0.5 });
    noise(a, dest, at + 0.1, { dur: 0.7, peak: 0.25, filter: 'bandpass', freq: 500, to: 250, q: 1.2, attack: 0.03 });
  },
  // the saucer: a slow warble, two tones beating against each other
  ufo(a, dest, at) {
    tone(a, dest, at, { type: 'sine', freq: 210, to: 250, dur: 1.2, peak: 0.09, attack: 0.3, hold: 0.6 });
    tone(a, dest, at + 1.2, { type: 'sine', freq: 250, to: 210, dur: 1.2, peak: 0.09, attack: 0.3, hold: 0.6 });
    tone(a, dest, at, { type: 'sine', freq: 214, to: 247, dur: 2.4, peak: 0.07, attack: 0.3, hold: 1.8 });
    tone(a, dest, at, { type: 'triangle', freq: 860, to: 990, dur: 2.4, peak: 0.02, attack: 0.5, hold: 1.4 });
  },
  // one of its crew saying something: the same warble as the saucer's hum, in short notes, one to
  // a syllable or so (`dur` is how long it has to say, `pitch` is whose voice it is). A placeholder:
  // nobody has recorded an alien
  alienVoice(a, dest, at, { pitch = 220, dur = 0.5 }) {
    const notes = Math.max(1, Math.round(dur / 0.19));
    for (let i = 0; i < notes; i++) {
      // (up and down about its pitch, like the hum, and falling away on the last)
      const from = pitch * (i % 2 ? 1.19 : 1) * (1 + ((i * 7) % 5) * 0.03), to = i === notes - 1 ? from * 0.8 : from * (i % 2 ? 0.92 : 1.12);
      tone(a, dest, at + i * 0.19, { type: 'sine', freq: from, to, dur: 0.17, peak: 0.22, attack: 0.02, hold: 0.08 });
      tone(a, dest, at + i * 0.19, { type: 'triangle', freq: from * 4, to: to * 4, dur: 0.17, peak: 0.05, attack: 0.03, hold: 0.06 });
    }
  },
  // the beam taking somebody: a rising shimmer
  beam(a, dest, at) {
    tone(a, dest, at, { type: 'sine', freq: 320, to: 1500, dur: 1.5, peak: 0.14, attack: 0.2, hold: 0.9 });
    tone(a, dest, at, { type: 'triangle', freq: 480, to: 2250, dur: 1.5, peak: 0.06, attack: 0.3, hold: 0.8 });
    noise(a, dest, at, { dur: 1.5, peak: 0.1, filter: 'highpass', freq: 3000, to: 7000, q: 0.5, attack: 0.4, hold: 0.7 });
  },
  // a strip light failing: a tick and a fizz of mains hum
  flicker(a, dest, at) {
    noise(a, dest, at, { dur: 0.05, peak: 0.3, filter: 'highpass', freq: 4200, q: 0.6 });
    tone(a, dest, at, { type: 'sawtooth', freq: 100, dur: 0.12, peak: 0.07, attack: 0.004 });
  },
  // the power going: every light in the building winding down, and a breaker dropping
  powerDown(a, dest, at) {
    tone(a, dest, at, { type: 'sawtooth', freq: 220, to: 28, dur: 1.3, peak: 0.2, attack: 0.02, hold: 0.5 });
    tone(a, dest, at, { type: 'sine', freq: 440, to: 40, dur: 1.1, peak: 0.1, attack: 0.02, hold: 0.4 });
    noise(a, dest, at + 1.1, { dur: 0.12, peak: 0.6, filter: 'lowpass', freq: 500, attack: 0.003 });
    tone(a, dest, at + 1.1, { freq: 70, to: 35, dur: 0.3, peak: 0.6 });
  },
  // a generator with its fuel cut: the note sags, catches twice, and runs down to nothing
  generator(a, dest, at) {
    tone(a, dest, at, { type: 'sawtooth', freq: 150, to: 16, dur: 2.9, peak: 0.22, attack: 0.03, hold: 1.8 });
    tone(a, dest, at, { type: 'square', freq: 75, to: 8, dur: 2.9, peak: 0.1, attack: 0.03, hold: 1.8 });
    tone(a, dest, at, { type: 'sine', freq: 600, to: 50, dur: 2.5, peak: 0.06, attack: 0.02, hold: 1.1 });
    for (const [when, freq] of [[0.8, 120], [1.5, 85], [2.1, 55]]) tone(a, dest, at + when, { type: 'sawtooth', freq, to: freq * 1.25, dur: 0.14, peak: 0.16, attack: 0.01 });
    noise(a, dest, at, { dur: 2.8, peak: 0.12, filter: 'lowpass', freq: 500, to: 50, attack: 0.05, hold: 1.7 });
    tone(a, dest, at + 2.82, { freq: 55, to: 28, dur: 0.18, peak: 0.5 });
  },
  // a footstep in the dark: a heel on a wooden floor, and the board taking the weight
  footstep(a, dest, at, { loud = 0.5 }) {
    tone(a, dest, at, { type: 'sine', freq: 82, to: 44, dur: 0.16, peak: 0.25 + loud * 0.5, attack: 0.004 });
    noise(a, dest, at, { dur: 0.07, peak: 0.1 + loud * 0.28, filter: 'lowpass', freq: 380 + loud * 500, attack: 0.003 });
    tone(a, dest, at + 0.09, { type: 'triangle', freq: 310, to: 250, dur: 0.14, peak: 0.01 + loud * 0.03, attack: 0.03 });
  },
  // breathing in the dark, in and out, four times, each closer than the last: five seconds of it
  breathing(a, dest, at) {
    [0, 1.25, 2.5, 3.75].forEach((when, i) => {
      const loud = (i + 1) / 4;
      noise(a, dest, at + when, { dur: 0.5, peak: 0.05 + loud * 0.14, filter: 'bandpass', freq: 900, to: 1700, q: 1.2, attack: 0.3, hold: 0.1 });
      noise(a, dest, at + when + 0.55, { dur: 0.65, peak: 0.07 + loud * 0.2, filter: 'bandpass', freq: 750, to: 380, q: 0.9, attack: 0.12, hold: 0.15 });
      tone(a, dest, at + when + 0.55, { type: 'sine', freq: 95, to: 70, dur: 0.6, peak: 0.02 + loud * 0.05, attack: 0.15, hold: 0.2 });
    });
  },
  // your own heart: two soft thumps, low in the chest
  heartbeat(a, dest, at) {
    tone(a, dest, at, { type: 'sine', freq: 62, to: 38, dur: 0.16, peak: 0.75, attack: 0.008 });
    tone(a, dest, at + 0.19, { type: 'sine', freq: 54, to: 34, dur: 0.2, peak: 0.55, attack: 0.008 });
  },
  // dread: a low drone with a sour note leaning on it, swelling for as long as the dark lasts
  drone(a, dest, at) {
    tone(a, dest, at, { type: 'sawtooth', freq: 41, dur: 6, peak: 0.1, attack: 2.5, hold: 3 });
    tone(a, dest, at, { type: 'sine', freq: 43.5, dur: 6, peak: 0.16, attack: 2, hold: 3.5 });
    tone(a, dest, at + 1, { type: 'sine', freq: 233, to: 247, dur: 5, peak: 0.035, attack: 3, hold: 1.5 });
    tone(a, dest, at + 2, { type: 'triangle', freq: 329, to: 311, dur: 4, peak: 0.02, attack: 2.5, hold: 1 });
    noise(a, dest, at, { dur: 6, peak: 0.06, filter: 'lowpass', freq: 120, to: 240, attack: 3, hold: 2.5 });
  },
  // his drum, somewhere down the corridor, and nearer every time
  tungFar(a, dest, at, { loud = 0.5 }) {
    for (const [when, freq] of [[0, 96], [0.34, 96], [0.68, 74]]) {
      tone(a, dest, at + when, { type: 'sine', freq, to: freq * 0.7, dur: 0.3, peak: 0.25 + loud * 0.6, attack: 0.004 });
      noise(a, dest, at + when, { dur: 0.25, peak: 0.08 + loud * 0.3, filter: 'lowpass', freq: 160 + loud * 500, attack: 0.004 });
    }
  },
  // a bat dragged along a floor: a long dry scrape, catching twice
  batDrag(a, dest, at) {
    noise(a, dest, at, { dur: 1.8, peak: 0.16, filter: 'bandpass', freq: 1400, to: 900, q: 1.6, attack: 0.15, hold: 1.3 });
    noise(a, dest, at, { dur: 1.8, peak: 0.1, filter: 'lowpass', freq: 260, attack: 0.2, hold: 1.3 });
    for (const when of [0.5, 1.2]) tone(a, dest, at + when, { type: 'triangle', freq: 180, to: 120, dur: 0.09, peak: 0.12, attack: 0.005 });
  },
  // the door goes: every wrong note at once
  stinger(a, dest, at) {
    for (const freq of [110, 116.5, 155.6, 233, 246.9, 466]) tone(a, dest, at, { type: 'sawtooth', freq, to: freq * 0.97, dur: 1.4, peak: 0.07, attack: 0.005, hold: 0.5 });
    noise(a, dest, at, { dur: 0.9, peak: 0.3, filter: 'highpass', freq: 2400, to: 600, q: 0.5, attack: 0.004, hold: 0.15 });
    tone(a, dest, at, { type: 'sine', freq: 55, to: 30, dur: 1.2, peak: 0.6, attack: 0.004, hold: 0.3 });
  },
  // the bat landing: wood on something that isn't, once
  batHit(a, dest, at) {
    tone(a, dest, at, { freq: 300, to: 110, dur: 0.18, peak: 0.7, attack: 0.003 });
    noise(a, dest, at, { dur: 0.07, peak: 0.45, freq: 1100, q: 1.5, attack: 0.003 });
    tone(a, dest, at, { type: 'sine', freq: 70, to: 40, dur: 0.22, peak: 0.5, attack: 0.004 });
  },
  // three beats on a hollow log
  tung(a, dest, at) {
    for (const [when, freq] of [[0, 150], [0.2, 150], [0.4, 118]]) {
      tone(a, dest, at + when, { type: 'sine', freq, to: freq * 0.72, dur: 0.16, peak: 0.6, attack: 0.004 });
      noise(a, dest, at + when, { dur: 0.03, peak: 0.25, freq: 900, q: 2 });
    }
  },
  // a window going: the crack of it, and then the pieces finding the ground
  glass(a, dest, at) {
    noise(a, dest, at, { dur: 0.09, peak: 0.75, filter: 'highpass', freq: 2400, q: 0.7 });
    noise(a, dest, at + 0.03, { dur: 0.55, peak: 0.3, freq: 6500, to: 3200, q: 1.4, attack: 0.01 });
    for (let i = 0; i < 10; i++) {
      tone(a, dest, at + 0.06 + i * 0.05 + Math.random() * 0.03, { type: 'triangle', freq: 2200 + Math.random() * 3800, dur: 0.1 + Math.random() * 0.16, peak: 0.06 });
    }
  },
  // The class pet (monster.js). Its bite, every time it eats: something fed to it, a student, or
  // the teacher. There is a recording of it (assets/sfx/petBite.mp3); this is what is heard
  // without one. How loud it is, is the `level` it is played at (monster.js: louder for
  // everything the pet has eaten); `loud` is only this stand-in's own, 0 to 1.
  petBite(a, dest, at, { loud = 0.5 }) {
    const k = 0.25 + 0.75 * loud;
    noise(a, dest, at, { dur: 0.08, peak: 0.6 * k, filter: 'lowpass', freq: 1400, to: 300, attack: 0.003 });
    tone(a, dest, at, { type: 'sine', freq: 180, to: 60, dur: 0.14, peak: 0.55 * k, attack: 0.004 });
    tone(a, dest, at + 0.22, { type: 'sine', freq: 300, to: 70, dur: 0.3, peak: 0.5 * k, attack: 0.02 });
    noise(a, dest, at + 0.22, { dur: 0.26, peak: 0.2 * k, filter: 'lowpass', freq: 500, to: 160, attack: 0.02 });
    tone(a, dest, at + 0.6, { type: 'sine', freq: 90, to: 150, dur: 0.16, peak: 0.3 * k, attack: 0.02 });
  },
  // (The next two are placeholders, synthesized until there are recordings.)
  // ...its tank cracking: one sharp tick, and the glass singing after it
  glassCrack(a, dest, at) {
    noise(a, dest, at, { dur: 0.05, peak: 0.6, filter: 'highpass', freq: 3000, q: 0.7, attack: 0.002 });
    for (const [when, freq] of [[0.02, 3900], [0.07, 5200], [0.13, 4400]]) tone(a, dest, at + when, { type: 'triangle', freq, dur: 0.22, peak: 0.07 });
  },
  // ...the roar it lets out when it is loose: small, to begin with, and meaning it
  petRoar(a, dest, at) {
    voiced(a, dest, at, { pitch: 150, contour: [0.8, 1.5, 1.3, 0.7], dur: 1.1, vowel: [760, 1250], peak: 0.5, attack: 0.05, breath: 0.5 });
    noise(a, dest, at, { dur: 1.1, peak: 0.22, filter: 'bandpass', freq: 500, to: 220, q: 0.8, attack: 0.08, hold: 0.5 });
    tone(a, dest, at, { type: 'sawtooth', freq: 70, to: 48, dur: 1.0, peak: 0.16, attack: 0.08, hold: 0.5 });
  },
  // a door shut behind somebody who is not coming back
  slam(a, dest, at) {
    noise(a, dest, at, { dur: 0.16, peak: 0.8, filter: 'lowpass', freq: 520, attack: 0.002 });
    tone(a, dest, at, { freq: 95, to: 42, dur: 0.26, peak: 0.6 });
    noise(a, dest, at + 0.02, { dur: 0.05, peak: 0.25, filter: 'highpass', freq: 3000, q: 0.6 });
  },
  // a hole opening in a wall: something winding up, and the air going into it
  portalOpen(a, dest, at) {
    tone(a, dest, at, { type: 'sine', freq: 110, to: 880, dur: 0.7, peak: 0.16, attack: 0.08, hold: 0.3 });
    tone(a, dest, at, { type: 'triangle', freq: 165, to: 1320, dur: 0.7, peak: 0.07, attack: 0.1, hold: 0.3 });
    noise(a, dest, at, { dur: 0.75, peak: 0.16, freq: 350, to: 2800, q: 2.2, attack: 0.25, hold: 0.2 });
  },
  // ...and closing: the same thing run backwards, with a pop at the end of it
  portalShut(a, dest, at) {
    tone(a, dest, at, { type: 'sine', freq: 900, to: 70, dur: 0.38, peak: 0.18, attack: 0.01, hold: 0.1 });
    noise(a, dest, at, { dur: 0.36, peak: 0.14, freq: 2600, to: 300, q: 2.2, attack: 0.02 });
    tone(a, dest, at + 0.38, { freq: 180, to: 60, dur: 0.1, peak: 0.5 });
  },
  // a door leaving its frame
  crash(a, dest, at) {
    noise(a, dest, at, { dur: 0.5, peak: 0.9, filter: 'lowpass', freq: 2400, to: 200, attack: 0.003, hold: 0.08 });
    tone(a, dest, at, { freq: 110, to: 40, dur: 0.45, peak: 0.7 });
    for (const when of [0.12, 0.26, 0.4]) noise(a, dest, at + when, { dur: 0.06, peak: 0.35, filter: 'highpass', freq: 2600, q: 0.6 });
  },
  // the storm gathering: a hum that climbs, with crackles of static coming faster
  zapCharge(a, dest, at) {
    tone(a, dest, at, { type: 'sawtooth', freq: 55, to: 230, dur: 1.6, peak: 0.07, attack: 0.5, hold: 0.9 });
    tone(a, dest, at, { type: 'sine', freq: 110, to: 520, dur: 1.6, peak: 0.05, attack: 0.8, hold: 0.6 });
    noise(a, dest, at, { dur: 1.6, peak: 0.12, filter: 'lowpass', freq: 180, to: 420, attack: 0.9, hold: 0.5 });
    for (const [when, loud] of [[0.35, 0.1], [0.7, 0.14], [0.95, 0.16], [1.15, 0.2], [1.3, 0.22], [1.42, 0.26], [1.52, 0.3]]) {
      noise(a, dest, at + when, { dur: 0.035, peak: loud, filter: 'highpass', freq: 3500, q: 0.6 });
    }
  },
  // the lightning: a crack that splits the air, the boom under it, thunder rolling away, and a sizzle
  // (what is heard if the recording in assets/sfx can't be: see THUNDER_CRACK_AT in lightning.js)
  thunder(a, dest, at) {
    noise(a, dest, at, { dur: 0.14, peak: 0.95, filter: 'highpass', freq: 1800, q: 0.5 });
    tone(a, dest, at, { type: 'square', freq: 2400, to: 90, dur: 0.22, peak: 0.22 });
    for (const again of [0.09, 0.2]) noise(a, dest, at + again, { dur: 0.08, peak: 0.6, filter: 'highpass', freq: 2200, q: 0.5 });
    tone(a, dest, at + 0.02, { type: 'sine', freq: 85, to: 32, dur: 1.5, peak: 0.6, attack: 0.01, hold: 0.25 });
    noise(a, dest, at + 0.05, { dur: 2.4, peak: 0.42, filter: 'lowpass', freq: 520, to: 70, attack: 0.03, hold: 0.5 });
    noise(a, dest, at + 0.9, { dur: 1.4, peak: 0.2, filter: 'lowpass', freq: 260, to: 60, attack: 0.3, hold: 0.3 });
    noise(a, dest, at + 0.45, { dur: 1.1, peak: 0.07, filter: 'highpass', freq: 5200, q: 0.4, attack: 0.05, hold: 0.4 });
  },
  // the principal at the door: two knocks on wood
  knock(a, dest, at) {
    for (const dt of [0, 0.2]) {
      tone(a, dest, at + dt, { freq: 190, to: 120, dur: 0.12, peak: 0.6 });
      noise(a, dest, at + dt, { dur: 0.07, peak: 0.3, freq: 700, q: 3 });
    }
  },
  // the student voices: `pitch` is the speaking pitch of the student making the sound, in Hz
  // a short, annoyed "hnh" through the nose
  grunt(a, dest, at, { pitch = 130 }) {
    voiced(a, dest, at, { pitch, contour: [1.05, 1, 0.8], dur: 0.28, vowel: [500, 1000], peak: 0.45, attack: 0.012, breath: 0.25 });
  },
  // a long, falling "uuugh"
  groan(a, dest, at, { pitch = 130 }) {
    voiced(a, dest, at, { pitch, contour: [1.1, 1.15, 0.95, 0.72], dur: 0.85, vowel: [620, 1100], peak: 0.4, attack: 0.08, breath: 0.2 });
  },
  // a heavy breath out, with a little voice at its start
  sigh(a, dest, at, { pitch = 130 }) {
    noise(a, dest, at, { dur: 1.0, peak: 0.28, freq: 1500, to: 520, q: 0.9, attack: 0.18, hold: 0.2 });
    voiced(a, dest, at + 0.05, { pitch, contour: [1.05, 0.8], dur: 0.45, vowel: [700, 1200], peak: 0.12, attack: 0.08, breath: 0.4 });
  },
  // a student on their way down into the principal's pit: a recording (assets/sfx/pitScream.mp3);
  // without it, the yelp
  pitScream(a, dest, at, options) {
    CUES.yelp(a, dest, at, options);
  },
  // the principal's pit opening, and shutting again (principal.js): recordings the owner had
  // made for it (assets/sfx/pitOpen.mp3, pitShut.mp3); without them, the spell it used to be
  pitOpen(a, dest, at) {
    CUES.spell(a, dest, at, {});
  },
  pitShut(a, dest, at) {
    CUES.spell(a, dest, at, {});
  },
  // Triple T's eyes coming back, face to face with the teacher (triplet.js): a recording
  // (assets/sfx/jumpscare.mp3); without it, the sting it used to be
  jumpscare(a, dest, at) {
    CUES.stinger(a, dest, at, {});
  },
  // Triple T's way in: the door blown off its hinges. A recording (assets/sfx/doorBlast.mp3);
  // without it, the door leaving its frame as it always did
  doorBlast(a, dest, at, options) {
    CUES.crash(a, dest, at, options);
  },
  // "ow!": a sharp jump up in pitch
  yelp(a, dest, at, { pitch = 130 }) {
    voiced(a, dest, at, { pitch, contour: [1.8, 2.5, 1.5], dur: 0.32, vowel: [750, 1150], peak: 0.5, attack: 0.008, breath: 0.1 });
  },
  // a quick breath in: caught out
  gasp(a, dest, at) {
    noise(a, dest, at, { dur: 0.32, peak: 0.3, filter: 'bandpass', freq: 900, to: 2400, q: 1.1, attack: 0.05 });
  },
  // "ha-ha-ha", falling
  laugh(a, dest, at, { pitch = 130 }) {
    for (let i = 0; i < 4; i++) {
      voiced(a, dest, at + i * 0.13, { pitch: pitch * (1.35 - i * 0.08), contour: [1, 0.92], dur: 0.09, vowel: [800, 1300], peak: 0.35, attack: 0.006, breath: 0.35 });
    }
  },
  // a few of the class laughing at once
  laughClass(a, dest, at) {
    [210, 128, 245, 116].forEach((pitch, i) => CUES.laugh(a, dest, at + i * 0.18, { pitch }));
  },
  // ...and all of them, for a good while
  laughBig(a, dest, at, { dur = 4 }) {
    const voices = [225, 128, 104, 138, 116, 200, 245, 262];
    for (let i = 0; i * 0.21 < dur - 0.5; i++) CUES.laugh(a, dest, at + i * 0.21, { pitch: voices[(i * 3) % voices.length] });
  },
  // the last seconds before the bell
  tick(a, dest, at) {
    tone(a, dest, at, { type: 'square', freq: 1250, dur: 0.05, peak: 0.08 });
  },
  // the pistol (gun.js): a crack, the thump under it, and the room ringing afterwards
  gunshot(a, dest, at) {
    noise(a, dest, at, { dur: 0.12, peak: 0.95, filter: 'highpass', freq: 1500, q: 0.5, attack: 0.001 });
    tone(a, dest, at, { type: 'square', freq: 900, to: 70, dur: 0.14, peak: 0.3, attack: 0.001 });
    tone(a, dest, at, { type: 'sine', freq: 110, to: 38, dur: 0.4, peak: 0.7, attack: 0.002 });
    noise(a, dest, at + 0.04, { dur: 0.9, peak: 0.3, filter: 'lowpass', freq: 900, to: 150, attack: 0.01, hold: 0.1 });
  },
  // ...and with nothing left in it: the hammer falling on nothing
  gunClick(a, dest, at) {
    noise(a, dest, at, { dur: 0.025, peak: 0.4, filter: 'highpass', freq: 3200, q: 0.8, attack: 0.001 });
    tone(a, dest, at + 0.01, { type: 'triangle', freq: 1400, to: 900, dur: 0.04, peak: 0.15, attack: 0.001 });
  },
  // the teacher yelling at somebody (yell.js): a scream, about three seconds of it, that wavers and gives out
  yell(a, dest, at) {
    const dur = 2.9;
    for (const [pitch, vowel, peak] of /** @type {[number, [number, number], number][]} */ ([[230, [820, 1250], 0.6], [233, [700, 1600], 0.3]])) {
      voiced(a, dest, at, { pitch, contour: [1.1, 1.5, 1.55, 1.5, 1.56, 1.48, 1.5, 1.3, 0.9], dur, vowel, peak, attack: 0.03, breath: 0.25 });
    }
    noise(a, dest, at, { dur, peak: 0.14, freq: 2100, q: 0.7, attack: 0.05, hold: dur * 0.7 });
  },
  // ...and the wind of it: a gust that arrives all at once, keeps up as long as the yell does, and blows itself out
  whoosh(a, dest, at, { loud = 0.5 }) {
    noise(a, dest, at, { dur: 2.9, peak: 0.2 + loud * 0.5, filter: 'bandpass', freq: 420, to: 1300, q: 0.8, attack: 0.1, hold: 1.9 });
    noise(a, dest, at, { dur: 3.0, peak: 0.1 + loud * 0.25, filter: 'lowpass', freq: 240, to: 110, attack: 0.15, hold: 2.0 });
  },
  // something thrown, leaving the teacher's hand (events.js says which of the four it is for what
  // is thrown). They are recordings: a short rush of air is what is heard if one can't be had
  throw1(a, dest, at) { noise(a, dest, at, { dur: 0.4, peak: 0.25, filter: 'bandpass', freq: 500, to: 1500, q: 0.8, attack: 0.04, hold: 0.12 }); },
  throw2(a, dest, at) { CUES.throw1(a, dest, at, {}); },
  throw3(a, dest, at) { CUES.throw1(a, dest, at, {}); },
  throw4(a, dest, at) { CUES.throw1(a, dest, at, {}); },
  // chalk on the board (hangman.js): one stroke, dry and scratchy, with the tap of the stick landing
  chalk(a, dest, at) {
    noise(a, dest, at, { dur: 0.03, peak: 0.3, filter: 'highpass', freq: 3000, q: 0.6 });
    noise(a, dest, at + 0.02, { dur: 0.32, peak: 0.16, freq: 4200, to: 3100, q: 2.2, attack: 0.04, hold: 0.18 });
  },
  // ...and a whole drawing of it: a couple of seconds of strokes, one after another
  chalkDraw(a, dest, at) {
    for (let i = 0; i < 7; i++) CUES.chalk(a, dest, at + i * 0.29, {});
  },
  // the class getting it right: everybody at once, going up
  cheer(a, dest, at) {
    [225, 128, 245, 138, 200, 262].forEach((pitch, i) => {
      voiced(a, dest, at + i * 0.07, { pitch, contour: [1, 1.5, 1.7, 1.4], dur: 1.3, vowel: [760, 1250], peak: 0.3, attack: 0.08, breath: 0.3 });
    });
    noise(a, dest, at, { dur: 1.6, peak: 0.12, freq: 2200, q: 0.6, attack: 0.2, hold: 0.8 });
  },
  // ...and the class at every wrong guess: a falling, disappointed "aww"
  aww(a, dest, at) {
    [210, 128, 245, 116].forEach((pitch, i) => {
      voiced(a, dest, at + i * 0.05, { pitch, contour: [1.2, 1.1, 0.8], dur: 1.2, vowel: [600, 950], peak: 0.3, attack: 0.1, breath: 0.2 });
    });
  },
  // a sash window pushed up (crowd.js): the catch, and wood sliding in wood
  windowOpen(a, dest, at) {
    noise(a, dest, at, { dur: 0.04, peak: 0.3, filter: 'highpass', freq: 2600, q: 0.6 });
    noise(a, dest, at + 0.08, { dur: 0.5, peak: 0.2, freq: 500, to: 1100, q: 1.4, attack: 0.1, hold: 0.25 });
    tone(a, dest, at + 0.58, { freq: 150, to: 80, dur: 0.12, peak: 0.4 });
  },
  // ...and pulled down again, onto the sill
  windowShut(a, dest, at) {
    noise(a, dest, at, { dur: 0.5, peak: 0.2, freq: 1100, to: 450, q: 1.4, attack: 0.1, hold: 0.25 });
    tone(a, dest, at + 0.5, { freq: 130, to: 60, dur: 0.16, peak: 0.55 });
    noise(a, dest, at + 0.5, { dur: 0.05, peak: 0.3, filter: 'lowpass', freq: 900 });
  },
  // the breakdown at the end of a period (breakdown.js): a rubber stamp coming down on each number
  statLand(a, dest, at, { rate = 1 }) {
    tone(a, dest, at, { freq: 170 * rate, to: 70 * rate, dur: 0.16, peak: 0.6, attack: 0.003 });
    noise(a, dest, at, { dur: 0.06, peak: 0.35, filter: 'lowpass', freq: 1400 * rate, attack: 0.002 });
  },
  // ...a roll on the snare while everybody waits for the last of them, louder as it goes
  drumroll(a, dest, at) {
    const dur = 3.4, strokes = Math.floor(dur * 26);
    for (let i = 0; i < strokes; i++) {
      const k = i / strokes;
      noise(a, dest, at + (i / 26), { dur: 0.05, peak: 0.1 + 0.3 * k, freq: 1900, q: 0.8, attack: 0.002 });
    }
    tone(a, dest, at, { type: 'triangle', freq: 180, dur, peak: 0.05, attack: dur * 0.8, hold: dur * 0.15 });
  },
  // ...the cymbal it ends on
  reveal(a, dest, at) {
    noise(a, dest, at, { dur: 1.8, peak: 0.5, filter: 'highpass', freq: 3800, q: 0.4, attack: 0.004, hold: 0.05 });
    noise(a, dest, at, { dur: 0.5, peak: 0.3, freq: 900, q: 0.8, attack: 0.003 });
    tone(a, dest, at, { freq: 160, to: 60, dur: 0.3, peak: 0.5, attack: 0.004 });
  },
  // ...and what a trombone thinks of the answer: four notes, each lower, the last one sliding off
  sadTrombone(a, dest, at) {
    [[0, 233, 0.5], [0.95, 220, 0.5], [1.9, 208, 0.5], [2.85, 196, 1.4]].forEach(([when, pitch, dur], i) => {
      voiced(a, dest, at + when, { pitch, contour: i === 3 ? [1, 0.97, 0.9, 0.78] : [1, 0.96], dur, vowel: [520, 900], peak: 0.4, attack: 0.04, breath: 0.03 });
    });
  },
};

// Plays a cue. Before the first gesture, or when muted, this does nothing audible, but the cue
// is still recorded.
/**
 * Plays a cue: `from` is where in the room it is made and `who` made it (see ears.js), or `pan`
 * places it from -1 (left) to 1 (right); `long` is the end-of-period bell; `pitch` is the voice
 * of the student who makes a vocal sound; `delay` starts it that many seconds later; `loud`
 * (0 to 1) is how near a sound that is coming closer has got. For a recording, `rate` plays it
 * faster or slower (1 as recorded), `dur` cuts it off, faded, after that many seconds, `loop`
 * plays it round and round for `dur` seconds, and `fadeIn` / `fadeOut` are how long it takes to
 * come up and to die away.
 * Returns a function that cuts the sound short (a drum roll nobody is waiting for any more):
 * at once, or faded out over the seconds it is given.
 * @param {string} name
 * @param {Where & CueOptions} [options]
 * @returns {(fade?: number) => void}
 */
export function play(name, { pan = 0, from = null, who = null, ...opts } = {}) {
  playedCues.push(name);
  if (playedCues.length > 50) playedCues.shift();
  cueLevels.set(name, opts.level ?? 1);
  if (opts.duck !== undefined) cueDucks.set(name, opts.duck);
  // (while the game is paused only the interface makes a sound, and it has a graph of its own)
  const a = held ? (opts.ui ? interfaceEngine() : null) : engine;
  if (held && !opts.ui) refused++;
  if (!a || (a === engine && !sounding(a)) || prefs.muted || !CUES[name]) return () => {};
  const cut = a.ctx.createGain();
  if (opts.level !== undefined) cut.gain.value = opts.level;
  const mine = period;
  const sound = () => {
    // (not if the period it was for has gone meanwhile; one a pause has caught waits the pause out)
    if (period !== mine || prefs.muted || (a === engine && !held && !sounding(a))) return;
    const at = a.ctx.currentTime + 0.01 + (opts.delay || 0);
    if (playRecorded(a, name, { pan, from, who }, at, opts, cut)) return;
    cut.connect(output(a, { pan, from, who }, at + 8));
    CUES[name](a, cut, at, opts);
  };
  // a recording that is still being decoded (the first sound after the first click: the bell that
  // starts the period) is worth a moment's wait; after that it is the synthesized one or nothing
  const pending = (recorded.get(name) || []).filter((take) => !take.buffer && take.ready).map((take) => take.ready);
  if (pending.length && pending.length === (recorded.get(name) || []).length) {
    Promise.race([Promise.all(pending), new Promise((done) => setTimeout(done, RECORDING_WAIT))]).then(sound);
  } else sound();
  return (fade = 0) => cut.gain.setTargetAtTime(0, a.ctx.currentTime, Math.max(0.03, fade / 3));
}

/* ---------------- a bed of sound ---------------- */

// Something that goes on for as long as it is wanted without being heard to loop: the class
// laughing. A few voices at once, each a chain of pieces cut from the body of one recording and
// cross-faded into each other, every piece from a different place in it, a little faster or
// slower than the last (bed.js has the plan and the numbers). The voices together are as loud
// as one copy of the recording, however many there are.

/** A bed that is sounding: how loud to make it, and how to end it. @typedef {{set: (level: number) => void, stop: (fade?: number) => void}} Bed */
/** @type {Set<() => void>} how to end, at once, each bed that is sounding */
const beds = new Set();
/** @type {{name: string, lanes: number, level: number, pieces: number, over: boolean}[]} the beds started lately, newest last (for tests and diagnostics) */
const bedLog = [];
const BED_AHEAD = 1.5; // seconds of pieces kept scheduled ahead of the clock
const BED_SETTLE = 0.2; // seconds for a bed to follow a change of level

/**
 * Starts a bed made from the recording of a cue: one voice at each of `places` (points on the
 * floor plan: the voices are spread across them), `level` loud (1: as loud as the recording).
 * Returns the means to change its level as the scene goes (`set`), and to end it (`stop`, faded
 * out over the seconds given). It pauses with every other sound, and ends with its period.
 * @param {string} name
 * @param {Place[]} places
 * @param {number} [level]
 * @returns {Bed}
 */
export function startBed(name, places, level = 1) {
  playedCues.push(name + 'Bed');
  if (playedCues.length > 50) playedCues.shift();
  const state = { name, lanes: places.length, level, pieces: 0, over: false };
  bedLog.push(state);
  if (bedLog.length > 8) bedLog.shift();
  const a = engine;
  if (held) refused++;
  if (!a || !sounding(a) || !places.length) {
    return { set(l) { state.level = l; }, stop() { state.over = true; } };
  }
  const buffer = (recorded.get(name) || []).map((take) => take.buffer).find(Boolean);
  if (!buffer) {
    // (no recording to cut it from: the cue itself, going round, as it always did)
    const cut = play(name, { from: places[0], loop: true, dur: 150, fadeIn: 0.5, fadeOut: 2 });
    return { set(l) { state.level = l; }, stop(fade) { state.over = true; cut(fade); } };
  }
  const plan = bedPlan(buffer.duration, places.length);
  const t0 = a.ctx.currentTime + 0.03;
  const mine = period;
  // (voices on different stretches add as power: this much each, and together they are one)
  const share = 1 / Math.sqrt(plan.lanes);
  const lanes = places.map((place, lane) => {
    const gain = a.ctx.createGain();
    gain.gain.value = level * share;
    gain.connect(output(a, { from: place }, t0 + 3600));
    return { lane, gain, index: 0, start: pieceStart(plan, lane, 0, Math.random) };
  });
  /** @type {number[]} where in the recording the last few pieces were read from */
  const lately = [];
  /** @type {Set<AudioBufferSourceNode>} */
  const sources = new Set();
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;
  const end = () => {
    state.over = true;
    if (timer !== null) clearInterval(timer);
    timer = null;
    beds.delete(end);
  };
  // Keeps the pieces scheduled a little way ahead of the audio clock. (That clock stands still
  // while the game is paused, so nothing is added then.)
  const fill = () => {
    if (state.over || period !== mine) {
      end();
      return;
    }
    const now = a.ctx.currentTime;
    for (;;) {
      const due = lanes.reduce((x, y) => (y.start < x.start ? y : x));
      if (t0 + due.start >= now + BED_AHEAD) break;
      const next = pieceStart(plan, due.lane, due.index + 1, Math.random);
      const piece = bedPiece(plan, due.lane, due.start, next, Math.random, lately.slice(-3));
      lately.push(piece.offset);
      if (lately.length > 6) lately.shift();
      // (the bed's first piece is the laugh breaking out: it is there almost at once)
      const comesIn = due.lane === 0 && due.index === 0 ? Math.min(0.3, piece.fade) : piece.fade;
      const at = Math.max(now + 0.01, t0 + piece.start);
      const source = a.ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = piece.rate;
      const shape = a.ctx.createGain();
      shape.gain.value = 0;
      shape.gain.setValueCurveAtTime(fadeCurve(true, piece.level), at, comesIn);
      shape.gain.setValueCurveAtTime(fadeCurve(false, piece.level), at + piece.hold, piece.fade);
      source.connect(shape).connect(due.gain);
      source.start(at, piece.offset);
      source.stop(at + piece.hold + piece.fade + 0.05);
      sources.add(source);
      source.onended = () => sources.delete(source);
      due.index++;
      due.start = next;
      state.pieces++;
    }
  };
  timer = setInterval(fill, 250);
  beds.add(end);
  fill();
  return {
    set(l) {
      if (state.over || Math.abs(l - state.level) < 0.005) return;
      state.level = l;
      for (const lane of lanes) lane.gain.gain.setTargetAtTime(l * share, a.ctx.currentTime, BED_SETTLE);
    },
    stop(fade = 0) {
      if (state.over) return;
      end();
      const now = a.ctx.currentTime;
      for (const lane of lanes) {
        lane.gain.gain.cancelScheduledValues(now);
        lane.gain.gain.setTargetAtTime(0, now, Math.max(0.03, fade / 3));
      }
      for (const source of sources) {
        try { source.stop(now + fade + 0.15); } catch { /* it had already finished */ }
      }
    },
  };
}

/** The beds started lately, newest last (for tests and diagnostics). */
export function bedsNow() {
  return bedLog.map((b) => ({ ...b }));
}

/* ---------------- sounds that go on ---------------- */

// A loop is a sound that goes round and round until it is stopped: the crowd outside (crowd.js).
// Whoever wants one says, as often as they like, how it should be heard now; it starts once
// sound has (and its recording is ready), follows what is asked of it, and is silent when muted.

/**
 * How a loop is heard: how loud (0 is silent), from which side (-1 left to 1 right), and how
 * muffled (everything above `cutoff` Hz is taken off it: a sound heard through a wall). With
 * `at`, a recording is started that many seconds into itself (a piece of music that has to be
 * at a certain bar at a certain moment), and not just anywhere in it.
 * @typedef {{gain: number, pan: number, cutoff: number, at?: number}} LoopMix
 */
/** @typedef {{stop: (at: number) => void, level: GainNode, side: StereoPannerNode | null, muffle: BiquadFilterNode}} LoopNodes */
/** @type {Map<string, LoopMix & {nodes: LoopNodes | null, since?: number}>} (`since`: the audio clock's time at which the loop was at `at`) */
const loops = new Map();
const SEEK_SLACK = 0.08; // seconds a loop may be out of place before it is worth moving
/** @type {Map<AudioBuffer, AudioBuffer>} recordings, made to join up with themselves */
const joined = new Map();
const LOOP_SETTLE = 0.12; // seconds for a loop to follow a change
const LOOP_TRIM = 0.06; // seconds dropped from each end of a recording (an encoder's padding)
const LOOP_FADE = 1.2; // seconds of its end that are faded into its beginning

/**
 * A recording that can go round without a seam: its last moments fade into what came just
 * before its first, so the end runs into the start as if it had never stopped.
 * @param {Engine} a
 * @param {AudioBuffer} buffer
 */
function seamless(a, buffer) {
  const made = joined.get(buffer);
  if (made) return made;
  const skip = Math.floor(LOOP_TRIM * buffer.sampleRate);
  const fade = Math.min(Math.floor(LOOP_FADE * buffer.sampleRate), Math.floor((buffer.length - 2 * skip) / 4));
  const length = buffer.length - 2 * skip - fade;
  if (fade < 1) return buffer;
  const out = a.ctx.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const from = buffer.getChannelData(c), to = out.getChannelData(c);
    to.set(from.subarray(skip + fade, skip + fade + length));
    for (let j = 0; j < fade; j++) {
      const k = (j / fade) * Math.PI / 2, i = length - fade + j;
      to[i] = to[i] * Math.cos(k) + from[skip + j] * Math.sin(k);
    }
  }
  joined.set(buffer, out);
  return out;
}

/** The loops that are synthesized until a recording is listed for them: each returns how to stop it. @type {Record<string, (a: Engine, dest: AudioNode) => (at: number) => void>} */
const LOOPS = {
  // a horse's hooves on a hard floor, at a trot. There is a recording (assets/sfx/hoof.mp3, which
  // goes round as it is); this is what is heard without it: a knock, three or four times a second
  hoof(a, dest) {
    const src = a.ctx.createBufferSource();
    src.buffer = a.noise;
    src.loop = true;
    const knock = a.ctx.createBiquadFilter();
    knock.type = 'bandpass';
    knock.frequency.value = 900;
    knock.Q.value = 3;
    const gate = a.ctx.createGain();
    gate.gain.value = 0;
    // (a square wave, sharpened, opens it for a moment at each hoof-fall)
    const beat = a.ctx.createOscillator();
    beat.type = 'square';
    beat.frequency.value = 3.4;
    const edge = a.ctx.createBiquadFilter();
    edge.type = 'highpass';
    edge.frequency.value = 12;
    const depth = a.ctx.createGain();
    depth.gain.value = 0.35;
    beat.connect(edge).connect(depth).connect(gate.gain);
    src.connect(knock).connect(gate).connect(dest);
    src.start();
    beat.start();
    return (at) => {
      src.stop(at);
      beat.stop(at);
    };
  },
  // a crowd, a long way off: two bands of noise, swelling on the beat of a chant
  crowd(a, dest) {
    const beat = a.ctx.createOscillator();
    beat.frequency.value = 1.55;
    const swell = a.ctx.createGain();
    swell.gain.value = 0.6;
    const depth = a.ctx.createGain();
    depth.gain.value = 0.35;
    beat.connect(depth).connect(swell.gain);
    swell.connect(dest);
    const sources = [[420, 0.9, 1], [1150, 1.4, 0.45]].map(([freq, q, level]) => {
      const src = a.ctx.createBufferSource();
      src.buffer = a.noise;
      src.loop = true;
      const band = a.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = freq;
      band.Q.value = q;
      const g = a.ctx.createGain();
      g.gain.value = level;
      src.connect(band).connect(g).connect(swell);
      src.start(0, Math.random() * 0.5);
      return src;
    });
    beat.start();
    return (at) => { for (const node of [beat, ...sources]) node.stop(at); };
  },
  // PLACEHOLDER (synthesized: no recording is listed, and this is not the music anybody chose).
  // What is playing in the motivational speaker's car: a slow minor figure over a held bass, the
  // same four bars round and round. A recording listed as "guruTheme" in
  // assets/sfx/manifest.json takes its place.
  guruTheme(a, dest) {
    const rate = a.ctx.sampleRate, beat = 60 / 96, bars = 4;
    const buffer = a.ctx.createBuffer(1, Math.round(rate * beat * 4 * bars), rate);
    const out = buffer.getChannelData(0);
    const hz = (/** @type {number} */ midi) => 440 * 2 ** ((midi - 69) / 12);
    /** @param {number} at @param {number} dur @param {number} freq @param {number} peak @param {number} decay */
    const note = (at, dur, freq, peak, decay) => {
      const from = Math.round(at * rate), n = Math.min(out.length - from, Math.round(dur * rate));
      for (let i = 0; i < n; i++) {
        const t = i / rate, env = Math.min(1, t / 0.01) * Math.exp(-t * decay) * Math.min(1, (dur - t) / 0.04);
        const p = 2 * Math.PI * freq * t;
        out[from + i] += peak * env * (Math.sin(p) + Math.sin(2 * p) / 3 + Math.sin(3 * p) / 5);
      }
    };
    // A minor, F, C, G: the bass held through each bar, and broken chords over it in quavers
    const figure = [[45, [57, 60, 64]], [41, [57, 60, 65]], [48, [55, 60, 64]], [43, [55, 59, 62]]];
    figure.forEach(([bass, chord], b) => {
      const at = b * beat * 4;
      note(at, beat * 3.9, hz(/** @type {number} */ (bass)), 0.26, 0.5);
      for (let q = 0; q < 8; q++) note(at + q * beat / 2, beat * 0.48, hz(/** @type {number[]} */ (chord)[[0, 1, 2, 1][q % 4]] + (q >= 4 ? 12 : 0)), 0.1, 5);
    });
    const src = a.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(dest);
    src.start();
    return (at) => src.stop(at);
  },
  // PLACEHOLDER (synthesized: no recording yet, and this is not a tune anybody chose). A mariachi
  // band: eight bars of a waltz, with a bass on the one, a strum on the two and the three, and a
  // trumpet over it in thirds. A recording listed as "mariachi" in assets/sfx/manifest.json
  // takes its place.
  mariachi(a, dest) {
    const rate = a.ctx.sampleRate, beat = 60 / 178, bar = beat * 3, bars = 8;
    const buffer = a.ctx.createBuffer(1, Math.round(rate * bar * bars), rate);
    const out = buffer.getChannelData(0);
    const hz = (/** @type {number} */ midi) => 440 * 2 ** ((midi - 69) / 12);
    /** @param {number} at @param {number} dur @param {number} freq @param {number} peak @param {number} decay @param {number} bright */
    const note = (at, dur, freq, peak, decay, bright) => {
      const from = Math.round(at * rate), n = Math.min(out.length - from, Math.round(dur * rate));
      for (let i = 0; i < n; i++) {
        const t = i / rate, env = Math.min(1, t / 0.012) * Math.exp(-t * decay) * Math.min(1, (dur - t) / 0.03);
        const p = 2 * Math.PI * freq * t;
        out[from + i] += peak * env * (Math.sin(p) + bright * Math.sin(2 * p) / 2 + bright * Math.sin(3 * p) / 3);
      }
    };
    // C for two bars, G7 for four, C for two
    const chords = [[48, [60, 64, 67]], [43, [60, 64, 67]], [43, [59, 62, 65]], [50, [59, 62, 65]], [43, [59, 62, 65]], [50, [59, 62, 65]], [48, [60, 64, 67]], [43, [60, 64, 67]]];
    /** @type {[number, number][][]} the tune, bar by bar: [note, beats] */
    const tune = [[[76, 2], [79, 1]], [[84, 3]], [[83, 1], [81, 1], [79, 1]], [[77, 3]], [[74, 2], [77, 1]], [[83, 3]], [[81, 1], [79, 1], [76, 1]], [[72, 3]]];
    chords.forEach(([bass, chord], b) => {
      const at = b * bar;
      note(at, beat * 0.9, hz(/** @type {number} */ (bass)), 0.3, 4, 0.5);
      for (const k of [1, 2]) for (const n of /** @type {number[]} */ (chord)) note(at + k * beat, beat * 0.45, hz(n), 0.07, 9, 0.9);
      let when = at;
      for (const [n, beats] of tune[b]) {
        note(when, beats * beat * 0.94, hz(n), 0.13, 0.9, 1);
        note(when, beats * beat * 0.94, hz(n - (n % 12 === 0 || n % 12 === 5 || n % 12 === 7 ? 3 : 4)), 0.08, 0.9, 1);
        when += beats * beat;
      }
    });
    const src = a.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(dest);
    src.start();
    return (at) => src.stop(at);
  },
  // somebody crying to themselves: a thin voice that catches, two or three sobs to a breath
  cry(a, dest) {
    const voice = a.ctx.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.value = 310 + Math.random() * 60;
    // the pitch sags through each sob
    const sag = a.ctx.createOscillator();
    sag.type = 'sawtooth';
    sag.frequency.value = 2.6;
    const sagDepth = a.ctx.createGain();
    sagDepth.gain.value = -28;
    sag.connect(sagDepth).connect(voice.frequency);
    const vowel = a.ctx.createBiquadFilter();
    vowel.type = 'bandpass';
    vowel.frequency.value = 760;
    vowel.Q.value = 3;
    // each sob swells and is cut off; every few of them there is a breath with nothing in it
    const sob = a.ctx.createGain();
    sob.gain.value = 0;
    const pulse = a.ctx.createOscillator();
    pulse.frequency.value = 2.6;
    const pulseDepth = a.ctx.createGain();
    pulseDepth.gain.value = 0.5;
    pulse.connect(pulseDepth).connect(sob.gain);
    const breath = a.ctx.createGain();
    breath.gain.value = 0.55;
    const breathe = a.ctx.createOscillator();
    breathe.frequency.value = 0.37;
    const breatheDepth = a.ctx.createGain();
    breatheDepth.gain.value = 0.45;
    breathe.connect(breatheDepth).connect(breath.gain);
    voice.connect(vowel).connect(sob).connect(breath).connect(dest);
    const nodes = [voice, sag, pulse, breathe];
    for (const node of nodes) node.start();
    return (at) => { for (const node of nodes) node.stop(at); };
  },
};

/**
 * Sets a loop going, if it can be yet. A loop with a recording listed waits for it to be read.
 * @param {Engine} a
 * @param {string} name
 * @param {LoopMix & {since?: number}} mix
 * @returns {LoopNodes | null}
 */
function startLoop(a, name, mix) {
  // (several of the same sound can go round at once, each with its own mix: 'cry#steve')
  const sound = name.split('#')[0];
  const takes = recorded.get(sound);
  const buffer = takes ? takes.map((take) => take.buffer).find(Boolean) : null;
  if (takes ? !buffer : !listed || !LOOPS[sound]) return null;
  const muffle = a.ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = mix.cutoff;
  const level = a.ctx.createGain();
  level.gain.value = 0;
  const side = a.ctx.createStereoPanner ? a.ctx.createStereoPanner() : null;
  if (side) {
    side.pan.value = mix.pan;
    muffle.connect(level).connect(side).connect(a.bus);
  } else muffle.connect(level).connect(a.bus);
  if (!buffer) return { stop: LOOPS[sound](a, muffle), level, side, muffle };
  const src = a.ctx.createBufferSource();
  // (a piece that is started at a place of its own is played as it was recorded: it is long, and
  // is not there to go round)
  src.buffer = mix.at === undefined ? seamless(a, buffer) : buffer;
  src.loop = true;
  src.connect(muffle);
  // anywhere in it, or where it was asked to be (and has got to since it was asked)
  const length = src.buffer.duration;
  const from = mix.at === undefined ? Math.random() * length : loopPlace(a, mix);
  src.start(0, ((from % length) + length) % length);
  return { stop: (at) => src.stop(at), level, side, muffle };
}

/**
 * How far into its recording a loop that was given a place to start from has got.
 * @param {Engine} a
 * @param {{at?: number, since?: number}} loop
 */
function loopPlace(a, loop) {
  return (loop.at || 0) + (loop.since === undefined ? 0 : a.ctx.currentTime - loop.since);
}

/**
 * Says how a loop should be heard from now on, and starts it if it isn't going. Call it as
 * often as the mix changes (every frame will do).
 * @param {string} name a recording listed in assets/sfx/manifest.json, or one of the synthesized LOOPS; with '#' and anything after it, another copy of that sound with a mix of its own
 * @param {LoopMix} mix
 */
export function setLoop(name, mix) {
  const known = loops.get(name);
  const loop = known || { gain: 0, pan: 0, cutoff: 20000, nodes: null };
  // (where it starts from is said once, when it is first asked for: after that it plays on)
  const { at, ...rest } = mix;
  loops.set(name, Object.assign(loop, rest));
  const a = engine;
  if (!known && at !== undefined) {
    loop.at = at;
    if (a) loop.since = a.ctx.currentTime;
  }
  if (!a || !sounding(a)) return;
  if (loop.at !== undefined && loop.since === undefined) loop.since = a.ctx.currentTime;
  if (!loop.nodes && loop.gain > 0) loop.nodes = startLoop(a, name, loop);
  if (!loop.nodes) return;
  const now = a.ctx.currentTime;
  loop.nodes.level.gain.setTargetAtTime(loop.gain, now, LOOP_SETTLE);
  loop.nodes.muffle.frequency.setTargetAtTime(loop.cutoff, now, LOOP_SETTLE);
  if (loop.nodes.side) loop.nodes.side.pan.setTargetAtTime(Math.max(-1, Math.min(1, loop.pan)), now, LOOP_SETTLE);
}

/** Stops a loop: it dies away over a moment. @param {string} name */
export function stopLoop(name) {
  const loop = loops.get(name);
  if (!loop) return;
  loops.delete(name);
  if (!loop.nodes || !engine) return;
  const now = engine.ctx.currentTime;
  loop.nodes.level.gain.setTargetAtTime(0, now, LOOP_SETTLE);
  loop.nodes.stop(now + LOOP_SETTLE * 6);
}

/**
 * Moves a loop that is a recording to a point in it, now: a piece of music that must be at a
 * certain bar at this moment. It is left alone if it is there already, near enough.
 * @param {string} name
 * @param {number} seconds into the recording
 */
export function seekLoop(name, seconds) {
  const loop = loops.get(name);
  if (!loop) return;
  const a = engine;
  const out = a && loop.since !== undefined ? Math.abs(loopPlace(a, loop) - seconds) : Infinity;
  loop.at = seconds;
  loop.since = a ? a.ctx.currentTime : undefined;
  // (a synthesized loop has no place in it to move to)
  if (!a || !loop.nodes || out < SEEK_SLACK || !(recorded.get(name.split('#')[0]) || []).some((take) => take.buffer)) return;
  const now = a.ctx.currentTime;
  loop.nodes.level.gain.setTargetAtTime(0, now, 0.01);
  loop.nodes.stop(now + 0.06);
  loop.nodes = sounding(a) && loop.gain > 0 ? startLoop(a, name, loop) : null;
  if (loop.nodes) loop.nodes.level.gain.setTargetAtTime(loop.gain, now, 0.02);
}

/** What a loop is doing (for tests and diagnostics): null when nobody has asked for it. @param {string} name */
export function loopNow(name) {
  const loop = loops.get(name);
  return loop ? { gain: loop.gain, pan: loop.pan, cutoff: loop.cutoff, sounding: !!loop.nodes, at: loop.at ?? null } : null;
}

/* ---------------- recorded lines ---------------- */

/**
 * Decodes a recording. Resolves to its length in seconds, and keeps the decoded sound for
 * playBuffer(); rejects when the browser can't read the file or sound hasn't started yet.
 * @param {ArrayBuffer} data
 * @returns {Promise<AudioBuffer>}
 */
export function decodeAudio(data) {
  if (!engine) return Promise.reject(new Error('Sound has not started'));
  return engine.ctx.decodeAudioData(data);
}

/**
 * Plays a decoded recording through the master volume, from a place in the room (`from`, made
 * by `who`) or placed from -1 (left) to 1 (right). Nothing plays when muted or before the first
 * gesture, and while the game is paused only what the interface asks for (`ui`) does. Returns
 * the playing source, or null.
 * @param {AudioBuffer} buffer
 * @param {Where & {gain?: number, onEnd?: () => void, ui?: boolean}} [options]
 * @returns {AudioBufferSourceNode | null}
 */
export function playBuffer(buffer, { pan = 0, from = null, who = null, gain = 1, onEnd, ui = false } = {}) {
  const a = held ? (ui ? interfaceEngine() : null) : engine;
  if (held && !ui) refused++;
  if (!a || (a === engine && !sounding(a)) || prefs.muted) return null;
  const src = a.ctx.createBufferSource();
  src.buffer = buffer;
  const level = a.ctx.createGain();
  level.gain.value = gain;
  src.connect(level).connect(output(a, { pan, from, who }, a.ctx.currentTime + buffer.duration));
  if (onEnd) src.onended = onEnd;
  src.start();
  return src;
}

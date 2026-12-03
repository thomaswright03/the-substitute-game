// The students' voices (and, at the end, the voices of the men at the protest outside).
// A line a student says is played from a recording when it has one
// (clips.js: uploaded in the Voice studio, or shipped in assets/voices). Until it does, the
// browser's own speech voice reads it as a placeholder, and each student sounds different
// (their own voice where the device has several, and always their own pitch and speed). The mute
// switch silences all of it, and the "Student voices" setting turns off just the speaking.
// A pause stops a line where it is, and it carries on from there afterwards (holdVoices).
import { STUDENTS } from './data.js';
import { audioPrefs, audioStarted, decodeAudio, heard, onAudioPrefsChange, playBuffer } from './audio.js';
import { GUNMAN_VOICE, PROTESTER_VOICES, clipData, findClip, onClipsChange } from './clips.js';
import { currentLanguage } from './strings.js';
import { splice } from './splice.js';

/**
 * How a student sounds: the speech voice's pitch (0 to 2, 1 normal) and speed (1 normal), and
 * the pitch in Hz of their grunts and sighs (see the vocal cues in audio.js).
 * @typedef {{pitch: number, rate: number, hz: number}} VoiceProfile
 */
/** @type {Record<string, VoiceProfile>} */
const VOICES = {
  dixieNormous: { pitch: 1.25, rate: 1.05, hz: 225 },
  benDover: { pitch: 0.95, rate: 1.12, hz: 128 },
  moeLester: { pitch: 0.7, rate: 0.98, hz: 104 },
  steve: { pitch: 1.05, rate: 0.9, hz: 138 },
  hughJass: { pitch: 0.82, rate: 1.18, hz: 116 },
  mikeHunt: { pitch: 0.78, rate: 0.82, hz: 110 },
  gabeIches: { pitch: 1.0, rate: 1.1, hz: 146 },
  mikeOxlong: { pitch: 1.6, rate: 1.2, hz: 262 },
  // (not a student, but he has something to say)
  principal: { pitch: 0.55, rate: 0.8, hz: 92 },
};

const LOCALES = /** @type {Record<string, string>} */ ({ en: 'en-US', es: 'es-ES', fr: 'fr-FR' });
// names the common system and browser voices go by, to give girls and boys a fitting voice
const FEMALE = /female|woman|samantha|victoria|karen|moira|tessa|fiona|zira|susan|hazel|allison|ava|serena|kate|paulina|monica|m[oó]nica|amelie|am[eé]lie|audrey|marie|helena|laura|elvira|denise|jenny|aria|sonia|libby|google (us|uk) english female|espa[nñ]ol.*female/i;
const MALE = /\bmale\b|\bman\b|daniel|david|alex|fred|george|james|mark|thomas|jorge|diego|juan|carlos|pablo|alvaro|henri|paul|guy|ryan|google uk english male/i;

/**
 * Where a line's sound came from: a recording the player uploaded, a file in the game's
 * assets/voices folder, or the browser's speech voice.
 * @typedef {'upload' | 'file' | 'speech'} LineSource
 */
/** @type {{id: string, text: string, source: LineSource}[]} every line asked for, newest last (for tests and diagnostics) */
export const spokenLines = [];

/** @type {{text: string, until: number}[]} what the game has just said aloud, and until when the microphone might still be picking it up */
const lately = [];

/** @param {string} text */
function noteSaid(text) {
  const now = performance.now();
  // (a line takes about as long to say as it has words, and the microphone is a moment behind)
  lately.push({ text, until: now + 3000 + 420 * text.split(/\s+/).length });
  while (lately.length > 12 || (lately.length && lately[0].until < now)) lately.shift();
}

/**
 * The lines the game has said aloud in the last few seconds: what an open microphone next to a
 * loudspeaker may be about to hear back (call.js doesn't take them for the teacher's words).
 */
export function saidLately() {
  const now = performance.now();
  return lately.filter((line) => line.until >= now).map((line) => line.text);
}

/** @type {string[]} the keys of the recordings played so far, newest last (for tests and diagnostics) */
export const playedClips = [];

/**
 * The line being said: how much it matters, whether it is still sounding, and how to cut it off
 * (`speech`: the browser's speech voice is saying it, not a recording).
 * `id` is whose line it is.
 * @typedef {{id: string, priority: number, playing: () => boolean, stop: () => void, speech?: boolean}} Utterance
 */
/** @type {Utterance | null} */
let current = null;
let held = false; // the game is paused: the line being said has stopped where it was
/** @type {Utterance | null} that line, set aside until the game goes on (`current` is the interface's meanwhile) */
let parked = null;
/** @type {Map<string, Promise<AudioBuffer | null>>} decoded recordings, by recording and version */
const decoded = new Map();
/** @type {Map<string, SpeechSynthesisVoice | null> | null} each student's voice for the current language */
let cast = null;
let castLanguage = '';

function synth() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

// Gives each student a voice from those the device has for the language: girls get the voices
// that sound like women and boys the ones that sound like men, dealt out in turn so that friends
// don't share one. With fewer voices than students, pitch and speed still tell them apart.
function castVoices() {
  const s = synth();
  const lang = currentLanguage();
  if (cast && castLanguage === lang) return cast;
  cast = new Map();
  castLanguage = lang;
  const all = s ? s.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang)) : [];
  const local = all.filter((v) => v.localService);
  const voices = local.length ? local : all;
  const female = voices.filter((v) => FEMALE.test(v.name));
  const male = voices.filter((v) => MALE.test(v.name) && !FEMALE.test(v.name));
  const counts = { he: 0, she: 0 };
  for (const st of STUDENTS) {
    const pool = st.pronoun === 'she' ? female : male;
    const list = pool.length ? pool : voices;
    const i = counts[st.pronoun]++;
    cast.set(st.id, list.length ? list[i % list.length] : null);
  }
  return cast;
}

/**
 * The recording decoded and ready to play (null when it can't be read).
 * @param {import('./clips.js').Clip} clip
 */
function bufferFor(clip) {
  const id = clip.source + ':' + clip.key + '@' + clip.version;
  let ready = decoded.get(id);
  if (!ready) {
    ready = clipData(clip).then((data) => (data ? decodeAudio(data) : null)).catch(() => null);
    decoded.set(id, ready);
  }
  return ready;
}

/** Cuts off the line being said, however it is being said. */
function stopCurrent() {
  const s = synth();
  if (current) current.stop();
  current = null;
  // (a line the speech voice is holding through a pause is not this one: it stays where it is)
  if (s && (s.speaking || s.pending) && !(parked && parked.speech)) s.cancel();
}

/* ---------------- pausing ---------------- */

// A recording stops and starts with the rest of the period's sound (audio.js stops the audio
// context). The browser's speech voice has a pause of its own. While the game is paused nothing
// of the period's is said; a line the interface asks for (`ui`: the Voice studio playing one
// back) is, and the period's line waits for it.

/**
 * The game is paused (`on`): whatever is being said stops mid-word. Or it goes on again, and so
 * does the line, from where it stopped.
 * @param {boolean} on
 */
export function holdVoices(on) {
  if (held === on) return;
  held = on;
  const s = synth();
  if (on) {
    parked = current;
    current = null;
    if (s && (s.speaking || s.pending) && typeof s.pause === 'function') s.pause();
    return;
  }
  // (anything the interface was saying meanwhile stops; if it said nothing, the voice is left
  // exactly as the pause found it)
  if (current) stopCurrent();
  current = parked;
  parked = null;
  if (s && typeof s.resume === 'function') s.resume();
}

/**
 * Says a line with the browser's speech voice.
 * @param {string} id
 * @param {string} text
 * @param {number} priority
 * @param {boolean} yell
 * @param {import('./audio.js').Place | null} from where in the room they are
 */
function speakAloud(id, text, priority, yell, from) {
  const s = synth();
  if (!s) return false;
  // (the speech voice says one thing at a time: a line it was holding through a pause gives way)
  if (parked && parked.speech) parked = null;
  const prefs = audioPrefs();
  const profile = VOICES[id] || { pitch: 1, rate: 1, hz: 130 };
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = LOCALES[currentLanguage()] || currentLanguage();
  const voice = castVoices().get(id);
  if (voice) utter.voice = voice;
  // the speech voice can't be moved about the room or given more bass: how loud it starts is
  // how loud it stays, and the loud kid is deeper instead
  const reach = heard(from, id);
  utter.pitch = Math.min(2, profile.pitch * (yell ? 1.12 : 1) * (reach.loud ? 0.72 : 1));
  utter.rate = profile.rate * (yell ? 1.12 : 1);
  utter.volume = Math.max(0, Math.min(1, prefs.volume * reach.gain));
  /** @type {Utterance} */
  const line = { id, priority, speech: true, playing: () => s.speaking, stop() { /* speech is cancelled by stopCurrent */ } };
  utter.onend = utter.onerror = () => {
    if (current === line) current = null;
    if (parked === line) parked = null;
  };
  stopCurrent();
  s.cancel();
  // (a voice left paused would hold this line too)
  if (typeof s.resume === 'function') s.resume();
  current = line;
  s.speak(utter);
  return true;
}

/**
 * Plays a recording. While it is being decoded it counts as the line being said, so a newer line
 * can still replace it; if the file turns out to be unreadable the placeholder voice says it.
 * @param {string} id
 * @param {string} text
 * @param {import('./clips.js').Clip} clip
 * @param {{priority: number, yell: boolean, from: import('./audio.js').Place | null, ui: boolean, gain?: number, instead?: (() => unknown) | null, parts?: import('./clips.js').Clip[]}} how
 *   (`gain`: how much louder than it was recorded; `instead`: what says the line when the file
 *   can't be read, if not the student's placeholder voice; `parts`: the line is several
 *   recordings said as one, these, in this order)
 */
function playRecording(id, text, clip, { priority, yell, from, ui, gain = 1, instead = null, parts }) {
  let ended = false;
  /** @type {AudioBufferSourceNode | null} */
  let source = null;
  /** @type {Utterance} */
  const line = {
    id,
    priority,
    playing: () => !ended,
    stop() {
      ended = true;
      if (source) {
        source.onended = null;
        try { source.stop(); } catch { /* it had already finished */ }
      }
    },
  };
  stopCurrent();
  current = line;
  (parts ? joined(parts) : bufferFor(clip)).then((buffer) => {
    if ((current !== line && parked !== line) || ended) return;
    const forget = () => {
      if (current === line) current = null;
      if (parked === line) parked = null;
    };
    if (!buffer) {
      forget();
      if (held && !ui) return;
      if (instead) instead();
      else speakAloud(id, text, priority, yell, from);
      return;
    }
    // (a pause came while the recording was still being read: the line is dropped, not said late)
    if (held && !ui) { ended = true; forget(); return; }
    source = playBuffer(buffer, { from, who: id, ui, gain, onEnd: () => { ended = true; forget(); } });
    if (!source) { ended = true; forget(); return; }
    for (const part of parts || [clip]) playedClips.push(part.key);
    while (playedClips.length > 50) playedClips.shift();
  });
  return true;
}

/**
 * Several recordings as one, ready to play: the silence taken off where they join (splice.js).
 * Null if any of them can't be read.
 * @param {import('./clips.js').Clip[]} parts
 */
function joined(parts) {
  return Promise.all(parts.map(bufferFor)).then((buffers) => {
    const all = /** @type {AudioBuffer[]} */ (buffers.filter(Boolean));
    if (all.length !== parts.length) return null;
    // (a voice is one channel; and decoded here, they are all at the one rate)
    const rate = all[0].sampleRate;
    const samples = splice(all.map((buffer) => buffer.getChannelData(0)), rate);
    const whole = new AudioBuffer({ length: Math.max(1, samples.length), numberOfChannels: 1, sampleRate: rate });
    whole.getChannelData(0).set(samples);
    return whole;
  }).catch(() => null);
}

/**
 * Says a line that is several recordings said as one: a guess at hangman, which is what comes
 * before the letter and then the letter (`slots`, in order: clips.js). Only if the student has
 * a recording of every one of them: if not it says nothing and returns false, and the line is
 * said whole some other way.
 * @param {string} id the student
 * @param {string} text the line as it reads
 * @param {string[]} slots
 * @param {{priority?: number, from?: import('./audio.js').Place | null}} [options]
 */
export function speakJoined(id, text, slots, { priority = 1, from = null } = {}) {
  if (!text || !slots.length || !audioStarted() || held) return false;
  const prefs = audioPrefs();
  if (prefs.muted || !prefs.voices || prefs.volume <= 0) return false;
  const found = slots.map((slot) => findClip(currentLanguage(), id, slot));
  if (found.some((clip) => !clip)) return false;
  const clips = /** @type {import('./clips.js').Clip[]} */ (found);
  if (current && current.priority > priority && current.playing()) return false;
  spokenLines.push({ id, text, source: clips[0].source });
  if (spokenLines.length > 50) spokenLines.shift();
  noteSaid(text);
  return playRecording(id, text, clips[0], { priority, yell: false, from, ui: false, parts: clips });
}

/**
 * Says a student's line aloud. A line never cuts off a more important one that is still being
 * said (roll-call answers matter most); otherwise the newest line replaces the one in progress,
 * so the voices keep up with the class. With a `slot` (see clips.js) the student's recording of
 * that line plays if there is one; otherwise, or with `placeholder`, the speech voice reads it.
 * `from` is where in the room the speaker is (see ears.js); without it the line is as loud as
 * the teacher's own voice. While the game is paused nothing is said but what the interface asks
 * for (`ui`: a line played back in the Voice studio).
 * @param {string} id the student
 * @param {string} text
 * @param {{priority?: number, yell?: boolean, slot?: string | null, from?: import('./audio.js').Place | null, placeholder?: boolean, ui?: boolean}} [options]
 */
export function speak(id, text, { priority = 1, yell = false, slot = null, from = null, placeholder = false, ui = false } = {}) {
  if (!text) return false;
  const clip = slot && !placeholder && audioStarted() ? findClip(currentLanguage(), id, slot) : null;
  spokenLines.push({ id, text, source: clip ? clip.source : 'speech' });
  if (spokenLines.length > 50) spokenLines.shift();
  const prefs = audioPrefs();
  if (prefs.muted || !prefs.voices || prefs.volume <= 0) return false;
  if (held && !ui) return false;
  // (the interface's line is the one the player has just asked to hear: it waits for nothing)
  if (current && !ui && current.priority > priority && current.playing()) return false;
  noteSaid(text);
  if (clip) return playRecording(id, text, clip, { priority, yell, from, ui });
  return speakAloud(id, text, priority, yell, from);
}

/**
 * Stops whatever is being said right now. (During a pause that is only what the interface is
 * saying: the period's own line is kept, to carry on when the game does.)
 */
export function silenceVoices() {
  stopCurrent();
}

/** Whether somebody is in the middle of saying something. */
export function voiceBusy() {
  return !!current && current.playing();
}

/**
 * Whether this one is in the middle of a line of their own (a pause holding it counts: it has
 * still to be finished). Whoever paces themselves by their own voice asks this (lecture.js).
 * @param {string} id
 */
export function speaking(id) {
  const line = current || parked;
  return !!line && line.id === id && line.playing();
}

/**
 * ...and whatever a pause was keeping to be said later, too: the period it belonged to is over
 * (or a new one is starting, or the sound has been switched off).
 */
export function forgetVoices() {
  const s = synth();
  if (parked) parked.stop();
  parked = null;
  stopCurrent();
  // (a speech voice left paused would hold the next line too)
  if (s && !held && typeof s.resume === 'function') s.resume();
}

/** @param {string} id */
export function voicePitch(id) {
  return (VOICES[id] || { hz: 130 }).hz;
}

export function setupVoices() {
  const s = synth();
  // the list of voices arrives after the page loads in some browsers
  if (s) s.addEventListener?.('voiceschanged', () => { cast = null; });
  onAudioPrefsChange((prefs) => { if (prefs.muted || !prefs.voices) forgetVoices(); });
  onClipsChange(() => decoded.clear());
}

/* ---------------- the crowd outside ---------------- */

// The men at the protest: the ones who read their signs out (crowd.js) and the one with the
// pistol (gun.js). Each line of theirs is played from a recording when it has one, like a
// student's; until it does the browser's speech voice stands in, as men who sound nothing like
// each other.
/** @type {Record<string, {pitch: number, rate: number}>} */
const CROWD = {
  protester1: { pitch: 0.55, rate: 0.92 },
  protester2: { pitch: 1.0, rate: 1.14 },
  protester3: { pitch: 1.5, rate: 1.02 },
  protester4: { pitch: 0.78, rate: 1.08 },
  protester5: { pitch: 1.24, rate: 0.9 },
  [GUNMAN_VOICE]: { pitch: 0.66, rate: 0.86 },
};
const MEN = [...PROTESTER_VOICES, GUNMAN_VOICE];

/**
 * Shouts a line with the browser's speech voice, as one of the men outside.
 * @param {string} who
 * @param {string} text
 * @param {import('./audio.js').Place} from
 * @param {number} loud
 */
function shoutAloud(who, text, from, loud) {
  const s = synth();
  if (!s) return false;
  const prefs = audioPrefs();
  const lang = currentLanguage();
  const which = Math.max(0, MEN.indexOf(who));
  const profile = CROWD[who] || CROWD[MEN[0]];
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = LOCALES[lang] || lang;
  const all = s.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
  const men = all.filter((v) => MALE.test(v.name) && !FEMALE.test(v.name));
  const voices = men.length ? men : all;
  if (voices.length) utter.voice = voices[which % voices.length];
  utter.pitch = profile.pitch;
  utter.rate = profile.rate;
  utter.volume = Math.max(0, Math.min(1, prefs.volume * heard(from, null).gain * loud));
  /** @type {Utterance} */
  const line = { id: who, priority: 0, speech: true, playing: () => s.speaking, stop() { /* speech is cancelled by stopCurrent */ } };
  utter.onend = utter.onerror = () => {
    if (current === line) current = null;
    if (parked === line) parked = null;
  };
  current = line;
  s.speak(utter);
  return true;
}

/**
 * A man in the crowd shouts something through an open window. He never talks over a student:
 * if anybody in the room is speaking, he keeps it to himself (and the first student to speak
 * cuts him off). With a `slot` (see clips.js) his recording of that line plays if there is one,
 * from where he stands; otherwise the speech voice shouts it.
 * @param {string} who which of the men: one of the PROTESTER_VOICES, or the GUNMAN_VOICE
 * @param {string} text
 * @param {{slot?: string | null, from: import('./audio.js').Place, loud: number}} how where
 *   outside he is, and how much louder than talking
 */
export function heckle(who, text, { slot = null, from, loud }) {
  const clip = slot && audioStarted() ? findClip(currentLanguage(), who, slot) : null;
  spokenLines.push({ id: who, text, source: clip ? clip.source : 'speech' });
  if (spokenLines.length > 50) spokenLines.shift();
  const s = synth();
  const prefs = audioPrefs();
  if (held || prefs.muted || !prefs.voices || prefs.volume <= 0) return false;
  if ((current && current.playing()) || (s && (s.speaking || s.pending))) return false;
  if (!clip && !s) return false;
  noteSaid(text);
  if (clip) return playRecording(who, text, clip, { priority: 0, yell: false, from, ui: false, gain: loud, instead: () => shoutAloud(who, text, from, loud) });
  return shoutAloud(who, text, from, loud);
}

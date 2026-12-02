// The teacher's voice. With a microphone the class hears everything the teacher says for as long
// as a period is running: the game works out what was said from what the browser heard, a
// sentence at a time. (Holding the call key mutes the microphone for as long as it is held.)
//  - During attendance, a name read off the sheet calls that student (hearing.js works out who).
//  - Any time, a student's name gets their attention: one who is acting up stops in their
//    tracks, and one who isn't answers.
//  - Other things listen in too (a note read out, Steve called up, a certain name that
//    should never be said): see onPhrase().
// Without a microphone, each press of the call key calls the next name on the sheet, or says
// the name of the student in the crosshairs. Either way the rules decide what comes of it
// (rules.js).
import * as R from './rules.js';
import { STUDENTS } from './data.js';
import { S, frozen, name } from './session.js';
import { world } from './world.js';
import { player } from './player.js';
import { emit } from './bus.js';
import { pushLog } from './log.js';
import { maskRude } from './mask.js';
import { currentLanguage, t } from './strings.js';
import { keyLabel } from './keys.js';
import { canListen, isListening, startListening, stopListening } from './listen.js';
import { soundsLikeEcho, whoWasCalled, wordsIn } from './hearing.js';
import { newMicWatch, watchMic } from './miccheck.js';
import { studentReacts } from './shout.js';
import { saidLately, speak } from './voice.js';
import { TEACHER_VOICE } from './clips.js';

const PREF_KEY = 'substitute.callByVoice';
const LOCALES = /** @type {Record<string, string>} */ ({ en: 'en-US', es: 'es-ES', fr: 'fr-FR' });
// how long the last thing heard stays on show (ms), and how long a sentence can hang unfinished
const HEARD_LINGERS = 1800;
const SENTENCE_HANGS = 5000;
// during the roll, this many words that sound like a name were an attempt at one (more is just talk)
const A_NAME_AT_MOST = 4;
const CLASS = 'class'; // whose listening this is, as listen.js knows it (the settings have a test of their own)
const NOTE_LINGERS = 14000; // ms the note about a microphone that looks dead stays up

let byVoice = true;
// this visit: the microphone was refused or didn't work, so the key does the talking
let micFailed = false;
// the call key (or button) is down
let keyDown = false;

/**
 * What the attendance panel, the pill and the teacher's hands show of the teacher speaking.
 *  - `open`: the microphone is open, and the class hears whatever is said;
 *  - `muted`: ...or the teacher is holding it shut;
 *  - `held`: the teacher is in the middle of saying something (without a microphone: the key is down);
 *  - `heard`: the latest thing the microphone made out;
 *  - `warning`: the microphone looks dead, and the player is being told (once in a visit):
 *    'silent' (open a good while, and never a word made out) or 'stopped' (the recogniser has
 *    given up, and the keyboard has taken over).
 * `version` goes up whenever anything here changes.
 */
export const calling = { held: false, heard: '', open: false, muted: false, warning: /** @type {'' | 'silent' | 'stopped'} */ (''), version: 0 };

// The watch kept on the microphone (miccheck.js), and what has happened since it last looked.
const watch = newMicWatch();
let watchedAt = 0, warnedAt = 0;
let heardSince = false, stoppedSince = false;

/** The watch on the microphone (for the tests, which have no three quarters of a minute to wait). */
export function micWatchNow() {
  return watch;
}

/** The language the microphone listens in, as the browser names it. */
export function listeningLocale() {
  return LOCALES[currentLanguage()] || 'en-US';
}

/**
 * One sentence, from its first word to its last: who has been named in it so far, who it
 * sounded like an attempt at, and whether somebody listening in has taken it for theirs.
 * @typedef {{named: Set<string>, nearly: string | null, taken: boolean}} Sentence
 */
/** @returns {Sentence} */
const newSentence = () => ({ named: new Set(), nearly: null, taken: false });
let sentence = newSentence();
let heardAt = 0;
/** @type {string[]} the students whose names were said, waiting their turn */
const queue = [];
/** @type {{fn: (heard: string, done: boolean) => boolean, always: boolean}[]} */
const phraseListeners = [];
/** @type {(() => boolean)[]} */
const keyListeners = [];
/** @type {((id: string) => boolean)[]} */
const nameListeners = [];
/** @type {((heard: string) => boolean)[]} */
const spokenListeners = [];

function changed() {
  calling.version++;
}

/**
 * Listens in on what the teacher says. `fn(heard, done)` is called with a sentence as far as it
 * has got (and once more with done = true when it is finished); returning true means "that was
 * for me", and it is not then taken for a student's name. With `always`, it listens even while
 * the class is held still (a menu, a show, somebody's visit): for words that are trouble
 * whenever they are said.
 * @param {(heard: string, done: boolean) => boolean} fn
 * @param {{always?: boolean}} [options]
 */
export function onPhrase(fn, { always = false } = {}) {
  phraseListeners.push({ fn, always });
}

/**
 * Without a microphone the call key does the talking. `fn()` is asked first, on each press,
 * whether the press is its to answer (the teacher saying whatever is being waited for).
 * @param {() => boolean} fn
 */
export function onCallKey(fn) {
  keyListeners.push(fn);
}

/**
 * Listens for whole sentences. `fn(heard)` is called when the teacher finishes one, before
 * anybody else is asked; returning true means "that was said to me", and nothing more is made
 * of it.
 * @param {(heard: string) => boolean} fn
 */
export function onSpoken(fn) {
  spokenListeners.push(fn);
}

/**
 * Listens for names. `fn(id)` is asked, each time a student's name is said, whether that was
 * for it to deal with (the teacher calling someone up to their desk) and not a shout.
 * @param {(id: string) => boolean} fn
 */
export function onName(fn) {
  nameListeners.push(fn);
}

/** Whether the player has chosen to speak with their voice (and the browser can listen). */
export function callsByVoice() {
  return byVoice && canListen() && !micFailed;
}

/** The player's choice, whether or not this browser can honour it. */
export function voiceCallsWanted() {
  return byVoice;
}

/** @param {boolean} on */
export function setVoiceCalls(on) {
  byVoice = !!on;
  if (on) micFailed = false;
  try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch { /* lasts for this visit */ }
  changed();
  updateCalling();
}

export function setupCalling() {
  try { byVoice = localStorage.getItem(PREF_KEY) !== '0'; } catch { /* storage blocked: the default */ }
  // a page nobody is looking at isn't listening
  document.addEventListener('visibilitychange', updateCalling);
}

/** @param {string} id */
function distanceTo(id) {
  const g = world.students[id];
  return Math.hypot(g.position.x - player.x, g.position.z - player.z);
}

// A name has been said: during attendance it calls a student who is still to be marked;
// otherwise (or for one already marked) it is their name across the room, and they answer to it.
// The roll is taken off the attendance sheet, and the sheet is on the teacher's desk until it
// is picked up (after the instructions lying beside it have been read): until then a name is
// just a name.
let toldAt = -Infinity, toldWhat = '';
function needsTheSheet() {
  if (S.sheetInHand) return false;
  // (said once, not for every name tried)
  const what = S.instructionsRead ? 'log.needSheet' : 'log.readFirst';
  if (what !== toldWhat || performance.now() - toldAt > 4000) {
    toldAt = performance.now();
    toldWhat = what;
    pushLog(t(what));
  }
  return true;
}

/** @param {string} id */
function say(id) {
  const game = S.game;
  if (game.phase === 'attendance' && game.attendance.remaining.includes(id) && needsTheSheet()) return;
  // (somebody else may have a use for a name: the teacher at their desk, calling a student up)
  if (nameListeners.some((fn) => fn(id))) {
    emit('rulesChanged');
    return;
  }
  const toMark = game.phase === 'attendance' && game.attendance.remaining.includes(id);
  const result = toMark ? R.callName(game, id, distanceTo(id)) : R.shoutAt(game, id, distanceTo(id));
  if (result !== null) emit('rulesChanged');
}

// Without a microphone: reads the next name down the sheet aloud, in the teacher's own voice,
// or (once attendance is done) says the name of whoever is in the crosshairs.
function sayByKey() {
  const game = S.game;
  if (keyListeners.some((fn) => fn())) return;
  if (game.phase === 'attendance') {
    const id = R.nextName(game);
    if (!id || !R.canCall(game) || needsTheSheet()) return;
    speak(TEACHER_VOICE, t('attendance.callOut', { name: name(id) }), { priority: 2, slot: 'call.' + id });
    say(id);
  } else if (S.aim.studentId && R.canShout(game)) {
    speak(TEACHER_VOICE, t('attendance.shoutOut', { name: name(S.aim.studentId) }), { priority: 2, slot: 'shout.' + S.aim.studentId });
    say(S.aim.studentId);
  }
}

/**
 * Whose names are in what was heard: the first of its readings that names anybody.
 * @param {string[]} readings
 * @param {boolean} strict see whoWasCalled()
 * @returns {{ids: string[], nearly: string | null, at: number[], whole: string}} `whole`: the reading the names were found in
 */
function namedIn(readings, strict) {
  /** @type {string | null} */
  let nearly = null;
  for (const reading of readings) {
    const found = whoWasCalled(reading, STUDENTS, { strict });
    if (found.ids.length) return { ...found, whole: reading };
    if (found.nearly && !nearly) nearly = found.nearly;
  }
  return { ids: [], nearly, at: [], whole: '' };
}

/**
 * Who the listeners-in make of these words: whether one of them took them for theirs.
 * @param {string[]} readings
 * @param {boolean} done
 * @param {boolean} idle the class isn't being held still
 */
function listenedIn(readings, done, idle) {
  for (const reading of readings) {
    if (phraseListeners.some((l) => (l.always || idle) && l.fn(reading, done))) return true;
  }
  return false;
}

/**
 * The microphone has made out some more of what the teacher is saying, or (final) the whole of a
 * sentence.
 * @param {string[]} all its readings of it, likeliest first
 * @param {boolean} final
 */
function onHeard(all, final) {
  const game = S.game;
  // (whatever it was, the microphone is alive)
  heardSince = true;
  if (!S.running || S.paused || game.phase === 'over' || calling.muted) return;
  // (the game's own voices, coming back out of the loudspeakers, are not the teacher)
  const echoes = saidLately();
  const readings = all.filter((reading) => !soundsLikeEcho(reading, echoes));
  if (!readings.length) {
    if (final) sentence = newSentence();
    return;
  }
  const heard = readings[0];
  calling.heard = heard;
  calling.held = !final;
  heardAt = performance.now();
  changed();
  const idle = !frozen();
  const roll = game.phase === 'attendance';

  if (!final) {
    // somebody else may be waiting for these words
    if (listenedIn(readings, false, idle)) sentence.taken = true;
    if (sentence.taken || !idle || !roll || !S.sheetInHand) return;
    // names read off the sheet are called as they are said, without waiting for the end of the sentence
    for (const reading of readings) {
      const who = whoWasCalled(reading, STUDENTS);
      const toMark = who.ids.filter((id) => game.attendance.remaining.includes(id));
      if (!toMark.length) continue;
      for (const id of toMark) {
        if (sentence.named.has(id)) continue;
        sentence.named.add(id);
        queue.push(id);
      }
      return;
    }
    return;
  }

  // the sentence is finished
  const said = sentence;
  sentence = newSentence();
  if (!idle) {
    listenedIn(readings, true, false);
    return;
  }
  if (spokenListeners.some((fn) => fn(heard))) return;
  if (listenedIn(readings, true, true) || said.taken) return;
  // names still on the sheet are called, however roughly they were said
  if (roll) {
    const rough = namedIn(readings, false);
    const toMark = rough.ids.filter((id) => game.attendance.remaining.includes(id) && !said.named.has(id));
    if (toMark.length) {
      for (const id of toMark) queue.push(id);
      return;
    }
    if (said.named.size) return;
    // something short that was nearly a name, and nobody's: the student it sounded most like objects
    if (!rough.ids.length && rough.nearly && wordsIn(heard) <= A_NAME_AT_MOST) {
      pushLog(t('log.calledNobody', { heard: maskRude(heard) }));
      studentReacts(rough.nearly, 'wrongStudent');
      return;
    }
  }
  // otherwise, whose name is in it? (a first name has to be heard exactly: the class overhears
  // everything, and "been" is not Ben)
  const who = namedIn(readings, true);
  // (one at a time: of several names, the first is the one being spoken to)
  if (who.ids.length) queue.push(who.ids[0]);
}

/** @param {'denied' | 'unavailable'} reason */
function onMicFail(reason) {
  micFailed = true;
  stoppedSince = true;
  calling.open = false;
  calling.muted = false;
  calling.held = keyDown;
  pushLog(t(reason === 'denied' ? 'log.micDenied' : 'log.micUnavailable', { rollCallKey: keyLabel('rollCall') }));
  changed();
}

// The call key (or button) goes down. With a microphone, that shuts it: nothing said while the
// key is held reaches the class. Without one, the press is the teacher speaking.
export function startCalling() {
  if (keyDown || !S.running) return;
  if (callsByVoice()) {
    keyDown = true;
    calling.muted = true;
    calling.held = false;
    calling.heard = '';
    sentence = newSentence();
    changed();
    updateCalling();
    return;
  }
  if (frozen() || S.game.phase === 'over') return;
  keyDown = true;
  calling.held = true;
  changed();
  sayByKey();
}

// ...and comes up again.
export function stopCalling() {
  if (!keyDown) return;
  keyDown = false;
  if (calling.muted) calling.muted = false;
  else calling.held = false;
  changed();
  updateCalling();
}

// A microphone that dies silently is the worst thing that can happen to a game played by voice:
// the player talks, nothing answers, and nothing says why. So a watch is kept on it. If it has
// been open a good while and has never made out a word, or the recogniser has stopped for good,
// a note goes up saying so and how to play with the keyboard: once in a visit, for a few
// seconds (or until something is heard after all).
/** @param {boolean} live a period is running */
function watchTheMic(live) {
  const now = performance.now();
  const dt = watchedAt ? Math.min(0.25, (now - watchedAt) / 1000) : 0;
  watchedAt = now;
  const said = watchMic(watch, { dt, open: live && calling.open && !calling.muted, heard: heardSince, stopped: stoppedSince });
  heardSince = stoppedSince = false;
  if (said) {
    calling.warning = said;
    warnedAt = now;
    changed();
  } else if (calling.warning && (!live || now - warnedAt > NOTE_LINGERS || (calling.warning === 'silent' && watch.heard))) {
    calling.warning = '';
    changed();
  }
}

// Every frame (and at once when something changes that the microphone goes by): the microphone
// is open for as long as a period is running and the teacher isn't holding it shut; and names
// said in one breath are dealt with one after another, as fast as the rules allow.
export function updateCalling() {
  const live = S.running && S.game.phase !== 'over';
  if (!live) {
    queue.length = 0;
    if (keyDown) {
      keyDown = false;
      calling.muted = false;
      calling.held = false;
      changed();
    }
  }
  const want = live && !S.paused && !calling.muted && callsByVoice() && !document.hidden;
  if (want && !isListening(CLASS)) {
    sentence = newSentence();
    startListening(listeningLocale(), onHeard, onMicFail, CLASS);
  } else if (!want && isListening(CLASS)) {
    stopListening(CLASS);
    sentence = newSentence();
    if (!keyDown) calling.held = false;
  }
  if (calling.open !== isListening(CLASS)) {
    calling.open = isListening(CLASS);
    changed();
  }
  watchTheMic(live);
  const quiet = performance.now() - heardAt;
  // (a sentence the browser never finished: what there was of it is let go)
  if (calling.open && calling.held && quiet > SENTENCE_HANGS) {
    calling.held = false;
    sentence = newSentence();
    changed();
  }
  if (calling.heard && !calling.held && quiet > HEARD_LINGERS) {
    calling.heard = '';
    changed();
  }
  if (!live) return;
  if (queue.length && !frozen() && R.canShout(S.game)) {
    say(/** @type {string} */ (queue.shift()));
  }
}

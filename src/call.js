// The teacher's voice. The teacher holds the call key and speaks: with a microphone the player
// really says it, and the game works out what was said from what the browser heard.
//  - During attendance, a name read off the sheet calls that student (hearing.js works out who).
//  - Any time, a student's name shouted across the room stops them in their tracks.
//  - Other things can listen in too (reading a note out, answering a question): see onPhrase().
// Without a microphone, each press calls the next name on the sheet, or shouts at the student
// in the crosshairs. Either way the rules decide what comes of it (rules.js).
import * as R from './rules.js';
import { STUDENTS } from './data.js';
import { S, frozen, name } from './session.js';
import { world } from './world.js';
import { player } from './player.js';
import { emit } from './bus.js';
import { pushLog } from './log.js';
import { currentLanguage, t } from './strings.js';
import { keyLabel } from './keys.js';
import { canListen, startListening, stopListening } from './listen.js';
import { whoWasCalled } from './hearing.js';
import { studentReacts } from './shout.js';
import { speak } from './voice.js';
import { TEACHER_VOICE } from './clips.js';

const PREF_KEY = 'substitute.callByVoice';
const LOCALES = /** @type {Record<string, string>} */ ({ en: 'en-US', es: 'es-ES', fr: 'fr-FR' });

let byVoice = true;
// this visit: the microphone was refused or didn't work, so the key does the talking
let micFailed = false;

/**
 * What the attendance panel and the teacher's hands show of the teacher speaking.
 * `version` goes up whenever anything here changes.
 */
export const calling = { held: false, heard: '', version: 0 };
/** @type {Set<string>} who has been named since the key went down */
let namedThisHold = new Set();
/** @type {string | null} who the last thing heard sounded like an attempt at */
let nearly = null;
/** @type {string[]} names said in one breath, waiting their turn */
const queue = [];
/** @type {((heard: string, done: boolean) => boolean)[]} */
const phraseListeners = [];
/** @type {(() => boolean)[]} */
const keyListeners = [];
/** @type {((id: string) => boolean)[]} */
const nameListeners = [];
/** @type {((heard: string) => boolean)[]} */
const spokenListeners = [];
let phraseTaken = false;

function changed() {
  calling.version++;
}

/**
 * Listens in on what the teacher says. `fn(heard, done)` is called with everything made out
 * since the key went down (and once more with done = true when it comes up); returning true
 * means "that was for me", and it is not then taken for a student's name.
 * @param {(heard: string, done: boolean) => boolean} fn
 */
export function onPhrase(fn) {
  phraseListeners.push(fn);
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
 * Listens for everything the teacher says in one breath. `fn(heard)` is called when the call key
 * comes up, with all that was made out while it was down; returning true means "that was said
 * to me", and nothing more is made of it.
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
}

export function setupCalling() {
  try { byVoice = localStorage.getItem(PREF_KEY) !== '0'; } catch { /* storage blocked: the default */ }
}

/** @param {string} id */
function distanceTo(id) {
  const g = world.students[id];
  return Math.hypot(g.position.x - player.x, g.position.z - player.z);
}

// A name has been said: during attendance it calls a student who is still to be marked;
// otherwise (or for one already marked) it is a shout across the room.
/** @param {string} id */
function say(id) {
  const game = S.game;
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
// or (once attendance is done) shouts at whoever is in the crosshairs.
function sayByKey() {
  const game = S.game;
  if (keyListeners.some((fn) => fn())) return;
  if (game.phase === 'attendance') {
    const id = R.nextName(game);
    if (!id || !R.canCall(game)) return;
    speak(TEACHER_VOICE, t('attendance.callOut', { name: name(id) }), { priority: 2, slot: 'call.' + id });
    say(id);
  } else if (S.aim.studentId && R.canShout(game)) {
    speak(TEACHER_VOICE, t('attendance.shoutOut', { name: name(S.aim.studentId) }), { priority: 2, slot: 'shout.' + S.aim.studentId });
    say(S.aim.studentId);
  }
}

/** @param {string[]} readings what the microphone has made out so far, likeliest first */
function onHeard(readings) {
  calling.heard = readings[0];
  changed();
  // somebody else may be waiting for these words
  for (const reading of readings) {
    if (phraseListeners.some((fn) => fn(reading, false))) {
      phraseTaken = true;
      return;
    }
  }
  if (phraseTaken) return;
  for (const reading of readings) {
    const who = whoWasCalled(reading, STUDENTS);
    if (!who.ids.length) {
      if (who.nearly && !nearly) nearly = who.nearly;
      continue;
    }
    for (const id of who.ids) {
      if (namedThisHold.has(id)) continue;
      namedThisHold.add(id);
      queue.push(id);
    }
    return;
  }
}

/** @param {'denied' | 'unavailable'} reason */
function onMicFail(reason) {
  micFailed = true;
  pushLog(t(reason === 'denied' ? 'log.micDenied' : 'log.micUnavailable', { rollCallKey: keyLabel('rollCall') }));
  changed();
  // the press that found this out still says something
  if (calling.held) sayByKey();
}

// The call key (or button) goes down.
export function startCalling() {
  if (!S.running || frozen() || S.game.phase === 'over' || calling.held) return;
  calling.held = true;
  calling.heard = '';
  namedThisHold = new Set();
  nearly = null;
  phraseTaken = false;
  changed();
  if (callsByVoice()) startListening(LOCALES[currentLanguage()] || 'en-US', onHeard, onMicFail);
  else sayByKey();
}

// ...and comes up again.
export function stopCalling() {
  if (!calling.held) return;
  calling.held = false;
  stopListening();
  const heard = calling.heard;
  if (heard && S.running && !frozen()) {
    // a last chance for whoever listens in to make something of it
    const taken = spokenListeners.some((fn) => fn(heard)) || phraseTaken || phraseListeners.some((fn) => fn(heard, true));
    // something was said, but it was nobody's name: the student it sounded most like objects
    if (!taken && !namedThisHold.size) {
      pushLog(t('log.calledNobody', { heard }));
      if (nearly) studentReacts(nearly, 'wrongStudent');
    }
  }
  changed();
}

// Every frame: names said in one breath are dealt with one after another, as fast as the rules allow.
export function updateCalling() {
  if (!S.running || S.game.phase === 'over') {
    queue.length = 0;
    if (calling.held) stopCalling();
    return;
  }
  // (the call key was down when something stopped the class: the teacher isn't calling any more)
  if (calling.held && frozen()) stopCalling();
  if (queue.length && !frozen() && R.canShout(S.game)) say(/** @type {string} */ (queue.shift()));
}

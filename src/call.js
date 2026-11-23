// Taking attendance out loud. The teacher holds the call key and reads a name off the sheet:
// with a microphone the player really says it, and the game works out who was called from what
// the browser heard (hearing.js); without one, each press reads out the next name down the
// sheet. Either way the rules decide whether that student hears, and answers (rules.js).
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
// this visit: the microphone was refused or didn't work, so names are called by key
let micFailed = false;

/**
 * What the attendance panel and the teacher's hands show of a call in progress.
 * `version` goes up whenever anything here changes.
 */
export const calling = { held: false, heard: '', version: 0 };
/** @type {Set<string>} who has been called since the key went down */
let calledThisHold = new Set();
/** @type {string | null} who the last thing heard sounded like an attempt at */
let nearly = null;
/** @type {string[]} names said in one breath, waiting their turn */
const queue = [];

function changed() {
  calling.version++;
}

/** Whether the player has chosen to call names with their voice (and the browser can listen). */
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

/** @param {string} id */
function call(id) {
  if (R.callName(S.game, id, distanceTo(id)) !== null) emit('rulesChanged');
}

// Reads the next name down the sheet aloud, in the teacher's own voice.
function callNext() {
  const id = R.nextName(S.game);
  if (!id || !R.canCall(S.game)) return;
  speak(TEACHER_VOICE, t('attendance.callOut', { name: name(id) }), { priority: 2, slot: 'call.' + id });
  call(id);
}

/** @param {string[]} readings what the microphone has made out so far, likeliest first */
function onHeard(readings) {
  calling.heard = readings[0];
  changed();
  for (const reading of readings) {
    const who = whoWasCalled(reading, STUDENTS);
    if (!who.ids.length) {
      if (who.nearly && !nearly) nearly = who.nearly;
      continue;
    }
    for (const id of who.ids) {
      if (calledThisHold.has(id)) continue;
      calledThisHold.add(id);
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
  // the press that found this out still calls a name
  if (calling.held) callNext();
}

// The call key (or button) goes down.
export function startCalling() {
  if (!S.running || frozen() || S.game.phase !== 'attendance' || calling.held) return;
  calling.held = true;
  calling.heard = '';
  calledThisHold = new Set();
  nearly = null;
  changed();
  if (callsByVoice()) startListening(LOCALES[currentLanguage()] || 'en-US', onHeard, onMicFail);
  else callNext();
}

// ...and comes up again.
export function stopCalling() {
  if (!calling.held) return;
  calling.held = false;
  stopListening();
  // something was said, but it was nobody's name: the student it sounded most like objects
  if (calling.heard && !calledThisHold.size && S.running && !frozen()) {
    pushLog(t('log.calledNobody', { heard: calling.heard }));
    if (nearly) studentReacts(nearly, 'wrongStudent');
  }
  changed();
}

// Every frame: names said in one breath are called one after another, as fast as the rules allow.
export function updateCalling() {
  if (!S.running || S.game.phase !== 'attendance') {
    queue.length = 0;
    if (calling.held) stopCalling();
    return;
  }
  if (queue.length && !frozen() && R.canCall(S.game)) call(/** @type {string} */ (queue.shift()));
}

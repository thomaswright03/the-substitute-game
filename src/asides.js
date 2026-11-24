// The moments in a lesson when the teacher has to say something out loud that isn't a name.
//  - A confiscated note: the teacher reads it to the class, word for word, in their own voice.
//  - A question from a desk with a catch in it ("What's under there?"): the obvious answer is
//    the one the class is waiting for.
//  - The office on the intercom, asking for somebody. Sometimes it is a real student. Sometimes
//    it is someone having the substitute on, and calling the name out is the joke.
// One card on screen says what is being waited for. With a microphone the teacher holds the call
// key and says it (call.js); without one, a press of the key says it for them.
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S, TEST_MODE, frozen, name } from './session.js';
import { el, setText } from './dom.js';
import { currentLanguage, lookup, t } from './strings.js';
import { pushLog } from './log.js';
import { play } from './audio.js';
import { speak } from './voice.js';
import { TEACHER_VOICE } from './clips.js';
import { calling, callsByVoice, onCallKey, onPhrase } from './call.js';
import { saidAnyOf, shareSaid, whoWasCalled } from './hearing.js';
import { studentReacts, studentSays } from './shout.js';
import { flashPose } from './world.js';
import { keyLabelsVersion } from './keys.js';
import { emit } from './bus.js';

const WAIT = { note: 14, question: 9, intercom: 10 }; // seconds of play the card waits for the teacher
const LINGER = 3; // ...and stays up once it has its answer
const READ_ENOUGH = 0.7; // the share of a note's words that counts as having read it
const FIRST_AFTER = [8, 14]; // seconds into the lesson before the first interruption
const BETWEEN = [22, 34]; // ...and between one and the next
const REAL_CALLS = 0.4; // how often the office is asking for someone who exists

/**
 * @typedef {object} Aside
 * @property {'note' | 'question' | 'intercom'} kind
 * @property {string | null} id who wrote the note, who is asking, or who the office wants (null: nobody by that name)
 * @property {number} index which note, question or made-up name
 * @property {number} at game time the card came up
 * @property {number} until game time it stops waiting
 * @property {boolean} settled it has its answer; the card is on its way out
 * @property {number | null} reactAt game time the note's writer hears the end of it
 * @property {number} share how much of the note has been read so far, 0 to 1
 * @property {boolean} byVoice the teacher is expected to say it themselves
 */
/** @type {Aside | null} */
let aside = null;
let nextAt = Infinity;
/** @type {'question' | 'intercom'} */
let nextKind = 'question';
/** @type {Record<string, number[]>} which questions and names this period has used up */
let used = {};
let drawn = '';

/** @param {string} key @returns {string[]} */
function list(key) {
  const value = lookup(key);
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
}

/** @param {number} index @returns {string[]} the answers a question is fishing for */
function answersTo(index) {
  const all = lookup('asides.answers');
  const mine = Array.isArray(all) ? all[index] : null;
  return Array.isArray(mine) ? mine.filter((v) => typeof v === 'string') : [];
}

/** @param {number} index @returns {string[]} what a made-up name sounds like said aloud (which is the joke) */
function soundsLike(index) {
  const all = lookup('asides.fakesHeard');
  const mine = Array.isArray(all) ? all[index] : null;
  return Array.isArray(mine) ? mine.filter((v) => typeof v === 'string') : [];
}

/** One of a list's lines that this period hasn't had yet. @param {string} key */
function fresh(key) {
  const count = list(key).length;
  const had = used[key] || (used[key] = []);
  if (had.length >= count) had.length = 0;
  let index = Math.floor(Math.random() * count);
  while (had.includes(index)) index = (index + 1) % count;
  had.push(index);
  return index;
}

/** @param {[number, number]} range */
const within = (range) => range[0] + Math.random() * (range[1] - range[0]);

/** What the card says, in the current language. @param {Aside} a */
function cardText(a) {
  if (a.kind === 'note') return list('note.texts')[a.index] || '';
  if (a.kind === 'question') return list('asides.asks')[a.index] || '';
  return t('asides.intercomAsk', { name: wanted(a) });
}

/** Who the office is asking for. @param {Aside} a */
function wanted(a) {
  return a.id ? name(a.id) : list('asides.fakes')[a.index] || '';
}

function draw() {
  const a = aside;
  if (!a) {
    if (!el.noteCard.hidden) el.noteCard.hidden = true;
    drawn = '';
    return;
  }
  let hint = '';
  if (!a.settled) {
    if (a.kind === 'note') hint = a.byVoice ? (calling.held && a.share > 0 ? t('asides.readProgress', { percent: Math.round(a.share * 100) }) : t('asides.readHint')) : '';
    else if (a.kind === 'question') hint = t(callsByVoice() ? 'asides.answerHint' : 'asides.answerHintKey');
    else hint = t(callsByVoice() ? 'asides.intercomHint' : 'asides.intercomHintKey');
  }
  const kicker = a.kind === 'note' ? t('note.title') : a.kind === 'question' ? t('asides.asksKicker', { name: name(a.id || '') }) : t('asides.intercomKicker');
  const now = [a.kind, a.id, a.index, hint, currentLanguage(), keyLabelsVersion()].join('|');
  if (now === drawn) return;
  drawn = now;
  setText(el.noteKicker, kicker);
  setText(el.noteText, cardText(a));
  setText(el.noteHint, hint);
  el.noteHint.hidden = !hint;
  el.noteCard.classList.toggle('ask', a.kind !== 'note');
  el.noteCard.hidden = false;
}

/** The card has its answer: it stays up a moment longer and goes. @param {Aside} a @param {number} [linger] */
function settle(a, linger = LINGER) {
  a.settled = true;
  a.until = S.game.elapsed + linger;
  emit('rulesChanged');
}

// the middle of the desks: where the class as a whole is heard from
const DESKS = { x: 0, z: (ROOM.rowsZ[0] + ROOM.rowsZ[ROOM.rowsZ.length - 1]) / 2 };

// The class laughing, from where they sit: a quick laugh, or (`howl`) a long one from all of them.
/** @param {boolean} [howl] */
function laughter(howl = false) {
  if (!STUDENTS.some((s) => !S.game.students[s.id].removed)) return;
  if (howl) play('laughBig', { from: DESKS, dur: 4.5 });
  else play('laughClass', { from: DESKS });
}

/* ---------------- the note ---------------- */

/**
 * A note a caught student wrote goes up for everyone to see. With a microphone the teacher reads
 * it out themselves; otherwise their voice reads it at once. Either way the writer's mortified
 * reaction follows the reading.
 * @param {string} id who wrote it
 * @param {string} text
 * @param {number} index which of the notes it is
 */
export function readNote(id, text, index) {
  const now = S.game.elapsed;
  const byVoice = callsByVoice();
  aside = { kind: 'note', id, index, at: now, until: now + WAIT.note, settled: false, reactAt: null, share: 0, byVoice };
  if (!byVoice) readByTheGame(aside, text);
  draw();
}

/** The teacher's recorded voice reads the note. @param {Aside} a @param {string} text */
function readByTheGame(a, text) {
  // a recording of the teacher reading it, if the game has one (see scripts/elevenlabs.mjs)
  speak(TEACHER_VOICE, text, { priority: 2, slot: 'note.' + a.index });
  // roughly how long the reading takes, with a beat to let the class react
  a.reactAt = S.game.elapsed + Math.min(5.5, 1.5 + text.length * 0.055);
  settle(a, 8);
}

/** The teacher read it out themselves. @param {Aside} a */
function readByTheTeacher(a) {
  pushLog(t('log.noteReadOut'));
  if (a.id) studentReacts(a.id, 'read');
  laughter();
  settle(a, 4);
}

/* ---------------- a question with a catch in it ---------------- */

/** @param {number} [index] */
function ask(index) {
  const game = S.game;
  const calm = STUDENTS.filter((s) => {
    const st = game.students[s.id];
    return !st.removed && !st.detained && !st.active && !S.floored.has(s.id);
  });
  if (!calm.length) return false;
  const asker = calm[Math.floor(Math.random() * calm.length)].id;
  const which = index === undefined ? fresh('asides.asks') : index;
  aside = { kind: 'question', id: asker, index: which, at: game.elapsed, until: game.elapsed + WAIT.question, settled: false, reactAt: null, share: 0, byVoice: callsByVoice() };
  flashPose(asker, 'hand', 2.5);
  studentSays(asker, 'asides.asks', which, { priority: 2 });
  pushLog(t('log.prankAsked', { name: name(asker) }));
  return true;
}

/** The teacher gave the answer the class was waiting for. @param {Aside} a */
function fellForIt(a) {
  if (a.kind === 'question' && a.id) studentSays(a.id, 'asides.punchlines', a.index, { yell: true });
  pushLog(a.kind === 'question' ? t('log.prankFell') : t('log.intercomFell', { name: wanted(a) }));
  laughter(true);
  R.classReacts(S.game, S.game.tuning.asideHowl);
  settle(a);
}

/* ---------------- the office ---------------- */

/** @param {number} [index] a made-up name @param {boolean} [real] the office wants someone who exists */
function intercom(index, real) {
  const game = S.game;
  const here = STUDENTS.filter((s) => !game.students[s.id].removed);
  const isReal = (real === undefined ? Math.random() < REAL_CALLS : real) && here.length > 0;
  const id = isReal ? here[Math.floor(Math.random() * here.length)].id : null;
  const which = isReal ? 0 : index === undefined ? fresh('asides.fakes') : index;
  aside = { kind: 'intercom', id, index: which, at: game.elapsed, until: game.elapsed + WAIT.intercom, settled: false, reactAt: null, share: 0, byVoice: callsByVoice() };
  play('intercom');
  speak('office', cardText(aside), { priority: 2 });
  pushLog(t('log.intercom'));
  return true;
}

/** The name was called out, and somebody answers to it. @param {Aside} a */
function delivered(a) {
  if (a.id) flashPose(a.id, 'hand', 1.6);
  pushLog(t('log.intercomDelivered', { name: wanted(a) }));
  R.classReacts(S.game, -S.game.tuning.asideSettle);
  settle(a);
}

/* ---------------- the teacher speaks, or doesn't ---------------- */

/**
 * @param {string} heard everything made out since the key went down
 * @param {boolean} done the key has come up
 */
function onHeard(heard, done) {
  const a = aside;
  if (!a || a.settled) return false;
  if (a.kind === 'note') {
    if (!a.byVoice) return false;
    a.share = Math.max(a.share, shareSaid(heard, cardText(a)));
    if (a.share >= READ_ENOUGH || (done && a.share >= READ_ENOUGH * 0.6)) readByTheTeacher(a);
    else if (done) pushLog(t('log.noteMumbled'));
    return true; // whatever is said while the note is up is the note, not somebody's name
  }
  if (a.kind === 'question') {
    if (!saidAnyOf(heard, answersTo(a.index))) return false;
    fellForIt(a);
    return true;
  }
  if (a.id) {
    if (!whoWasCalled(heard, STUDENTS).ids.includes(a.id)) return false;
    delivered(a);
    return true;
  }
  if (shareSaid(heard, wanted(a)) < 1 && !saidAnyOf(heard, soundsLike(a.index))) return false;
  fellForIt(a);
  return true;
}

// Without a microphone: a press of the call key says what the card is waiting for.
function onKey() {
  const a = aside;
  if (!a || a.settled) return false;
  if (a.kind === 'note') {
    // (the microphone gave out with the note half read: the game reads the rest)
    if (a.reactAt === null) readByTheGame(a, cardText(a));
    return true;
  }
  if (a.kind === 'question') {
    speak(TEACHER_VOICE, list('asides.replies')[a.index] || '', { priority: 2 });
    fellForIt(a);
    return true;
  }
  speak(TEACHER_VOICE, t('attendance.callOut', { name: wanted(a) }), { priority: 2 });
  if (a.id) delivered(a);
  else fellForIt(a);
  return true;
}

// Nobody said anything, and the card has waited long enough.
/** @param {Aside} a */
function timedOut(a) {
  if (a.kind === 'note') {
    readByTheGame(a, cardText(a));
    return;
  }
  if (a.kind === 'question') {
    pushLog(t('log.prankDodged', { name: name(a.id || '') }));
    R.classReacts(S.game, -S.game.tuning.asideSettle);
  } else if (a.id) {
    pushLog(t('log.intercomMissed', { name: wanted(a) }));
    R.classReacts(S.game, S.game.tuning.asideHowl / 2);
  } else {
    pushLog(t('log.intercomDodged'));
    R.classReacts(S.game, -S.game.tuning.asideSettle);
  }
  settle(a, 0);
}

/**
 * Brings one on (the game does, between other things; so do the tests).
 * @param {'question' | 'intercom'} kind
 * @param {{index?: number, real?: boolean}} [options]
 */
export function startAside(kind, { index, real } = {}) {
  if (!S.running || S.game.phase === 'over' || (aside && !aside.settled)) return false;
  const started = kind === 'question' ? ask(index) : intercom(index, real);
  if (started) {
    draw();
    emit('rulesChanged');
  }
  return started;
}

/** Whether something is waiting for the teacher to speak (the call button shows for it). */
export function asideWaiting() {
  return !!aside && !aside.settled && (aside.kind !== 'note' || aside.byVoice);
}

/** Every frame. */
export function updateAsides() {
  const game = S.game;
  if (!S.running || game.phase === 'over') {
    if (aside) {
      aside = null;
      draw();
    }
    return;
  }
  const a = aside;
  if (a) {
    if (a.reactAt !== null && game.elapsed >= a.reactAt) {
      a.reactAt = null;
      if (a.id) studentReacts(a.id, 'read');
    }
    if (game.elapsed >= a.until) {
      if (a.settled) aside = null;
      else timedOut(a);
    }
    draw();
    return;
  }
  // (tests bring their own interruptions on, with startAside)
  if (TEST_MODE || game.phase !== 'lesson' || frozen()) return;
  if (nextAt === Infinity) nextAt = game.elapsed + within(/** @type {[number, number]} */ (FIRST_AFTER));
  else if (game.elapsed >= nextAt) {
    startAside(nextKind);
    nextKind = nextKind === 'question' ? 'intercom' : 'question';
    nextAt = game.elapsed + within(/** @type {[number, number]} */ (BETWEEN));
  }
}

/** A new period. */
export function clearAsides() {
  aside = null;
  nextAt = Infinity;
  nextKind = Math.random() < 0.5 ? 'question' : 'intercom';
  used = {};
  draw();
}

/** After a change of language, or of the keyboard's key names. */
export function refreshAside() {
  drawn = '';
  draw();
}

/** What is on the card (for the tests). */
export function asideNow() {
  return aside && { kind: aside.kind, id: aside.id, index: aside.index, settled: aside.settled, text: cardText(aside), wanted: aside.kind === 'intercom' ? wanted(aside) : null };
}

export function setupAsides() {
  onPhrase(onHeard);
  onCallKey(onKey);
}

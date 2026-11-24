// The moments in a lesson when the teacher has to say something out loud that isn't a name.
//  - A confiscated note: the teacher reads it to the class, word for word, in their own voice.
//  - A question from a desk with a catch in it ("What's under there?"): the obvious answer is
//    the one the class is waiting for.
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
import { callsByVoice, onCallKey, onPhrase } from './call.js';
import { saidAnyOf, shareSaid } from './hearing.js';
import { studentReacts, studentSays } from './shout.js';
import { flashPose } from './world.js';
import { keyLabelsVersion } from './keys.js';
import { emit } from './bus.js';

const WAIT = { note: 14, question: 9 }; // seconds of play the card waits for the teacher
const LINGER = 3; // ...and stays up once it has its answer
const READ_ENOUGH = 0.7; // the share of a note's words that counts as having read it
const FIRST_AFTER = [8, 14]; // seconds into the lesson before the first interruption
const BETWEEN = [22, 34]; // ...and between one and the next

/**
 * @typedef {object} Aside
 * @property {'note' | 'question'} kind
 * @property {string | null} id who wrote the note, who is asking, or who the office wants (null: nobody by that name)
 * @property {number} index which note, question or made-up name
 * @property {number} at game time the card came up
 * @property {number} until game time it stops waiting
 * @property {boolean} settled it has its answer; the card is on its way out
 * @property {number | null} reactAt game time the note's writer hears the end of it
 * @property {number} share how much of the note has been read so far, 0 to 1
 * @property {string} said the sentences of it the teacher has finished
 * @property {boolean} byVoice the teacher is expected to say it themselves
 */
/** @type {Aside | null} */
let aside = null;
let nextAt = Infinity;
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

// this many of a note's words, in one sentence, and the sentence is the note being read
const NOTE_WORDS = 2;

/** @param {[number, number]} range */
const within = (range) => range[0] + Math.random() * (range[1] - range[0]);

/** What the card says, in the current language. @param {Aside} a */
function cardText(a) {
  if (a.kind === 'note') return list('note.texts')[a.index] || '';
  return list('asides.asks')[a.index] || '';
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
    if (a.kind === 'note') hint = a.byVoice ? (a.share > 0 ? t('asides.readProgress', { percent: Math.round(a.share * 100) }) : t('asides.readHint')) : '';
    else hint = t(callsByVoice() ? 'asides.answerHint' : 'asides.answerHintKey');
  }
  const kicker = a.kind === 'note' ? t('note.title') : t('asides.asksKicker', { name: name(a.id || '') });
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
  aside = { kind: 'note', id, index, at: now, until: now + WAIT.note, settled: false, reactAt: null, share: 0, said: '', byVoice };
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
  aside = { kind: 'question', id: asker, index: which, at: game.elapsed, until: game.elapsed + WAIT.question, settled: false, reactAt: null, share: 0, said: '', byVoice: callsByVoice() };
  flashPose(asker, 'hand', 2.5);
  studentSays(asker, 'asides.asks', which, { priority: 2 });
  pushLog(t('log.prankAsked', { name: name(asker) }));
  return true;
}

/** The teacher gave the answer the class was waiting for. @param {Aside} a */
function fellForIt(a) {
  if (a.id) studentSays(a.id, 'asides.punchlines', a.index, { yell: true });
  pushLog(t('log.prankFell'));
  laughter(true);
  R.classReacts(S.game, S.game.tuning.asideHowl);
  settle(a);
}

/**
 * The teacher thinks better of it: the note goes back in a pocket, unread. (Not once the reading
 * has started.) Returns whether there was a note to put away.
 */
export function skipNote() {
  const a = aside;
  if (!a || a.kind !== 'note' || a.settled || a.reactAt !== null) return false;
  pushLog(t('log.noteSkipped'));
  aside = null;
  draw();
  emit('rulesChanged');
  return true;
}

/* ---------------- the teacher speaks, or doesn't ---------------- */

/**
 * @param {string} heard a sentence of the teacher's, as far as it has got
 * @param {boolean} done ...or the whole of it
 */
function onHeard(heard, done) {
  const a = aside;
  if (!a || a.settled) return false;
  if (a.kind === 'note') {
    if (!a.byVoice || a.reactAt !== null) return false;
    // a note may take several breaths to read: what has been read of it so far adds up. Something
    // else said meanwhile (a name across the room) has none of the note's words in it, and isn't
    // the note.
    const text = cardText(a);
    const words = text.split(/\s+/).length;
    if (shareSaid(heard, text) * words < Math.min(NOTE_WORDS, words)) return false;
    const sofar = a.said + ' ' + heard;
    a.share = Math.max(a.share, shareSaid(sofar, text));
    if (done) a.said = sofar;
    if (a.share >= READ_ENOUGH || (done && a.share >= READ_ENOUGH * 0.6)) readByTheTeacher(a);
    else if (done) pushLog(t('log.noteMumbled'));
    return true;
  }
  if (!saidAnyOf(heard, answersTo(a.index))) return false;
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
  speak(TEACHER_VOICE, list('asides.replies')[a.index] || '', { priority: 2 });
  fellForIt(a);
  return true;
}

// Nobody said anything, and the card has waited long enough.
/** @param {Aside} a */
function timedOut(a) {
  if (a.kind === 'note') {
    readByTheGame(a, cardText(a));
    return;
  }
  pushLog(t('log.prankDodged', { name: name(a.id || '') }));
  R.classReacts(S.game, -S.game.tuning.asideSettle);
  settle(a, 0);
}

/**
 * Brings one on (the game does, between other things; so do the tests).
 * @param {'question'} kind
 * @param {{index?: number}} [options]
 */
export function startAside(kind, { index } = {}) {
  if (!S.running || S.game.phase === 'over' || kind !== 'question' || (aside && !aside.settled)) return false;
  const started = ask(index);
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
    startAside('question');
    nextAt = game.elapsed + within(/** @type {[number, number]} */ (BETWEEN));
  }
}

/** A new period. */
export function clearAsides() {
  aside = null;
  nextAt = Infinity;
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
  return aside && { kind: aside.kind, id: aside.id, index: aside.index, settled: aside.settled, text: cardText(aside) };
}

export function setupAsides() {
  onPhrase(onHeard);
  onCallKey(onKey);
}

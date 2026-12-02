// The moment in a lesson when the teacher has to say something out loud that isn't a name: a
// confiscated note, read to the class word for word, in the teacher's own voice.
// A card on screen shows the note. With a microphone the teacher reads it out themselves
// (call.js); without one, the game's voice reads it for them.
import { ROOM, STUDENTS } from './data.js';
import { S } from './session.js';
import { el, setText } from './dom.js';
import { currentLanguage, lookup, t } from './strings.js';
import { pushLog } from './log.js';
import { play } from './audio.js';
import { speak } from './voice.js';
import { TEACHER_VOICE } from './clips.js';
import { callsByVoice, onCallKey, onPhrase } from './call.js';
import { shareSaid } from './hearing.js';
import { studentSays } from './shout.js';
import { NOTES, answers } from './notes.js';
import { afterNoteSlot } from './clips.js';
import { keyLabelsVersion } from './keys.js';
import { emit } from './bus.js';

const WAIT = 14; // seconds of play the card waits for the teacher
const READ_ENOUGH = 0.7; // the share of a note's words that counts as having read it

/**
 * @typedef {object} Aside
 * @property {string} id who was caught passing the note (its author is in notes.js)
 * @property {number} index which note
 * @property {number} at game time the card came up
 * @property {number} until game time it stops waiting
 * @property {boolean} settled it has been read; the card is on its way out
 * @property {number | null} reactAt game time the note's writer hears the end of it
 * @property {number} share how much of the note has been read so far, 0 to 1
 * @property {string} said the sentences of it the teacher has finished
 * @property {boolean} byVoice the teacher is expected to say it themselves
 */
/** @type {Aside | null} */
let aside = null;
let drawn = '';

/** @param {string} key @returns {string[]} */
function list(key) {
  const value = lookup(key);
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
}

// this many of a note's words, in one sentence, and the sentence is the note being read
const NOTE_WORDS = 2;

/** What the card says, in the current language. @param {Aside} a */
function cardText(a) {
  return list('note.texts')[a.index] || '';
}

function draw() {
  const a = aside;
  if (!a) {
    if (!el.noteCard.hidden) el.noteCard.hidden = true;
    drawn = '';
    return;
  }
  let hint = '';
  if (!a.settled && a.byVoice) hint = a.share > 0 ? t('asides.readProgress', { percent: Math.round(a.share * 100) }) : t('asides.readHint');
  const now = [a.id, a.index, hint, currentLanguage(), keyLabelsVersion()].join('|');
  if (now === drawn) return;
  drawn = now;
  setText(el.noteKicker, t('note.title'));
  setText(el.noteText, cardText(a));
  setText(el.noteHint, hint);
  el.noteHint.hidden = !hint;
  el.noteCard.hidden = false;
}

/** The note has been read: the card stays up a moment longer and goes. @param {Aside} a @param {number} linger */
function settle(a, linger) {
  a.settled = true;
  a.until = S.game.elapsed + linger;
  emit('rulesChanged');
}

// the middle of the desks: where the class as a whole is heard from
const DESKS = { x: 0, z: (ROOM.rowsZ[0] + ROOM.rowsZ[ROOM.rowsZ.length - 1]) / 2 };

// The class laughing, from where they sit.
function laughter() {
  if (!STUDENTS.some((s) => !S.game.students[s.id].removed)) return;
  play('laughClass', { from: DESKS });
}

/* ---------------- the note ---------------- */

// The note has been read out, and whoever it concerns has something to say: the author of one
// about the substitute doubles down, the author of a boast owns it, and the one a roast was about
// fires back (notes.js says which, and the lines are `note.after` in the string tables). Nobody
// is embarrassed. One who is no longer in the room says nothing.
/** @param {Aside} a */
function afterNote(a) {
  const note = NOTES[a.index];
  if (!note) return;
  const who = answers(note), st = S.game.students[who.id];
  if (!st || st.removed) return;
  const key = 'note.after.' + who.list + '.' + who.id;
  const count = list(key).length;
  if (!count) return;
  const line = Math.min(count - 1, Math.floor(Math.random() * count));
  studentSays(who.id, key, line, { priority: 2, yell: true, slot: afterNoteSlot(who.list, line) });
}

/**
 * A note somebody was caught passing goes up for everyone to see. With a microphone the teacher
 * reads it out themselves; otherwise their voice reads it at once. Either way what its author
 * (or its target) has to say about it follows the reading.
 * @param {string} id who was passing it
 * @param {string} text
 * @param {number} index which of the notes it is
 */
export function readNote(id, text, index) {
  const now = S.game.elapsed;
  const byVoice = callsByVoice();
  aside = { id, index, at: now, until: now + WAIT, settled: false, reactAt: null, share: 0, said: '', byVoice };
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
  afterNote(a);
  laughter();
  settle(a, 4);
}

/**
 * The teacher thinks better of it: the note goes back in a pocket, unread. (Not once the reading
 * has started.) Returns whether there was a note to put away.
 */
export function skipNote() {
  const a = aside;
  if (!a || a.settled || a.reactAt !== null) return false;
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
  if (!a || a.settled || !a.byVoice || a.reactAt !== null) return false;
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

// Without a microphone: a press of the call key reads the note.
function onKey() {
  const a = aside;
  if (!a || a.settled) return false;
  // (the microphone gave out with the note half read: the game reads the rest)
  if (a.reactAt === null) readByTheGame(a, cardText(a));
  return true;
}

/** Whether a note is waiting for the teacher to read it out (the call button shows for it). */
export function asideWaiting() {
  return !!aside && !aside.settled && aside.byVoice;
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
      afterNote(a);
    }
    if (game.elapsed >= a.until) {
      if (a.settled) aside = null;
      // (nobody read it out, and the card has waited long enough: the game does)
      else readByTheGame(a, cardText(a));
    }
    draw();
  }
}

/** A new period. */
export function clearAsides() {
  aside = null;
  draw();
}

/** After a change of language, or of the keyboard's key names. */
export function refreshAside() {
  drawn = '';
  draw();
}

/** What is on the card (for the tests). */
export function asideNow() {
  return aside && { id: aside.id, index: aside.index, settled: aside.settled, text: cardText(aside), note: NOTES[aside.index] || null };
}

export function setupAsides() {
  onPhrase(onHeard);
  onCallKey(onKey);
}

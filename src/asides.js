// The moment in a lesson when the teacher has to say something out loud that isn't a name: a
// confiscated note, read to the class word for word, in the teacher's own voice.
// A card on screen shows the note. With a microphone the teacher reads it out themselves
// (call.js); without one, the game's voice reads it for them. Then comes what the note sets off
// in the room: a line from whoever wrote it, or a short scene (notes.js says which).
import { ROOM, STUDENTS } from './data.js';
import * as R from './rules.js';
import { S } from './session.js';
import { el, setText } from './dom.js';
import { currentLanguage, lookup, t } from './strings.js';
import { pushLog } from './log.js';
import { play } from './audio.js';
import { speak, speaking } from './voice.js';
import { TEACHER_VOICE } from './clips.js';
import { callsByVoice, onCallKey, onPhrase } from './call.js';
import { shareSaid } from './hearing.js';
import { studentSays } from './shout.js';
import { NOTES, castOf } from './notes.js';
import { afterNoteSlot } from './clips.js';
import { LINE_PATIENCE, askSeconds } from './lecture.js';
import { flashPose } from './world.js';
import { keyLabelsVersion } from './keys.js';
import { emit } from './bus.js';

const WAIT = 14; // seconds of play the card waits for the teacher
const READ_ENOUGH = 0.7; // the share of a note's words that counts as having read it
// What a note sets off, in seconds: the longest the room waits for the teacher's own voice to
// finish the reading; the least a line is given; the breath between one line and the next; and
// how long after the last of a scene the class stays quiet.
const SCENE = { reading: 6, least: 0.6, breath: 0.3, hush: 0.5 };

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

/** Whether a student is still in the room. @param {string} id */
function here(id) {
  const st = S.game.students[id];
  return !!st && !st.removed;
}

/**
 * The class laughing, from where they sit: `sound` is which laugh, and `seconds` how much of it
 * (the whole of it, if it is no longer than that).
 * @param {'laughClass' | 'laughBig'} [sound]
 * @param {number} [seconds]
 */
function laughter(sound = 'laughClass', seconds = 0) {
  if (!STUDENTS.some((s) => here(s.id))) return;
  play(sound, { from: DESKS, ...(seconds > 0 ? { dur: seconds, fadeOut: Math.min(0.8, seconds / 3) } : {}) });
}

/* ---------------- what the note sets off ---------------- */

/**
 * A note's scene, as it is played (notes.js has what is in it): one thing at a time, and a line
 * is said to its end before the next thing begins.
 * @typedef {object} Scene
 * @property {number} index which note
 * @property {import('./notes.js').Beat[]} beats
 * @property {number} beat which of them is going on (-1: it has not begun)
 * @property {number} at game time it was last looked at
 * @property {number} t seconds into the beat that is going on
 * @property {number} end when that one is over, in seconds of its own
 * @property {string | null} talker who is saying it, while their voice is still to be waited for
 */
/** @type {Scene | null} */
let scene = null;

// The note has been read out, and now the room has its say: the author of one about the
// substitute doubles down, the author of a boast owns it, the one a roast was about fires back,
// and Steve's two are scenes of their own (notes.js). With anybody the scene needs no longer in
// the room, nothing is said.
/** @param {Aside} a @returns {boolean} whether there is a scene */
function afterNote(a) {
  const note = NOTES[a.index];
  if (!note || !castOf(note).every(here)) return false;
  scene = { index: a.index, beats: note.scene, beat: -1, at: S.game.elapsed, t: 0, end: 0, talker: null };
  playScene();
  return true;
}

/** Whether a note's scene has laughter of its own in it. @param {number} index */
function laughsItself(index) {
  const note = NOTES[index];
  return !!note && note.scene.some((beat) => 'laugh' in beat) && castOf(note).every(here);
}

/** The next thing in the scene begins. @param {Scene} sc @param {import('./notes.js').Beat} beat */
function beginBeat(sc, beat) {
  sc.t = 0;
  sc.end = 0;
  sc.talker = null;
  if ('wait' in beat) {
    sc.end = beat.wait;
    return;
  }
  if ('laugh' in beat) {
    laughter(beat.laugh, beat.laugh === 'laughBig' ? beat.seconds + 0.6 : 0);
    // (every head in the room turns to whoever it is, wherever they are, for as long as the laugh)
    const at = beat.at;
    if (at) for (const s of STUDENTS) if (s.id !== at && here(s.id) && !R.entranced(S.game, s.id)) flashPose(s.id, 'gawk', beat.seconds + 0.6, { toward: at, laugh: true });
    sc.end = beat.seconds;
    return;
  }
  const key = 'note.after.' + beat.list + '.' + beat.say;
  const lines = list(key);
  if (!lines.length) return;
  const line = beat.line !== undefined ? Math.min(lines.length - 1, beat.line) : Math.min(lines.length - 1, Math.floor(Math.random() * lines.length));
  // (in a scene of several things a line is not to be talked over; a lone answer is as it always was)
  studentSays(beat.say, key, line, { priority: sc.beats.length > 1 ? 3 : 2, yell: true, slot: afterNoteSlot(beat.list, line) });
  sc.end = askSeconds(lines[line]);
  // (if they are saying it aloud, it is their voice that says when it is over)
  sc.talker = speaking(beat.say) ? beat.say : null;
  if (beat.to) flashPose(beat.say, 'gawk', sc.end + 0.8, { toward: beat.to });
}

// The scene moves on: every frame.
function playScene() {
  const sc = scene, game = S.game;
  if (!sc) return;
  const dt = Math.max(0, game.elapsed - sc.at);
  sc.at = game.elapsed;
  sc.t += dt;
  // while a scene of several things lasts, nobody else makes a sound
  if (sc.beats.length > 1) R.hush(game, SCENE.hush);
  if (sc.talker) {
    // (their voice takes as long as it takes: it is waited for, though not for ever)
    if (speaking(sc.talker) && sc.t < sc.end + LINE_PATIENCE) return;
    sc.end = Math.max(SCENE.least, sc.t + SCENE.breath);
    sc.talker = null;
  }
  while (sc.beat < 0 || sc.t >= sc.end) {
    sc.beat++;
    const beat = sc.beats[sc.beat];
    // (somebody it needs has been taken out of the room meanwhile: it stops where it is)
    if (!beat || !castOf(/** @type {import('./notes.js').Note} */ (NOTES[sc.index])).every(here)) {
      scene = null;
      return;
    }
    beginBeat(sc, beat);
  }
}

/* ---------------- the note ---------------- */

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

/** Whether a note's scene opens on a silence. @param {number} index */
function opensQuiet(index) {
  const note = NOTES[index];
  return !!note && 'wait' in note.scene[0] && castOf(note).every(here);
}

/** The teacher read it out themselves. @param {Aside} a */
function readByTheTeacher(a) {
  pushLog(t(opensQuiet(a.index) ? 'log.noteReadQuiet' : 'log.noteReadOut'));
  // (the class laughs, unless the note's own scene says when they do)
  if (!laughsItself(a.index)) laughter();
  afterNote(a);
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
    scene = null;
    if (aside) {
      aside = null;
      draw();
    }
    return;
  }
  playScene();
  const a = aside;
  if (a) {
    // (read by the game: what follows waits for the teacher's voice to get to the end of it)
    if (a.reactAt !== null && game.elapsed >= a.reactAt && !(speaking(TEACHER_VOICE) && game.elapsed < a.reactAt + SCENE.reading)) {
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
  scene = null;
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

/** What a note that has been read out has set off, and how far it has got (for the tests). */
export function noteSceneNow() {
  return scene && { index: scene.index, beat: scene.beat, beats: scene.beats.length };
}

export function setupAsides() {
  onPhrase(onHeard);
  onCallKey(onKey);
}

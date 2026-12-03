// Hangman with the class. It is the next thing on the plan after Steve's flute solo (or straight
// after attendance, when there is no Steve to give one). The game asks the teacher for a word;
// the teacher types one, walks to the chalkboard and draws it up: a gallows, and a dash for every
// letter. Then the class guesses. A student who has a guess puts a hand up; the teacher calls on
// them (looking at them, or by name) and they say it. Mostly it is a letter. A right one is
// chalked into the word, a wrong one goes in a row underneath and the man gets another piece.
// The class takes every turn of it to heart: a little celebration each at a right letter, out of
// their seats and jumping (with confetti off the board) when they get the word, a slump at a wrong
// letter, and a longer, deeper one when the man is hanged.
// The period carries on underneath all of it: nobody stops misbehaving for a game.
// (The rules of the game itself are in gallows.js, and who does what in a reaction in reactions.js.)
import * as THREE from 'three';
import { ROOM, STUDENTS } from './data.js';
import { S, frozen, name } from './session.js';
import { guessed, has, setHands } from './rules.js';
import { camera, flashPose } from './world.js';
import { chalkOnBoard, seatPosition } from './scene.js';
import { isLeaving, isRoaming } from './roam.js';
import { onName } from './call.js';
import { setPlanLine, soloNow } from './solo.js';
import { studentSaysText } from './shout.js';
import { play } from './audio.js';
import { $ } from './dom.js';
import { keyLabel } from './keys.js';
import { pushLog } from './log.js';
import { currentLanguage, lookup, t } from './strings.js';
import { emit } from './bus.js';
import { maskRude } from './mask.js';
import { PARTS, checkWord, gotInOne, guess, newHangman, pickLetter, plain, shown, solve } from './gallows.js';
import { guessSlots, spellingSlots } from './clips.js';
import { HIT_SPAN, classReaction } from './reactions.js';
import { burstConfetti, confettiNow, resetConfetti, updateConfetti } from './confetti.js';

const SOLOIST = 'steve';
const SETTLE = 2.5; // seconds from the end of the solo to the next thing on the plan
const DRAW = 2.0; // seconds the teacher takes to draw it up
const STROKE = 0.4; // ...and to chalk in a letter, or a piece of the man
const FIRST_HAND = [1.2, 2.2]; // seconds from the last stroke to the first hand going up
const NEXT_HAND = [2.5, 5]; // ...and from one hand to the next
const HANDS = 3; // up at once, at most
const THINKS = 0.9; // seconds between a student saying a letter and the chalk
const SPELLS = 0.4; // ...and that much longer for each letter more, when it is the whole word they are spelling out
const CHALKS = 0.12; // seconds between one letter of a word got in one being chalked in and the next
const HINT = 10; // seconds the pill says how to take a guess
const AFTER = 7; // seconds the finished game stays on the board
const AFTER_LOST = 10; // ...when it was lost: the class takes that harder, and for longer
const WIPED = 5; // ...and the pill says it has been wiped
// a wrong letter is chalked up, and the man's next piece after it, before anybody groans at it:
// the class reacts to what it sees on the board
const SINKS_IN = STROKE * 1.5 + 0.3;
const GROAN = 1.55; // seconds the class's groan at a wrong guess lasts (the recording: assets/sfx/aww.mp3), and the class stays slumped
// a right letter is chalked into the word before anybody celebrates it
const SEEN = STROKE + 0.1;
const YAY = 1.2; // seconds of cheering a right letter gets: a piece of the cheer, and quieter
const CHEER = 4.6; // seconds the cheer for the whole word lasts (the recording: assets/sfx/cheer.mp3), and the class is on its feet
// the man hanged: the groan, then (once whoever had something to say has said it) what a trombone
// thinks of it (the recording: assets/sfx/sadTrombone.mp3), and the class is down for all of it
const TROMBONE_IN = GROAN + 0.8;
const TROMBONE = 4.8;
const BESIDE = 0.45; // metres from the middle of a seat to where its owner stands to jump (characters.js)
const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const BOARD = { x: 0, z: ROOM.frontZ };
const DESKS = { x: 0, z: (ROOM.rowsZ[0] + ROOM.rowsZ[1]) / 2 };
const CHALK = 'rgba(246,241,228,0.95)';
const MISS = 'rgba(242,160,160,0.95)';
const GIVEN = 'rgba(242,185,59,0.95)'; // the letters nobody found, filled in at the end

/** @typedef {'off' | 'ask' | 'toBoard' | 'drawing' | 'playing' | 'won' | 'lost' | 'wiped' | 'done'} Stage */
/**
 * Something chalked on the board (in the board's own 1024 x 512), from `at` seconds on the
 * board's clock, taking `dur` seconds to draw.
 * @typedef {{at: number, dur: number, colour?: string} & ({line: number[]} | {circle: number[]} | {text: string, x: number, y: number, size: number})} Mark
 */

const state = {
  /** @type {Stage} */
  stage: 'off',
  t: 0, // seconds in this stage
  due: 0, // seconds the next thing on the plan has been due (while it waits to be announced)
  /** @type {import('./gallows.js').Hangman | null} */
  game: null,
  /** @type {string | null} why the last word typed would not do */
  refused: null,
  /** @type {Set<string>} who has a hand up */
  hands: new Set(),
  nextHand: 0,
  /** @type {{id: string, letter: string | null, in: number} | null} the guess that has been said and not yet chalked (no letter: it was the whole word) */
  said: null,
  inOne: false, // this is a game where the first student called on gets the whole word
  /** @type {Mark[]} */
  marks: [],
  clock: 0, // the board's clock, seconds
  drawnTo: -1, // the board's clock when it was last painted
  groanIn: 0, // seconds until the class groans at the wrong guess that is being chalked up
  groan: 0, // seconds of the class's groan at a wrong guess still to go
  groans: 0, // how many times they have groaned this period
  cheerIn: 0, // seconds until the class celebrates the right letter that is being chalked in
  tromboneIn: 0, // seconds until the trombone, when the man has been hanged
  /** @type {import('./reactions.js').Part[]} the parts of the class's reaction that have not begun yet */
  parts: [],
  /** @type {Map<string, number>} who is in the middle of their part, and the seconds of it left */
  reacting: new Map(),
  /** @type {{moment: import('./reactions.js').Moment, poses: Record<string, import('./reactions.js').Reaction>} | null} the class's last reaction */
  reaction: null,
  /** @type {Record<import('./reactions.js').Moment, number>} how many of each there have been this period */
  reactions: { hit: 0, won: 0, miss: 0, lost: 0 },
};
/** @type {() => number} the dice (the tests load them) */
let luck = Math.random;
/** @type {() => number} ...and the coin that says whether a game is one where the word is got in one */
let coin = Math.random;
let lastInOne = false; // whether the game before this one was (it is never two running: gallows.js)

/** @param {number[]} range from, to */
function within([a, b]) {
  return a + luck() * (b - a);
}

/** @param {string} key */
function lines(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

/** @param {string[]} list */
function oneOf(list) {
  return list[Math.min(list.length - 1, Math.floor(luck() * list.length))];
}

/** @param {Stage} stage */
function go(stage) {
  state.stage = stage;
  state.t = 0;
  emit('rulesChanged');
}

/* ---------------- the board ---------------- */

/**
 * Where each letter of the word sits on the board.
 * @param {string} word
 * @param {number} i
 */
function slot(word, i) {
  const n = [...word].length;
  const wide = Math.min(72, 600 / n);
  return { x: 700 - (n * wide) / 2 + i * wide, wide };
}

/** The gallows, the title and the dashes, one stroke after another over DRAW seconds. @param {string} word */
function drawingUp(word) {
  /** @type {Mark[]} */
  const marks = [{ text: t('hangman.boardTitle'), x: 700, y: 118, size: 62, at: 0, dur: 0.35 }];
  // the ground, the post, the beam and the rope
  const gallows = [[80, 446, 340, 446], [150, 446, 150, 62], [150, 62, 300, 62], [300, 62, 300, 112]];
  gallows.forEach((line, i) => marks.push({ line, at: 0.35 + i * 0.2, dur: 0.2 }));
  const letters = [...word];
  const each = (DRAW - 1.15) / letters.length;
  letters.forEach((c, i) => {
    if (c === ' ') return;
    const { x, wide } = slot(word, i);
    marks.push({ line: [x + wide * 0.14, 336, x + wide * 0.86, 336], at: 1.15 + i * each, dur: each });
  });
  return marks;
}

/** The six pieces of the man, in the order he gets them. @type {({line: number[]} | {circle: number[]})[]} */
const MAN = [
  { circle: [300, 148, 36] }, { line: [300, 184, 300, 300] }, { line: [300, 214, 252, 268] }, { line: [300, 214, 348, 268] },
  { line: [300, 300, 258, 376] }, { line: [300, 300, 342, 376] },
];

/** A letter of the word, chalked onto its dash. @param {string} word @param {number} i @param {string} [colour] @returns {Mark} */
function letterMark(word, i, colour) {
  const { x, wide } = slot(word, i);
  return { text: [...word][i], x: x + wide / 2, y: 322, size: Math.min(70, wide * 0.98), at: state.clock, dur: STROKE, colour };
}

/** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h */
function paint(ctx, w, h) {
  ctx.save();
  ctx.scale(w / 1024, h / 512);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const mark of state.marks) {
    const k = Math.max(0, Math.min(1, (state.clock - mark.at) / mark.dur));
    if (k <= 0) continue;
    const colour = mark.colour || CHALK;
    // (chalk: a thick line, and a thinner, fainter one beside it where the stick dragged)
    for (const [width, alpha, shift] of [[8, 1, 0], [3, 0.35, 5]]) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      if ('line' in mark) {
        const [x0, y0, x1, y1] = mark.line;
        ctx.beginPath();
        ctx.moveTo(x0 + shift, y0 + shift * 0.4);
        ctx.lineTo(x0 + (x1 - x0) * k + shift, y0 + (y1 - y0) * k + shift * 0.4);
        ctx.stroke();
      } else if ('circle' in mark) {
        const [x, y, r] = mark.circle;
        ctx.beginPath();
        ctx.arc(x + shift * 0.4, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if ('text' in mark) {
      // written from left to right
      ctx.font = '700 ' + mark.size + 'px Fredoka, sans-serif';
      const wide = ctx.measureText(mark.text).width;
      ctx.save();
      ctx.beginPath();
      ctx.rect(mark.x - wide / 2 - 4, mark.y - mark.size, (wide + 8) * k, mark.size * 1.4);
      ctx.clip();
      ctx.fillStyle = colour;
      ctx.fillText(mark.text, mark.x, mark.y);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Paints the board again while there is chalk still moving on it. */
function repaint() {
  const busy = state.marks.some((mark) => state.drawnTo < mark.at + mark.dur && state.clock >= mark.at);
  if (!busy) return;
  state.drawnTo = state.clock;
  chalkOnBoard(paint);
}

/* ---------------- the word ---------------- */

/** The field the word is typed into, and the box it sits in. */
function field() {
  return { box: $('hangmanBox'), input: $('hangmanWord', HTMLInputElement) };
}

/**
 * The teacher has typed a word. Returns whether it will do.
 * @param {string} text
 */
function offerWord(text) {
  if (state.stage !== 'ask') return false;
  const checked = checkWord(text);
  // (the word goes up on the board and into the log: a rude one is turned down, as mask.js would hide it)
  const refused = !checked.ok ? checked.reason : maskRude(checked.word) !== checked.word ? 'rude' : null;
  if (!checked.ok || refused) {
    state.refused = refused;
    emit('rulesChanged');
    return false;
  }
  state.refused = null;
  state.game = newHangman(checked.word);
  pushLog(t('log.hangmanWord', { count: checked.word.replace(/ /g, '').length }));
  go('toBoard');
  return true;
}

/* ---------------- the chalkboard ---------------- */

const boardAt = new THREE.Vector3(0, 1.7, ROOM.frontZ + 0.03);
/** @type {{id: 'board', position: THREE.Vector3}[]} */
const THINGS = [{ id: 'board', position: boardAt }];

/** The board, while it is waiting to be drawn on: something the teacher can look at and use from anywhere along it. */
export function boardThings() {
  if (state.stage !== 'toBoard') return [];
  boardAt.x = Math.max(-1.9, Math.min(1.9, camera.position.x));
  return THINGS;
}

/** The teacher draws it up: the gallows, and a dash for each letter. */
export function drawItUp() {
  const game = state.game;
  if (state.stage !== 'toBoard' || !game || !S.running) return;
  state.clock = 0;
  state.drawnTo = -1;
  state.marks = drawingUp(game.word);
  play('chalkDraw', { from: BOARD });
  pushLog(t('log.hangmanDrawn', { count: game.word.replace(/ /g, '').length }));
  go('drawing');
}

/* ---------------- the guessing ---------------- */

/** Whether a student is in a state to play: in their seat, marked present, and behaving. @param {string} id */
function playing(id) {
  const game = S.game, st = game.students[id];
  return !!st && !st.removed && !st.detained && !st.active && !st.atDesk && !st.up && !isRoaming(id) && !isLeaving(id)
    && !game.attendance.remaining.includes(id) && !(game.throw && game.throw.id === id) && !S.floored.has(id);
}

/** Whether this student has a hand up for the teacher to call on. @param {string} id */
export function handUp(id) {
  return state.stage === 'playing' && !state.said && state.hands.has(id);
}

/**
 * The teacher calls on a student with a hand up, and they say their guess.
 * @param {string} id
 */
export function callOn(id) {
  const game = state.game;
  if (!handUp(id) || !game || !S.running) return false;
  state.hands.delete(id);
  pushLog(t('log.hangmanCalled', { name: name(id) }));
  if (state.inOne && !game.tried.length) {
    // the first one called on, in a game where it is got in one: the whole word, spelled out.
    // (In their own recordings of the letters when they have them all, one after another: there
    // is no recording of a word the teacher has only just typed)
    state.inOne = false;
    const letters = [...game.word].filter((c) => c !== ' ');
    // (written as the guess that is a letter and nothing else is written: "E!", so "T-E-A!")
    const bare = lines('hangman.guess').find((line) => !/\p{L}/u.test(line.split('{letter}')[0])) || '{letter}!';
    studentSaysText(id, bare.replace('{letter}', letters.join('-')), { slots: spellingSlots(letters.map(plain)) });
    state.said = { id, letter: null, in: THINKS + SPELLS * (letters.length - 1) };
    emit('rulesChanged');
    return true;
  }
  const letter = pickLetter(game, currentLanguage(), luck);
  if (!letter) return false;
  // (said from their own recordings when they have them: what comes before the letter, and the letter)
  const guesses = lines('hangman.guess'), which = Math.min(guesses.length - 1, Math.floor(luck() * guesses.length));
  studentSaysText(id, (guesses[which] || '{letter}').replace('{letter}', letter), { slots: guessSlots(which, letter) });
  state.said = { id, letter, in: THINKS };
  emit('rulesChanged');
  return true;
}

/** Whether the floor beside a seat is in use: the teacher is standing there. @param {import('./reactions.js').Player} p @param {number} side */
function besideTaken(p, side) {
  const seat = seatPosition(p);
  return Math.hypot(camera.position.x - (seat.x + side * BESIDE), camera.position.z - seat.z) < 0.7;
}

/**
 * The class reacts to what is on the board: everybody who is playing gets a part in it
 * (reactions.js), which begins when its moment comes (see playParts).
 * @param {import('./reactions.js').Moment} moment
 * @param {number} span seconds it lasts
 */
function classReacts(moment, span) {
  const players = STUDENTS.filter((s) => playing(s.id)).map((s) => ({ id: s.id, ...S.game.seats[s.id] }));
  state.parts = classReaction(moment, players, luck, { span, still: lessMotion.matches, taken: besideTaken });
  state.reaction = { moment, poses: Object.fromEntries(state.parts.map((part) => [part.id, part.pose])) };
  state.reactions[moment]++;
}

/** Each student's part in the class's reaction begins when its moment comes, and is over when they find something else to do. @param {number} dt */
function playParts(dt) {
  for (const [id, left] of state.reacting) {
    if (!playing(id)) flashPose(id, 'calm', 0);
    if (left <= dt || !playing(id)) state.reacting.delete(id);
    else state.reacting.set(id, left - dt);
  }
  for (const part of state.parts) {
    part.at -= dt;
    if (part.at > 0 || !playing(part.id)) continue;
    flashPose(part.id, part.pose, part.span, part);
    state.reacting.set(part.id, part.span);
  }
  state.parts = state.parts.filter((part) => part.at > 0);
}

/**
 * A wrong guess: the whole class is disappointed, out loud, and the air goes out of every one of
 * them who is playing for as long as the groan lasts (hands that were up come down with it, and
 * go back up afterwards). Each takes it their own way: a head on the desk, a face in a hand, arms
 * thrown up.
 * If it was the last piece of the man, they take it harder and for longer, and a trombone has
 * the last word.
 */
function groan() {
  const lost = state.stage === 'lost';
  play('aww', { from: DESKS });
  state.groan = GROAN;
  state.groans++;
  if (lost) state.tromboneIn = TROMBONE_IN;
  classReacts(lost ? 'lost' : 'miss', lost ? TROMBONE_IN + TROMBONE : GROAN);
}

/**
 * A right letter, chalked in: a quick cheer, and a little celebration each. If it was the last
 * one, the whole cheer: the class is out of its seats and jumping for as long as it lasts, and
 * the board throws confetti (unless less motion is wanted: then every hand goes up, and stays in its seat).
 */
function cheer() {
  if (state.stage === 'won') {
    play('cheer', { from: DESKS });
    classReacts('won', CHEER);
    if (!lessMotion.matches) burstConfetti(CHEER + 1.5);
  } else {
    // (the recording swells for its first second: the little cheer is cut from just after that)
    play('cheer', { from: DESKS, loud: 0.1, dur: YAY, skip: 0.6, fadeIn: 0.06 });
    classReacts('hit', HIT_SPAN);
  }
}

/** The guess that was said is chalked up: into the word, or into the row of misses with another piece of the man. */
function chalkUp() {
  const game = state.game, said = state.said;
  state.said = null;
  if (!game || !said) return;
  if (!said.letter) {
    // the whole word, and they were right: every letter of it goes in, one after another, and
    // that is the game (the cheer waits for the last of them)
    const filled = solve(game);
    if (!filled) return;
    guessed(S.game, true);
    play('chalk', { from: BOARD });
    filled.forEach((i, n) => state.marks.push({ ...letterMark(game.word, i), at: state.clock + n * CHALKS }));
    pushLog(t('log.hangmanInOne', { name: name(said.id), word: game.word }));
    state.cheerIn = SEEN + (filled.length - 1) * CHALKS;
    state.hands.clear();
    pushLog(t('log.hangmanWon', { word: game.word }));
    go('won');
    return;
  }
  const places = guess(game, said.letter);
  if (!places) return;
  // (what a letter does to the mood of the room, on a day when it does anything: rules.js)
  guessed(S.game, places.length > 0);
  play('chalk', { from: BOARD });
  if (places.length) {
    for (const i of places) state.marks.push(letterMark(game.word, i));
    pushLog(t('log.hangmanHit', { letter: said.letter }));
    state.cheerIn = SEEN;
  } else {
    const n = game.misses.length;
    state.marks.push({ text: said.letter, x: 452 + (n - 1) * 64, y: 456, size: 52, at: state.clock, dur: STROKE, colour: MISS });
    state.marks.push({ ...MAN[n - 1], at: state.clock + STROKE * 0.5, dur: STROKE });
    pushLog(t('log.hangmanMiss', { letter: said.letter }));
    state.groanIn = SINKS_IN;
  }
  if (game.status === 'won') {
    state.hands.clear();
    pushLog(t('log.hangmanWon', { word: game.word }));
    go('won');
  } else if (game.status === 'lost') {
    state.hands.clear();
    // the letters nobody found are filled in
    shown(game).forEach((c, i) => { if (c === null) state.marks.push({ ...letterMark(game.word, i, GIVEN), at: state.clock + 0.8 }); });
    pushLog(t('log.hangmanLost', { word: game.word }));
    go('lost');
  }
}

/** @param {number} dt */
function takeGuesses(dt) {
  // a hand comes down when its owner finds something better to do
  for (const id of state.hands) if (!playing(id)) state.hands.delete(id);
  state.nextHand -= dt;
  if (state.nextHand <= 0) {
    state.nextHand = within(NEXT_HAND);
    const ready = STUDENTS.map((s) => s.id).filter((id) => playing(id) && !state.hands.has(id) && !(state.said && state.said.id === id));
    if (ready.length && state.hands.size < HANDS) {
      state.hands.add(oneOf(ready));
      emit('rulesChanged');
    }
  }
  if (state.said) {
    state.said.in -= dt;
    if (state.said.in <= 0) chalkUp();
  }
}

/* ---------------- every frame ---------------- */

/** Whether the next thing on the plan is due: the solo is over, or there is never going to be one. */
function due() {
  const game = S.game;
  if (!has(game, 'hangman')) return false;
  const solo = soloNow().stage;
  if (solo === 'done') return true;
  const soloist = game.students[SOLOIST];
  // (...or it is a day of the school week with no solo on its plan)
  return solo === 'off' && game.phase === 'lesson' && (!has(game, 'solo') || !soloist || soloist.removed || soloist.detained);
}

/** What the pill says the plan wants now. */
function planLine() {
  const game = state.game;
  switch (state.stage) {
    case 'ask': return state.refused ? t('hangman.refuse.' + state.refused) : t('hangman.ask');
    case 'toBoard': return t('hangman.toBoard', { helpKey: keyLabel('help') });
    case 'playing': return state.t < HINT ? t('hangman.play', { helpKey: keyLabel('help') }) : null;
    case 'won': return game ? t('hangman.won', { word: game.word }) : null;
    case 'lost': return game ? t('hangman.lost', { word: game.word }) : null;
    case 'wiped': return t('hangman.wiped');
    default: return null;
  }
}

/** @param {number} dt seconds of play since the last frame (0 while the game is held) */
export function updateHangman(dt) {
  const { box, input } = field();
  const live = S.running && S.game.phase !== 'over';
  const asking = live && state.stage === 'ask' && !frozen();
  if (box.hidden === asking) box.hidden = !asking;
  if (!asking && document.activeElement === input) input.blur();
  setPlanLine(live ? planLine() : null);
  // (the rules are told whose hand is up: on some days nothing sets them off while it is)
  if (S.game.hands.length || state.hands.size) setHands(S.game, live && state.stage === 'playing' ? state.hands : []);
  if (!live) resetConfetti();
  if (!live || frozen()) return;
  state.t += dt;
  updateConfetti(dt);

  switch (state.stage) {
    case 'off':
      state.due = due() ? state.due + dt : 0;
      if (state.due >= SETTLE) {
        pushLog(t('log.hangmanNext'));
        go('ask');
      }
      break;
    case 'drawing':
      if (state.t >= DRAW) {
        state.nextHand = within(FIRST_HAND);
        // (settled now, before anybody has a hand up: whether this is a game got in one)
        state.inOne = lastInOne = gotInOne(lastInOne, coin);
        go('playing');
      }
      break;
    case 'playing':
      takeGuesses(dt);
      break;
    case 'won': case 'lost':
      if (state.t >= (state.stage === 'lost' ? AFTER_LOST : AFTER)) {
        // the board goes back to how the regular teacher left it
        state.marks = [];
        chalkOnBoard(null);
        pushLog(t('log.hangmanWiped'));
        go('wiped');
      }
      break;
    case 'wiped':
      if (state.t >= WIPED) go('done');
      break;
    default: break;
  }
  // the chalk moves, and the hands stay up, for as long as the game is on the board
  if (state.marks.length) {
    state.clock += dt;
    repaint();
  }
  // the wrong letter is on the board now: the class takes it in, and groans
  if (state.groanIn > 0) {
    state.groanIn -= dt;
    if (state.groanIn <= 0) groan();
  }
  state.groan = Math.max(0, state.groan - dt);
  // ...and a right one: they celebrate it (all the more if it was the last)
  if (state.cheerIn > 0) {
    state.cheerIn -= dt;
    if (state.cheerIn <= 0) cheer();
  }
  if (state.tromboneIn > 0) {
    state.tromboneIn -= dt;
    if (state.tromboneIn <= 0 && state.stage === 'lost') play('sadTrombone');
  }
  playParts(dt);
  // (...except while they are in the middle of all that: nobody holds a hand up through it)
  for (const id of state.hands) if (!state.reacting.has(id)) flashPose(id, 'hand', 0.3);
}

/** A new period: nothing on the board, nothing on the plan yet. */
export function resetHangman() {
  state.stage = 'off';
  state.t = state.due = state.clock = state.groan = state.groanIn = state.groans = state.cheerIn = state.tromboneIn = 0;
  state.parts = [];
  state.reacting.clear();
  state.reaction = null;
  state.reactions = { hit: 0, won: 0, miss: 0, lost: 0 };
  resetConfetti();
  state.drawnTo = -1;
  state.game = null;
  state.refused = null;
  state.hands.clear();
  state.said = null;
  state.inOne = false;
  state.marks = [];
  chalkOnBoard(null);
  setPlanLine(null);
  const { box, input } = field();
  box.hidden = true;
  input.value = '';
}

/** What the game of hangman is up to (for the tests). */
export function hangmanNow() {
  const game = state.game;
  return {
    stage: state.stage,
    refused: state.refused,
    word: game ? game.word : null,
    shown: game ? shown(game) : [],
    tried: game ? [...game.tried] : [],
    misses: game ? [...game.misses] : [],
    parts: PARTS,
    hands: [...state.hands],
    said: state.said ? { ...state.said } : null,
    inOne: state.inOne,
    marks: state.marks.length,
    groan: state.groan,
    groans: state.groans,
    reaction: state.reaction ? { moment: state.reaction.moment, poses: { ...state.reaction.poses } } : null,
    reactions: { ...state.reactions },
    reacting: [...state.reacting.keys()],
    confetti: confettiNow(),
  };
}

/** Loads the dice (for the tests); null gives them back. @param {(() => number) | null} rng */
export function hangmanLuck(rng) {
  luck = rng || Math.random;
}

/**
 * Loads the coin that says whether a game is one where the word is got in one (for the tests),
 * and forgets what the last game was; null gives it back.
 * @param {(() => number) | null} rng
 */
export function hangmanCoin(rng) {
  coin = rng || Math.random;
  lastInOne = false;
}

export function setupHangman() {
  // a student's name, while they have a hand up, calls on them (and is not a shout across the room)
  onName((id) => callOn(id));
  const { input } = field();
  input.addEventListener('keydown', (e) => {
    // (the keys typed here are letters of the word, not the game's controls)
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      if (offerWord(input.value)) input.value = '';
    } else if (e.key === 'Escape') {
      e.preventDefault();
      input.blur();
    }
  });
  input.addEventListener('keyup', (e) => e.stopPropagation());
  // Enter starts typing the word (unless there is a student at the desk to be typed to)
  window.addEventListener('keydown', (e) => {
    // (...or the teacher is at their computer: Enter is the computer's)
    if (e.key !== 'Enter' || state.stage !== 'ask' || !S.running || frozen() || S.computerOpen || document.activeElement === input) return;
    e.preventDefault();
    input.focus();
  });
}

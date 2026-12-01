// Hangman with the class. It is the next thing on the plan after Steve's flute solo (or straight
// after attendance, when there is no Steve to give one). The game asks the teacher for a word;
// the teacher types one, walks to the chalkboard and draws it up: a gallows, and a dash for every
// letter. Then the class guesses. A student who has a guess puts a hand up; the teacher calls on
// them (looking at them, or by name) and they say it. Mostly it is a letter. A right one is
// chalked into the word, a wrong one goes in a row underneath and the man gets another piece.
// The period carries on underneath all of it: nobody stops misbehaving for a game.
// (The rules of the game itself are in gallows.js.)
import * as THREE from 'three';
import { ROOM, STUDENTS } from './data.js';
import { S, frozen, name } from './session.js';
import { camera, flashPose } from './world.js';
import { chalkOnBoard } from './scene.js';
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
import { PARTS, checkWord, guess, newHangman, pickLetter, shown } from './gallows.js';

const SOLOIST = 'steve';
const SETTLE = 2.5; // seconds from the end of the solo to the next thing on the plan
const DRAW = 2.0; // seconds the teacher takes to draw it up
const STROKE = 0.4; // ...and to chalk in a letter, or a piece of the man
const FIRST_HAND = [1.2, 2.2]; // seconds from the last stroke to the first hand going up
const NEXT_HAND = [2.5, 5]; // ...and from one hand to the next
const HANDS = 3; // up at once, at most
const THINKS = 0.9; // seconds between a student saying a letter and the chalk
const USELESS = 0.22; // how often what a student has to say is no use at all
const HINT = 10; // seconds the pill says how to take a guess
const AFTER = 7; // seconds the finished game stays on the board
const WIPED = 5; // ...and the pill says it has been wiped
// a wrong letter is chalked up, and the man's next piece after it, before anybody groans at it:
// the class reacts to what it sees on the board
const SINKS_IN = STROKE * 1.5 + 0.3;
const GROAN = 1.55; // seconds the class's groan at a wrong guess lasts (the recording: assets/sfx/aww.mp3), and the class stays slumped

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
  /** @type {{id: string, letter: string | null, in: number} | null} the guess that has been said and not yet chalked */
  said: null,
  /** @type {{id: string, in: number} | null} who is about to say what they thought it was */
  thought: null,
  /** @type {Mark[]} */
  marks: [],
  clock: 0, // the board's clock, seconds
  drawnTo: -1, // the board's clock when it was last painted
  groanIn: 0, // seconds until the class groans at the wrong guess that is being chalked up
  groan: 0, // seconds of the class's groan at a wrong guess still to go
  groans: 0, // how many times they have groaned this period
};
/** @type {() => number} the dice (the tests load them) */
let luck = Math.random;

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
  const noUse = lines('hangman.useless.' + id);
  const letter = noUse.length && luck() >= 1 - USELESS ? null : pickLetter(game, currentLanguage(), luck);
  studentSaysText(id, letter ? oneOf(lines('hangman.guess')).replace('{letter}', letter) : oneOf(noUse));
  state.said = { id, letter, in: THINKS };
  emit('rulesChanged');
  return true;
}

/**
 * A wrong guess: the whole class is disappointed, out loud, and the air goes out of every one of
 * them who is playing for as long as the groan lasts (hands that were up come down with it, and
 * go back up afterwards).
 */
function groan() {
  play('aww', { from: DESKS });
  state.groan = GROAN;
  state.groans++;
  for (const s of STUDENTS) if (playing(s.id)) flashPose(s.id, 'deflated', GROAN);
}

/** The guess that was said is chalked up: into the word, or into the row of misses with another piece of the man. */
function chalkUp() {
  const game = state.game, said = state.said;
  state.said = null;
  if (!game || !said) return;
  if (!said.letter) {
    pushLog(t('log.hangmanNoUse', { name: name(said.id) }));
    return;
  }
  const places = guess(game, said.letter);
  if (!places) return;
  play('chalk', { from: BOARD });
  if (places.length) {
    for (const i of places) state.marks.push(letterMark(game.word, i));
    pushLog(t('log.hangmanHit', { letter: said.letter }));
  } else {
    const n = game.misses.length;
    state.marks.push({ text: said.letter, x: 452 + (n - 1) * 64, y: 456, size: 52, at: state.clock, dur: STROKE, colour: MISS });
    state.marks.push({ ...MAN[n - 1], at: state.clock + STROKE * 0.5, dur: STROKE });
    pushLog(t('log.hangmanMiss', { letter: said.letter }));
    state.groanIn = SINKS_IN;
  }
  if (game.status === 'won') {
    state.hands.clear();
    play('cheer', { from: DESKS });
    // every hand in the room goes up
    for (const s of STUDENTS) if (playing(s.id)) flashPose(s.id, 'hand', 1.8);
    pushLog(t('log.hangmanWon', { word: game.word }));
    go('won');
  } else if (game.status === 'lost') {
    state.hands.clear();
    // the letters nobody found are filled in, and somebody says what they thought it was
    shown(game).forEach((c, i) => { if (c === null) state.marks.push({ ...letterMark(game.word, i, GIVEN), at: state.clock + 0.8 }); });
    const sore = STUDENTS.map((s) => s.id).filter(playing);
    if (sore.length) state.thought = { id: oneOf(sore), in: 1.6 };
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
  const solo = soloNow().stage;
  if (solo === 'done') return true;
  const soloist = game.students[SOLOIST];
  return solo === 'off' && game.phase === 'lesson' && (!soloist || soloist.removed || soloist.detained);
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
  if (!live || frozen()) return;
  state.t += dt;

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
        go('playing');
      }
      break;
    case 'playing':
      takeGuesses(dt);
      break;
    case 'won': case 'lost':
      if (state.thought) {
        state.thought.in -= dt;
        if (state.thought.in <= 0) {
          if (playing(state.thought.id)) studentSaysText(state.thought.id, oneOf(lines('hangman.thought')));
          state.thought = null;
        }
      }
      if (state.t >= AFTER) {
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
  // (...except while the class is groaning: nobody holds a hand up through that)
  state.groan = Math.max(0, state.groan - dt);
  if (state.groan <= 0) for (const id of state.hands) flashPose(id, 'hand', 0.3);
}

/** A new period: nothing on the board, nothing on the plan yet. */
export function resetHangman() {
  state.stage = 'off';
  state.t = state.due = state.clock = state.groan = state.groanIn = state.groans = 0;
  state.drawnTo = -1;
  state.game = null;
  state.refused = null;
  state.hands.clear();
  state.said = state.thought = null;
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
    marks: state.marks.length,
    groan: state.groan,
    groans: state.groans,
  };
}

/** Loads the dice (for the tests); null gives them back. @param {(() => number) | null} rng */
export function hangmanLuck(rng) {
  luck = rng || Math.random;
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
    if (e.key !== 'Enter' || state.stage !== 'ask' || !S.running || frozen() || document.activeElement === input) return;
    e.preventDefault();
    input.focus();
  });
}

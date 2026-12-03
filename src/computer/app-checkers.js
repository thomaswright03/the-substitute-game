// Checkers, on the teacher's computer: the board, and the machine's running commentary. The
// rules and the machine's play (and its cheating) are in checkers.js; this is the window.
//
// A move is seen to be made: a piece slides to the next square, or hops over the piece it takes,
// one hop at a time, and the piece that was taken spins off the board. (Where the player has asked
// for less motion nothing flies: each hop is simply made, in turn.)
//
// The game is the period's: get up from the computer in the middle of it and it waits, the
// machine's turn included, exactly as it stood; sit down again and it goes on.
import { S } from '../session.js';
import { t } from '../strings.js';
import { button, h } from './ui.js';
import { SIZE, count, legalMoves, machineTurn, newGame, newMind, play, result, think } from './checkers.js';

/** @typedef {import('./checkers.js').Position} Position */
/** @typedef {import('./checkers.js').Move} Move */
/** @typedef {import('./checkers.js').Cheat} Cheat */
/** @typedef {[number, number]} Square */

const THINK_MS = 90; // how long the machine thinks in one go (the classroom is drawn between goes)
const THINK_SLICES = 3;
const BEAT = 550; // ms between the things the machine does on its turn, so that each can be seen
const STEP = 150, HOP = 240, GONE = 320; // ms a piece takes to slide a square, to hop over another, and to leave the board

/**
 * The game on the screen. It outlives its window, and the teacher's getting up from the computer.
 * `view` is the board as it is drawn in the middle of a move (the piece that is in the air is not
 * on it), and `air` whose that piece is (1 the player's, -1 the machine's, 0 nothing is in the air); `arrived` the squares where a piece has just turned up, or been crowned, out of turn.
 * @type {{pos: Position, view: Int8Array | null, selected: Square | null, busy: boolean, said: string, saidKey: string, over: 'machine' | 'draw' | null, cheats: string[], last: Square[], arrived: Square[], air: number, mind: import('./checkers.js').Mind, game: number, moves: number, instant: boolean, resumed: boolean, seen: string[]}}
 */
const state = {
  pos: newGame(), view: null, selected: null, busy: false, said: '', saidKey: 'computer.checkers.yourMove', over: null, cheats: [], last: [], arrived: [], air: 0,
  mind: newMind(), game: 0, moves: 0, instant: false, resumed: false, seen: [],
};
/** @type {(() => void) | null} draws the board again, while the window is open */
let redraw = null;
/** @type {HTMLElement | null} the board, while the window is open: what flies over it is put on it */
let boardNode = null;

/** @param {string} key @param {Record<string, string | number>} [params] */
function say(key, params) {
  state.saidKey = key;
  state.said = t(key, params);
}

function fresh() {
  state.pos = newGame();
  state.view = null;
  state.air = 0;
  state.selected = null;
  state.busy = false;
  state.over = null;
  state.cheats = [];
  state.last = [];
  state.arrived = [];
  state.mind = newMind();
  state.game++;
  state.moves = 0;
  state.resumed = false;
  state.seen = [];
  say('computer.checkers.yourMove');
}

/** The moves the player has from a square. @param {number} r @param {number} c */
function movesFrom(r, c) {
  return legalMoves(state.pos).filter((m) => m.from[0] === r && m.from[1] === c);
}

/** @param {number} ms */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, state.instant ? 0 : ms));

// While the teacher is away from the computer the game waits where it is: whatever the machine
// was in the middle of goes on when they sit down again.
async function present() {
  while (!S.computerOpen && !state.instant) await new Promise((resolve) => setTimeout(resolve, 150));
}

/** Whether pieces are seen to move: not when less motion has been asked for (nor in a test that has no time for it). */
function moving() {
  return !state.instant && !!boardNode && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/** What a piece looks like, as the classes of its square. @param {number} piece */
function look(piece) {
  return piece === 1 ? 'yours' : piece === 2 ? 'yours king' : piece === -1 ? 'theirs' : piece === -2 ? 'theirs king' : '';
}

/** @param {Square} sq */
const name = (sq) => sq[0] + '' + sq[1];

/**
 * A piece in the air over the board, where the square `at` is.
 * @param {number} piece
 * @param {Square} at
 * @param {string} [extra]
 */
function airborne(piece, at, extra = '') {
  const node = h('span', 'ckFly piece ' + look(piece) + (extra ? ' ' + extra : ''));
  node.setAttribute('aria-hidden', 'true');
  node.style.left = at[1] * 12.5 + '%';
  node.style.top = at[0] * 12.5 + '%';
  if (boardNode) boardNode.append(node);
  return node;
}

/**
 * Plays an animation through, and takes what was animated off the board when it is over (or a
 * little after it should have been, if the page has stopped drawing).
 * @param {HTMLElement} node
 * @param {Keyframe[]} frames
 * @param {number} ms
 */
async function animate(node, frames, ms) {
  try {
    const playing = node.animate(frames, { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
    await Promise.race([playing.finished, new Promise((resolve) => setTimeout(resolve, ms + 200))]);
  } catch { /* cut short: the board is drawn as it stands anyway */ }
  node.remove();
}

/**
 * A piece goes from one square to another: a slide, or (over a piece it takes) a hop.
 * @param {number} piece
 * @param {Square} from
 * @param {Square} to
 * @param {boolean} hop
 */
async function fly(piece, from, to, hop) {
  if (!moving()) {
    // (still: the hop is made, and there is a moment to see that it was)
    if (hop) await wait(120);
    return;
  }
  state.seen.push((hop ? 'hop ' : 'step ') + name(from) + '-' + name(to));
  const dx = (to[1] - from[1]) * 100, dy = (to[0] - from[0]) * 100;
  const frames = hop
    ? [{ transform: 'translate(0, 0) scale(1)' }, { transform: `translate(${dx / 2}%, ${dy / 2}%) scale(1.4)`, offset: 0.5 }, { transform: `translate(${dx}%, ${dy}%) scale(1)` }]
    : [{ transform: 'translate(0, 0)' }, { transform: `translate(${dx}%, ${dy}%)` }];
  await animate(airborne(piece, from), frames, hop ? HOP : STEP);
}

/**
 * A piece that has been taken (or confiscated) leaves the board: up, round and away.
 * @param {number} piece
 * @param {Square} at
 */
function leave(piece, at) {
  if (!moving()) return;
  state.seen.push('gone ' + name(at));
  // (not waited for: the next hop starts while it is still going)
  animate(airborne(piece, at, 'ckGone'), [
    { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
    { transform: 'translate(0, -40%) scale(1.25) rotate(90deg)', opacity: 1, offset: 0.35 },
    { transform: 'translate(0, -120%) scale(0.15) rotate(320deg)', opacity: 0 },
  ], GONE);
}

/**
 * A move is shown being made, a hop at a time, from the board as it was before it. (The game
 * itself has the move already: this is only what is seen.)
 * @param {Position} before
 * @param {Move} move
 */
async function showMove(before, move) {
  const game = state.game;
  const view = before.board.slice();
  const piece = view[move.from[0] * SIZE + move.from[1]];
  view[move.from[0] * SIZE + move.from[1]] = 0;
  state.view = view;
  state.last = [move.from];
  if (redraw) redraw();
  let at = move.from;
  for (let i = 0; i < move.path.length; i++) {
    const to = move.path[i], taken = move.takes[i];
    state.air = Math.sign(piece);
    await fly(piece, at, to, !!taken);
    if (game !== state.game) return;
    state.air = 0;
    if (taken) {
      const was = view[taken[0] * SIZE + taken[1]];
      view[taken[0] * SIZE + taken[1]] = 0;
      leave(was, taken);
    }
    // (between hops the piece stands where it has landed)
    view[to[0] * SIZE + to[1]] = piece;
    state.last.push(to);
    if (redraw) redraw();
    if (i < move.path.length - 1) {
      await wait(60);
      if (game !== state.game) return;
      view[to[0] * SIZE + to[1]] = 0;
      if (redraw) redraw();
    }
    at = to;
  }
  state.view = null;
  if (redraw) redraw();
}

/** What the machine says about a cheat. @param {Cheat} cheat */
function boast(cheat) {
  const lines = { kingMe: 3, risen: 3, confiscated: 3, again: 3, reinforcements: 2 }[cheat.kind];
  return 'computer.checkers.cheat.' + cheat.kind + '.' + Math.floor(Math.random() * lines);
}

// The machine's turn: it thinks (in short goes, so the room behind the screen keeps moving), then
// does what it has decided, a thing at a time: whatever it helps itself to first, said out loud,
// and then its move or moves.
async function machineMoves() {
  const game = state.game;
  state.busy = true;
  say('computer.checkers.thinking');
  if (redraw) redraw();
  // (thinking in slices: each one picks up where the last left off)
  for (let i = 0; i < THINK_SLICES - 1; i++) {
    think({ ...state.pos, turn: -1 }, { ms: THINK_MS, mind: state.mind });
    await wait(30);
    if (game !== state.game) return;
  }
  const turn = machineTurn(state.pos, { ms: THINK_MS, mind: state.mind });
  // played out a step at a time on a board of its own, so that the screen shows each thing as it happens
  /** @type {Position} */
  const shown = { board: state.pos.board.slice(), turn: -1, taken: { ...state.pos.taken }, quiet: state.pos.quiet };
  for (const cheat of turn.cheats) {
    await wait(BEAT);
    await present();
    if (game !== state.game) return;
    /** @type {Square[]} */
    const marks = [];
    state.arrived = [];
    if (cheat.kind === 'kingMe') { shown.board[cheat.at[0] * SIZE + cheat.at[1]] = -2; state.arrived = [cheat.at]; marks.push(cheat.at); }
    else if (cheat.kind === 'risen') { shown.board[cheat.at[0] * SIZE + cheat.at[1]] = -1; state.arrived = [cheat.at]; marks.push(cheat.at); }
    else if (cheat.kind === 'confiscated') {
      leave(shown.board[cheat.at[0] * SIZE + cheat.at[1]], cheat.at);
      shown.board[cheat.at[0] * SIZE + cheat.at[1]] = 0;
      marks.push(cheat.at);
    } else if (cheat.kind === 'reinforcements') {
      for (const sq of cheat.squares) { shown.board[sq[0] * SIZE + sq[1]] = -2; marks.push(sq); }
      state.arrived = [...cheat.squares];
    }
    state.pos = { ...shown, board: shown.board.slice() };
    state.last = marks;
    state.cheats.push(cheat.kind);
    say(boast(cheat));
    if (redraw) redraw();
    await wait(BEAT * 1.6);
    if (game !== state.game) return;
  }
  /** @type {Position} */
  let now = { ...shown, board: shown.board.slice() };
  for (const move of turn.moves) {
    await wait(BEAT);
    await present();
    if (game !== state.game) return;
    /** @type {Position} */
    const before = { ...now, turn: -1 };
    now = play(before, move);
    state.pos = now;
    state.arrived = [];
    await showMove(before, move);
    if (game !== state.game) return;
  }
  // (what the rules make of it all, cheats and counts included, is the position the turn handed back)
  state.pos = turn.position;
  state.busy = false;
  const outcome = result(state.pos);
  if (outcome === 'machine') {
    state.over = 'machine';
    say('computer.checkers.won');
  } else if (outcome === 'draw') {
    state.over = 'draw';
    say('computer.checkers.draw');
  } else if (!turn.cheats.length) say(legalMoves(state.pos)[0].takes.length ? 'computer.checkers.mustJump' : 'computer.checkers.yourMove');
  if (redraw) redraw();
}

/** The player's move: made, seen to be made, and then it is the machine's turn. @param {Move} move */
async function playerMoves(move) {
  const game = state.game;
  const before = state.pos;
  state.pos = play(before, move);
  state.selected = null;
  state.busy = true;
  state.moves++;
  state.arrived = [];
  await showMove(before, move);
  if (game !== state.game) return;
  machineMoves();
}

/** A square of the board has been clicked. @param {number} r @param {number} c */
function clickSquare(r, c) {
  if (state.busy || state.over) return;
  state.resumed = false;
  const pos = state.pos;
  const piece = pos.board[r * SIZE + c];
  if (piece > 0) {
    // one of the player's own: picked up, if it has a move (when a jump is there to be made, only a piece that can make it has)
    if (movesFrom(r, c).length) state.selected = [r, c];
    else {
      state.selected = null;
      say(legalMoves(pos)[0].takes.length ? 'computer.checkers.mustJump' : 'computer.checkers.stuck');
    }
  } else if (state.selected) {
    const [sr, sc] = state.selected;
    const move = movesFrom(sr, sc).find((m) => { const end = m.path[m.path.length - 1]; return end[0] === r && end[1] === c; });
    if (move) {
      playerMoves(move);
      return;
    }
    state.selected = null;
  }
  if (redraw) redraw();
}

/** @type {import('./ui.js').App} */
export const CHECKERS = {
  id: 'checkers',
  icon: '🔴',
  name: 'computer.checkers.name',
  desktop: true,
  size: 'large',
  build(body) {
    body.classList.add('ckApp');
    const board = h('div', 'ckBoard');
    board.setAttribute('role', 'grid');
    board.setAttribute('aria-label', t('computer.checkers.board'));
    /** @type {HTMLButtonElement[]} */
    const cells = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const dark = (r + c) % 2 === 1;
        const cell = button('ckSquare ' + (dark ? 'dark' : 'light'), '', () => clickSquare(r, c));
        cell.dataset.at = r + '' + c;
        if (!dark) { cell.disabled = true; cell.setAttribute('aria-hidden', 'true'); }
        cells.push(cell);
        board.append(cell);
      }
    }
    const side = h('div', 'ckSide');
    const status = h('p', 'ckStatus');
    status.setAttribute('role', 'status');
    const note = h('p', 'ckNote', t('computer.checkers.resumed'));
    const tally = h('p', 'ckTally');
    const again = button('pcButton', t('computer.checkers.newGame'), () => { fresh(); draw(); });
    const promise = h('p', 'ckPromise', t('computer.checkers.promise'));
    side.append(status, note, tally, again, promise, h('p', 'ckPromise', t('computer.checkers.kept')));
    body.append(board, side);

    function draw() {
      const pos = state.pos;
      const shown = state.view || pos.board;
      const targets = state.selected ? movesFrom(state.selected[0], state.selected[1]).map((m) => m.path[m.path.length - 1]) : [];
      const movable = !state.busy && !state.over ? legalMoves(pos).map((m) => m.from) : [];
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          const cell = cells[r * SIZE + c];
          const what = look(shown[r * SIZE + c]);
          const is = (/** @type {Square[]} */ list) => list.some(([qr, qc]) => qr === r && qc === c);
          const cls = 'ckSquare ' + ((r + c) % 2 === 1 ? 'dark' : 'light') + (what ? ' piece ' + what : '')
            + (state.selected && state.selected[0] === r && state.selected[1] === c ? ' selected' : '') + (is(targets) ? ' target' : '')
            + (is(movable) ? ' movable' : '') + (is(state.last) ? ' last' : '') + (what && is(state.arrived) ? ' arrived' : '');
          if (cell.className !== cls) cell.className = cls;
          if ((r + c) % 2 === 1) {
            const label = t('computer.checkers.square', { row: SIZE - r, column: 'ABCDEFGH'[c] }) + (what ? ': ' + t('computer.checkers.piece.' + what.replace(' king', 'King')) : '');
            if (cell.getAttribute('aria-label') !== label) cell.setAttribute('aria-label', label);
          }
        }
      }
      if (status.textContent !== state.said) status.textContent = state.said;
      status.classList.toggle('cheated', /\.cheat\./.test(state.saidKey));
      note.hidden = !state.resumed;
      // (counted off the board as it is drawn: a piece is not gone until it has been seen to go)
      let yours = 0, theirs = 0;
      for (const piece of shown) {
        if (piece > 0) yours++;
        else if (piece < 0) theirs++;
      }
      // (...and the one in the air is still its owner's)
      if (state.air > 0) yours++;
      else if (state.air < 0) theirs++;
      const counts = t('computer.checkers.tally', { yours, theirs });
      if (tally.textContent !== counts) tally.textContent = counts;
    }
    redraw = draw;
    boardNode = board;
    // (the words are in the language of the moment)
    state.said = t(state.saidKey);
    draw();
    return {
      // sat down at the computer again with a game going: it is where it was left, and says so
      resume() {
        state.resumed = state.moves > 0 && !state.over;
        draw();
      },
      close() {
        redraw = null;
        boardNode = null;
      },
    };
  },
};

/** The game as it stands (for the tests). */
export function checkersNow() {
  const pos = state.pos;
  return {
    rows: Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => ({ 0: '.', 1: 'p', 2: 'P', '-1': 'm', '-2': 'M' })[String(pos.board[r * SIZE + c])]).join('')),
    turn: pos.turn,
    busy: state.busy,
    over: state.over,
    said: state.said,
    saidKey: state.saidKey,
    cheats: [...state.cheats],
    yours: count(pos, 1),
    theirs: count(pos, -1),
    moves: state.busy || state.over ? [] : legalMoves(pos).map((m) => ({ from: m.from.join(''), to: m.path[m.path.length - 1].join(''), takes: m.takes.length })),
    // (what has been seen to move this game: 'step 52-43', 'hop 43-25', 'gone 34')
    seen: [...state.seen],
    resumed: state.resumed,
  };
}

/**
 * Sets the board up from a picture (for the tests: eight rows of eight, '.' empty, 'p' 'P' the
 * player's man and king, 'm' 'M' the machine's), the player to move, with the machine's turns
 * played without their pauses and nothing seen to move (unless `timed`: then all of it is as a
 * player sees it); or, given nothing, starts a new game.
 * @param {string[] | null} rows
 * @param {boolean} [timed]
 */
export function checkersSet(rows, timed = false) {
  fresh();
  state.instant = !!rows && !timed;
  if (rows) {
    rows.forEach((row, r) => [...row].forEach((ch, c) => { state.pos.board[r * SIZE + c] = /** @type {Record<string, number>} */ ({ '.': 0, p: 1, P: 2, m: -1, M: -2 })[ch] || 0; }));
    state.pos.taken = { player: 12 - count(state.pos, 1), machine: 12 - count(state.pos, -1) };
  }
  if (redraw) redraw();
}

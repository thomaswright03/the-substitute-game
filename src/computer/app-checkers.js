// Checkers, on the teacher's computer: the board, and the machine's running commentary. The
// rules and the machine's play (and its cheating) are in checkers.js; this is the window.
import { t } from '../strings.js';
import { button, h } from './ui.js';
import { SIZE, count, legalMoves, machineTurn, newGame, newMind, play, result, think } from './checkers.js';

/** @typedef {import('./checkers.js').Position} Position */
/** @typedef {import('./checkers.js').Move} Move */
/** @typedef {import('./checkers.js').Cheat} Cheat */

const THINK_MS = 90; // how long the machine thinks in one go (the classroom is drawn between goes)
const THINK_SLICES = 3;
const BEAT = 650; // ms between the things the machine does on its turn, so that each can be seen

/**
 * The game on the screen. It outlives its window: closed and opened again, it is where it was.
 * @type {{pos: Position, selected: [number, number] | null, busy: boolean, said: string, saidKey: string, over: 'machine' | 'draw' | null, cheats: string[], last: [number, number][], mind: import('./checkers.js').Mind, game: number, instant: boolean}}
 */
const state = { pos: newGame(), selected: null, busy: false, said: '', saidKey: 'computer.checkers.yourMove', over: null, cheats: [], last: [], mind: newMind(), game: 0, instant: false };
/** @type {(() => void) | null} draws the board again, while the window is open */
let redraw = null;

/** @param {string} key @param {Record<string, string | number>} [params] */
function say(key, params) {
  state.saidKey = key;
  state.said = t(key, params);
}

function fresh() {
  state.pos = newGame();
  state.selected = null;
  state.busy = false;
  state.over = null;
  state.cheats = [];
  state.last = [];
  state.mind = newMind();
  state.game++;
  say('computer.checkers.yourMove');
}

/** The moves the player has from a square. @param {number} r @param {number} c */
function movesFrom(r, c) {
  return legalMoves(state.pos).filter((m) => m.from[0] === r && m.from[1] === c);
}

/** @param {number} ms */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, state.instant ? 0 : ms));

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
    if (game !== state.game) return;
    /** @type {[number, number][]} */
    const marks = [];
    if (cheat.kind === 'kingMe') { shown.board[cheat.at[0] * SIZE + cheat.at[1]] = -2; marks.push(cheat.at); }
    else if (cheat.kind === 'risen') { shown.board[cheat.at[0] * SIZE + cheat.at[1]] = -1; marks.push(cheat.at); }
    else if (cheat.kind === 'confiscated') { shown.board[cheat.at[0] * SIZE + cheat.at[1]] = 0; marks.push(cheat.at); }
    else if (cheat.kind === 'reinforcements') for (const sq of cheat.squares) { shown.board[sq[0] * SIZE + sq[1]] = -2; marks.push(sq); }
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
    if (game !== state.game) return;
    now = play({ ...now, turn: -1 }, move);
    state.pos = now;
    state.last = [move.from, ...move.path];
    if (redraw) redraw();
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

/** A square of the board has been clicked. @param {number} r @param {number} c */
function clickSquare(r, c) {
  if (state.busy || state.over) return;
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
      state.pos = play(pos, move);
      state.last = [move.from, ...move.path];
      state.selected = null;
      if (redraw) redraw();
      machineMoves();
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
    const tally = h('p', 'ckTally');
    const again = button('pcButton', t('computer.checkers.newGame'), () => { fresh(); draw(); });
    const promise = h('p', 'ckPromise', t('computer.checkers.promise'));
    side.append(status, tally, again, promise);
    body.append(board, side);

    function draw() {
      const pos = state.pos;
      const targets = state.selected ? movesFrom(state.selected[0], state.selected[1]).map((m) => m.path[m.path.length - 1]) : [];
      const movable = !state.busy && !state.over ? legalMoves(pos).map((m) => m.from) : [];
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          const cell = cells[r * SIZE + c];
          const piece = pos.board[r * SIZE + c];
          const what = piece === 1 ? 'yours' : piece === 2 ? 'yours king' : piece === -1 ? 'theirs' : piece === -2 ? 'theirs king' : '';
          const is = (/** @type {[number, number][]} */ list) => list.some(([qr, qc]) => qr === r && qc === c);
          const cls = 'ckSquare ' + ((r + c) % 2 === 1 ? 'dark' : 'light') + (what ? ' piece ' + what : '')
            + (state.selected && state.selected[0] === r && state.selected[1] === c ? ' selected' : '') + (is(targets) ? ' target' : '')
            + (is(movable) ? ' movable' : '') + (is(state.last) ? ' last' : '');
          if (cell.className !== cls) cell.className = cls;
          if ((r + c) % 2 === 1) {
            const label = t('computer.checkers.square', { row: SIZE - r, column: 'ABCDEFGH'[c] }) + (what ? ': ' + t('computer.checkers.piece.' + what.replace(' king', 'King')) : '');
            if (cell.getAttribute('aria-label') !== label) cell.setAttribute('aria-label', label);
          }
        }
      }
      if (status.textContent !== state.said) status.textContent = state.said;
      status.classList.toggle('cheated', /\.cheat\./.test(state.saidKey));
      const counts = t('computer.checkers.tally', { yours: count(pos, 1), theirs: count(pos, -1) });
      if (tally.textContent !== counts) tally.textContent = counts;
    }
    redraw = draw;
    // (the words are in the language of the moment)
    state.said = t(state.saidKey);
    draw();
    return { close() { redraw = null; } };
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
  };
}

/**
 * Sets the board up from a picture (for the tests: eight rows of eight, '.' empty, 'p' 'P' the
 * player's man and king, 'm' 'M' the machine's), the player to move, with the machine's turns
 * played without their pauses; or, given nothing, starts a new game.
 * @param {string[] | null} rows
 */
export function checkersSet(rows) {
  fresh();
  state.instant = !!rows;
  if (rows) {
    rows.forEach((row, r) => [...row].forEach((ch, c) => { state.pos.board[r * SIZE + c] = /** @type {Record<string, number>} */ ({ '.': 0, p: 1, P: 2, m: -1, M: -2 })[ch] || 0; }));
    state.pos.taken = { player: 12 - count(state.pos, 1), machine: 12 - count(state.pos, -1) };
  }
  if (redraw) redraw();
}

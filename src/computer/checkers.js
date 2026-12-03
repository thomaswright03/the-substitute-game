// Checkers on the teacher's computer: the rules, and the machine that plays them. The rules are
// the usual ones (English draughts): men move one square diagonally forward and kings either
// way; a capture is a jump over a piece next to you onto the empty square beyond; if you can
// capture you must, and a piece that has jumped goes on jumping while it can; a man that reaches
// the far row is crowned, and its move ends there. Whoever cannot move has lost.
//
// The machine never loses. It looks a long way ahead, and that is usually enough. When it is not
// (it is behind, or it has been cornered), it cheats, openly: a man is crowned where he stands,
// a piece that was taken comes back, one of yours is confiscated, or it simply takes two turns.
// The cheat is part of what `machineTurn` hands back, so that the screen can say what it did.
//
// Nothing in here touches the page, so the whole of it can be tested without one.

/** A square: its row (0 is the machine's back row, 7 is the player's) and its column. @typedef {[number, number]} Square */
/**
 * A move: where the piece starts, every square it lands on (one for a step; one for each jump of
 * a capture), and the squares of the pieces it takes.
 * @typedef {{from: Square, path: Square[], takes: Square[]}} Move
 */
/** Whose piece: 1 is the player (who starts at the bottom and moves up the board), -1 the machine. @typedef {1 | -1} Side */
/**
 * The game as it stands. `board` is 64 squares, row by row: 0 empty, 1 a man of the player's, 2 a
 * king, -1 and -2 the machine's. `taken` is how many of each side's pieces have been taken.
 * `quiet` counts moves since the last capture or step by a man (a long run of them is a draw).
 * @typedef {{board: Int8Array, turn: Side, taken: {player: number, machine: number}, quiet: number}} Position
 */

export const SIZE = 8;
const MAN = 100, KING = 165;
const WIN = 100000;
export const QUIET_DRAW = 80; // moves by kings alone, with nothing taken, before the game is called a draw

/** @param {number} r @param {number} c */
const at = (r, c) => r * SIZE + c;
/** @param {number} r @param {number} c */
const onBoard = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

/** The board as a game starts: twelve men a side, on the dark squares of the three rows nearest each player. @returns {Position} */
export function newGame() {
  const board = new Int8Array(SIZE * SIZE);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if ((r + c) % 2 === 0) continue;
      if (r < 3) board[at(r, c)] = -1;
      else if (r > 4) board[at(r, c)] = 1;
    }
  }
  return { board, turn: 1, taken: { player: 0, machine: 0 }, quiet: 0 };
}

/** @param {Position} pos @returns {Position} */
function copy(pos) {
  return { board: pos.board.slice(), turn: pos.turn, taken: { ...pos.taken }, quiet: pos.quiet };
}

/** The ways a piece may step: a man forward only (up the board for the player, down it for the machine), a king all four. @param {number} piece */
function directions(piece) {
  if (piece === 2 || piece === -2) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  return piece > 0 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
}

/**
 * Every capture the piece on (r, c) can make from there, each followed through to its end.
 * @param {Int8Array} board
 * @param {number} r
 * @param {number} c
 * @param {number} piece what is jumping (it has been lifted off the board while it jumps)
 * @param {Square} from where it started
 * @param {Square[]} path
 * @param {Square[]} takes
 * @param {Move[]} out
 */
function jumps(board, r, c, piece, from, path, takes, out) {
  let more = false;
  for (const [dr, dc] of directions(piece)) {
    const mr = r + dr, mc = c + dc, tr = r + 2 * dr, tc = c + 2 * dc;
    if (!onBoard(tr, tc) || board[at(tr, tc)] !== 0) continue;
    const over = board[at(mr, mc)];
    if (over === 0 || (over > 0) === (piece > 0)) continue;
    // (a piece is taken once: it stays where it is until the move is over, and cannot be jumped again)
    if (takes.some(([qr, qc]) => qr === mr && qc === mc)) continue;
    more = true;
    const nextPath = [...path, /** @type {Square} */ ([tr, tc])], nextTakes = [...takes, /** @type {Square} */ ([mr, mc])];
    // a man who lands on the far row is crowned there, and that is the end of his move
    const crowned = (piece === 1 && tr === 0) || (piece === -1 && tr === SIZE - 1);
    if (crowned) out.push({ from, path: nextPath, takes: nextTakes });
    else jumps(board, tr, tc, piece, from, nextPath, nextTakes, out);
  }
  if (!more && takes.length) out.push({ from, path, takes });
}

/**
 * Every move the side to play has. If any of them is a capture, only the captures: a capture
 * must be made.
 * @param {Position} pos
 * @returns {Move[]}
 */
export function legalMoves(pos) {
  const { board, turn } = pos;
  /** @type {Move[]} */
  const captures = [];
  /** @type {Move[]} */
  const steps = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const piece = board[at(r, c)];
      if (piece === 0 || (piece > 0) !== (turn > 0)) continue;
      /** @type {Square} */
      const from = [r, c];
      board[at(r, c)] = 0;
      jumps(board, r, c, piece, from, [], [], captures);
      board[at(r, c)] = piece;
      if (captures.length) continue;
      for (const [dr, dc] of directions(piece)) {
        const tr = r + dr, tc = c + dc;
        if (onBoard(tr, tc) && board[at(tr, tc)] === 0) steps.push({ from, path: [[tr, tc]], takes: [] });
      }
    }
  }
  return captures.length ? captures : steps;
}

/**
 * The position after a move (the one given is left alone).
 * @param {Position} pos
 * @param {Move} move
 * @returns {Position}
 */
export function play(pos, move) {
  const next = copy(pos);
  const { board } = next;
  const [fr, fc] = move.from;
  const [tr, tc] = move.path[move.path.length - 1];
  let piece = board[at(fr, fc)];
  const wasMan = piece === 1 || piece === -1;
  board[at(fr, fc)] = 0;
  for (const [r, c] of move.takes) {
    board[at(r, c)] = 0;
    if (pos.turn > 0) next.taken.machine++;
    else next.taken.player++;
  }
  if (piece === 1 && tr === 0) piece = 2;
  else if (piece === -1 && tr === SIZE - 1) piece = -2;
  board[at(tr, tc)] = piece;
  next.quiet = move.takes.length || wasMan ? 0 : pos.quiet + 1;
  next.turn = /** @type {Side} */ (-pos.turn);
  return next;
}

/** How many pieces a side has on the board. @param {Position} pos @param {Side} side */
export function count(pos, side) {
  let n = 0;
  for (const piece of pos.board) if (piece !== 0 && (piece > 0) === (side > 0)) n++;
  return n;
}

/**
 * How the game stands: still going, won by one side (the side to move has no move), or drawn.
 * @param {Position} pos
 * @returns {'playing' | 'player' | 'machine' | 'draw'}
 */
export function result(pos) {
  if (legalMoves(pos).length === 0) return pos.turn > 0 ? 'machine' : 'player';
  if (pos.quiet >= QUIET_DRAW) return 'draw';
  return 'playing';
}

/* ---------------- the machine's judgement ---------------- */

// What a position is worth to the machine, with nobody looking any further: pieces (a king is
// worth more than a man), men that have got far up the board, men still guarding the back row,
// and holding the middle.
/** @param {Int8Array} board */
function weigh(board) {
  let score = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const piece = board[at(r, c)];
      if (piece === 0) continue;
      const mid = c >= 2 && c <= 5 && r >= 2 && r <= 5 ? 6 : 0;
      if (piece === -1) score += MAN + r * 5 + mid + (r === 0 ? 10 : 0);
      else if (piece === -2) score += KING + mid;
      else if (piece === 1) score -= MAN + (SIZE - 1 - r) * 5 + mid + (r === SIZE - 1 ? 10 : 0);
      else score -= KING + mid;
    }
  }
  return score;
}

/** @param {Position} pos */
function keyOf(pos) {
  return String.fromCharCode(...Array.from(pos.board, (v) => v + 67)) + (pos.turn > 0 ? 'p' : 'm');
}

/**
 * The machine's thinking, kept between one slice of it and the next: the positions it has
 * already judged, and how deep it has looked from the position it is asked about.
 * @typedef {{table: Map<string, {depth: number, score: number, flag: 0 | 1 | 2, best: number}>, nodes: number, deadline: number, stopped: boolean}} Mind
 */

/** @returns {Mind} */
export function newMind() {
  return { table: new Map(), nodes: 0, deadline: Infinity, stopped: false };
}

/**
 * The value of a position to whoever is to move in it, looking `depth` moves ahead (and further
 * wherever there is a capture to be made: nothing is judged in the middle of an exchange).
 * @param {Mind} mind
 * @param {Position} pos
 * @param {number} depth
 * @param {number} alpha
 * @param {number} beta
 * @param {number} ply
 * @returns {number}
 */
function look(mind, pos, depth, alpha, beta, ply) {
  if ((++mind.nodes & 1023) === 0 && Date.now() > mind.deadline) mind.stopped = true;
  if (mind.stopped) return 0;
  const moves = legalMoves(pos);
  if (moves.length === 0) return -WIN + ply;
  if (pos.quiet >= QUIET_DRAW) return 0;
  const capturing = moves[0].takes.length > 0;
  if (depth <= 0 && !capturing) return weigh(pos.board) * (pos.turn > 0 ? -1 : 1);
  const key = keyOf(pos);
  const seen = mind.table.get(key);
  let first = -1;
  if (seen) {
    first = seen.best;
    if (seen.depth >= depth) {
      if (seen.flag === 0) return seen.score;
      if (seen.flag === 1 && seen.score >= beta) return seen.score;
      if (seen.flag === 2 && seen.score <= alpha) return seen.score;
    }
  }
  // the move that was best last time is tried first, then the bigger captures
  const order = moves.map((_, i) => i).sort((a, b) => (b === first ? 1 : 0) - (a === first ? 1 : 0) || moves[b].takes.length - moves[a].takes.length);
  let best = -Infinity, bestAt = order[0];
  const alpha0 = alpha;
  for (const i of order) {
    const score = -look(mind, play(pos, moves[i]), depth - 1, -beta, -alpha, ply + 1);
    if (mind.stopped) return 0;
    if (score > best) { best = score; bestAt = i; }
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  mind.table.set(key, { depth, score: best, flag: best <= alpha0 ? 2 : best >= beta ? 1 : 0, best: bestAt });
  return best;
}

/**
 * The machine's (or anybody's) best move in a position, as far as it can tell in the time given:
 * it looks one move deeper each time round until the time is up, and keeps the answer of the
 * deepest look it finished.
 * @param {Position} pos
 * @param {{ms?: number, depth?: number, mind?: Mind}} [limits] how long to think, and how deep at most
 * @returns {{move: Move | null, score: number, depth: number}} `score` is from the side of whoever is to move
 */
export function think(pos, limits = {}) {
  const mind = limits.mind || newMind();
  const moves = legalMoves(pos);
  if (!moves.length) return { move: null, score: -WIN, depth: 0 };
  // (what it remembers of other positions is let go once there is a great deal of it)
  if (mind.table.size > 150000) mind.table.clear();
  mind.deadline = Date.now() + (limits.ms ?? 150);
  mind.stopped = false;
  let answer = { move: moves[0], score: 0, depth: 0 };
  for (let depth = 1; depth <= (limits.depth ?? 24); depth++) {
    let best = -Infinity, bestMove = moves[0];
    const seen = mind.table.get(keyOf(pos));
    const first = seen ? seen.best : -1;
    const order = moves.map((_, i) => i).sort((a, b) => (b === first ? 1 : 0) - (a === first ? 1 : 0));
    let alpha = -Infinity;
    for (const i of order) {
      const score = -look(mind, play(pos, moves[i]), depth - 1, -Infinity, -alpha, 1);
      if (mind.stopped) break;
      if (score > best) { best = score; bestMove = moves[i]; }
      if (best > alpha) alpha = best;
    }
    if (mind.stopped) break;
    mind.table.set(keyOf(pos), { depth, score: best, flag: 0, best: moves.indexOf(bestMove) });
    answer = { move: bestMove, score: best, depth };
    // (a forced win or loss has been seen to its end: looking deeper changes nothing)
    if (Math.abs(best) > WIN - 100 || moves.length === 1) break;
  }
  return answer;
}

/* ---------------- the machine does not lose ---------------- */

/**
 * A cheat, as the screen is told about it:
 *  - kingMe: one of its men is crowned where he stands
 *  - risen: a piece of its that was taken is back, on `at`
 *  - confiscated: the player's piece on `at` is gone
 *  - again: it takes another turn straight after this one
 *  - reinforcements: it had nothing left that could move, and now has kings on `squares`
 * @typedef {{kind: 'kingMe', at: Square} | {kind: 'risen', at: Square} | {kind: 'confiscated', at: Square} | {kind: 'again'} | {kind: 'reinforcements', squares: Square[]}} Cheat
 */

const BEHIND = -140; // how badly the machine has to think it is doing before it helps itself (a man and a bit)

/** Every square a side's pieces are on. @param {Int8Array} board @param {(piece: number) => boolean} want @returns {Square[]} */
function squares(board, want) {
  /** @type {Square[]} */
  const out = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (want(board[at(r, c)])) out.push([r, c]);
  return out;
}

/** The empty dark squares of the machine's own half, nearest its back row first. @param {Int8Array} board @returns {Square[]} */
function homeSquares(board) {
  /** @type {Square[]} */
  const out = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < SIZE; c++) if ((r + c) % 2 === 1 && board[at(r, c)] === 0) out.push([r, c]);
  return out;
}

/**
 * One cheat, done to the position (which is changed), or null if there is none it can do.
 * @param {Position} pos
 * @param {() => number} rng
 * @param {boolean} desperate it cannot move at all
 * @returns {Cheat | null}
 */
function cheat(pos, rng, desperate) {
  const { board } = pos;
  /** @template T @param {T[]} list */
  const pick = (list) => list[Math.floor(rng() * list.length)];
  if (desperate) {
    // nothing of its own can move (or nothing is left): three kings, from nowhere, on its own side of the board
    const home = homeSquares(board);
    /** @type {Square[]} */
    const placed = [];
    for (const want of [1, 3, 5]) {
      const sq = home.find(([r, c]) => !placed.some(([pr, pc]) => pr === r && pc === c) && c >= want - 1) || home.find(([r, c]) => !placed.some(([pr, pc]) => pr === r && pc === c));
      if (sq) placed.push(sq);
    }
    // (a board with no room on the machine's half: the player's pieces there make way)
    if (!placed.length) {
      const theirs = squares(board, (p) => p > 0).filter(([r]) => r < 4);
      for (const sq of theirs.slice(0, 3)) placed.push(sq);
    }
    for (const [r, c] of placed) {
      if (board[at(r, c)] > 0) pos.taken.player++;
      board[at(r, c)] = -2;
    }
    pos.taken.machine = Math.max(0, pos.taken.machine - placed.length);
    return { kind: 'reinforcements', squares: placed };
  }
  /** @type {(() => Cheat)[]} */
  const ways = [];
  const men = squares(board, (p) => p === -1);
  if (men.length) {
    ways.push(() => {
      // (the man furthest up the board: the one nearest a crown anyway)
      const sq = men.reduce((a, b) => (b[0] > a[0] ? b : a));
      board[at(sq[0], sq[1])] = -2;
      return { kind: 'kingMe', at: sq };
    });
  }
  const home = homeSquares(board);
  if (pos.taken.machine > 0 && home.length) {
    ways.push(() => {
      const sq = home[0];
      board[at(sq[0], sq[1])] = -1;
      pos.taken.machine--;
      return { kind: 'risen', at: sq };
    });
  }
  const theirs = squares(board, (p) => p > 0);
  if (theirs.length > 1) {
    ways.push(() => {
      // (a king, if they have one; else the man nearest to being one)
      const kings = theirs.filter(([r, c]) => board[at(r, c)] === 2);
      const sq = kings.length ? pick(kings) : theirs.reduce((a, b) => (b[0] < a[0] ? b : a));
      board[at(sq[0], sq[1])] = 0;
      pos.taken.player++;
      return { kind: 'confiscated', at: sq };
    });
  }
  ways.push(() => ({ kind: 'again' }));
  return pick(ways)();
}

/**
 * The machine's turn, all of it: what it helped itself to first (if it was losing), and the move
 * or moves it then made. The position given is left alone.
 * @param {Position} pos a position with the machine to move
 * @param {{ms?: number, depth?: number, mind?: Mind, rng?: () => number}} [opts]
 * @returns {{cheats: Cheat[], moves: Move[], position: Position, score: number}} `score`: how it thinks it stands afterwards (the higher the better for it)
 */
export function machineTurn(pos, opts = {}) {
  const rng = opts.rng || Math.random;
  const limits = { ms: opts.ms, depth: opts.depth, mind: opts.mind };
  let now = copy(pos);
  now.turn = -1;
  /** @type {Cheat[]} */
  const cheats = [];
  /** @type {Move[]} */
  const moves = [];
  // cornered, or wiped out: it is not, any more
  for (let i = 0; i < 4 && legalMoves(now).length === 0; i++) {
    const done = cheat(now, rng, true);
    if (done) cheats.push(done);
  }
  let thought = think(now, limits);
  // losing: it helps itself (once a turn; twice if that was not enough to stop it losing outright)
  let turns = 1;
  for (let i = 0; i < 2 && thought.score < (i === 0 ? BEHIND : -WIN / 2); i++) {
    const done = cheat(now, rng, false);
    if (!done) break;
    cheats.push(done);
    if (done.kind === 'again') turns++;
    now.quiet = 0;
    thought = think(now, limits);
  }
  for (let turn = 0; turn < turns; turn++) {
    if (turn > 0) {
      now.turn = -1;
      thought = think(now, limits);
    }
    if (!thought.move) break;
    moves.push(thought.move);
    now = play(now, thought.move);
  }
  // the player is left with the move, and with something to move: a game the machine wins is
  // won by the rules. What it will not have is the player's win.
  now.turn = 1;
  return { cheats, moves, position: now, score: thought.score };
}

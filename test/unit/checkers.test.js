// Checkers on the teacher's computer (src/computer/checkers.js): the rules, and a machine that
// does not lose.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { QUIET_DRAW, SIZE, count, legalMoves, machineTurn, newGame, newMind, play, result, think } from '../../src/computer/checkers.js';

/**
 * A position from a picture: eight rows of eight, '.' empty, 'p' and 'P' the player's man and
 * king, 'm' and 'M' the machine's.
 */
function position(rows, turn = 1) {
  const board = new Int8Array(SIZE * SIZE);
  rows.forEach((row, r) => [...row].forEach((ch, c) => { board[r * SIZE + c] = { '.': 0, p: 1, P: 2, m: -1, M: -2 }[ch]; }));
  return { board, turn, taken: { player: 0, machine: 0 }, quiet: 0 };
}
const picture = (pos) => Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => ({ 0: '.', 1: 'p', 2: 'P', '-1': 'm', '-2': 'M' })[pos.board[r * SIZE + c]]).join(''));
const names = (moves) => moves.map((m) => [m.from, ...m.path].map(([r, c]) => r + '' + c).join(m.takes.length ? 'x' : '-')).sort();

// A dice that gives the same throws every time.
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('checkers: the rules', () => {
  test('a game starts with twelve men a side on the dark squares, the player to move', () => {
    const pos = newGame();
    assert.deepEqual(picture(pos), ['.m.m.m.m', 'm.m.m.m.', '.m.m.m.m', '........', '........', 'p.p.p.p.', '.p.p.p.p', 'p.p.p.p.']);
    assert.equal(pos.turn, 1);
    assert.equal(count(pos, 1), 12);
    assert.equal(count(pos, -1), 12);
    // seven first moves: each man of the front row one square forward, to either side where there is one
    assert.deepEqual(names(legalMoves(pos)), ['50-41', '52-41', '52-43', '54-43', '54-45', '56-45', '56-47']);
    assert.equal(result(pos), 'playing');
  });

  test('men step forward only; kings step either way', () => {
    const pos = position(['........', '........', '........', '....p...', '........', '..P.....', '........', '........']);
    assert.deepEqual(names(legalMoves(pos)), ['34-23', '34-25', '52-41', '52-43', '52-61', '52-63']);
    const theirs = position(['........', '........', '...m....', '........', '........', '........', '........', '........'], -1);
    assert.deepEqual(names(legalMoves(theirs)), ['23-32', '23-34']);
  });

  test('a capture must be made when there is one, and nothing else may be played', () => {
    const pos = position(['........', '........', '........', '...m....', '..p.....', '........', '......p.', '........']);
    assert.deepEqual(names(legalMoves(pos)), ['42x24']);
    const after = play(pos, legalMoves(pos)[0]);
    assert.deepEqual(picture(after), ['........', '........', '....p...', '........', '........', '........', '......p.', '........']);
    assert.equal(after.taken.machine, 1);
    assert.equal(after.turn, -1);
  });

  test('a piece that has jumped goes on jumping while it can, and may choose its way', () => {
    const pos = position(['........', '........', '.m.m.m..', '........', '.m.m....', '..p.....', '........', '........']);
    // from 52: over 41 to 30, and on over 21; or over 43 to 34, and on over 23 or 25
    assert.deepEqual(names(legalMoves(pos)), ['52x30x12', '52x34x12', '52x34x16']);
    const double = legalMoves(pos).find((m) => m.path.length === 2 && m.path[0][1] === 4 && m.path[1][1] === 2);
    assert.deepEqual(double.takes, [[4, 3], [2, 3]]);
    const after = play(pos, double);
    assert.equal(count(after, -1), 3);
    assert.equal(after.taken.machine, 2);
  });

  test('a man does not capture backwards; a king does, and can come back to where it started', () => {
    const man = position(['........', '........', '........', '..p.....', '...m....', '........', '........', '........']);
    assert.deepEqual(names(legalMoves(man)), ['32-21', '32-23']);
    const king = position(['........', '........', '.m.m....', '........', '.m.m....', '..P.....', '........', '........']);
    // round the square of four and home again
    assert.ok(names(legalMoves(king)).includes('52x30x12x34x52'));
    assert.ok(names(legalMoves(king)).includes('52x34x12x30x52'));
  });

  test('a man who reaches the far row is crowned, and his move ends there even if a king could jump on', () => {
    const pos = position(['........', '..m.m...', '.p......', '........', '........', '........', '........', '........']);
    pos.board[1 * SIZE + 2] = -1;
    // 21 jumps 12 and lands on 03: crowned. A king there could go on over 14; the man's move is over
    assert.deepEqual(names(legalMoves(pos)), ['21x03']);
    const after = play(pos, legalMoves(pos)[0]);
    assert.equal(after.board[0 * SIZE + 3], 2);
    assert.equal(after.board[1 * SIZE + 4], -1);
    // a plain step onto the far row crowns too
    const step = position(['........', '.p......', '........', '........', '........', '........', '......m.', '........']);
    assert.equal(play(step, legalMoves(step)[0]).board[0 * SIZE + 0] + play(step, legalMoves(step)[1]).board[0 * SIZE + 2], 4);
    const theirs = position(['........', '.p......', '........', '........', '........', '........', '......m.', '........'], -1);
    assert.equal(play(theirs, legalMoves(theirs)[0]).board[7 * SIZE + 5], -2);
  });

  test('whoever cannot move has lost; kings shuffling about for long enough is a draw', () => {
    assert.equal(result(position(['........', '........', '........', '........', '........', '........', '........', 'p.......'], -1)), 'player');
    assert.equal(result(position(['.m......', '........', '........', '........', '........', '........', '........', '........'])), 'machine');
    // a man with nowhere to go: hemmed in at the edge
    assert.equal(result(position(['........', '........', '........', '........', '.m......', 'm.......', '.p......', 'p.......'].map((r, i) => (i === 5 ? '..m.....' : r)), 1)), 'playing');
    const blocked = position(['........', '........', '........', '........', '........', '..m.....', '.m......', 'p.......']);
    assert.equal(result(blocked), 'machine');
    const kings = position(['.M......', '........', '........', '........', '........', '........', '........', '......P.']);
    kings.quiet = QUIET_DRAW;
    assert.equal(result(kings), 'draw');
    // a king's step counts towards it; a man's step or a capture starts the count again
    const one = play(position(['.M......', '........', '........', '........', '........', '........', '........', '......P.']), { from: [7, 6], path: [[6, 5]], takes: [] });
    assert.equal(one.quiet, 1);
  });
});

describe('checkers: the machine', () => {
  test('it takes what is offered, and sees a two-move win', () => {
    const pos = position(['........', '........', '.m......', '..p.....', '........', '........', '........', '........'], -1);
    assert.deepEqual(think(pos, { depth: 4, ms: 2000 }).move.takes, [[3, 2]]);
    // the player's last man can be trapped against the edge
    const win = position(['........', '........', '........', '........', '..M.....', '........', '.M......', 'p.......'], -1);
    const found = think(win, { depth: 6, ms: 2000 });
    assert.ok(found.score > 50000, 'a forced win: ' + found.score);
  });

  test('it thinks in slices: a mind carried from one to the next looks deeper', () => {
    const mind = newMind();
    const pos = play(newGame(), legalMoves(newGame())[3]);
    const first = think(pos, { depth: 4, ms: 5000, mind });
    const second = think(pos, { depth: 7, ms: 5000, mind });
    assert.equal(first.depth, 4);
    assert.equal(second.depth, 7);
    assert.ok(mind.table.size > 100);
  });

  test('cornered, it is not: kings arrive from nowhere, and it is the player’s turn with the game still on', () => {
    // the machine has nothing left at all
    const wiped = position(['........', '........', '........', '........', '........', '........', '.p.p....', 'p.p.....'], -1);
    wiped.taken.machine = 12;
    assert.equal(result(wiped), 'player');
    const turn = machineTurn(wiped, { depth: 4, ms: 2000, rng: dice(1) });
    assert.equal(turn.cheats[0].kind, 'reinforcements');
    assert.equal(turn.cheats[0].squares.length, 3);
    assert.ok(count(turn.position, -1) >= 3);
    assert.equal(turn.position.turn, 1);
    assert.notEqual(result(turn.position), 'player');
    assert.equal(turn.moves.length, 1);
    // one man left, and he cannot move
    const stuck = position(['........', '........', '........', '........', '........', 'm.......', '.p......', '..p.....'], -1);
    assert.equal(result(stuck), 'player');
    assert.equal(machineTurn(stuck, { depth: 4, ms: 2000, rng: dice(2) }).cheats[0].kind, 'reinforcements');
  });

  test('losing, it helps itself, and says what it did', () => {
    const behind = position(['.m......', '........', '........', '........', '........', '..p.p.p.', '.p.p.p.p', 'P.P.p.p.'], -1);
    behind.taken.machine = 11;
    const kinds = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const turn = machineTurn(behind, { depth: 4, ms: 2000, rng: dice(seed) });
      assert.ok(turn.cheats.length >= 1, 'it cheats when it is this far behind');
      for (const c of turn.cheats) kinds.add(c.kind);
      // (a move more for every turn more it takes)
      assert.equal(turn.moves.length, 1 + turn.cheats.filter((c) => c.kind === 'again').length);
      assert.equal(turn.position.turn, 1);
    }
    assert.deepEqual([...kinds].sort(), ['again', 'confiscated', 'kingMe', 'risen']);
    // level, it plays fair
    const level = play(newGame(), legalMoves(newGame())[0]);
    assert.deepEqual(machineTurn(level, { depth: 4, ms: 2000, rng: dice(3) }).cheats, []);
  });

  // Plays a whole game: the player's moves come from `choose`, the machine's from machineTurn.
  function game(choose, rng, depth = 3) {
    let pos = newGame();
    let cheats = 0;
    for (let turns = 0; turns < 400; turns++) {
      const now = result(pos);
      if (now === 'machine' || now === 'draw') return { result: now, cheats, turns };
      assert.equal(now, 'playing', 'the player is never left the winner: ' + picture(pos).join('/'));
      pos = play(pos, choose(pos, legalMoves(pos)));
      // (the machine's turn whatever the board says: it is never told it has lost)
      const turn = machineTurn(pos, { depth, ms: 5000, rng });
      cheats += turn.cheats.length;
      pos = turn.position;
      assert.equal(pos.turn, 1);
    }
    return { result: 'unfinished', cheats, turns: 400 };
  }

  test('it never loses: to a player who moves at random, to one who grabs every piece going, or to one who out-thinks it', () => {
    const tally = { machine: 0, draw: 0, unfinished: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      const rng = dice(seed);
      tally[game((pos, moves) => moves[Math.floor(rng() * moves.length)], rng).result]++;
    }
    for (let seed = 20; seed <= 26; seed++) {
      const rng = dice(seed);
      // the greediest capture, else at random
      tally[game((pos, moves) => moves.reduce((a, b) => (b.takes.length > a.takes.length ? b : a), moves[Math.floor(rng() * moves.length)]), rng).result]++;
    }
    let cheated = 0;
    for (let seed = 40; seed <= 43; seed++) {
      const rng = dice(seed);
      // a player who looks six moves ahead, against a machine made to look only two: it is outplayed, and cheats its way out
      const played = game((pos) => think(pos, { depth: 6, ms: 5000 }).move, rng, 2);
      tally[played.result]++;
      cheated += played.cheats;
    }
    assert.ok(cheated > 0, 'outplayed, it cheated');
    assert.equal(tally.machine + tally.draw + tally.unfinished, 23);
    assert.ok(tally.machine >= 15, 'it wins most of them: ' + JSON.stringify(tally));
  });
});

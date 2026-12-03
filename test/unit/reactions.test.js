// The class's reactions at hangman (reactions.js): who does what, and when; how a jump goes; and
// where the confetti is.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { HIT_SPAN, ON_THEIR_FEET, classReaction, confettiAt, confettiBurst, leap } from '../../src/reactions.js';

// two rows of four, as the classroom has
const CLASS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, i) => ({ id, row: Math.floor(i / 4), col: i % 4 }));

// dice that can be told apart from one test to the next, and give the same throws each time
function dice(seed) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}
const SEEDS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
const loaded = [() => 0, () => 0.5, () => 0.999999];

const poses = (parts) => parts.map((part) => part.pose);
const count = (parts, pose) => parts.filter((part) => part.pose === pose).length;

describe('everybody who is playing gets a part', () => {
  for (const moment of ['hit', 'won', 'miss', 'lost']) {
    test(moment + ': one part each, and none for anybody else', () => {
      for (const luck of [...SEEDS.map(dice), ...loaded]) {
        for (const n of [1, 2, 3, 5, 8]) {
          const parts = classReaction(moment, CLASS.slice(0, n), luck, { span: 4 });
          assert.deepEqual(parts.map((part) => part.id).sort(), CLASS.slice(0, n).map((p) => p.id));
          for (const part of parts) {
            assert.ok(part.at >= 0 && part.at < 1, 'begins within a second');
            assert.ok(part.span > 0 && part.at + part.span <= 4 + 1e-9, 'and is over when the reaction is');
          }
        }
      }
    });
  }

  test('nobody playing: nothing happens', () => {
    for (const moment of ['hit', 'won', 'miss', 'lost']) assert.deepEqual(classReaction(moment, [], () => 0.3), []);
  });
});

describe('a right letter', () => {
  test('a quick celebration each: a fist pump, a bounce or a clap, and not all the same one', () => {
    for (const luck of [...SEEDS.map(dice), ...loaded]) {
      const parts = classReaction('hit', CLASS, luck, { span: HIT_SPAN });
      for (const part of parts) assert.ok(['pump', 'bounce', 'clap'].includes(part.pose), part.pose);
      for (const pose of ['pump', 'bounce', 'clap']) assert.ok(count(parts, pose) >= 2, pose + ' is somebody’s');
      // (and with only two playing, still not the same one)
      const two = classReaction('hit', CLASS.slice(0, 2), luck, { span: HIT_SPAN });
      assert.notEqual(two[0].pose, two[1].pose);
    }
  });

  test('...and not all on the same beat: one after another over the first half second', () => {
    for (const luck of [...SEEDS.map(dice), ...loaded]) {
      const parts = classReaction('hit', CLASS, luck, { span: HIT_SPAN });
      const starts = parts.map((part) => part.at).sort((a, b) => a - b);
      assert.equal(new Set(starts).size, CLASS.length, 'no two start together');
      assert.equal(starts[0], 0);
      assert.ok(starts.at(-1) <= 0.5);
      for (const part of parts) {
        assert.ok(part.span >= 0.9 && part.span <= 1.2, 'each is about a second');
        assert.ok(part.at + part.span <= HIT_SPAN + 1e-9);
      }
    }
  });

  test('nobody leaves their seat for it', () => {
    for (const part of classReaction('hit', CLASS, dice(4), { span: HIT_SPAN })) assert.ok(!ON_THEIR_FEET.includes(part.pose));
  });
});

describe('the word solved', () => {
  test('everybody is on their feet, and a few high-five the neighbour beside them', () => {
    for (const luck of [...SEEDS.map(dice), ...loaded]) {
      const parts = classReaction('won', CLASS, luck, { span: 4.6 });
      for (const part of parts) assert.ok(ON_THEIR_FEET.includes(part.pose), part.pose);
      const fives = parts.filter((part) => part.pose === 'highFive');
      assert.equal(fives.length, 4, 'two pairs of them, in a class of eight');
      assert.equal(count(parts, 'jump'), 4);
      for (const five of fives) {
        const me = CLASS.find((p) => p.id === five.id);
        // the other one is at the next desk along, on the side this one steps out to, and steps out to meet them
        const other = fives.find((o) => { const p = CLASS.find((q) => q.id === o.id); return p.row === me.row && p.col === me.col + five.side; });
        assert.ok(other, five.id + ' has a neighbour to meet');
        assert.equal(other.side, -five.side);
        // (they get up together, and their hands meet at the same moment)
        assert.equal(other.at, five.at);
        assert.equal(other.beat, five.beat);
        assert.ok(five.beat > 0.5 && five.beat < 1.5);
      }
    }
  });

  test('everybody steps out to one side or the other, and it lasts as long as the cheer', () => {
    for (const luck of SEEDS.map(dice)) {
      const parts = classReaction('won', CLASS, luck, { span: 4.6 });
      for (const part of parts) {
        assert.ok(part.side === 1 || part.side === -1);
        assert.ok(Math.abs(part.at + part.span - 4.6) < 1e-9, 'they sit down as the cheer ends');
        assert.ok(part.at <= 0.35);
      }
    }
  });

  test('nobody steps out onto a piece of floor that is taken: with no room at all, hands go up in the seat', () => {
    // the teacher is in the aisle between the second and third columns of the front row
    const taken = (p, side) => p.row === 0 && ((p.col === 1 && side === 1) || (p.col === 2 && side === -1));
    for (const luck of [...SEEDS.map(dice), ...loaded]) {
      for (const part of classReaction('won', CLASS, luck, { span: 4.6, taken })) {
        assert.ok(!taken(CLASS.find((p) => p.id === part.id), part.side), part.id + ' steps the other way');
      }
      const boxedIn = classReaction('won', CLASS.slice(0, 1), luck, { span: 4.6, taken: () => true });
      assert.deepEqual(poses(boxedIn), ['handsUp']);
      assert.equal(boxedIn[0].side, 0);
    }
  });

  test('two with a desk between them are not neighbours', () => {
    const apart = [CLASS[0], CLASS[2], CLASS[5], CLASS[7]];
    for (const luck of SEEDS.map(dice)) assert.deepEqual(poses(classReaction('won', apart, luck, { span: 4.6 })), ['jump', 'jump', 'jump', 'jump']);
    // (nor are two in the same column, one behind the other)
    for (const luck of SEEDS.map(dice)) assert.equal(count(classReaction('won', [CLASS[1], CLASS[5]], luck, { span: 4.6 }), 'highFive'), 0);
  });

  test('with less motion wanted, every hand goes up and everybody stays in their seat', () => {
    for (const luck of SEEDS.map(dice)) {
      const parts = classReaction('won', CLASS, luck, { span: 4.6, still: true });
      assert.deepEqual([...new Set(poses(parts))], ['handsUp']);
      for (const part of parts) assert.equal(part.side, 0);
    }
    assert.deepEqual([...new Set(poses(classReaction('hit', CLASS, dice(7), { span: HIT_SPAN, still: true })))], ['handsUp']);
  });
});

describe('a wrong letter', () => {
  test('all at once: arms thrown up for one or two, and the rest slump each their own way', () => {
    for (const luck of [...SEEDS.map(dice), ...loaded]) {
      const parts = classReaction('miss', CLASS, luck, { span: 1.55 });
      for (const part of parts) {
        assert.equal(part.at, 0, 'the slump keeps its timing: as the groan starts');
        assert.equal(part.span, 1.55);
      }
      assert.equal(count(parts, 'despair'), 2);
      for (const pose of ['headDesk', 'facepalm', 'deflated']) assert.equal(count(parts, pose), 2, pose);
      assert.equal(count(classReaction('miss', CLASS.slice(0, 5), luck, { span: 1.55 }), 'despair'), 1);
      // (two of them left playing: nobody throws their arms up over it)
      assert.equal(count(classReaction('miss', CLASS.slice(0, 2), luck, { span: 1.55 }), 'despair'), 0);
    }
  });

  test('who does which changes from one wrong letter to the next', () => {
    const luck = dice(11);
    const seen = new Set();
    for (let i = 0; i < 6; i++) seen.add(JSON.stringify(classReaction('miss', CLASS, luck, { span: 1.55 }).map((part) => [part.id, part.pose]).sort()));
    assert.ok(seen.size > 3);
  });
});

describe('the man hanged', () => {
  test('heads on desks, a face or two in a hand, and somebody throws their pencil down', () => {
    for (const luck of [...SEEDS.map(dice), ...loaded]) {
      const parts = classReaction('lost', CLASS, luck, { span: 7.15, speaker: 'c' });
      assert.equal(count(parts, 'pencilDown'), 1);
      assert.ok(count(parts, 'headDesk') >= 4, 'most of them');
      assert.ok(count(parts, 'facepalm') >= 1);
      // whoever has something to say about it throws their arms up to say it
      assert.equal(parts.find((part) => part.id === 'c').pose, 'despair');
      assert.equal(count(parts, 'despair'), 1);
      for (const part of parts) assert.ok(Math.abs(part.at + part.span - 7.15) < 1e-9, 'down for all of it');
    }
  });

  test('with nobody to speak, nobody throws their arms up; and one alone throws the pencil', () => {
    const parts = classReaction('lost', CLASS, dice(3), { span: 7 });
    assert.equal(count(parts, 'despair'), 0);
    assert.equal(count(parts, 'pencilDown'), 1);
    assert.deepEqual(poses(classReaction('lost', CLASS.slice(0, 1), dice(3), { span: 7 })), ['pencilDown']);
    assert.deepEqual(poses(classReaction('lost', CLASS.slice(0, 1), dice(3), { span: 7, speaker: 'a' })), ['despair']);
  });

  test('it is longer than a wrong letter is', () => {
    const lost = classReaction('lost', CLASS, dice(3), { span: 7.15 }), miss = classReaction('miss', CLASS, dice(3), { span: 1.55 });
    assert.ok(Math.min(...lost.map((part) => part.span)) > 3 * Math.max(...miss.map((part) => part.span)));
  });
});

describe('a jump', () => {
  test('up out of the seat in the first moments, and back down in it by the end', () => {
    assert.deepEqual(leap(0, 4.6, 0.3), { rise: 0, hop: 0 });
    assert.ok(leap(0.15, 4.6, 0.3).rise > 0.3 && leap(0.15, 4.6, 0.3).rise < 0.7);
    for (let t = 0.3; t <= 4.1; t += 0.05) assert.equal(leap(t, 4.6, 0.3).rise, 1, 'standing at ' + t);
    assert.ok(leap(4.4, 4.6, 0.3).rise < 0.5);
    assert.equal(leap(4.6, 4.6, 0.3).rise, 0);
    assert.equal(leap(5, 4.6, 0.3).rise, 0);
  });

  test('off the floor again and again while they are up, and never while getting up or sitting down', () => {
    let jumps = 0, wasUp = false, highest = 0;
    for (let t = 0; t <= 4.6; t += 0.01) {
      const { rise, hop } = leap(t, 4.6, 0.3);
      assert.ok(hop >= 0 && hop <= 0.2);
      if (rise < 1) assert.equal(hop, 0, 'feet on the floor at ' + t);
      highest = Math.max(highest, hop);
      const up = hop > 0.08;
      if (up && !wasUp) jumps++;
      wasUp = up;
    }
    assert.ok(highest > 0.12);
    assert.ok(jumps >= 6, 'jumped ' + jumps + ' times');
  });

  test('each to their own rhythm', () => {
    const at = (beat) => leap(1.7, 4.6, beat).hop;
    assert.notEqual(at(0.1), at(0.6));
    // (two who high-five have the same beat, and are in step)
    assert.equal(at(0.93), at(0.93));
  });
});

describe('confetti', () => {
  const BOARD = { halfWidth: 2.2, bottom: 1, top: 2.8, z: -6.12, ceiling: 3.15 };
  const ROOM = { halfWidth: 4.6, backZ: 6.2 };

  test('a burst is the same burst each time, and a different one from the next', () => {
    assert.deepEqual(confettiBurst(40, BOARD, 9, 1), confettiBurst(40, BOARD, 9, 1));
    assert.notDeepEqual(confettiBurst(40, BOARD, 9, 1), confettiBurst(40, BOARD, 9, 2));
    const pieces = confettiBurst(170, BOARD, 9, 1);
    assert.equal(pieces.length, 170);
    assert.equal(new Set(pieces.map((piece) => piece.colour)).size, 9, 'in every colour');
    for (const piece of pieces) assert.ok(Number.isInteger(piece.colour) && piece.colour >= 0 && piece.colour < 9);
  });

  test('it comes off the face of the board, out into the room', () => {
    const pieces = confettiBurst(170, BOARD, 9, 3);
    for (const piece of pieces) {
      assert.ok(Math.abs(piece.x) <= BOARD.halfWidth && piece.y >= BOARD.bottom && piece.y <= BOARD.top && piece.z === BOARD.z);
      assert.ok(piece.vz > 0, 'away from the wall');
      // nothing is seen of it until it leaves
      assert.equal(confettiAt(piece, 0, BOARD).shown, false);
      assert.equal(confettiAt(piece, 0.3, BOARD).shown, true);
    }
    // a second in, all of it is in the air in front of the board
    for (const piece of pieces) {
      const at = confettiAt(piece, 1, BOARD);
      assert.ok(at.z > BOARD.z + 0.5 && !at.landed && at.y > 0.5);
    }
  });

  test('it stays inside the room, comes down, and lies where it lands', () => {
    const pieces = confettiBurst(170, BOARD, 9, 5);
    for (const piece of pieces) {
      let last = confettiAt(piece, 0.26, BOARD), landedAt = null;
      for (let t = 0.3; t <= 12; t += 0.05) {
        const at = confettiAt(piece, t, BOARD);
        assert.ok(Math.abs(at.x) < ROOM.halfWidth - 0.3 && at.z < ROOM.backZ && at.z >= BOARD.z, 'inside the walls');
        assert.ok(at.y >= 0.02 - 1e-9 && at.y <= BOARD.ceiling, 'between the floor and the ceiling');
        assert.ok(Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) < 0.45, 'no jumps in its flight');
        if (at.landed && landedAt === null) landedAt = { ...at, t };
        if (landedAt) {
          assert.equal(at.y, 0.02);
          assert.ok(Math.abs(at.x - landedAt.x) < 1e-9 && Math.abs(at.z - landedAt.z) < 1e-9, 'it does not move again');
          assert.equal(at.tip, Math.PI / 2, 'flat on the floor');
        }
        last = at;
      }
      assert.ok(landedAt, 'it lands');
      assert.ok(landedAt.t > 1.5 && landedAt.t < 9, 'in ' + landedAt.t + ' seconds');
    }
    // most of it is still coming down when the cheer ends, four and a half seconds in: it is seen for all of it
    const flying = pieces.filter((piece) => !confettiAt(piece, 3, BOARD).landed).length;
    assert.ok(flying > pieces.length * 0.6, flying + ' still in the air after three seconds');
  });
});

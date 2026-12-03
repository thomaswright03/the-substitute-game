// The class's reactions at hangman (reactions.js): who does what, and when; how a jump goes; and
// where the confetti is.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { HIT_SPAN, classReaction, confettiAt, confettiBurst } from '../../src/reactions.js';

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

});

describe('the word solved', () => {
  test('everybody celebrates where they sit: hands up for some and clapping for the rest, for as long as the cheer', () => {
    for (const luck of [...SEEDS.map(dice), ...loaded]) {
      const parts = classReaction('won', CLASS, luck, { span: 4.6 });
      assert.deepEqual(parts.map((part) => part.id).sort(), CLASS.map((p) => p.id).sort());
      assert.equal(count(parts, 'handsUp'), 4);
      assert.equal(count(parts, 'clap'), 4);
      for (const part of parts) {
        // (nobody steps out of their seat, to either side)
        assert.equal(part.side, 0);
        assert.ok(Math.abs(part.at + part.span - 4.6) < 1e-9, 'it ends as the cheer ends');
        assert.ok(part.at <= 0.35);
      }
    }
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

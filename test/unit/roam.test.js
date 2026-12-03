import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PORTALS, atBuffet, beginExit, doorPushed, getaways, inTimeout, isDashing, isLeaving, isRoaming, keepApart, onTheirFeet, reachedDesk, reachedStage, resetRoam, setOpenWays, shove, stepRoam, wayBetween } from '../../src/roam.js';
import { callOff, charging, newHunt, stepHunt } from '../../src/hunt.js';
import { BUFFET, DESK_SPOT, ROOM, STAGE, TEACHER_DESK, TIMEOUT } from '../../src/data.js';
import { DECOR_COLLIDERS } from '../../src/decor.js';

const chair = { x: ROOM.colsX[1], z: ROOM.rowsZ[0] + 0.5 };
const rnd = () => 0.5;

// every desk and its chair, as a box nobody should walk through
const DESKS = ROOM.colsX.flatMap((x) => ROOM.rowsZ.map((z) => ({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.3, maxZ: z + 0.65 })));

function walk(id, want, seconds, leaving = 0) {
  const visited = [];
  let last = null;
  for (let t = 0; t < seconds; t += 0.05) {
    last = stepRoam(id, want, chair, 0.05, leaving, rnd);
    if (last) visited.push(last);
  }
  return { last, visited };
}

describe('students out of their seats', () => {
  test('a path keeps to the aisles: no step of it crosses a desk', () => {
    const points = [{ x: ROOM.colsX[0], z: ROOM.rowsZ[0] + 0.5 }, { x: ROOM.colsX[3], z: ROOM.rowsZ[1] + 0.5 }, { x: ROOM.doorX, z: ROOM.backZ - 0.5 }, { x: ROOM.halfWidth - 0.4, z: -1.7 }, { x: 0, z: 3.6 }];
    for (const from of points) {
      for (const to of points) {
        const path = [from, ...wayBetween(from, to)];
        for (let i = 1; i < path.length - 1; i++) {
          for (let k = 0; k <= 10; k++) {
            const x = path[i].x + (path[i + 1].x - path[i].x) * k / 10, z = path[i].z + (path[i + 1].z - path[i].z) * k / 10;
            const hit = DESKS.find((d) => x > d.minX && x < d.maxX && z > d.minZ && z < d.maxZ);
            // (the last step may end at a chair: that is where they sit)
            assert.ok(!hit || i === path.length - 2, `through a desk at ${x.toFixed(2)}, ${z.toFixed(2)}`);
          }
        }
      }
    }
  });

  test('a seated student stays seated; a restless one gets up and wanders', () => {
    resetRoam();
    assert.equal(stepRoam('a', 'seat', chair, 0.05, 0, rnd), null);
    assert.equal(isRoaming('a'), false);
    const { visited } = walk('a', 'wander', 6);
    assert.equal(isRoaming('a'), true);
    assert.ok(visited.some((v) => v.moving));
    assert.ok(visited.some((v) => Math.hypot(v.x - chair.x, v.z - chair.z) > 1), 'left the desk behind');
    assert.ok(visited.every((v) => Math.abs(v.x) < ROOM.halfWidth && v.z > ROOM.frontZ && v.z < ROOM.backZ), 'stayed in the room');
  });

  test('told to sit, they walk back and sit down', () => {
    resetRoam();
    walk('b', 'wander', 5);
    const { last } = walk('b', 'seat', 30);
    assert.equal(last, null);
    assert.equal(isRoaming('b'), false);
  });

  test('one making a break for it reaches a way out and gets as ready to take it as they have got', () => {
    resetRoam();
    walk('c', 'wander', 2);
    const half = walk('c', 'escape', 20, 0.5).last;
    assert.ok(['door', 'window', 'portal'].includes(half.exit));
    assert.ok(half.climbing > 0.45 && half.climbing <= 0.5);
    const ready = walk('c', 'escape', 1, 1).last;
    assert.equal(ready.climbing, 1);
    assert.equal(ready.out, false);
    assert.ok(Math.abs(ready.x) < ROOM.halfWidth && ready.z < ROOM.backZ, 'still in the room: nothing is broken yet');
    // stopped in time, they come back and go to their seat, and their way out shuts
    assert.equal(walk('c', 'seat', 30).last, null);
    assert.deepEqual(getaways(), []);
  });
});

describe('leaving for good', () => {
  // which way a student goes depends on the roll: under 0.4 a window, under 0.7 the door, else the wall
  const leaves = (id, roll) => {
    resetRoam();
    const kind = beginExit(id, chair, () => roll);
    assert.equal(isLeaving(id), true);
    const seen = [];
    let last = null;
    for (let t = 0; t < 12 && isLeaving(id); t += 1 / 30) {
      last = stepRoam(id, 'seat', chair, 1 / 30, 0, rnd);
      seen.push({ ...last, door: doorPushed(), ways: getaways() });
    }
    return { kind, seen, last };
  };

  test('out of a window: a run, a leap at the glass, and down the other side', () => {
    const { kind, seen, last } = leaves('w', 0.1);
    assert.equal(kind, 'window');
    const through = seen.filter((s) => !s.out && s.x > ROOM.halfWidth);
    assert.ok(through.length > 0, 'seen on the far side of the wall');
    assert.ok(Math.max(...seen.map((s) => s.y)) > 0.9, 'over the sill');
    assert.ok(Math.max(...seen.map((s) => s.lean)) > 1.3, 'head first');
    assert.equal(last.out, true);
    assert.equal(isRoaming('w'), false, 'and then they are nobody\u2019s concern');
  });

  test('out of the door: it is flung open, they are gone down the corridor, and it slams', () => {
    const { kind, seen, last } = leaves('d', 0.5);
    assert.equal(kind, 'door');
    assert.ok(Math.max(...seen.map((s) => s.door)) > 0.95, 'the door opens for them');
    assert.ok(seen.some((s) => !s.out && s.z > ROOM.backZ), 'seen in the corridor');
    assert.equal(last.out, true);
    assert.equal(doorPushed(), 0, 'shut behind them');
  });

  test('through the wall: a hole opens, they walk into it, and it closes', () => {
    const { kind, seen, last } = leaves('p', 0.9);
    assert.equal(kind, 'portal');
    const hole = (s) => s.ways.find((w) => w.id === 'p');
    assert.ok(PORTALS.some((z) => Math.abs(seen.find((s) => s.out).z - z) < 0.01), 'at one of the spots on the left wall');
    const arrived = seen.findIndex((s) => hole(s).through > 0);
    assert.ok(hole(seen[arrived]).open > 0.99, 'wide open by the time they reach it');
    assert.ok(seen.some((s) => !s.out && s.x < -ROOM.halfWidth), 'into the wall');
    assert.equal(last.out, true);
    assert.ok(hole(seen[seen.length - 2]).open < 0.01, 'closed after them');
    assert.deepEqual(getaways(), []);
  });

  test('one who was already at their way out goes straight through it', () => {
    resetRoam();
    walk('e', 'wander', 1);
    const ready = walk('e', 'escape', 25, 1).last;
    assert.equal(ready.climbing, 1);
    assert.equal(beginExit('e', chair, rnd), ready.exit);
    let steps = 0, at = ready;
    while (isLeaving('e') && !at.out && steps++ < 200) at = stepRoam('e', 'seat', chair, 1 / 30, 0, rnd);
    assert.ok(steps < 40, `took ${steps} frames to go through`);
    resetRoam();
  });
});

describe('called up to the teacher’s desk', () => {
  test('a student walks up the aisles, stands in front of the desk facing the teacher, and walks back when sent', () => {
    resetRoam();
    assert.equal(reachedDesk('v'), false);
    const up = walk('v', 'desk', 12);
    assert.ok(reachedDesk('v'));
    assert.ok(Math.hypot(up.last.x - DESK_SPOT.x, up.last.z - DESK_SPOT.z) < 0.01);
    assert.ok(Math.abs(Math.abs(up.last.yaw) - Math.PI) < 1e-9, 'facing the board, where the teacher sits');
    assert.equal(up.last.moving, false);
    // in front of the desk, not in it, and nobody walked through a desk to get there
    assert.ok(DESK_SPOT.z > TEACHER_DESK.z + TEACHER_DESK.halfDepth + 0.3);
    for (const at of up.visited) {
      // (the first steps are sideways out of their own chair)
      if (Math.abs(at.z - chair.z) < 1e-6) continue;
      for (const d of DESKS) assert.ok(!(at.x > d.minX && at.x < d.maxX && at.z > d.minZ && at.z < d.maxZ), `through a desk at ${at.x.toFixed(2)}, ${at.z.toFixed(2)}`);
    }
    const back = walk('v', 'seat', 12);
    assert.equal(back.last, null, 'sitting down again');
    assert.equal(isRoaming('v'), false);
    assert.equal(reachedDesk('v'), false);
    resetRoam();
  });
});

describe('called to the front of the class', () => {
  test('a student walks out in front of the front row and turns to face the class', () => {
    resetRoam();
    assert.equal(reachedStage('p'), false);
    const up = walk('p', 'stage', 12);
    assert.ok(reachedStage('p'));
    assert.ok(Math.hypot(up.last.x - STAGE.x, up.last.z - STAGE.z) < 0.01);
    assert.equal(up.last.yaw, 0, 'facing the back of the room, where the class is');
    assert.ok(STAGE.z < ROOM.rowsZ[0] - 1, 'clear of the front desks');
    assert.equal(reachedDesk('p'), false);
    walk('p', 'seat', 12);
    assert.equal(isRoaming('p'), false);
    resetRoam();
  });
});

describe('students on their feet are solid', () => {
  test('two who end up in the same place step apart, and stay in the room', () => {
    resetRoam();
    // both called up to the same spot in front of the teacher's desk
    for (let t = 0; t < 12; t += 0.05) {
      stepRoam('a', 'desk', chair, 0.05, 0, rnd);
      stepRoam('b', 'desk', { x: ROOM.colsX[2], z: chair.z }, 0.05, 0, rnd);
    }
    let [a, b] = onTheirFeet();
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01, 'they start out on top of each other');
    keepApart();
    [a, b] = onTheirFeet();
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 0.6) < 1e-9, 'a body\'s width apart');
    keepApart();
    const [a2, b2] = onTheirFeet();
    assert.deepEqual([a2, b2], [a, b], 'and once apart they are left alone');
    resetRoam();
  });

  test('two who meet head on in an aisle go round each other and on their way', () => {
    resetRoam();
    const aisle = (ROOM.colsX[1] + ROOM.colsX[2]) / 2;
    const top = { x: aisle, z: ROOM.rowsZ[0] - 1 }, bottom = { x: aisle, z: ROOM.rowsZ[1] + 1.35 };
    // each sent to where the other started, straight down the same aisle (the same random numbers for both)
    stepRoam('up', 'wander', bottom, 0, 0, rnd);
    stepRoam('down', 'wander', top, 0, 0, rnd);
    const starts = Object.fromEntries(onTheirFeet().map((o) => [o.id, { x: o.x, z: o.z }]));
    let closest = Infinity, stuck = 0;
    for (let t = 0; t < 8; t += 1 / 30) {
      stepRoam('up', 'seat', top, 1 / 30, 0, rnd);
      stepRoam('down', 'seat', bottom, 1 / 30, 0, rnd);
      keepApart();
      const [p, q] = onTheirFeet();
      if (!p) break;
      // (the one who kept their line sits down first; the one who stepped round them a moment later)
      if (!q) continue;
      const apart = Math.hypot(p.x - q.x, p.z - q.z);
      closest = Math.min(closest, apart);
      if (apart < 0.62) stuck += 1 / 30;
    }
    assert.ok(starts.up && starts.down);
    assert.ok(closest > 0.55, 'never inside each other');
    assert.ok(stuck < 1.5, `not left pushing at each other (${stuck.toFixed(1)} s together)`);
    assert.deepEqual(onTheirFeet(), [], 'and both get where they were going, and sit down');
    resetRoam();
  });

  // A dice that gives the same throws every time.
  const dice = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const seats = ROOM.rowsZ.flatMap((z) => ROOM.colsX.map((x) => ({ x, z: z + 0.5 })));
  // Steps the whole class for a while, each wanting what `want` says, and says how far each of
  // those still on their feet walked in the last five seconds of it.
  const classFor = (seconds, want, luck) => {
    const walked = {}, last = {};
    for (let t = 0; t < seconds; t += 1 / 60) {
      seats.forEach((seat, i) => stepRoam('s' + i, want(i, t), seat, 1 / 60, 0, luck));
      keepApart();
      if (t < seconds - 5) continue;
      for (const o of onTheirFeet()) {
        if (last[o.id]) walked[o.id] = (walked[o.id] || 0) + Math.hypot(o.x - last[o.id].x, o.z - last[o.id].z);
        last[o.id] = { x: o.x, z: o.z };
      }
    }
    return Object.values(walked);
  };

  test('two walking to the very same spot both get there: neither goes round and round the other', () => {
    // (they used to: each pushed the other back as far as it had just stepped, and the step to
    // the side made a circle of it)
    for (const [first, second] of [[1, 2], [0, 3], [5, 6]]) {
      resetRoam();
      const walked = {}, last = {};
      for (let t = 0; t < 20; t += 1 / 60) {
        stepRoam('a', 'desk', seats[first], 1 / 60, 0, rnd);
        stepRoam('b', 'desk', seats[second], 1 / 60, 0, rnd);
        keepApart();
        if (t < 15) continue;
        for (const o of onTheirFeet()) {
          if (last[o.id]) walked[o.id] = (walked[o.id] || 0) + Math.hypot(o.x - last[o.id].x, o.z - last[o.id].z);
          last[o.id] = { x: o.x, z: o.z };
        }
      }
      assert.ok(reachedDesk('a') && reachedDesk('b'), 'both arrived');
      assert.deepEqual(Object.values(walked).map((m) => Math.round(m * 100)), [0, 0], 'and stand still');
      const [a, b] = onTheirFeet();
      // one on the spot or beside it, the other a body's width from them
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.6 - 1e-6);
      for (const o of [a, b]) assert.ok(Math.hypot(o.x - DESK_SPOT.x, o.z - DESK_SPOT.z) < 0.75, 'at the spot, or beside it');
    }
    resetRoam();
  });

  test('a whole class sent to the buffet gets there, and stands at it: nobody is left circling', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      resetRoam();
      const walked = classFor(40, () => 'buffet', dice(seed));
      assert.equal(seats.filter((_, i) => atBuffet('s' + i)).length, 8, 'all eight have arrived (seed ' + seed + ')');
      assert.ok(walked.every((m) => m < 0.01), 'and are standing still: ' + walked.map((m) => m.toFixed(1)).join(' '));
      // nobody inside anybody else
      const up = onTheirFeet();
      for (const a of up) for (const b of up) if (a.id < b.id) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.6 - 1e-6);
      // ...and sent back to their seats, every one of them sits down
      classFor(35, () => 'seat', dice(seed));
      assert.deepEqual(onTheirFeet(), [], 'all sat down again (seed ' + seed + ')');
    }
    resetRoam();
  });

  test('everybody up and wandering, then all told to sit at once: they all get back to their own seats', () => {
    for (const seed of [11, 12, 13]) {
      resetRoam();
      classFor(25, () => 'wander', dice(seed));
      assert.equal(onTheirFeet().length, 8);
      classFor(40, () => 'seat', dice(seed));
      assert.deepEqual(onTheirFeet(), [], 'all sat down (seed ' + seed + ')');
    }
    resetRoam();
  });

  test('two making for the same open window both get to it, and neither is left walking', () => {
    resetRoam();
    setOpenWays({ windows: [true, false, false] });
    let moving = 0;
    for (let t = 0; t < 25; t += 1 / 60) {
      const a = stepRoam('a', 'escape', seats[0], 1 / 60, 0.5, rnd), b = stepRoam('b', 'escape', seats[5], 1 / 60, 0.5, rnd);
      keepApart();
      moving = (a && a.moving ? 1 : 0) + (b && b.moving ? 1 : 0);
    }
    setOpenWays(null);
    assert.equal(moving, 0);
    // both are at it, getting ready to go (the one who was there first on the spot, the other beside them)
    assert.deepEqual(getaways().map((g) => [g.kind, g.index, g.open > 0]), [['window', 0, true], ['window', 0, true]]);
    resetRoam();
  });

  test('students running from something each find a spot of their own', () => {
    resetRoam();
    const threat = { x: 0, z: -4 };
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    let seed = 7;
    const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 9; t += 1 / 30) {
      ids.forEach((id, i) => stepRoam(id, 'wander', { x: ROOM.colsX[i % 4], z: ROOM.rowsZ[Math.floor(i / 4)] + 0.5 }, 1 / 30, 0, dice, true, threat));
      keepApart();
    }
    const where = onTheirFeet();
    assert.equal(where.length, ids.length);
    for (let i = 0; i < where.length; i++) {
      for (let j = i + 1; j < where.length; j++) {
        const apart = Math.hypot(where[i].x - where[j].x, where[i].z - where[j].z);
        assert.ok(apart > 0.7, `${where[i].id} and ${where[j].id} are ${apart.toFixed(2)} m apart`);
      }
    }
    resetRoam();
  });

  test('a shove moves a student, but not through a wall, and not one who is already out of the window', () => {
    resetRoam();
    walk('s', 'wander', 2);
    const before = onTheirFeet().find((x) => x.id === 's');
    shove('s', 0.2, -0.1);
    const after = onTheirFeet().find((x) => x.id === 's');
    assert.ok(Math.abs(after.x - before.x - 0.2) < 1e-9 && Math.abs(after.z - before.z + 0.1) < 1e-9);
    shove('s', 50, 50);
    const cornered = onTheirFeet().find((x) => x.id === 's');
    assert.ok(cornered.x <= ROOM.halfWidth - 0.3 + 1e-9 && cornered.z <= ROOM.backZ - 0.3 + 1e-9);
    shove('nobody', 1, 1); // (nothing to move, and nothing breaks)
    // someone going through their way out is past bumping into
    beginExit('g', chair, rnd);
    let at = null, steps = 0;
    while ((!at || !getaways().find((x) => x.id === 'g' && x.through > 0)) && steps++ < 600) at = stepRoam('g', 'seat', chair, 1 / 30, 0, rnd);
    assert.equal(onTheirFeet().some((x) => x.id === 'g'), false);
    resetRoam();
  });
});

describe('running from something', () => {
  const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const off = (at, it) => Math.hypot(at.x - it.x, at.z - it.z);
  const where = (id) => onTheirFeet().find((o) => o.id === id);

  test('a panicking student gets away from what is after them, and runs again when it comes close', () => {
    resetRoam();
    const threat = { x: chair.x, z: chair.z + 1 };
    let at = null;
    for (let t = 0; t < 6; t += 1 / 30) at = stepRoam('runner', 'wander', chair, 1 / 30, 0, rnd, true, threat);
    assert.ok(off(at, threat) > 3.5, `got ${off(at, threat).toFixed(1)} m away`);
    assert.equal(at.moving, false, 'and stays there, watching it');
    assert.ok(Math.abs(at.yaw - Math.atan2(threat.x - at.x, threat.z - at.z)) < 1e-9, 'they can’t look away');
    // it comes for them, from the side: they are off again, the other way
    const closer = { x: at.x + 2.5, z: at.z };
    for (let t = 0; t < 4; t += 1 / 30) at = stepRoam('runner', 'wander', chair, 1 / 30, 0, rnd, true, closer);
    assert.ok(off(at, closer) > 3.5, 'they are off again');
    resetRoam();
  });

  test('wherever it goes, nobody takes a step that brings them nearer to it', () => {
    for (const seed of [3, 17, 2024]) {
      resetRoam();
      const roll = dice(seed);
      const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
      const chairs = ids.map((_, i) => ({ x: ROOM.colsX[i % 4], z: ROOM.rowsZ[Math.floor(i / 4)] + 0.5 }));
      // it wanders the room at a student's pace, by no route in particular, straight through the desks
      const it = { x: ROOM.doorX, z: ROOM.backZ, next: { x: ROOM.doorX, z: ROOM.backZ } };
      let goal = { x: 0, z: 0 }, moved = 0;
      ids.forEach((id, i) => stepRoam(id, 'wander', chairs[i], 0, 0, roll, true, it));
      for (let t = 0; t < 60; t += 1 / 30) {
        if (off(it, goal) < 0.3) goal = { x: (roll() * 2 - 1) * 4, z: (roll() * 2 - 1) * 5 };
        const far = off(it, goal), step = 2.2 / 30;
        it.x += (goal.x - it.x) / far * step;
        it.z += (goal.z - it.z) / far * step;
        // (where it will be in under a second: they keep away from that too)
        it.next = { x: it.x + (goal.x - it.x) / far * Math.min(far, 1.7), z: it.z + (goal.z - it.z) / far * Math.min(far, 1.7) };
        ids.forEach((id, i) => {
          const from = where(id);
          const to = stepRoam(id, 'wander', chairs[i], 1 / 30, 0, roll, true, it);
          moved += off(from, to);
          if (isDashing(id)) return; // (cornered, and going for it: the one time they may)
          assert.ok(off(to, it) >= off(from, it) - 1e-6, `${id} stepped toward it at ${t.toFixed(2)} s (seed ${seed})`);
          assert.ok(off(to, it.next) >= off(from, it.next) - 1e-6, `${id} stepped toward where it was going at ${t.toFixed(2)} s (seed ${seed})`);
        });
        keepApart();
      }
      assert.ok(moved > 100, 'and they do run');
    }
    resetRoam();
  });

  test('they keep to the aisles as they run: nobody goes through a desk', () => {
    resetRoam();
    const roll = dice(11);
    const it = { x: -4, z: -5 };
    const seats = ROOM.colsX.map((x) => ({ x, z: ROOM.rowsZ[0] + 0.5 }));
    for (let t = 0; t < 8; t += 1 / 30) {
      // (it crosses the room, corner to corner, and they scatter ahead of it)
      it.x += 0.9 / 30;
      it.z += 1.1 / 30;
      seats.forEach((seat, i) => {
        const at = stepRoam('s' + i, 'wander', seat, 1 / 30, 0, roll, true, it);
        // (the first steps are sideways out of their own chair)
        if (Math.abs(at.z - seat.z) < 1e-6) return;
        for (const d of DESKS) assert.ok(!(at.x > d.minX && at.x < d.maxX && at.z > d.minZ && at.z < d.maxZ), `through a desk at ${at.x.toFixed(2)}, ${at.z.toFixed(2)}`);
      });
    }
    resetRoam();
  });

  // somebody put down wherever the test wants them (their `chair` is only where they get up from)
  const put = (id, at, it) => stepRoam(id, 'wander', at, 0, 0, rnd, true, it);
  const CORNER = { x: 3.95, z: -4 }; // the front corner by the windows: the end of an aisle and of the strip along the front

  test('one with nowhere left to go stays where they are, shaking, until it is nearly on them', () => {
    resetRoam();
    // it comes at them across the desks: along the front and up the aisle are both nearer to it
    const it = { x: 0.95, z: -1 };
    put('c', CORNER, it);
    for (let t = 0; t < 1.2; t += 1 / 30) {
      it.x += 1.2 / 30;
      it.z -= 1.2 / 30;
      const now = stepRoam('c', 'wander', CORNER, 1 / 30, 0, rnd, true, it);
      assert.ok(off(now, it) > 1.8);
      assert.equal(now.moving, false, `waiting, with it ${off(now, it).toFixed(1)} m off`);
      assert.equal(isDashing('c'), false);
      assert.ok(Math.abs(now.yaw - Math.atan2(it.x - now.x, it.z - now.z)) < 1e-9, 'and watching it come');
    }
    // and then they go: along the front, wide of it, and on across the room
    Object.assign(it, { x: CORNER.x - 1.2, z: CORNER.z + 1.2 });
    let now = stepRoam('c', 'wander', CORNER, 1 / 30, 0, rnd, true, it), nearest = Infinity, fastest = 0, frames = 0;
    assert.equal(isDashing('c'), true);
    while (isDashing('c') && frames++ < 200) {
      const before = now;
      now = stepRoam('c', 'wander', CORNER, 1 / 30, 0, rnd, true, it);
      nearest = Math.min(nearest, off(now, it));
      fastest = Math.max(fastest, off(now, before) * 30);
    }
    assert.ok(now.x < it.x - 0.5 || now.z > it.z + 0.5, 'past it');
    assert.ok(nearest > 1, `never nearer to it than ${nearest.toFixed(2)} m`);
    assert.ok(fastest > 3.5, `at a sprint (${fastest.toFixed(1)} m/s)`);
    resetRoam();
  });

  test('with it dead ahead they step out to one side and go round it, not through it; and once past, they keep going', () => {
    resetRoam();
    // two of them along the front of the room, and it coming along the front at them: the one
    // in the corner has the aisle to go up, but the nearer one is stopped behind a classmate
    const it = { x: -0.5, z: CORNER.z };
    const second = { x: CORNER.x - 0.85, z: CORNER.z };
    put('first', CORNER, { x: 1.5, z: -1.5 });
    stepRoam('first', 'wander', CORNER, 1 / 30, 0, rnd, true, { x: 1.5, z: -1.5 }); // (cornered, and staying)
    put('second', second, it);
    let now = null;
    for (; it.x < second.x - 1.85; it.x += 1.2 / 30) {
      now = stepRoam('second', 'wander', second, 1 / 30, 0, rnd, true, it);
      assert.equal(now.moving, false, 'nowhere to go: a classmate behind them, and it in front');
    }
    it.x = second.x - 1.7;
    let nearest = Infinity, widest = 0, frames = 0;
    do {
      now = stepRoam('second', 'wander', second, 1 / 30, 0, rnd, true, it);
      if (!frames) assert.equal(isDashing('second'), true, 'off they go');
      nearest = Math.min(nearest, off(now, it));
      widest = Math.max(widest, Math.abs(now.z - second.z));
      for (const d of DESKS) assert.ok(!(now.x > d.minX && now.x < d.maxX && now.z > d.minZ && now.z < d.maxZ), 'round it, but not through a desk');
    } while (isDashing('second') && frames++ < 200);
    assert.ok(now.x < it.x - 0.5, 'past it');
    assert.ok(widest > 0.8, `a step out to the side (${widest.toFixed(2)} m)`);
    assert.ok(nearest > 0.9, `never nearer to it than ${nearest.toFixed(2)} m`);
    assert.ok(Math.abs(now.z - second.z) < 0.01, 'and back into the strip beyond it');
    for (let t = 0; t < 3; t += 1 / 30) {
      const before = now;
      now = stepRoam('second', 'wander', second, 1 / 30, 0, rnd, true, it);
      assert.ok(off(now, it) >= off(before, it) - 1e-6);
    }
    assert.ok(off(now, it) > 3.5, 'it is behind them now');
    resetRoam();
  });

  test('with no room to get round it (in the aisle between the desks and the wall), nobody runs through it', () => {
    resetRoam();
    // one in the corner and one stopped short of them, up the aisle by the windows; and it coming down that aisle
    const it = { x: 3.8, z: 2 };
    const second = { x: CORNER.x, z: CORNER.z + 1 };
    put('first', CORNER, it);
    put('second', second, it);
    for (; it.z > second.z + 0.95; it.z -= 1.2 / 30) {
      for (const [id, at] of [['first', CORNER], ['second', second]]) {
        stepRoam(id, 'wander', at, 1 / 30, 0, rnd, true, it);
        assert.equal(isDashing(id), false);
      }
      keepApart();
    }
    const stuck = where('second'), corner = where('first');
    assert.ok(off(corner, CORNER) < 1e-9 && off(stuck, corner) > 0.8 && off(stuck, corner) <= 1, 'stopped short of the one in the corner');
    assert.ok(off(stuck, it) < 1.2, 'pressed against the wall, and it is on them');
    resetRoam();
  });

  test('the one it is after tires: after about four seconds they slow, and after eight they have no dash left in them', () => {
    const speed = (chased) => {
      resetRoam();
      const it = { x: -4, z: ROOM.rowsZ[0] + 0.5, after: 'r', chased };
      const before = stepRoam('r', 'wander', chair, 0, 0, rnd, true, it);
      const after = stepRoam('r', 'wander', chair, 0.1, 0, rnd, true, it);
      return off(before, after) * 10;
    };
    assert.ok(speed(0) > 2.3 && Math.abs(speed(3.9) - speed(0)) < 1e-9, 'fresh legs for the first four seconds');
    assert.ok(speed(5) < speed(0) * 0.7 && speed(7) < speed(0) * 0.45 && speed(7) > 0.5, `slower, and slower (${speed(5).toFixed(1)}, ${speed(7).toFixed(1)} m/s)`);
    const other = { x: -4, z: ROOM.rowsZ[0] + 0.5, after: 'somebody else', chased: 7 };
    resetRoam();
    const from = stepRoam('r', 'wander', chair, 0, 0, rnd, true, other), to = stepRoam('r', 'wander', chair, 0.1, 0, rnd, true, other);
    assert.ok(Math.abs(off(from, to) * 10 - speed(0)) < 1e-9, 'nobody else does');
    // cornered, and it has been after them too long: they wait for it
    for (const [chased, dashes] of [[7.5, true], [8.5, false]]) {
      resetRoam();
      const it = { x: CORNER.x - 1.2, z: CORNER.z + 1.2, after: 'c', chased };
      put('c', CORNER, it);
      stepRoam('c', 'wander', CORNER, 1 / 30, 0, rnd, true, it);
      assert.equal(isDashing('c'), dashes, `after ${chased} s`);
    }
    resetRoam();
  });
});

describe('Triple T going round the class', () => {
  const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const chairs = Object.fromEntries(ids.map((id, i) => [id, { x: ROOM.colsX[i % 4], z: ROOM.rowsZ[Math.floor(i / 4)] + 0.5 }]));

  // The whole hunt, as world.js and triplet.js play it: the class runs from him, he goes after
  // them one at a time, and whoever the bat finds stays where they fell.
  const hunt = (seed, dt = 1 / 30, limit = 240) => {
    resetRoam();
    const roll = dice(seed);
    const h = newHunt(ROOM.doorX, ROOM.backZ + 1.2);
    const floored = new Set(), dashing = new Set();
    /** every chase: who, for how long, and how it ended */
    const chases = [];
    let chase = null, t = 0, done = false, swings = 0, misses = 0, dashes = 0;
    ids.forEach((id) => stepRoam(id, 'wander', chairs[id], 0, 0, roll, true, h.threat));
    while (!done && t < limit) {
      t += dt;
      const before = Object.fromEntries(onTheirFeet().map((o) => [o.id, o]));
      for (const id of ids) {
        const to = stepRoam(id, 'wander', chairs[id], floored.has(id) ? 0 : dt, 0, roll, true, h.threat);
        if (floored.has(id)) {
          assert.deepEqual({ x: to.x, z: to.z }, { x: before[id].x, z: before[id].z }, 'laid out, and staying there');
          continue;
        }
        if (isDashing(id)) {
          if (!dashing.has(id)) dashes++;
          dashing.add(id);
          continue; // (the one time anybody may move toward him)
        }
        dashing.delete(id);
        const was = Math.hypot(before[id].x - h.x, before[id].z - h.z), is = Math.hypot(to.x - h.x, to.z - h.z);
        assert.ok(is >= was - 1e-6, `${id} stepped toward him at ${t.toFixed(2)} s (seed ${seed}): ${was.toFixed(3)} m to ${is.toFixed(3)} m`);
      }
      keepApart();
      const feet = onTheirFeet().filter((o) => !floored.has(o.id));
      const found = stepHunt(h, feet, dt, roll);
      if (found.down) floored.add(found.down);
      if ((found.down && dashing.has(found.down)) || found.missed) swings++;
      if (found.missed) misses++;
      if (chase && (h.target !== chase.id || found.down === chase.id)) {
        chases.push({ ...chase, lasted: t - chase.from, ended: found.down === chase.id ? 'down' : found.missed === chase.id ? 'missed' : 'dropped' });
        chase = null;
      }
      if (!chase && h.target) chase = { id: h.target, from: t };
      done = found.nobody;
    }
    return { t, done, floored, chases, swings, misses, dashes, h };
  };

  test('he gets round all of them, every time; nobody steps toward him but to dash past; and no chase goes on for ever', () => {
    let swings = 0, misses = 0, dashes = 0, longest = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const run = hunt(seed * 7919);
      assert.ok(run.done, `over in ${run.t.toFixed(0)} s (seed ${seed})`);
      assert.equal(run.floored.size, ids.length, 'every one of them laid out');
      assert.ok(run.t < 120, `it took ${run.t.toFixed(0)} s (seed ${seed})`);
      for (const c of run.chases) {
        assert.ok(c.lasted < 20, `he was after ${c.id} for ${c.lasted.toFixed(1)} s (seed ${seed})`);
        // he stays after the one he picked until they are down, or have got past him
        assert.notEqual(c.ended, 'dropped', `he gave up on ${c.id} (seed ${seed})`);
      }
      swings += run.swings;
      misses += run.misses;
      dashes += run.dashes;
      longest = Math.max(longest, ...run.chases.map((c) => c.lasted));
    }
    // a dash past him is a real chance, and about an even one
    assert.ok(dashes > 60 * 5, `${dashes} dashes in sixty visits`);
    assert.ok(misses / swings > 0.3 && misses / swings < 0.6, `${misses} of ${swings} swings at somebody running past met nothing`);
    assert.ok(longest > 6, 'and some of them give him a run for it');
  });

  test('it comes out the same on a slow machine and a fast one', () => {
    for (const dt of [1 / 144, 1 / 12, 0.25]) {
      for (const seed of [5, 6, 7, 8]) {
        const run = hunt(seed * 104729, dt);
        assert.ok(run.done && run.floored.size === ids.length && run.t < 120, `${run.floored.size} down after ${run.t.toFixed(0)} s at ${dt.toFixed(3)} s a frame`);
      }
    }
  });

  test('he walks at them first, and then runs', () => {
    resetRoam();
    const h = newHunt(0, 6);
    const prey = [{ id: 'p', x: 0, z: -40 }];
    assert.deepEqual(stepHunt(h, prey, 1.7, rnd), { down: null, missed: null, nobody: false }, 'a moment in the doorway first');
    assert.equal(h.z, 6);
    stepHunt(h, prey, 0.2, rnd);
    assert.equal(h.target, 'p');
    const walked = 6 - h.z;
    assert.equal(charging(h), false);
    for (let t = 0; t < 2; t += 0.1) stepHunt(h, prey, 0.1, rnd);
    const z = h.z;
    stepHunt(h, prey, 0.1, rnd);
    assert.equal(charging(h), true);
    assert.ok((z - h.z) / 0.1 > 2 * (walked / 0.2), 'more than twice as fast');
    // the class can see where he is, where he is going, who for, and for how long he has been at it
    assert.deepEqual({ x: h.threat.x, z: h.threat.z, after: h.threat.after }, { x: h.x, z: h.z, after: 'p' });
    assert.ok(h.threat.next.z < h.z - 2 && h.threat.chased > 2);
    // with nobody left, he says so
    assert.equal(stepHunt(h, [], 0.1, rnd).nobody, true);
  });

  test('called off (a round has found him), he is after nobody: the class keeps its distance and is left standing', () => {
    resetRoam();
    const roll = dice(99);
    const h = newHunt(ROOM.doorX, ROOM.backZ - 1);
    h.rest = 0;
    ids.forEach((id) => stepRoam(id, 'wander', chairs[id], 0, 0, roll, true, h.threat));
    for (let t = 0; t < 3; t += 1 / 30) {
      ids.forEach((id) => stepRoam(id, 'wander', chairs[id], 1 / 30, 0, roll, true, h.threat));
      keepApart();
      stepHunt(h, onTheirFeet(), 1 / 30, roll);
    }
    assert.ok(h.target && h.threat.after === h.target && h.threat.chased > 1);
    callOff(h);
    assert.deepEqual({ target: h.target, after: h.threat.after, chased: h.threat.chased, next: h.threat.next }, { target: null, after: null, chased: 0, next: { x: h.x, z: h.z } });
    // he stays where he is from now on; they go on keeping away from where that is, and nobody comes near
    const at = { x: h.x, z: h.z };
    for (let t = 0; t < 20; t += 1 / 30) {
      const before = Object.fromEntries(onTheirFeet().map((o) => [o.id, o]));
      for (const id of ids) {
        const to = stepRoam(id, 'wander', chairs[id], 1 / 30, 0, roll, true, h.threat);
        if (isDashing(id)) continue;
        assert.ok(Math.hypot(to.x - at.x, to.z - at.z) >= Math.hypot(before[id].x - at.x, before[id].z - at.z) - 1e-6, `${id} came nearer`);
      }
      keepApart();
    }
    assert.equal(onTheirFeet().length, ids.length);
    for (const o of onTheirFeet()) assert.ok(Math.hypot(o.x - at.x, o.z - at.z) > 1.5, `${o.id} is ${Math.hypot(o.x - at.x, o.z - at.z).toFixed(1)} m from him`);
    resetRoam();
  });

  test('one who gets past him is left alone while there is anybody else; nobody gets past him for ever', () => {
    // two of them in the back corners: he goes for the nearer, who is cornered, and dashes
    const lucky = (roll) => {
      resetRoam();
      const h = newHunt(1.5, 0.9);
      h.rest = 0;
      const seats = { near: { x: 3.9, z: 3.5 }, far: { x: -3.9, z: 3.5 } };
      const result = { h, missed: 0, down: [], after: [] };
      for (let t = 0; t < 40 && result.down.length < 2; t += 1 / 30) {
        for (const id of ['near', 'far']) stepRoam(id, 'wander', seats[id], result.down.includes(id) ? 0 : 1 / 30, 0, rnd, true, h.threat);
        const found = stepHunt(h, onTheirFeet().filter((o) => !result.down.includes(o.id)), 1 / 30, roll);
        if (h.target && result.after[result.after.length - 1] !== h.target) result.after.push(h.target);
        if (found.missed) result.missed++;
        if (found.down) result.down.push(found.down);
      }
      return result;
    };
    // (the bat always misses, for as long as it is allowed to)
    const charmed = lucky(() => 0);
    assert.deepEqual(charmed.after.slice(0, 2), ['near', 'far'], 'he turns to the other one');
    assert.equal(charmed.down.length, 2, 'and still gets them both in the end');
    assert.ok(charmed.missed >= 1 && charmed.missed <= 6, `${charmed.missed} misses, and no more: luck runs out`);
    // (and with no luck at all, the first one never gets past)
    const doomed = lucky(() => 0.999);
    assert.equal(doomed.missed, 0);
    assert.deepEqual(doomed.down, ['near', 'far']);
    resetRoam();
  });
});

describe('the timeout corner', () => {
  // (each test starts with nobody out of their seat)
  const fresh = () => resetRoam();

  test('a student given a timeout walks to the corner by the door and sits facing straight into it', () => {
    fresh();
    const { last, visited } = walk('a', 'timeout', 20);
    assert.ok(visited.some((p) => p.moving && !p.sitting), 'they walk there');
    assert.ok(last.sitting, 'and sit');
    assert.equal(last.moving, false);
    assert.ok(Math.abs(last.x - TIMEOUT.seat.x) < 1e-9 && Math.abs(last.z - TIMEOUT.seat.z) < 1e-9, 'on the chair in the corner');
    assert.equal(last.yaw, TIMEOUT.yaw);
    assert.equal(inTimeout('a'), true);
    assert.equal(isRoaming('a'), true, 'not in their own seat');
    // the corner is the back one beside the door
    assert.ok(last.x < ROOM.doorX - 0.6 && last.x > -ROOM.halfWidth && last.z > ROOM.backZ - 1);
    // and there they stay, for as long as they are told to
    const later = walk('a', 'timeout', 30).last;
    assert.deepEqual({ x: later.x, z: later.z, sitting: later.sitting }, { x: last.x, z: last.z, sitting: true });
  });

  test('the chair is turned 45 degrees: as far from one wall as the other, and whoever is on it looks at the very corner', () => {
    assert.ok(Math.abs(TIMEOUT.yaw + Math.PI / 4) < 1e-12, 'an eighth of a turn');
    const fromLeft = TIMEOUT.seat.x + ROOM.halfWidth, fromBack = ROOM.backZ - TIMEOUT.seat.z;
    assert.ok(Math.abs(fromLeft - fromBack) < 1e-9, 'on the corner\'s diagonal');
    assert.ok(fromLeft > 0.45 && fromLeft < 0.9, 'room for knees, and not out in the room');
    // the way they face (sin yaw, cos yaw) is the way from the chair to the corner itself
    const toCorner = Math.atan2(-ROOM.halfWidth - TIMEOUT.seat.x, ROOM.backZ - TIMEOUT.seat.z);
    assert.ok(Math.abs(toCorner - TIMEOUT.yaw) < 1e-9);
  });

  test('on the way there they keep to the aisles, and are not sitting until they arrive', () => {
    fresh();
    const { visited } = walk('a', 'timeout', 20);
    const walking = visited.filter((p) => !p.sitting);
    assert.ok(walking.length > 10);
    for (const p of walking) {
      const desk = DESKS.find((d) => p.x > d.minX && p.x < d.maxX && p.z > d.minZ + 0.2 && p.z < d.maxZ - 0.5);
      assert.ok(!desk, `through a desk at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    }
    assert.equal(inTimeout('nobody'), false);
  });

  test('there is one chair: the next one sent takes it, and the one who had it walks back to their own desk and sits', () => {
    fresh();
    const mine = { x: ROOM.colsX[2], z: ROOM.rowsZ[1] + 0.5 };
    const first = walk('a', 'timeout', 20).last;
    assert.ok(first.sitting);
    // (the rules let the first one go at the moment the second is sent)
    let leaving = null, arriving = null;
    const way = [];
    for (let t = 0; t < 25; t += 0.05) {
      leaving = stepRoam('a', 'seat', mine, 0.05, 0, rnd);
      arriving = stepRoam('b', 'timeout', chair, 0.05, 0, rnd);
      if (leaving) way.push(leaving);
    }
    assert.equal(leaving, null, 'the first is back in their own seat');
    assert.equal(isRoaming('a'), false);
    assert.equal(inTimeout('a'), false);
    assert.ok(way.length > 20 && way.every((p) => !p.sitting), 'they got up and walked');
    assert.ok(way.slice(1).some((p) => p.moving));
    const end = way[way.length - 1];
    assert.ok(Math.hypot(end.x - mine.x, end.z - mine.z) < 0.2, 'to their own desk');
    assert.ok(arriving.sitting, 'the second is on the chair');
    assert.deepEqual({ x: arriving.x, z: arriving.z, yaw: arriving.yaw }, { x: first.x, z: first.z, yaw: first.yaw });
    assert.equal(inTimeout('b'), true);
  });

  test('somebody sitting in the corner is not on their feet: they are not walked into, shoved or stepped apart', () => {
    fresh();
    const a = walk('a', 'timeout', 20).last;
    assert.deepEqual(onTheirFeet(), []);
    shove('a', 1, 1);
    keepApart();
    const after = stepRoam('a', 'timeout', chair, 0.05, 0, rnd);
    assert.deepEqual({ x: after.x, z: after.z }, { x: a.x, z: a.z });
    // on the way there, they are
    resetRoam();
    walk('c', 'timeout', 1);
    assert.deepEqual(onTheirFeet().map((s) => s.id), ['c']);
  });

  test('a new period empties the corner', () => {
    fresh();
    walk('a', 'timeout', 20);
    resetRoam();
    assert.equal(inTimeout('a'), false);
    assert.equal(isRoaming('a'), false);
    resetRoam();
  });
});

describe('what the teacher can’t walk through', () => {
  const inside = (x, z) => DECOR_COLLIDERS.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);

  test('the tall plant in the front corner by the windows', () => {
    assert.ok(inside(ROOM.halfWidth - 0.45, ROOM.frontZ + 0.5));
    assert.ok(!inside(ROOM.halfWidth - 1.6, ROOM.frontZ + 0.5), 'but not the floor beside it');
  });

  test('the chair in the timeout corner, and the furniture that moved along to make room for it', () => {
    assert.ok(inside(TIMEOUT.seat.x, TIMEOUT.seat.z), 'the timeout chair');
    assert.ok(inside(-ROOM.halfWidth + 0.1, ROOM.backZ - 0.1), 'and the corner behind it');
    // the cubbies are further along the wall, clear of it
    const cubbies = DECOR_COLLIDERS.find((b) => b.minX === -ROOM.halfWidth && b.maxZ < TIMEOUT.seat.z - 0.4);
    assert.ok(cubbies, 'the cubbies');
    // the way in to the corner is not blocked by any of it
    assert.ok(!inside(TIMEOUT.gate.x, TIMEOUT.gate.z));
    // nor is the door, or the holes students open in the left wall
    assert.ok(!inside(ROOM.doorX, ROOM.backZ - 0.5));
    for (const z of PORTALS) assert.ok(!inside(-ROOM.halfWidth + 0.6, z), `the wall at ${z}`);
  });

  test('with a buffet out, a student goes up to it by the aisles, stands facing the food clear of the tables, and goes back the same way', () => {
    resetRoam();
    const tables = BUFFET.tables.map((t) => ({ minX: t.x - BUFFET.wide / 2, maxX: t.x + BUFFET.wide / 2, minZ: t.z - BUFFET.long / 2, maxZ: t.z + BUFFET.long / 2 }));
    const inside = (p, b, pad = 0.12) => p.x > b.minX - pad && p.x < b.maxX + pad && p.z > b.minZ - pad && p.z < b.maxZ + pad;
    // (the tables stand along the window wall, behind the desks, and short of the principal's corner)
    for (const t of tables) {
      assert.ok(t.maxX < ROOM.halfWidth && t.minZ > ROOM.rowsZ[1] + 0.8 && t.maxZ < 4.05, JSON.stringify(t));
    }
    const out = walk('eater', 'buffet', 12);
    assert.equal(atBuffet('eater'), true);
    assert.ok(BUFFET.spots.some((spot) => Math.hypot(out.last.x - spot.x, out.last.z - spot.z) < 0.45), JSON.stringify(out.last));
    assert.ok(Math.abs(out.last.yaw - Math.PI / 2) < 1e-9, 'facing the tables');
    assert.equal(onTheirFeet().some((o) => o.id === 'eater'), true, 'out of their seat, as far as the solo is concerned');
    const back = walk('eater', 'seat', 12);
    assert.equal(back.last, null, 'sitting down again');
    assert.equal(atBuffet('eater'), false);
    // (their own desk aside: getting out from behind it, and back in, is a step sideways off the chair)
    const others = DESKS.filter((box) => !inside(chair, box, 0));
    for (const p of [...out.visited, ...back.visited]) {
      for (const box of [...others, ...tables]) assert.ok(!inside(p, box, 0), 'walked through ' + JSON.stringify(box) + ' at ' + JSON.stringify(p));
    }
    // two of them do not take the same place
    resetRoam();
    const a = walk('one', 'buffet', 12).last, b = walk('two', 'buffet', 12).last;
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.5);
    resetRoam();
  });
});

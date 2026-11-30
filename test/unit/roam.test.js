import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PORTALS, beginExit, doorPushed, getaways, inTimeout, isLeaving, isRoaming, keepApart, onTheirFeet, reachedDesk, reachedStage, resetRoam, shove, stepRoam, wayBetween } from '../../src/roam.js';
import { DESK_SPOT, ROOM, STAGE, TEACHER_DESK, TIMEOUT } from '../../src/data.js';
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
      if (!p || !q) break;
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
  test('a panicking student gets away from what is after them, and runs again when it comes close', () => {
    resetRoam();
    const threat = { x: chair.x, z: chair.z + 1 };
    let at = null;
    for (let t = 0; t < 6; t += 1 / 30) at = stepRoam('runner', 'wander', chair, 1 / 30, 0, rnd, true, threat);
    const far = Math.hypot(at.x - threat.x, at.z - threat.z);
    assert.ok(far > 4, `got ${far.toFixed(1)} m away`);
    assert.equal(at.moving, false, 'and stays there, watching it');
    // it comes for them
    const closer = { x: at.x + 1, z: at.z + 1 };
    for (let t = 0; t < 4; t += 1 / 30) at = stepRoam('runner', 'wander', chair, 1 / 30, 0, rnd, true, closer);
    assert.ok(Math.hypot(at.x - closer.x, at.z - closer.z) > 3.2, 'they are off again');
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
});

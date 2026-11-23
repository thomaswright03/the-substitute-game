import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isRoaming, resetRoam, stepRoam, wayBetween } from '../../src/roam.js';
import { ROOM } from '../../src/data.js';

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
    const points = [{ x: -2.6, z: -2.5 }, { x: 2.6, z: -0.25 }, { x: ROOM.doorX, z: ROOM.backZ - 0.5 }, { x: ROOM.halfWidth - 0.4, z: -1.7 }, { x: 0, z: 3.6 }];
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

  test('one making a break for it reaches an exit and climbs out as far as they have got', () => {
    resetRoam();
    walk('c', 'wander', 2);
    const half = walk('c', 'escape', 20, 0.5).last;
    assert.ok(half.exit === 'door' || half.exit === 'window');
    assert.ok(half.climbing > 0.45 && half.climbing <= 0.5);
    const gone = walk('c', 'escape', 1, 1).last;
    assert.equal(gone.climbing, 1);
    assert.ok(Math.abs(gone.x) > ROOM.halfWidth || gone.z > ROOM.backZ, 'outside the room');
    // stopped in time, they come back in and go to their seat
    assert.equal(walk('c', 'seat', 30).last, null);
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

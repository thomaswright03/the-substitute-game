// What the teacher throws (flight.js): where the crosshair sends it, how it flies, what it
// bounces off, where it stops, and who it hits on the way (and who it does not, afterwards).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { THROW_SPEED, aimAt, fly, launch } from '../../src/flight.js';
import { ROOM } from '../../src/data.js';

const EYE = { x: 0, y: 1.62, z: -4 };
const DESK = { minX: -0.56, maxX: 0.56, minZ: -0.37, maxZ: 0.36, top: 0.745 };
// a student sitting behind that desk, from their middle up to their head
const steve = (x = 0, z = 0.55) => ({ id: 'steve', from: { x, y: 0.45, z }, to: { x, y: 1.2, z } });

/** @returns {import('../../src/flight.js').Surroundings} */
function room({ boxes = [], targets = [] } = {}) {
  return { room: ROOM, boxes, targets };
}

function unit(x, y, z) {
  const len = Math.hypot(x, y, z);
  return { x: x / len, y: y / len, z: z / len };
}

// Flies it until it stops (or for ten seconds), a frame at a time. Returns who was hit, in order.
function flyOut(body, around, each = () => {}) {
  const hits = [];
  for (let i = 0; i < 600 && !body.resting; i++) {
    const hit = fly(body, 1 / 60, around);
    if (hit) hits.push(hit);
    each(body, i);
  }
  return hits;
}

describe('where a throw is aimed', () => {
  test('at what the crosshair is on: the far wall, the floor, the ceiling, a desk', () => {
    const empty = room();
    const wall = aimAt(EYE, unit(0, 0, 1), empty);
    assert.equal(wall.id, null);
    assert.ok(Math.abs(wall.point.z - ROOM.backZ) < 1e-9 && wall.point.x === 0 && wall.point.y === 1.62, 'the far wall, at eye height');
    const floor = aimAt(EYE, unit(0, -1, 1), empty).point;
    assert.ok(Math.abs(floor.y) < 1e-9 && Math.abs(floor.z - (EYE.z + 1.62)) < 1e-9, 'the floor, 45 degrees down');
    assert.ok(Math.abs(aimAt(EYE, unit(0, 1, 0.2), empty).point.y - ROOM.height) < 1e-9, 'the ceiling');
    const side = aimAt(EYE, unit(1, 0, 0), empty).point;
    assert.ok(Math.abs(side.x - ROOM.halfWidth) < 1e-9);
    // a desk in the way: its front edge, or its top
    const desk = room({ boxes: [DESK] });
    const front = aimAt(EYE, unit(0, -1.2, 3.63), desk).point;
    assert.ok(Math.abs(front.z - DESK.minZ) < 1e-6 && front.y < DESK.top && front.y > 0, 'the front of the desk');
    const top = aimAt(EYE, unit(0, -0.875, 4), desk).point;
    assert.ok(Math.abs(top.y - DESK.top) < 1e-6 && top.z > DESK.minZ && top.z < DESK.maxZ, 'the top of the desk');
  });

  test('at a student the crosshair is on, or passes close to, and at nobody otherwise', () => {
    const around = room({ boxes: [DESK], targets: [steve()] });
    const at = aimAt(EYE, unit(0, 1.1 - 1.62, 4.55), around);
    assert.equal(at.id, 'steve');
    assert.ok(Math.abs(at.point.x) < 1e-6 && Math.abs(at.point.z - 0.55) < 1e-6, 'the throw is at them, not past them');
    // past their ear, by a hand's breadth: still at them
    assert.equal(aimAt(EYE, unit(0.4, 1.1 - 1.62, 4.55), around).id, 'steve');
    // well to one side, or over their head: not at them
    assert.equal(aimAt(EYE, unit(1.2, 1.1 - 1.62, 4.55), around).id, null);
    assert.equal(aimAt(EYE, unit(0, 0.5, 4.55), around).id, null);
    // nor through a wall of furniture: a bookshelf between them
    const shelf = { minX: -2, maxX: 2, minZ: -2, maxZ: -1.6, top: 1.5 };
    assert.equal(aimAt(EYE, unit(0, 1.1 - 1.62, 4.55), room({ boxes: [shelf], targets: [steve()] })).id, null);
    // the nearer of two in line
    const two = room({ targets: [steve(0, 3), { ...steve(0, 0.55), id: 'moe' }] });
    assert.equal(aimAt(EYE, unit(0, 1.0 - 1.62, 4.55), two).id, 'moe');
    // but a look at the face of the one behind, just over the head of the one in front, is at the one behind
    const rows = room({ targets: [{ ...steve(0, -2.6), id: 'front' }, { ...steve(0, 0), id: 'back' }] });
    const over = aimAt({ x: 0, y: 1.62, z: -5.2 }, unit(0, 1.2 - 1.62, 5.2), rows);
    assert.equal(over.id, 'back');
    // and the throw gets there: the one in front is not hit on the way
    const lob = launch({ x: 0.2, y: 1.37, z: -5.2 }, over.point);
    const hits = [];
    for (let i = 0; i < 120 && !lob.resting; i++) { const hit = fly(lob, 1 / 60, rows); if (hit) hits.push(hit); }
    assert.deepEqual(hits, ['back']);
  });
});

describe('a thrown thing', () => {
  test('arrives where it was thrown, near or far: gravity is allowed for', () => {
    for (const to of [{ x: 0, y: 1.62, z: 6.1 }, { x: 3, y: 0.8, z: -1 }, { x: -4.5, y: 2.6, z: 2 }, { x: 0.3, y: 1.0, z: -3.4 }]) {
      const from = { x: 0.2, y: 1.37, z: -4 };
      const body = launch(from, to);
      // (a throw takes a moment, however short)
      const time = Math.max(0.08, Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / THROW_SPEED);
      // (fly it for all but the last instant of that, then see how far off it is)
      let left = time - 0.004;
      while (left > 0) { fly(body, Math.min(1 / 60, left), room()); left -= 1 / 60; }
      const off = Math.hypot(body.x - to.x, body.y - to.y, body.z - to.z);
      assert.ok(off < 0.12, `thrown at ${JSON.stringify(to)}, it was ${off.toFixed(3)} m off`);
      assert.equal(body.bounces, 0, 'nothing was in its way');
    }
  });

  test('hits the student it was thrown at, once, and drops', () => {
    const around = room({ boxes: [DESK], targets: [steve()] });
    const aim = aimAt(EYE, unit(0, 1.1 - 1.62, 4.55), around);
    const body = launch({ x: 0.2, y: 1.37, z: -4 }, aim.point);
    const hits = flyOut(body, around);
    assert.deepEqual(hits, ['steve']);
    assert.equal(body.resting, true);
    assert.equal(body.spent, true);
    assert.ok(Math.hypot(body.x, body.z - 0.55) < 1.5, 'it has not gone far from them');
  });

  test('hits whoever is in the way of a throw at somebody else, and only them', () => {
    // (somebody on their feet in the aisle, between the teacher and the one sitting down)
    const moe = { id: 'moe', from: { x: 0, y: 0.85, z: -1 }, to: { x: 0, y: 1.6, z: -1 } };
    const around = room({ targets: [steve(0, 3), moe] });
    const body = launch({ x: 0, y: 1.37, z: -4 }, { x: 0, y: 1.0, z: 3 });
    assert.deepEqual(flyOut(body, around), ['moe']);
    // with nobody standing there, it goes over the heads of the ones sitting down on the way
    const seated = room({ targets: [steve(0, 3), { ...steve(0, -1), id: 'moe' }] });
    assert.deepEqual(flyOut(launch({ x: 0, y: 1.37, z: -4 }, { x: 0, y: 1.0, z: 3 }), seated), ['steve']);
  });

  test('thrown at the floor, a wall or a desk it hits nobody, and comes to rest in the room', () => {
    const bystander = steve(2.5, 2);
    const throws = [
      { to: { x: 0, y: 0, z: -2 }, on: 0 }, // the floor
      { to: { x: -ROOM.halfWidth, y: 1.5, z: 0 }, on: 0 }, // the wall
      { to: { x: 0, y: ROOM.height, z: 0 }, on: 0 }, // the ceiling
      { to: { x: 0, y: 1.62, z: ROOM.backZ }, on: 0 }, // the far wall
    ];
    for (const { to, on } of throws) {
      const around = room({ boxes: [DESK], targets: [bystander] });
      const body = launch({ x: 0.2, y: 1.37, z: -4 }, to);
      const hits = flyOut(body, around, (b) => {
        assert.ok(Math.abs(b.x) <= ROOM.halfWidth && b.z >= ROOM.frontZ && b.z <= ROOM.backZ && b.y >= 0 && b.y <= ROOM.height, 'it stays in the room');
      });
      assert.deepEqual(hits, [], `thrown at ${JSON.stringify(to)}`);
      assert.equal(body.resting, true, 'it stops');
      assert.ok(body.bounces >= 1);
      assert.ok(body.y === on || body.y === DESK.top, 'on the floor, or on the desk');
      assert.deepEqual([body.vx, body.vy, body.vz], [0, 0, 0]);
    }
    // dropped on to the middle of a desk, it stays on the desk
    const around = room({ boxes: [DESK] });
    const body = launch({ x: 0, y: 1.2, z: 0 }, { x: 0, y: DESK.top, z: 0 });
    flyOut(body, around);
    assert.equal(body.y, DESK.top);
    assert.ok(body.x > DESK.minX && body.x < DESK.maxX && body.z > DESK.minZ && body.z < DESK.maxZ);
    // and thrown at the front of one, it bounces back off it and lands on the floor in front
    const low = launch({ x: 0, y: 1.37, z: -4 }, { x: 0, y: 0.4, z: DESK.minZ });
    flyOut(low, around);
    assert.equal(low.y, 0);
    assert.ok(low.z < DESK.minZ, 'it did not go through the desk');
  });

  test('once it has landed, a student who walks into it is not hit by it', () => {
    const around = room({ targets: [] });
    const body = launch({ x: 0.2, y: 1.37, z: -4 }, { x: 0, y: 0, z: -1 });
    flyOut(body, around);
    assert.equal(body.resting, true);
    assert.equal(body.live, false);
    // somebody comes and stands right on it
    const walker = { id: 'steve', from: { x: body.x, y: 0.3, z: body.z }, to: { x: body.x, y: 1.5, z: body.z } };
    around.targets.push(walker);
    for (let i = 0; i < 120; i++) assert.equal(fly(body, 1 / 60, around), null);
    assert.equal(body.resting, true);
  });

  test('one that has bounced is not a hit either, however fast it is still going', () => {
    // skipped off the floor of the aisle: where is it, a few frames after it first touches down?
    const skip = () => launch({ x: 0, y: 1.37, z: -4 }, { x: 0, y: 0, z: -1.5 });
    const path = [];
    flyOut(skip(), room(), (b) => { if (b.bounces) path.push({ z: b.z, speed: Math.hypot(b.vx, b.vy, b.vz) }); });
    const there = path[3];
    assert.ok(there.speed > 3, 'still going at a fair speed');
    // somebody standing right there, in its way
    const walker = { id: 'steve', from: { x: 0, y: 0.3, z: there.z + 0.1 }, to: { x: 0, y: 1.5, z: there.z + 0.1 } };
    const around = room({ targets: [walker] });
    const body = skip();
    const seen = [];
    const hits = flyOut(body, around, (b) => { if (b.bounces) seen.push(b.live); });
    assert.deepEqual(hits, []);
    assert.ok(seen.length > 0 && seen.every((live) => !live), 'it stopped being a thrown thing when it hit the floor');
    assert.ok(body.z > walker.from.z, 'it went on past where they are standing');
    // ...whereas a throw straight at them does hit
    const direct = launch({ x: 0, y: 1.37, z: -4 }, { x: 0, y: 1.0, z: walker.from.z });
    assert.deepEqual(flyOut(direct, around), ['steve']);
  });

  test('a stalled frame does not carry it through a wall', () => {
    const body = launch({ x: 0, y: 1.4, z: 5 }, { x: 0, y: 1.4, z: ROOM.backZ });
    fly(body, 5, room());
    assert.ok(body.z <= ROOM.backZ && body.z > 0);
  });
});

describe('a doorway with no door in it', () => {
  // the classroom door is in the back wall; once it is off its hinges there is a corridor behind it
  const DOORWAY = { minX: ROOM.doorX - 0.55, maxX: ROOM.doorX + 0.55, top: 2.1, deep: 2.2 };
  // somebody standing out there, a stride beyond the wall
  const him = { id: 'tripleT', from: { x: ROOM.doorX, y: 0.6, z: ROOM.backZ + 1.2 }, to: { x: ROOM.doorX, y: 1.45, z: ROOM.backZ + 1.2 } };
  const eye = { x: ROOM.doorX, y: 1.62, z: 3 };
  const hand = { x: ROOM.doorX + 0.2, y: 1.37, z: 3 };
  const at = unit(0, 1.05 - 1.62, him.from.z - eye.z);

  test('a throw at whoever stands in it goes through and hits them', () => {
    const around = { room: ROOM, boxes: [], targets: [him], doorway: DOORWAY };
    const aim = aimAt(eye, at, around);
    assert.equal(aim.id, 'tripleT');
    const body = launch(hand, aim.point);
    assert.deepEqual(flyOut(body, around), ['tripleT']);
    // it drops where it bounced off them: out in the corridor, or back in the room, and nowhere else
    assert.equal(body.resting, true);
    assert.ok(body.z <= ROOM.backZ + DOORWAY.deep && body.y === 0);
    if (body.z > ROOM.backZ) assert.ok(body.x > DOORWAY.minX && body.x < DOORWAY.maxX, 'in the corridor, between its walls');
  });

  test('with the door on its hinges the same throw stops at the wall, and hits nobody', () => {
    const around = room({ targets: [him] });
    const aim = aimAt(eye, at, around);
    assert.equal(aim.id, null);
    assert.ok(Math.abs(aim.point.z - ROOM.backZ) < 1e-9);
    const body = launch(hand, { x: him.from.x, y: 1.05, z: him.from.z });
    assert.deepEqual(flyOut(body, around, (b) => assert.ok(b.z <= ROOM.backZ)), []);
    assert.ok(body.z < ROOM.backZ);
  });

  test('the wall beside the doorway, and over it, is still a wall', () => {
    const around = { room: ROOM, boxes: [], targets: [him], doorway: DOORWAY };
    for (const to of [{ x: ROOM.doorX + 1.5, y: 1.2, z: ROOM.backZ + 1 }, { x: ROOM.doorX, y: 2.7, z: ROOM.backZ + 0.2 }, { x: 2, y: 0.5, z: ROOM.backZ + 1 }]) {
      const body = launch({ x: to.x, y: 1.37, z: 2 }, to);
      assert.deepEqual(flyOut(body, around, (b) => assert.ok(b.z <= ROOM.backZ, 'it never gets through')), [], JSON.stringify(to));
      assert.equal(body.resting, true);
    }
  });

  test('thrown through it past everybody, it lies in the corridor: it does not go on for ever, or come to rest inside a wall', () => {
    const around = { room: ROOM, boxes: [], targets: [], doorway: DOORWAY };
    for (const aside of [0, 0.4, -0.45]) {
      const body = launch({ x: ROOM.doorX, y: 1.37, z: 3 }, { x: ROOM.doorX + aside, y: 0.9, z: ROOM.backZ + 1.5 });
      flyOut(body, around, (b) => {
        assert.ok(b.z <= ROOM.backZ + DOORWAY.deep && b.y >= 0);
        if (b.z > ROOM.backZ) assert.ok(b.x >= DOORWAY.minX && b.x <= DOORWAY.maxX, 'between the corridor walls');
      });
      assert.equal(body.resting, true, 'it stops');
    }
  });
});

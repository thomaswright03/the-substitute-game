import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossesWall, leavesBy, meetsUpright, partOfWall } from '../../src/sightline.js';

// A unit vector from one point toward another.
function toward(from, to) {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(...d);
  return d.map((n) => n / len);
}
// Whether a shot from `from` at `at` meets a man 1.7 m tall and 0.4 m across standing at (6.3, 1).
const meets = (from, at) => meetsUpright(...from, ...toward(from, at), 6.3, 1, 1.7, 0.4);

test('a line toward the window wall crosses it where it should, and one going the other way never does', () => {
  const across = crossesWall(0, 1.6, 1, 1, 0, 0, 4.6);
  assert.deepEqual(across, { far: 4.6, y: 1.6, z: 1 });
  const [dx, dy, dz] = toward([0, 1.62, 0], [4.6, 1.2, 2]);
  const slant = crossesWall(0, 1.62, 0, dx, dy, dz, 4.6);
  assert.ok(Math.abs(slant.y - 1.2) < 1e-9 && Math.abs(slant.z - 2) < 1e-9);
  assert.equal(crossesWall(0, 1.6, 0, -1, 0, 0, 4.6), null);
  assert.equal(crossesWall(0, 1.6, 0, 0, 0, 1, 4.6), null);
  // (from beyond it already, it is behind)
  assert.equal(crossesWall(5, 1.6, 0, 1, 0, 0, 4.6), null);
});

test('a shot at any part of him meets him: his chest, his head, his feet, the edge of his shoulder', () => {
  const eye = [0, 1.62, 1];
  const far = meets(eye, [6.3, 1.1, 1]);
  assert.ok(Math.abs(far - Math.hypot(6.3, 0.52)) < 0.01, 'about as far off as he is');
  assert.ok(meets(eye, [6.3, 1.6, 1]) !== null, 'his head');
  assert.ok(meets(eye, [6.3, 0.05, 1]) !== null, 'his feet');
  assert.ok(meets(eye, [6.3, 1.1, 1.18]) !== null, 'the edge of him');
  assert.ok(meets([2, 1.62, -3], [6.3, 1.0, 1]) !== null, 'from an angle');
});

test('a shot beside him, over him or short of him goes by', () => {
  const eye = [0, 1.62, 1];
  assert.equal(meets(eye, [6.3, 1.1, 1.3]), null);
  assert.equal(meets(eye, [6.3, 1.1, 0.7]), null);
  assert.equal(meets(eye, [6.3, 1.85, 1]), null);
  // (the rounded top of him: over his shoulder, beside his head, is a miss by a little)
  assert.equal(meets(eye, [6.3, 1.68, 1.19]), null);
  // (pointing away from him altogether)
  assert.equal(meets(eye, [-6, 1.1, 1]), null);
  assert.equal(meetsUpright(0, 1.62, 1, 0, 1, 0, 6.3, 1, 1.7, 0.4), null);
});

test('from right beside him, or from inside where he stands, it still counts; from past him, it does not', () => {
  assert.equal(meetsUpright(6.3, 1, 1, 1, 0, 0, 6.3, 1, 1.7, 0.4), 0);
  assert.equal(meetsUpright(7, 1, 1, 1, 0, 0, 6.3, 1, 1.7, 0.4), null);
  assert.ok(meetsUpright(6.0, 1, 1, 1, 0, 0, 6.3, 1, 1.7, 0.4) !== null);
});

test('of two men in a line, the nearer is met nearer', () => {
  const eye = [0, 1.3, 1], d = toward([0, 1.3, 1], [6.3, 1.1, 1]);
  const front = meetsUpright(...eye, ...d, 6.3, 1, 1.7, 0.4);
  const behind = meetsUpright(...eye, ...d, 7.1, 1, 1.7, 0.4);
  assert.ok(front !== null && behind !== null && front < behind);
});

test('somebody very short is still somebody: the line has to come down to them', () => {
  // (a body no taller than it is wide: a ball)
  assert.ok(meetsUpright(0, 0.2, 0, 1, 0, 0, 3, 0, 0.4, 0.4) !== null);
  assert.equal(meetsUpright(0, 0.7, 0, 1, 0, 0, 3, 0, 0.4, 0.4), null);
});

// The classroom's window wall: four windows two metres wide, from 0.95 m up to 2.65 m, in a wall
// at x = 4.6 that is 0.28 m through. `lift` is how far up each sash is (metres), `gone` the
// windows with no glass left in them.
const FRAMES = [-4.4, -1.7, 1.0, 3.7].map((z) => ({ z0: z - 1, z1: z + 1, y0: 0.95, y1: 2.65 }));
function wall(lift = [0, 0, 0, 0], gone = new Set()) {
  const at = (y, z) => partOfWall(FRAMES, (i) => (gone.has(i) ? Infinity : lift[i]), y, z);
  // A shot from the middle of the room, at eye height, at a point outside.
  const shot = (to) => leavesBy(0, 1.62, 1, ...toward([0, 1.62, 1], to), 4.6, 0.28, at);
  return { at, shot, gone };
}

test('a point on the window wall is wall, glass, or the gap under a raised sash', () => {
  const { at } = wall([0, 0, 0.6, 0]);
  assert.deepEqual(at(1.5, 2.4), { what: 'wall', window: -1 }, 'between two windows');
  assert.deepEqual(at(0.5, 1), { what: 'wall', window: -1 }, 'under the sill');
  assert.deepEqual(at(2.8, 1), { what: 'wall', window: -1 }, 'over the top of the frame');
  assert.deepEqual(at(1.5, -1.7), { what: 'glass', window: 1 }, 'a shut window');
  assert.deepEqual(at(1.2, 1), { what: 'open', window: 2 }, 'under the raised sash');
  assert.deepEqual(at(1.9, 1), { what: 'glass', window: 2 }, 'and over it');
  assert.deepEqual(wall([0, 0, 0, 0], new Set([3])).at(2.5, 3.7), { what: 'open', window: 3 }, 'no glass left in it: open to the top');
});

test('the first round at a shut window stops at the glass and breaks it; the second goes through where it was', () => {
  const room = wall();
  const belly = [6.3, 1.0, 1], head = [6.3, 1.6, 1.2];
  const first = room.shot(belly);
  assert.deepEqual(first, { kind: 'glass', window: 2 });
  // (gun.js breaks the pane the round was spent on)
  room.gone.add(first.window);
  assert.deepEqual(room.shot(belly), { kind: 'out' });
  assert.deepEqual(room.shot(head), { kind: 'out' }, 'anywhere in the frame, now');
  // the other windows still have their glass
  assert.deepEqual(room.shot([6.3, 1.4, -1.7]), { kind: 'glass', window: 1 });
});

test('with the sash up, a round goes out under it, and one aimed over it meets the pane above', () => {
  const room = wall([0, 0, 0.6, 0]);
  assert.deepEqual(room.shot([6.3, 1.0, 1]), { kind: 'out' });
  assert.deepEqual(room.shot([6.3, 1.7, 1]), { kind: 'glass', window: 2 });
});

test('the wall stops a round: between the windows, at the side of an opening it would have to cut through, or going the other way', () => {
  const room = wall([0, 0, 0.6, 0]);
  assert.deepEqual(room.shot([6.3, 1.3, 2.35]), { kind: 'wall' });
  // (through the gap on the room's side, into the side of the opening before it is out)
  assert.deepEqual(leavesBy(4.4, 1.2, 1.9, ...toward([4.4, 1.2, 1.9], [4.9, 1.2, 2.3]), 4.6, 0.28, room.at), { kind: 'wall' });
  assert.deepEqual(leavesBy(0, 1.62, 1, -1, 0, 0, 4.6, 0.28, room.at), { kind: 'wall' });
});

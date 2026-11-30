import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossesWall, meetsUpright } from '../../src/sightline.js';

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

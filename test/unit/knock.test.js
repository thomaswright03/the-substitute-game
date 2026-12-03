// A student blown out of their chair by a yell (knock.js): thrown back and over, down for a
// while, then up and back to where they were.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BODY, KNOCK, SPRAWL, KNOCK_SECONDS, YELL_SECONDS, fallInside, knockedAt } from '../../src/knock.js';

describe('blown out of a chair', () => {
  test('before it hits, and once it is over, they are as they were', () => {
    assert.deepEqual(knockedAt(0), { back: 0, tilt: 0, lift: 0, home: 1, down: false, over: false });
    assert.deepEqual(knockedAt(KNOCK_SECONDS + 0.01), { back: 0, tilt: 0, lift: 0, home: 1, down: false, over: true });
    assert.equal(KNOCK_SECONDS, KNOCK.fly + KNOCK.lie + KNOCK.rise + KNOCK.back);
    assert.ok(KNOCK_SECONDS > 3 && KNOCK_SECONDS < 5.5, 'a few seconds in all');
  });

  test('they go backwards through the air, and over as they go', () => {
    let last = knockedAt(0), highest = 0;
    for (let t = 0.02; t < KNOCK.fly; t += 0.02) {
      const now = knockedAt(t);
      assert.ok(now.back > last.back, `still going back at ${t.toFixed(2)}`);
      assert.ok(now.tilt >= last.tilt, `still going over at ${t.toFixed(2)}`);
      assert.equal(now.down, false);
      assert.equal(now.home, 0);
      highest = Math.max(highest, now.lift);
      last = now;
    }
    assert.ok(highest > 0.35, 'clear of the chair back on the way');
    assert.ok(last.back > 0.9, 'a metre or so');
  });

  test('then they lie flat on the floor for a couple of seconds', () => {
    const start = knockedAt(KNOCK.fly + 0.01), end = knockedAt(KNOCK.fly + KNOCK.lie - 0.01);
    assert.deepEqual(start, end);
    assert.equal(start.down, true);
    assert.ok(start.tilt > 1.4, 'all the way over');
    assert.ok(start.lift > 0 && start.lift < 0.2, 'on the floor, not in it');
    assert.ok(KNOCK.lie >= 1.5);
  });

  test('they are off their feet for exactly as long as the yell lasts', () => {
    assert.equal(KNOCK.fly + KNOCK.lie, YELL_SECONDS);
    assert.ok(YELL_SECONDS > 3 && YELL_SECONDS < 4, 'the yell is a little under four seconds');
    assert.equal(knockedAt(YELL_SECONDS - 0.01).down, true);
    assert.equal(knockedAt(YELL_SECONDS + 0.01).down, false);
  });

  test('then they get up where they landed, and go back to where they were', () => {
    const up = KNOCK.fly + KNOCK.lie;
    const mid = knockedAt(up + KNOCK.rise / 2);
    assert.ok(mid.tilt > 0 && mid.tilt < 1.5 && !mid.down);
    assert.equal(mid.back, knockedAt(up - 0.01).back, 'they get up before they go anywhere');
    const standing = knockedAt(up + KNOCK.rise + 0.001);
    assert.equal(standing.tilt, 0);
    assert.equal(standing.lift, 0);
    let last = standing;
    for (let t = up + KNOCK.rise + 0.05; t < KNOCK_SECONDS; t += 0.05) {
      const now = knockedAt(t);
      assert.ok(now.back <= last.back && now.home >= last.home, `on their way back at ${t.toFixed(2)}`);
      last = now;
    }
    assert.ok(last.home > 0.9 && last.back < 0.1);
  });

  test('nothing jumps: from one instant to the next they move a little', () => {
    let last = knockedAt(0);
    for (let t = 0.01; t <= KNOCK_SECONDS; t += 0.01) {
      const now = knockedAt(t);
      assert.ok(Math.abs(now.back - last.back) < 0.08, `back at ${t.toFixed(2)}`);
      assert.ok(Math.abs(now.tilt - last.tilt) < 0.12, `tilt at ${t.toFixed(2)}`);
      assert.ok(Math.abs(now.lift - last.lift) < 0.06, `lift at ${t.toFixed(2)}`);
      last = now;
    }
  });
});

describe('falling inside the room', () => {
  const room = { minX: -4.6, maxX: 4.6, minZ: -6.2, maxZ: 6.2 };
  // Where their feet and their head end up, lying where they land.
  const lying = (fall) => ({ feet: { x: fall.toX, z: fall.toZ }, head: { x: fall.toX + fall.dx * BODY, z: fall.toZ + fall.dz * BODY } });
  // (no part of the line of them nearer a wall than their thrown-out arms reach)
  const within = (p, by = SPRAWL - 1e-6) => p.x >= room.minX + by && p.x <= room.maxX - by && p.z >= room.minZ + by && p.z <= room.maxZ - by;
  const close = (a, b) => Math.abs(a - b) < 1e-9;

  test('with room to fall, they go the way they were knocked, and all the way', () => {
    assert.deepEqual(fallInside(0, 0, 0, 1, 1.05, room), { dx: 0, dz: 1, toX: 0, toZ: 1.05 });
    const slant = fallInside(-2.98, 0.05, 0.6, 0.8, 0.58, room);
    assert.ok(close(slant.dx, 0.6) && close(slant.dz, 0.8));
    assert.ok(close(slant.toX, -2.98 + 0.6 * 0.58) && close(slant.toZ, 0.05 + 0.8 * 0.58));
  });

  test('near a wall, they are thrown less far before they are turned aside', () => {
    // (three metres from the back wall: room to lie down, but not to be thrown a metre first)
    const fall = fallInside(0, 3.2, 0, 1, 1.05, room);
    assert.deepEqual({ dx: fall.dx, dz: fall.dz }, { dx: 0, dz: 1 });
    assert.ok(fall.toZ > 3.2 && fall.toZ < 3.2 + 1.05);
    assert.ok(within(lying(fall).head));
  });

  test('sitting in the corner by the door and knocked toward it, they fall back into the room', () => {
    // (the timeout chairs, and wherever else in that corner a chair might be put, turned any way)
    for (const [x, z] of [[-4.02, 5.82], [-4.02, 5.3], [-4.02, 4.78], [-3.9, 5.7], [-3.6, 5.9], [-4.3, 5.9], [-4.45, 6.05]]) {
      for (const [fromX, fromZ] of [[0, 0], [-3, 2], [3, 5], [-4.2, 0], [0, 5.9], [4, -5], [-2, 5.95]]) {
        const far = Math.hypot(x - fromX, z - fromZ);
        const fall = fallInside(x, z, (x - fromX) / far, (z - fromZ) / far, 0.58, room);
        const at = lying(fall);
        assert.ok(within(at.feet) && within(at.head), `from ${fromX},${fromZ} at ${x},${z}: head at ${at.head.x.toFixed(2)},${at.head.z.toFixed(2)}`);
        assert.ok(close(Math.hypot(fall.dx, fall.dz), 1), 'still a direction');
        // (they have not been thrown across the room to manage it)
        assert.ok(Math.hypot(fall.toX - x, fall.toZ - z) < 0.75);
      }
    }
  });

  test('anywhere in the room, knocked any way, the whole of them lands inside it', () => {
    for (let x = -4.6; x <= 4.6; x += 0.46) {
      for (let z = -6.2; z <= 6.2; z += 0.62) {
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
          for (const far of [0.58, 1.05]) {
            const fall = fallInside(x, z, Math.sin(a), Math.cos(a), far, room);
            const at = lying(fall);
            assert.ok(within(at.feet) && within(at.head), `at ${x.toFixed(2)},${z.toFixed(2)} knocked ${a.toFixed(2)}`);
            assert.ok(Math.hypot(fall.toX - x, fall.toZ - z) <= far + SPRAWL * Math.SQRT2 + 1e-9);
          }
        }
      }
    }
  });

  test('they are turned aside by as little as it takes', () => {
    // (near the left wall, knocked straight at it: along the wall, not back across the room)
    const fall = fallInside(-4.0, 0, -1, 0, 0.58, room);
    assert.ok(Math.abs(fall.dx) < 0.01, 'along the wall');
    // (and knocked along it already, they are not turned at all)
    assert.deepEqual(fallInside(-4.0, 0, 0, 1, 0.58, room), { dx: 0, dz: 1, toX: -4.0, toZ: 0.58 });
  });

  test('hard up against a wall, they come away from it as they go down', () => {
    const fall = fallInside(-4.5, 0, 0, 1, 0.58, room);
    assert.deepEqual({ dx: fall.dx, dz: fall.dz }, { dx: 0, dz: 1 });
    assert.ok(close(fall.toX, -4.6 + SPRAWL));
    assert.ok(within(lying(fall).feet) && within(lying(fall).head));
  });

  test('in a room too small to lie down in, they drop where they are', () => {
    assert.deepEqual(fallInside(0, 0, 1, 0, 1, { minX: -0.5, maxX: 0.5, minZ: -0.5, maxZ: 0.5 }), { dx: 1, dz: 0, toX: 0, toZ: 0 });
    assert.deepEqual(fallInside(0, 0, 1, 0, 1, { minX: -0.3, maxX: 0.3, minZ: -0.3, maxZ: 0.3 }), { dx: 1, dz: 0, toX: 0, toZ: 0 });
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BETWEEN_BURSTS, FIRST_SHOT, newVolleys, stepVolleys } from '../../src/volley.js';

// A random number generator that always gives the same numbers, in order.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// Runs the clock, a sixtieth of a second to a frame, and writes down when each shot was fired.
function shotsOver(seconds, random, can = () => true) {
  const v = newVolleys();
  const fired = [];
  for (let frame = 0; frame <= seconds * 60; frame++) {
    const now = frame / 60;
    if (stepVolleys(v, now, random, can(now))) fired.push(now);
  }
  return fired;
}

// Shots less than five seconds apart belong to the same burst.
function bursts(fired) {
  const out = [];
  for (const at of fired) {
    if (out.length && at - out.at(-1).at(-1) < 5) out.at(-1).push(at);
    else out.push([at]);
  }
  return out;
}

test('the first burst begins eight seconds into the period, and not before', () => {
  const fired = shotsOver(20, seeded(1));
  assert.ok(Math.abs(fired[0] - FIRST_SHOT) < 1 / 60 + 1e-9);
  assert.equal(shotsOver(7.9, seeded(1)).length, 0);
});

test('every burst is two, three or four shots, each 1.0 to 3.1 seconds after the last, in whole tenths', () => {
  const sizes = new Set(), gaps = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const all = bursts(shotsOver(600, seeded(seed)));
    assert.ok(all.length >= 9);
    // (the last one may have been cut off by the end of the run)
    for (const burst of all.slice(0, -1)) {
      sizes.add(burst.length);
      assert.ok(burst.length >= 2 && burst.length <= 4, 'a burst of ' + burst.length);
      for (let i = 1; i < burst.length; i++) {
        const gap = burst[i] - burst[i - 1];
        const tenths = Math.round(gap * 10);
        // (a shot is fired on the first frame at or after its time)
        assert.ok(Math.abs(gap - tenths / 10) <= 1 / 60 + 1e-9, 'a gap of ' + gap);
        assert.ok(tenths >= 10 && tenths <= 31, 'a gap of ' + gap);
        gaps.add(tenths);
      }
    }
  }
  assert.deepEqual([...sizes].sort(), [2, 3, 4]);
  // every length of gap there is turns up, the shortest and the longest among them
  assert.equal(gaps.size, 22);
  assert.ok(gaps.has(10) && gaps.has(31));
});

test('the next burst begins 48 seconds after the last shot of the one before', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const all = bursts(shotsOver(400, seeded(seed)));
    for (let i = 1; i < all.length; i++) {
      const wait = all[i][0] - all[i - 1].at(-1);
      assert.ok(Math.abs(wait - BETWEEN_BURSTS) <= 1 / 60 + 1e-9, 'a wait of ' + wait);
    }
  }
});

test('the ends of the ranges can both be drawn, and nothing beyond them', () => {
  // (a generator stuck at its lowest, and one stuck just under 1)
  const low = bursts(shotsOver(120, () => 0));
  assert.deepEqual(low[0].length, 2);
  assert.ok(Math.abs(low[0][1] - low[0][0] - 1.0) <= 1 / 60 + 1e-9);
  const high = bursts(shotsOver(120, () => 1 - 1e-12));
  assert.deepEqual(high[0].length, 4);
  assert.ok(Math.abs(high[0][1] - high[0][0] - 3.1) <= 1 / 60 + 1e-9);
});

test('while the clock stands still (the game is paused) nothing is fired, and the timing picks up where it was', () => {
  const v = newVolleys();
  const random = seeded(3);
  assert.equal(stepVolleys(v, 7.5, random), false);
  for (let i = 0; i < 600; i++) assert.equal(stepVolleys(v, 7.5, random), false);
  assert.equal(stepVolleys(v, 8, random), true);
  const due = v.next;
  // (stopped half way to the next shot)
  for (let i = 0; i < 600; i++) assert.equal(stepVolleys(v, 8.5, random), false);
  assert.equal(v.next, due);
  assert.equal(stepVolleys(v, due, random), true);
});

test('a shot that comes due when he cannot fire waits until he can, and the rest are timed from then', () => {
  // (he is not there from 5 to 30 seconds in)
  const fired = shotsOver(120, seeded(5), (now) => now < 5 || now > 30);
  assert.ok(fired[0] > 30 && fired[0] < 30.05);
  const first = bursts(fired)[0];
  for (let i = 1; i < first.length; i++) assert.ok(first[i] - first[i - 1] >= 1 - 1 / 60 - 1e-9);
});

test('a clock that jumps ahead does not set off a string of shots to catch up', () => {
  const v = newVolleys();
  const random = seeded(9);
  assert.equal(stepVolleys(v, 300, random), true);
  assert.equal(stepVolleys(v, 300.016, random), false);
  assert.ok(v.next >= 301);
});

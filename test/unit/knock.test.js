// A student blown out of their chair by a yell (knock.js): thrown back and over, down for a
// while, then up and back to where they were.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { KNOCK, KNOCK_SECONDS, YELL_SECONDS, knockedAt } from '../../src/knock.js';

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
    assert.ok(YELL_SECONDS > 2.5 && YELL_SECONDS < 3.5, 'the scream is about three seconds');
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

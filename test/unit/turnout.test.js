// The protest is as loud as the share of it still standing (turnout.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TURNOUT_SETTLE, settle, turnout } from '../../src/turnout.js';

test('the share standing is the share of the loudness: all of them all of it, half of them half, none of them none', () => {
  assert.equal(turnout(226, 226), 1);
  assert.equal(turnout(113, 226), 0.5);
  assert.equal(turnout(0, 226), 0);
  assert.equal(turnout(1, 226), 1 / 226);
  // every man who goes down takes the same share with him
  for (let down = 0; down <= 226; down++) assert.ok(Math.abs(turnout(226 - down, 226) - (1 - down / 226)) < 1e-12);
});

test('before there is a crowd to count it is at full voice, and a miscount never goes past the ends', () => {
  assert.equal(turnout(0, 0), 1);
  assert.equal(turnout(5, 0), 1);
  assert.equal(turnout(300, 226), 1);
  assert.equal(turnout(-3, 226), 0);
});

// Plays `seconds` at sixty frames a second, and returns every level on the way.
function over(seconds, from, share) {
  const levels = [from];
  for (let frame = 0; frame < seconds * 60; frame++) levels.push(settle(levels.at(-1), share, 1 / 60));
  return levels;
}

test('when one goes down the loudness follows over a moment: no step, and never past where it is going', () => {
  const levels = over(5, 1, 0.5);
  for (let i = 1; i < levels.length; i++) {
    assert.ok(levels[i] <= levels[i - 1], 'it only goes down');
    assert.ok(levels[i] >= 0.5, 'and never below the share standing');
    assert.ok(levels[i - 1] - levels[i] < 0.02, 'a frame is a small part of the way');
  }
  // most of the way in the time it says, and all of the way soon after
  const at = Math.round(TURNOUT_SETTLE * 60);
  assert.ok(levels[at] < 0.5 + 0.5 * 0.4 && levels[at] > 0.5 + 0.5 * 0.33);
  assert.equal(levels.at(-1), 0.5);
});

test('with nobody left it comes to silence itself, not to nearly silence', () => {
  const levels = over(5, 1 / 226, 0);
  assert.equal(levels.at(-1), 0);
  assert.equal(over(5, 1, 0).at(-1), 0);
});

test('it is the same however the frames fall, and a clock that stands still changes nothing', () => {
  let slow = 1;
  for (let i = 0; i < 4; i++) slow = settle(slow, 0.25, 0.1);
  let fast = 1;
  for (let i = 0; i < 40; i++) fast = settle(fast, 0.25, 0.01);
  assert.ok(Math.abs(slow - fast) < 1e-9);
  assert.equal(settle(0.8, 0.25, 0), 0.8);
  assert.equal(settle(0.8, 0.25, -1), 0.8);
  // (a new period: every one of them is back, and so is the noise, over the same moment)
  assert.equal(over(5, 0, 1).at(-1), 1);
});

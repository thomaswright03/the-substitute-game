// Two recordings said as one line (splice.js): where the sound in each is, and how they are joined.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { soundIn, splice } from '../../src/splice.js';

const RATE = 1000; // (a thousand samples a second keeps the sums readable)
/** A recording: so many samples of silence, of sound, and of silence again. */
const take = (before, sound, after, level = 0.5) => Float32Array.from([...Array(before).fill(0), ...Array(sound).fill(level), ...Array(after).fill(0)]);

describe('two recordings as one line', () => {
  test('the sound in a recording is found between its silences', () => {
    assert.deepEqual(soundIn(take(120, 300, 80)), { from: 120, to: 420 });
    assert.deepEqual(soundIn(take(0, 50, 0)), { from: 0, to: 50 });
    // (room tone is silence too)
    assert.deepEqual(soundIn(take(10, 20, 10, 0.01)), { from: 40, to: 40 });
  });

  test('the silence at the join is taken off, and a word’s gap left in its place', () => {
    const lead = take(100, 400, 250), letter = take(300, 200, 150);
    const line = splice([lead, letter], RATE);
    // the lead-in from its own beginning to just past its last sound; the gap; the letter from
    // just before its first sound to its own end
    const leadKept = 100 + 400 + 12, letterKept = 12 + 200 + 150;
    assert.equal(line.length, leadKept + 45 + letterKept);
    assert.ok(line.length < lead.length + letter.length - 400, 'most of half a second of nothing is gone');
    // its beginning and its end are as they were recorded
    assert.equal(line[99], 0);
    assert.equal(line[100], 0.5);
    assert.equal(line[line.length - 151], 0.5);
    assert.equal(line[line.length - 1], 0);
    // between the two there is silence, and not much of it
    const quiet = [...line].map((x, i) => (Math.abs(x) < 0.015 && i > 100 && i < line.length - 150 ? 1 : 0)).reduce((a, b) => a + b, 0);
    assert.ok(quiet >= 45 && quiet <= 45 + 24 + 10, quiet + ' samples of quiet at the join');
  });

  test('a cut end is faded, not chopped', () => {
    // (a lead-in with no silence after it at all: its last samples are brought down to nothing)
    const line = splice([take(0, 100, 0), take(0, 100, 0)], RATE);
    assert.equal(line[50], 0.5);
    assert.equal(line[99], 0, 'the cut end of the first');
    assert.ok(line[97] > 0 && line[97] < 0.5);
    assert.equal(line[100 + 45], 0, 'the cut beginning of the second');
    assert.ok(line[100 + 45 + 2] > 0 && line[100 + 45 + 2] < 0.5);
    assert.equal(line[line.length - 1], 0.5, 'its own end is left alone');
  });

  test('one piece is itself, and a silent piece is left out', () => {
    const only = take(30, 60, 30);
    assert.deepEqual([...splice([only], RATE)], [...only]);
    const line = splice([take(10, 50, 10), new Float32Array(200), take(10, 50, 10)], RATE);
    assert.equal(line.length, (10 + 50 + 10) + 45 + (10 + 50 + 10));
  });
});

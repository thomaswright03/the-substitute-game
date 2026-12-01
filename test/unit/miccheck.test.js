// Checking on the microphone (miccheck.js): the level meter's sums, and the watch for a
// microphone that has gone dead.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { SILENT_FOR, loudness, meterAfter, meterLevel, newMicWatch, watchMic } from '../../src/miccheck.js';

const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const sine = (peak, n = 2048) => Float32Array.from({ length: n }, (_, i) => peak * Math.sin((i / n) * Math.PI * 2 * 16));

describe('how loud a moment of sound is', () => {
  test('silence is nothing, and nothing at all is nothing', () => {
    assert.equal(loudness(new Float32Array(512)), 0);
    assert.equal(loudness([]), 0);
  });

  test('a steady signal is as loud as it is; a tone, 0.707 of its peak', () => {
    near(loudness(new Float32Array(100).fill(0.5)), 0.5, 1e-6);
    near(loudness(new Float32Array(100).fill(-0.5)), 0.5, 1e-6);
    near(loudness(sine(1)), Math.SQRT1_2, 1e-3);
    near(loudness(sine(0.2)), 0.2 * Math.SQRT1_2, 1e-3);
  });
});

describe('how full the meter is', () => {
  test('empty for silence and for what is too quiet to be anything; full for a voice close to the microphone', () => {
    assert.equal(meterLevel(0), 0);
    assert.equal(meterLevel(-1), 0);
    assert.equal(meterLevel(NaN), 0);
    assert.equal(meterLevel(0.0005), 0);
    assert.equal(meterLevel(0.3), 1);
    assert.equal(meterLevel(1), 1);
    assert.equal(meterLevel(50), 1);
  });

  test('by decibels: quiet speech moves it, and each doubling of loudness adds the same', () => {
    assert.ok(meterLevel(0.01) > 0.3 && meterLevel(0.01) < 0.5, 'quiet speech shows');
    const steps = [0.004, 0.008, 0.016, 0.032, 0.064].map(meterLevel);
    for (let i = 1; i < steps.length; i++) near(steps[i] - steps[i - 1], steps[1] - steps[0], 1e-9);
    assert.ok(steps[1] > steps[0]);
    // never out of range, and never going down as the sound goes up
    let last = 0;
    for (let loud = 0; loud <= 1.2; loud += 0.001) {
      const level = meterLevel(loud);
      assert.ok(level >= last && level >= 0 && level <= 1);
      last = level;
    }
  });

  test('it jumps up at once and falls back over a moment', () => {
    assert.equal(meterAfter(0.1, 0.8, 0.016), 0.8);
    const falling = meterAfter(0.8, 0, 0.1);
    assert.ok(falling < 0.8 && falling > 0.5, 'a tenth of a second later most of it is still there');
    let shown = 0.8;
    for (let i = 0; i < 30; i++) shown = meterAfter(shown, 0, 0.1);
    assert.equal(shown, 0, 'three seconds later it is empty: exactly, not nearly');
    // it falls to the sound that is still there, not past it
    shown = 0.9;
    for (let i = 0; i < 40; i++) shown = meterAfter(shown, 0.3, 0.1);
    assert.equal(shown, 0.3);
    assert.equal(meterAfter(0.6, 0.2, 0), 0.6, 'no time, no fall');
  });
});

describe('a microphone that has gone dead', () => {
  // plays `seconds` of a period a tenth of a second at a time, and says what was told on the way
  function play(watch, seconds, now = {}) {
    const told = [];
    for (let t = 0; t < seconds * 10; t++) {
      const said = watchMic(watch, { dt: 0.1, open: true, ...now });
      if (said) told.push(said);
    }
    return told;
  }

  test('open a good while with never a word made out: said once', () => {
    const watch = newMicWatch();
    assert.deepEqual(play(watch, SILENT_FOR - 1), []);
    assert.deepEqual(play(watch, 2), ['silent']);
    assert.deepEqual(play(watch, 600), [], 'and never again');
    assert.equal(SILENT_FOR, 45);
  });

  test('only the time it is open counts: held shut, paused or between periods, the clock stands', () => {
    const watch = newMicWatch();
    play(watch, 30);
    assert.deepEqual(play(watch, 300, { open: false }), []);
    assert.deepEqual(play(watch, 14), []);
    assert.deepEqual(play(watch, 2), ['silent']);
  });

  test('a microphone that has heard anything at all is working: a quiet teacher is not a dead one', () => {
    const watch = newMicWatch();
    play(watch, 20);
    assert.equal(watchMic(watch, { dt: 0.1, open: true, heard: true }), null);
    assert.deepEqual(play(watch, 3600), []);
    // (heard in the very frame it would have been said: it is not said)
    const late = newMicWatch();
    play(late, SILENT_FOR - 0.2);
    assert.equal(watchMic(late, { dt: 0.5, open: true, heard: true }), null);
    assert.deepEqual(play(late, 600), []);
  });

  test('the recogniser stopping for good is said at once, whatever was heard before; and once', () => {
    const watch = newMicWatch();
    watchMic(watch, { dt: 0.1, open: true, heard: true });
    assert.equal(watchMic(watch, { dt: 0.1, open: false, stopped: true }), 'stopped');
    assert.equal(watchMic(watch, { dt: 0.1, open: false, stopped: true }), null);
    assert.deepEqual(play(watch, 600), []);
  });

  test('one note in a visit: after the silence was said, a stop is not; and the other way about', () => {
    const quiet = newMicWatch();
    assert.deepEqual(play(quiet, SILENT_FOR + 1), ['silent']);
    assert.equal(watchMic(quiet, { dt: 0.1, open: false, stopped: true }), null);
    const dead = newMicWatch();
    assert.equal(watchMic(dead, { dt: 0.1, open: false, stopped: true }), 'stopped');
    assert.deepEqual(play(dead, 600), []);
  });

  test('a frame of no time, or of time going backwards, counts for nothing', () => {
    const watch = newMicWatch();
    for (let i = 0; i < 1000; i++) watchMic(watch, { dt: 0, open: true });
    watchMic(watch, { dt: -5, open: true });
    watchMic(watch, { dt: NaN, open: true });
    assert.equal(watch.quiet, 0);
  });
});

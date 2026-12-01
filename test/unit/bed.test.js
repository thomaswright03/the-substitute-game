// A bed of sound (src/bed.js): the numbers behind laughter that goes on without looping.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { bedPiece, bedPlan, bedSize, fadeCurve, pieceGain, pieceStart } from '../../src/bed.js';
import { seeded } from './helpers.js';

const LAUGH = 8.9; // seconds: the class's big laugh (assets/sfx/laughBig.mp3)

// Every piece of a bed for its first `seconds`, as audio.js would schedule them.
function pieces(duration, lanes, seconds, seed = 1) {
  const rng = seeded(seed), plan = bedPlan(duration, lanes);
  const all = [], lately = [];
  const queue = Array.from({ length: plan.lanes }, (_, lane) => ({ lane, index: 0, start: pieceStart(plan, lane, 0, rng) }));
  for (;;) {
    // (whichever lane is due next, as the scheduler takes them)
    const due = queue.reduce((a, b) => (b.start < a.start ? b : a));
    if (due.start >= seconds) break;
    const next = pieceStart(plan, due.lane, due.index + 1, rng);
    const piece = bedPiece(plan, due.lane, due.start, next, rng, lately.slice(-3));
    lately.push(piece.offset);
    all.push(piece);
    due.index++;
    due.start = next;
  }
  return { plan, all };
}

describe('a bed of sound', () => {
  test('a piece comes in and goes out over a second, and lasts a few: long enough to be laughter, short enough not to be a loop', () => {
    const plan = bedPlan(LAUGH, 3);
    assert.equal(plan.lanes, 3);
    assert.ok(plan.fade >= 1, `fades over ${plan.fade} s`);
    assert.ok(plan.period >= 2 && plan.period <= 3.5, `a new piece every ${plan.period} s`);
    assert.ok(plan.period > plan.fade, 'a piece is at full strength for a while between its fades');
  });

  test('pieces are read from the body of the recording: never its first attack, never its dying tail', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { plan, all } = pieces(LAUGH, 3, 60, seed);
      assert.ok(plan.from >= 0.8 && plan.to <= 7.1, `the body is ${plan.from} to ${plan.to}`);
      for (const p of all) {
        assert.ok(p.offset >= plan.from - 1e-9, `seed ${seed}: read from ${p.offset}`);
        const ends = p.offset + (p.hold + p.fade) * p.rate;
        assert.ok(ends <= plan.to + 1e-9, `seed ${seed}: read up to ${ends}`);
      }
    }
  });

  test('no two in a row are the same stretch played the same way', () => {
    const { all } = pieces(LAUGH, 3, 120, 5);
    assert.ok(all.length > 100);
    const order = [...all].sort((a, b) => a.start - b.start);
    let close = 0;
    for (let i = 1; i < order.length; i++) {
      // (the one before it, in any lane: what it would be heard against)
      if (Math.abs(order[i].offset - order[i - 1].offset) < 0.25) close++;
      assert.ok(order[i].rate >= 0.96 && order[i].rate <= 1.04);
      assert.ok(order[i].level >= 0.93 && order[i].level <= 1.07);
    }
    assert.ok(close / order.length < 0.08, `${close} of ${order.length} started where the last one did`);
    assert.ok(new Set(order.map((p) => p.offset.toFixed(2))).size > order.length * 0.6, 'the starts are spread over the body');
    assert.ok(new Set(order.map((p) => p.rate.toFixed(3))).size > 20, 'and the speeds vary');
  });

  test('there is always a voice at full strength, with two lanes or three', () => {
    for (const lanes of [2, 3]) {
      for (let seed = 1; seed <= 25; seed++) {
        const { plan, all } = pieces(LAUGH, lanes, 90, seed);
        // (from the moment every lane has come in)
        for (let t = plan.period + plan.fade; t < 85; t += 0.01) {
          const full = all.some((p) => pieceGain(p, t) >= p.level * 0.999);
          assert.ok(full, `${lanes} lanes, seed ${seed}: nobody at full strength at ${t.toFixed(2)} s`);
        }
      }
    }
  });

  test('the loudness holds steady: the voices together never sag and never double', () => {
    for (const lanes of [1, 2, 3]) {
      for (let seed = 1; seed <= 25; seed++) {
        const { plan, all } = pieces(LAUGH, lanes, 90, seed);
        let low = Infinity, high = 0;
        for (let t = plan.period + plan.fade; t < 85; t += 0.01) {
          // (voices on different stretches add as power: the sum of the squares of their gains)
          const power = all.reduce((sum, p) => sum + pieceGain(p, t) ** 2, 0) / plan.lanes;
          low = Math.min(low, power);
          high = Math.max(high, power);
        }
        // within a decibel and a bit either way of the steady level
        assert.ok(low > 0.74, `${lanes} lanes, seed ${seed}: sags to ${low.toFixed(2)}`);
        assert.ok(high < 1.3, `${lanes} lanes, seed ${seed}: swells to ${high.toFixed(2)}`);
      }
    }
  });

  test('in one lane each piece hands over to the next: the one going out and the one coming in are as loud as one', () => {
    const { plan, all } = pieces(LAUGH, 1, 30, 3);
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1], b = all[i];
      assert.ok(Math.abs(a.start + a.hold - b.start) < 1e-9, 'the fade out begins as the next begins');
      for (let k = 0.05; k < 1; k += 0.05) {
        const t = b.start + k * plan.fade;
        const power = (pieceGain(a, t) / a.level) ** 2 + (pieceGain(b, t) / b.level) ** 2;
        assert.ok(Math.abs(power - 1) < 1e-9, `at ${k.toFixed(2)} of the way across: ${power}`);
      }
    }
  });

  test('the lanes come in one after another, and the first is there from the start', () => {
    const plan = bedPlan(LAUGH, 3), rng = seeded(2);
    assert.equal(pieceStart(plan, 0, 0, rng), 0);
    const second = pieceStart(plan, 1, 0, rng), third = pieceStart(plan, 2, 0, rng);
    assert.ok(second > 0.5 && second < third && third < plan.period, `${second}, ${third}`);
  });

  test('a short recording gets short pieces, still out of its body', () => {
    const { plan, all } = pieces(2.2, 2, 30, 4);
    assert.ok(plan.period + plan.fade <= (plan.to - plan.from) * 0.6, `pieces of ${plan.period + plan.fade} s from ${plan.to - plan.from} s of body`);
    for (const p of all) assert.ok(p.offset >= plan.from && p.offset + (p.hold + p.fade) * p.rate <= plan.to + 1e-9);
  });

  test('the fade curves are a quarter of a sine up and of a cosine down: equal power', () => {
    const up = fadeCurve(true, 0.8), down = fadeCurve(false, 0.8);
    assert.equal(up.length, down.length);
    assert.ok(Math.abs(up[0]) < 1e-6 && Math.abs(up.at(-1) - 0.8) < 1e-6);
    assert.ok(Math.abs(down[0] - 0.8) < 1e-6 && Math.abs(down.at(-1)) < 1e-6);
    for (let i = 0; i < up.length; i++) assert.ok(Math.abs(up[i] ** 2 + down[i] ** 2 - 0.64) < 1e-6);
  });

  test('fewer people laughing, a thinner and a quieter bed; nobody, none', () => {
    assert.deepEqual(bedSize(0, 7), { lanes: 0, level: 0 });
    assert.equal(bedSize(7, 7).lanes, 3);
    assert.equal(bedSize(7, 7).level, 1);
    assert.equal(bedSize(5, 7).lanes, 3);
    assert.equal(bedSize(3, 7).lanes, 2);
    assert.equal(bedSize(1, 7).lanes, 1);
    let last = Infinity;
    for (let n = 7; n >= 1; n--) {
      const size = bedSize(n, 7);
      assert.ok(size.level <= last && size.level > 0.4);
      last = size.level;
    }
    assert.deepEqual(bedSize(12, 7), bedSize(7, 7));
  });
});

// The lightning bolt's shape and the strike's timing (src/bolt.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { STRIKE, boltSegments, boltShape, flashTimes, flickerLevel, leaderReach, strokeLevel } from '../../src/bolt.js';
import { seeded } from './helpers.js';

const CLOUD = { x: 1.2, y: 3.0, z: -2.4 }, HEAD = { x: 1.0, y: 1.25, z: -2.6 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// how far a point is from the straight line between two others
function offLine(p, a, b) {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, ap = { x: p.x - a.x, y: p.y - a.y, z: p.z - a.z };
  const k = (ap.x * ab.x + ap.y * ab.y + ap.z * ab.z) / (ab.x * ab.x + ab.y * ab.y + ab.z * ab.z);
  return dist(p, { x: a.x + ab.x * k, y: a.y + ab.y * k, z: a.z + ab.z * k });
}

describe('the shape of a bolt', () => {
  test('it reaches from the cloud to the target, in one unbroken channel that only goes down', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { main } = boltShape(CLOUD, HEAD, seeded(seed));
      assert.deepEqual(main[0], CLOUD, `seed ${seed}`);
      assert.deepEqual(main.at(-1), HEAD, `seed ${seed}`);
      assert.ok(main.length >= 13, `seed ${seed}: only ${main.length} points`);
      for (let i = 1; i < main.length; i++) {
        assert.ok(main[i].y < main[i - 1].y, `seed ${seed}: piece ${i} goes up`);
        for (const v of Object.values(main[i])) assert.ok(Number.isFinite(v), `seed ${seed}`);
      }
    }
  });

  test('it is never a straight line: it kinks, a good way off the line and back', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { main } = boltShape(CLOUD, HEAD, seeded(seed));
      const length = dist(CLOUD, HEAD);
      const widest = Math.max(...main.map((p) => offLine(p, CLOUD, HEAD)));
      assert.ok(widest > length * 0.06, `seed ${seed}: strays only ${widest.toFixed(3)} m`);
      assert.ok(widest < length * 0.5, `seed ${seed}: strays ${widest.toFixed(2)} m`);
      // and it changes direction more than once
      let turns = 0;
      for (let i = 2; i < main.length; i++) {
        const before = main[i - 1].x - main[i - 2].x, after = main[i].x - main[i - 1].x;
        if (before * after < 0) turns++;
      }
      assert.ok(turns >= 2, `seed ${seed}: ${turns} turns`);
    }
  });

  test('it forks: branches leave the channel, head outwards and down, and die out above the target', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const shape = boltShape(CLOUD, HEAD, seeded(seed));
      assert.ok(shape.branches.length >= 2, `seed ${seed}: ${shape.branches.length} branches`);
      const offMain = shape.branches.filter((b) => shape.main.some((p) => dist(p, b.points[0]) < 1e-9));
      assert.ok(offMain.length >= 2, `seed ${seed}: branches off the channel itself`);
      const mainLength = shape.main.slice(1).reduce((sum, p, i) => sum + dist(p, shape.main[i]), 0);
      for (const b of shape.branches) {
        assert.ok(b.points.length >= 2);
        assert.ok(b.start > 0 && b.start < 1, `seed ${seed}: starts at ${b.start}`);
        const tip = b.points.at(-1);
        assert.ok(tip.y < b.points[0].y, `seed ${seed}: a branch that climbs`);
        assert.ok(tip.y > HEAD.y, `seed ${seed}: a branch reaches down to the target`);
        assert.ok(dist(tip, HEAD) > 0.2, `seed ${seed}: a branch lands on the target`);
        const length = b.points.slice(1).reduce((sum, p, i) => sum + dist(p, b.points[i]), 0);
        assert.ok(length < mainLength * 0.6, `seed ${seed}: a branch as long as the bolt`);
      }
    }
  });

  test('no two are alike', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 200; seed++) {
      const shape = boltShape(CLOUD, HEAD, seeded(seed));
      seen.add(JSON.stringify(shape));
    }
    assert.equal(seen.size, 200);
    // ...and left to chance (as the game leaves it) two in a row differ as well
    assert.notDeepEqual(boltShape(CLOUD, HEAD), boltShape(CLOUD, HEAD));
    // the same roll of the dice is the same bolt (so a test can pin one down)
    assert.deepEqual(boltShape(CLOUD, HEAD, seeded(7)), boltShape(CLOUD, HEAD, seeded(7)));
  });

  test('wherever the target is, near or far, the bolt still gets there', () => {
    for (const [from, to] of [[{ x: 0, y: 3, z: 0 }, { x: 0, y: 0.1, z: 0 }], [{ x: -4, y: 2.9, z: 5 }, { x: -3.2, y: 1.7, z: 5.8 }], [{ x: 2, y: 2.8, z: 2 }, { x: 2, y: 2.5, z: 2 }]]) {
      const shape = boltShape(from, to, seeded(3));
      assert.deepEqual(shape.main.at(-1), to);
      for (const b of shape.branches) for (const p of b.points) assert.ok(p.y > to.y);
    }
  });
});

describe('the leader', () => {
  test('the pieces come in the order the leader reaches them: the channel top to bottom, each branch after its fork', () => {
    const shape = boltShape(CLOUD, HEAD, seeded(11));
    const segments = boltSegments(shape);
    const main = segments.filter((s) => s.main);
    assert.equal(main.length, shape.main.length - 1);
    assert.deepEqual(main[0].a, CLOUD);
    assert.deepEqual(main.at(-1).b, HEAD);
    assert.equal(main.at(-1).at, 1);
    for (let i = 1; i < main.length; i++) assert.ok(main[i].at > main[i - 1].at);
    const side = segments.filter((s) => !s.main);
    assert.equal(side.length, shape.branches.reduce((sum, b) => sum + b.points.length - 1, 0));
    for (const s of side) {
      assert.ok(s.at > 0, 'a branch grows after the leader has set out');
      assert.ok(s.end >= s.at, 'and stops growing no sooner than its last piece');
    }
  });

  test('it comes down in steps, not in a slide, and takes about half a second', () => {
    assert.equal(leaderReach(-1), 0);
    assert.equal(leaderReach(0), 0);
    assert.equal(leaderReach(STRIKE.leader), 1);
    assert.equal(leaderReach(STRIKE.leader + 5), 1);
    const reached = new Set();
    let last = 0;
    for (let t = 0; t <= STRIKE.leader; t += 0.002) {
      const now = leaderReach(t);
      assert.ok(now >= last, 'it never goes back up');
      last = now;
      reached.add(now);
    }
    assert.equal(reached.size, STRIKE.steps + 1, 'one level for each step (and none at the start)');
    assert.ok(STRIKE.leader >= 0.4 && STRIKE.leader <= 0.7);
  });
});

describe('the strokes', () => {
  test('the return stroke is far brighter than the leader, and each re-strike is dimmer than the last', () => {
    assert.equal(strokeLevel(-0.01), 0);
    assert.equal(strokeLevel(0), 1);
    assert.ok(strokeLevel(0) >= STRIKE.leaderLevel * 8);
    const peaks = STRIKE.strokes.map((s) => strokeLevel(s.at));
    assert.equal(peaks.length, 3);
    for (let i = 1; i < peaks.length; i++) assert.ok(peaks[i] < peaks[i - 1] * 0.75, `stroke ${i} is ${peaks[i]}`);
    // between them the channel has all but gone out, so each one is seen to strike
    for (let i = 1; i < STRIKE.strokes.length; i++) {
      const before = strokeLevel(STRIKE.strokes[i].at - 0.001);
      assert.ok(before < peaks[i] * 0.4, `before stroke ${i} it is still at ${before}`);
    }
    assert.equal(strokeLevel(STRIKE.over), 0);
    assert.ok(strokeLevel(STRIKE.over - 0.01) < 0.02, 'it is let go, not cut off');
  });

  test('never more than three flashes in any one second, flickers in the cloud included', () => {
    const times = flashTimes();
    assert.equal(times.length, STRIKE.flickers.length + STRIKE.strokes.length);
    for (const from of times) {
      const within = times.filter((at) => at >= from && at < from + 1).length;
      assert.ok(within <= 3, `${within} flashes in the second from ${from}`);
    }
    // and no two closer than a quarter of a second (a strobe is faster than that)
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 0.25, `${times[i - 1]} and ${times[i]}`);
  });

  test('from first flicker to last glow it is about two and a half seconds', () => {
    const whole = STRIKE.over - STRIKE.flickers[0];
    assert.ok(whole >= 2 && whole <= 3, `${whole} s`);
    assert.ok(-STRIKE.flickers.at(-1) > STRIKE.leader, 'the cloud has finished flickering before the leader sets out');
  });

  test('the cloud flickers from inside before the bolt, each one a leap and a quick fade', () => {
    assert.deepEqual(flickerLevel(STRIKE.flickers[0] - 0.01), { level: 0, which: -1 });
    const first = flickerLevel(STRIKE.flickers[0]);
    assert.equal(first.which, 0);
    assert.ok(first.level > 0.3 && first.level < strokeLevel(0), 'a glow, not a stroke');
    assert.ok(flickerLevel(STRIKE.flickers[0] + 0.3).level < first.level * 0.1);
    assert.equal(flickerLevel(STRIKE.flickers[1]).which, 1);
    assert.equal(flickerLevel(0).level, 0, 'they are over when the bolt lands');
  });

  test('asked to go gently, nothing flashes: one slow swell and one slow fade', () => {
    assert.deepEqual(flashTimes(true), []);
    assert.deepEqual(flickerLevel(STRIKE.flickers[0], true), { level: 0, which: -1 });
    let last = 0, peak = 0, turned = 0, rising = true;
    for (let t = 0; t < STRIKE.over; t += 0.01) {
      const now = strokeLevel(t, true);
      // no jump from one frame to the next
      assert.ok(Math.abs(now - last) < 0.03, `a jump of ${now - last} at ${t}`);
      if (rising && now < last - 1e-9) { rising = false; turned++; } else if (!rising && now > last + 1e-9) { rising = true; turned++; }
      peak = Math.max(peak, now);
      last = now;
    }
    assert.equal(turned, 1, 'it rises once and falls once');
    assert.ok(peak <= 0.4 + 1e-9 && peak > 0.3, `it peaks at ${peak}`);
    assert.equal(strokeLevel(0, true), 0, 'it starts from nothing');
  });
});

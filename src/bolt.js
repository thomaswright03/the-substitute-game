// The shape of a lightning bolt and the timing of a strike, as plain numbers (lightning.js draws
// them). Real lightning, slowed down enough to watch:
//  - a faint "stepped leader" works its way down from the cloud in jagged steps, throwing out
//    side branches that grope about and die out;
//  - when it connects, the "return stroke" lights the whole channel at once, far brighter;
//  - two dimmer re-strikes flicker down the same channel as it fades.
// Every bolt is a new shape. Nothing here flashes more than three times in any one second.

/** A point in the room, in metres. @typedef {{x: number, y: number, z: number}} Point */
/**
 * A bolt: the main channel from the cloud to the target, and the branches off it. A branch starts
 * growing when the leader is `start` of the way down (0 to 1), from its first point.
 * @typedef {{main: Point[], branches: {start: number, points: Point[]}[]}} Shape
 */
/**
 * One straight piece of a bolt: from `a` to `b`, on the main channel or a branch, appearing when
 * the leader is `at` of the way down (0 to 1). `end`: when the branch it belongs to stopped growing.
 * @typedef {{a: Point, b: Point, main: boolean, at: number, end: number}} Segment
 */

/** The timing of a strike, in seconds. Times are from the moment the bolt connects. */
export const STRIKE = Object.freeze({
  // glows inside the cloud before anything comes down
  flickers: Object.freeze([-1.05, -0.62]),
  // how long the leader takes to work its way down, and in how many steps
  leader: 0.55,
  steps: 9,
  // the return stroke, and the re-strikes down the same channel: when, and how bright (0 to 1)
  strokes: Object.freeze([Object.freeze({ at: 0, peak: 1 }), Object.freeze({ at: 0.3, peak: 0.5 }), Object.freeze({ at: 0.64, peak: 0.3 })]),
  // a stroke falls to a third of its brightness in this long
  decay: 0.1,
  // how bright the leader's channel is beside the return stroke's
  leaderLevel: 0.1,
  // the last of the channel's glow has gone by now
  over: 1.2,
  // without flashes: one gentle brightening instead, this bright, this long to swell and to fade
  gentle: Object.freeze({ peak: 0.4, rise: 0.4, fall: 0.8 }),
});

/** @param {() => number} rng @returns {number} roughly bell-shaped, between -1 and 1 */
function bell(rng) {
  return (rng() + rng() + rng()) * (2 / 3) - 1;
}

/**
 * A new bolt from `from` (in the cloud) down to `to` (the target). Jagged, forked, and never
 * the same twice.
 * @param {Point} from
 * @param {Point} to
 * @param {() => number} [rng]
 * @returns {Shape}
 */
export function boltShape(from, to, rng = Math.random) {
  const drop = from.y - to.y;
  const length = Math.hypot(to.x - from.x, drop, to.z - from.z) || 1;
  const n = 12 + Math.floor(rng() * 5);
  // uneven steps down: some long, some short
  const weights = Array.from({ length: n }, () => 0.45 + rng() * 1.1);
  const total = weights.reduce((sum, w) => sum + w, 0);
  // sideways it wanders at random, tied back to the line at both ends (a walk that comes home)
  const walkX = [0], walkZ = [0];
  for (let i = 1; i <= n; i++) {
    walkX.push(walkX[i - 1] + bell(rng));
    walkZ.push(walkZ[i - 1] + bell(rng));
  }
  let widest = 0;
  const off = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const x = walkX[i] - k * walkX[n], z = walkZ[i] - k * walkZ[n];
    off.push({ x, z });
    widest = Math.max(widest, Math.hypot(x, z));
  }
  // (a walk that barely left the line is stretched until it has a proper kink in it)
  const sway = (length * (0.1 + rng() * 0.05)) / Math.max(widest, 0.35);
  /** @type {Point[]} */
  const main = [];
  let down = 0;
  for (let i = 0; i <= n; i++) {
    const k = down / total;
    main.push({
      x: from.x + (to.x - from.x) * k + off[i].x * sway,
      y: from.y - drop * k,
      z: from.z + (to.z - from.z) * k + off[i].z * sway,
    });
    if (i < n) down += weights[i];
  }
  main[0] = { ...from };
  main[n] = { ...to };

  // the branches: off the upper three quarters of the channel, outwards and down, each piece
  // shorter than the last, giving up well above the target
  /** @type {Shape['branches']} */
  const branches = [];
  const floor = to.y + drop * 0.12;
  /**
   * @param {Point} start
   * @param {number} when how far down the leader was (0 to 1)
   * @param {number} pieces
   * @param {number} reach the first piece's length
   */
  const branch = (start, when, pieces, reach) => {
    const heading = rng() * Math.PI * 2;
    const points = [{ ...start }];
    let p = start, len = reach, turn = heading;
    for (let j = 0; j < pieces; j++) {
      turn += bell(rng) * 0.9;
      const out = len * (0.55 + rng() * 0.4), fall = len * (0.35 + rng() * 0.55);
      const next = { x: p.x + Math.cos(turn) * out, y: p.y - fall, z: p.z + Math.sin(turn) * out };
      if (next.y < floor) break;
      points.push(next);
      p = next;
      len *= 0.72 + rng() * 0.16;
    }
    if (points.length > 1) branches.push({ start: when, points });
    return points;
  };
  const forks = 3 + Math.floor(rng() * 3);
  const taken = new Set();
  for (let f = 0; f < forks * 4 && taken.size < forks; f++) {
    const at = 1 + Math.floor(rng() * Math.max(1, Math.floor(n * 0.72)));
    if (taken.has(at) || at >= n - 1) continue;
    taken.add(at);
    const points = branch(main[at], at / n, 3 + Math.floor(rng() * 3), length * (0.08 + rng() * 0.05));
    // now and then a twig off the branch
    if (points.length > 2 && rng() < 0.55) branch(points[1], at / n + 1 / n, 2 + Math.floor(rng() * 2), length * 0.055);
  }
  return { main, branches };
}

/**
 * The bolt as straight pieces, each with the moment of the leader's descent at which it
 * appears. The main channel's are first, top to bottom.
 * @param {Shape} shape
 * @returns {Segment[]}
 */
export function boltSegments(shape) {
  const n = shape.main.length - 1;
  /** @type {Segment[]} */
  const out = [];
  for (let i = 0; i < n; i++) out.push({ a: shape.main[i], b: shape.main[i + 1], main: true, at: (i + 1) / n, end: 1 });
  for (const b of shape.branches) {
    const end = b.start + (b.points.length - 1) / n;
    for (let j = 0; j < b.points.length - 1; j++) out.push({ a: b.points[j], b: b.points[j + 1], main: false, at: b.start + (j + 1) / n, end });
  }
  return out;
}

/**
 * How far down the leader has got `t` seconds after setting out, 0 to 1: it comes on in steps,
 * with a pause between them, not in a smooth slide.
 * @param {number} t
 */
export function leaderReach(t) {
  if (t <= 0) return 0;
  if (t >= STRIKE.leader) return 1;
  return Math.ceil((t / STRIKE.leader) * STRIKE.steps) / STRIKE.steps;
}

/**
 * How brightly the channel burns `t` seconds after the bolt connects, from 0 to 1: the return
 * stroke and each re-strike leap up and die away. With `gentle` there are no leaps at all: one
 * slow swell, and a slow fade.
 * @param {number} t
 * @param {boolean} [gentle]
 */
export function strokeLevel(t, gentle = false) {
  if (t < 0 || t >= STRIKE.over) return 0;
  if (gentle) {
    const g = STRIKE.gentle;
    const k = t < g.rise ? t / g.rise : Math.max(0, 1 - (t - g.rise) / g.fall);
    return g.peak * k * k * (3 - 2 * k);
  }
  let level = 0;
  for (const stroke of STRIKE.strokes) {
    if (t >= stroke.at) level = Math.max(level, stroke.peak * Math.pow(1 / 3, (t - stroke.at) / STRIKE.decay));
  }
  // (the last of it is let go smoothly, not cut off)
  return level * Math.min(1, (STRIKE.over - t) / 0.2);
}

/**
 * How brightly the cloud glows from inside `t` seconds from the connection (before it: `t` is
 * negative), for the flickers that come ahead of the bolt. None of them with `gentle`.
 * @param {number} t
 * @param {boolean} [gentle]
 * @returns {{level: number, which: number}} how bright (0 to 1), and which of the flickers it is (-1: none)
 */
export function flickerLevel(t, gentle = false) {
  if (gentle) return { level: 0, which: -1 };
  let level = 0, which = -1;
  STRIKE.flickers.forEach((at, i) => {
    if (t < at) return;
    const now = 0.45 * Math.pow(1 / 3, (t - at) / 0.09);
    if (now > level) { level = now; which = i; }
  });
  return { level: level < 0.01 ? 0 : level, which: level < 0.01 ? -1 : which };
}

/**
 * Every sudden brightening of a strike, in seconds from the connection (for checking that there
 * are never too many of them close together).
 * @param {boolean} [gentle]
 * @returns {number[]}
 */
export function flashTimes(gentle = false) {
  return gentle ? [] : [...STRIKE.flickers, ...STRIKE.strokes.map((s) => s.at)].sort((a, b) => a - b);
}

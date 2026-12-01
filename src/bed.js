// A bed of sound: one continuous, living stretch of something that would otherwise be heard to
// loop (the class laughing, for as long as it laughs). It is made of a few "lanes", each a chain
// of pieces cut from the body of one recording: a piece fades in as the piece before it in the
// same lane fades out, on equal-power curves, so a lane is as loud at the join as anywhere else.
// The lanes are staggered so that their joins never all fall together: one lane at least is
// always at full strength. Every piece starts somewhere different in the recording, away from
// its first attack and its dying tail, a little faster or slower and a little louder or softer
// than the last, so the same stretch never sounds the same way twice.
// Nothing here makes a sound: these are the numbers (audio.js plays them).

/**
 * How a bed is cut from a recording: the length of a piece's fade (in and out), the time from
 * one piece's start to the next in the same lane, how far the start may wander either way, and
 * the stretch of the recording the pieces are drawn from (`from` to `to`, in its own seconds).
 * @typedef {{lanes: number, fade: number, period: number, wander: number, from: number, to: number}} BedPlan
 */
/**
 * One piece: when it starts (seconds from the bed's start), how long until it begins to fade
 * (the next piece's start), its fade, where in the recording it is read from, how fast, and how loud.
 * @typedef {{lane: number, start: number, hold: number, fade: number, offset: number, rate: number, level: number}} Piece
 */

const FADE = 1.0; // seconds a piece takes to come in, and to go out
const PERIOD = 2.4; // ...and from one piece's start to the next in its lane
const HEAD = 0.1; // the share of a recording that is its attack: nothing is drawn from it
const TAIL = 0.22; // ...and its dying away
const RATES = [0.96, 1.04]; // a piece is played a few percent slow or fast
const LEVELS = [0.93, 1.07]; // ...and a touch softer or louder

/**
 * The plan for a bed of `lanes` voices cut from a recording `duration` seconds long. A short
 * recording gets shorter pieces: a piece is never more than about half of its body.
 * @param {number} duration
 * @param {number} lanes
 * @returns {BedPlan}
 */
export function bedPlan(duration, lanes) {
  const from = duration * HEAD, to = duration * (1 - TAIL);
  const body = to - from;
  // (the longest a piece can be read for: its lane's period and its fade, played fast)
  const fits = Math.min(1, (body * 0.6) / ((PERIOD + FADE) * RATES[1]));
  const period = PERIOD * fits, fade = FADE * fits;
  const count = Math.max(1, Math.round(lanes));
  // how far a start may wander and still leave the lanes' joins apart: with two lanes they must
  // not touch at all; with more, no three may fall together
  const apart = count < 2 ? period : count === 2 ? period / 2 - fade : (2 * period) / count - fade;
  return { lanes: count, fade, period, wander: Math.max(0, Math.min(period * 0.04, apart * 0.45)), from, to };
}

/**
 * When the `index`th piece of a lane starts, in seconds from the bed's start: the lanes take it
 * in turns, each a little off the beat.
 * @param {BedPlan} plan
 * @param {number} lane
 * @param {number} index
 * @param {() => number} rng
 */
export function pieceStart(plan, lane, index, rng) {
  // (the very first piece of the first lane is the bed starting: it is on time)
  const off = index === 0 && lane === 0 ? 0 : (rng() * 2 - 1) * plan.wander;
  return Math.max(0, (index + lane / plan.lanes) * plan.period + off);
}

/**
 * A piece of a lane, from its start to the start of the one after it. Where it is read from is
 * drawn at random from the body of the recording, and kept away from where the last few pieces
 * were read (`lately`: their offsets), so two voices are never on the same stretch.
 * @param {BedPlan} plan
 * @param {number} lane
 * @param {number} start when it starts (pieceStart)
 * @param {number} next when the next piece of its lane starts
 * @param {() => number} rng
 * @param {number[]} [lately]
 * @returns {Piece}
 */
export function bedPiece(plan, lane, start, next, rng, lately = []) {
  const rate = RATES[0] + rng() * (RATES[1] - RATES[0]);
  const hold = next - start;
  const reads = (hold + plan.fade) * rate; // seconds of the recording it gets through
  const room = Math.max(0, plan.to - plan.from - reads);
  // a few tries at somewhere nobody has just been
  let offset = plan.from + rng() * room, clear = -1;
  for (let i = 0; i < 8; i++) {
    const at = plan.from + rng() * room;
    const nearest = lately.length ? Math.min(...lately.map((o) => Math.abs(o - at))) : Infinity;
    if (nearest > clear) {
      clear = nearest;
      offset = at;
    }
  }
  return { lane, start, hold, fade: plan.fade, offset, rate, level: LEVELS[0] + rng() * (LEVELS[1] - LEVELS[0]) };
}

/**
 * How loud a piece is at time `t` (seconds from the bed's start), from 0 to its level: up on a
 * quarter of a sine, held, and down on a quarter of a cosine, so that with the piece after it
 * coming up as it goes down the two together are as loud as one.
 * @param {Piece} piece
 * @param {number} t
 */
export function pieceGain(piece, t) {
  const into = t - piece.start;
  if (into <= 0 || into >= piece.hold + piece.fade) return 0;
  if (into < piece.fade) return piece.level * Math.sin((Math.PI / 2) * (into / piece.fade));
  if (into <= piece.hold) return piece.level;
  return piece.level * Math.cos((Math.PI / 2) * ((into - piece.hold) / piece.fade));
}

/**
 * The curve of a fade, for the audio graph: `steps` points of a quarter sine (up) or cosine (down).
 * @param {boolean} up
 * @param {number} level
 * @param {number} [steps]
 */
export function fadeCurve(up, level, steps = 24) {
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const k = (Math.PI / 2) * (i / (steps - 1));
    curve[i] = level * (up ? Math.sin(k) : Math.cos(k));
  }
  return curve;
}

/**
 * How many voices a bed has, and how loud it is, for a room with `count` people in it making
 * the sound, out of `full`: fewer of them, a thinner and a quieter bed; none, none.
 * @param {number} count
 * @param {number} full
 * @returns {{lanes: number, level: number}}
 */
export function bedSize(count, full) {
  if (count <= 0) return { lanes: 0, level: 0 };
  const share = Math.min(1, count / Math.max(1, full));
  return { lanes: share > 0.6 ? 3 : share > 0.3 ? 2 : 1, level: 0.45 + 0.55 * share };
}

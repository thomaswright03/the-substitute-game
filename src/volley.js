// The man with the pistol does not just hold it. Every so often he fires it into the air: two,
// three or four shots, unevenly spaced, and then nothing for most of a minute. This is only the
// timing of it (gun.js is the bang), kept apart so that it can be tested.

/** Seconds into the period that his first burst begins. */
export const FIRST_SHOT = 8;
/** Seconds from the last shot of one burst to the first of the next. */
export const BETWEEN_BURSTS = 48;
/** Shots in a burst: no fewer, and no more. */
const SHOTS = [2, 4];
/** Tenths of a second between two shots of a burst: no fewer, and no more (1.0 to 3.1 seconds). */
const GAP_TENTHS = [10, 31];
const LATE = 0.25; // seconds: later than this, a shot is timed from when it was fired, not from when it was due

/** @typedef {{next: number, left: number}} Volleys when the next shot is due (game time, seconds), and how many more there are in this burst after it is fired (0 between bursts) */

/** @returns {Volleys} */
export function newVolleys() {
  return { next: FIRST_SHOT, left: 0 };
}

/**
 * A whole number from `a` to `b`, each as likely as the others.
 * @param {number[]} range
 * @param {() => number} random
 */
function whole([a, b], random) {
  return a + Math.min(b - a, Math.floor(random() * (b - a + 1)));
}

/**
 * Whether he fires now. Call it every frame with the game's clock (which stands still while the
 * game is paused, and so does he). `can` is whether he is in a position to: when he is not, a
 * shot that comes due waits until he is.
 * @param {Volleys} v
 * @param {number} now game time, seconds
 * @param {() => number} random
 * @param {boolean} [can]
 * @returns {boolean} a shot, this frame
 */
export function stepVolleys(v, now, random, can = true) {
  if (now < v.next) return false;
  if (!can) return false;
  // (a new burst: how many shots there are going to be)
  if (v.left <= 0) v.left = whole(SHOTS, random);
  v.left--;
  const fired = now - v.next > LATE ? now : v.next;
  v.next = fired + (v.left > 0 ? whole(GAP_TENTHS, random) / 10 : BETWEEN_BURSTS);
  return true;
}

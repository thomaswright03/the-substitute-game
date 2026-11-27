// Blown out of a chair by a yell: how far back the student has gone, how far over, and how high,
// at each moment of it. Just the arithmetic (yell.js moves the student by it), so it can be tested.

/** How long the yell lasts, in seconds (the recording: assets/sfx/yell.mp3). The wind blows, and the student is down, until it ends. */
export const YELL_SECONDS = 2.95;
const FLY = 0.45;
/** Seconds each part takes: through the air, lying there (until the yell is over), getting up, and back to where they were. */
export const KNOCK = { fly: FLY, lie: YELL_SECONDS - FLY, rise: 0.65, back: 0.6 };
export const KNOCK_SECONDS = KNOCK.fly + KNOCK.lie + KNOCK.rise + KNOCK.back;
const FAR = 1.05; // metres they are thrown
const HIGH = 0.5; // ...and how high they go on the way
const FLAT = 1.5; // radians: all the way over, on the floor
const ON_FLOOR = 0.12; // metres the middle of them is off the floor, lying on it

/** @param {number} k */
function ease(k) {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
}

/**
 * Where a student is, `t` seconds after the yell hit them.
 *  - `back`: metres they have been thrown, away from whoever yelled
 *  - `tilt`: radians they have gone over backwards (0 upright)
 *  - `lift`: metres off the floor
 *  - `home`: how far back into their own place they have settled, 0 to 1 (1: as they were)
 *  - `down`: flat on the floor
 * @param {number} t
 */
export function knockedAt(t) {
  if (t <= 0) return { back: 0, tilt: 0, lift: 0, home: 1, down: false, over: false };
  if (t < KNOCK.fly) {
    const k = t / KNOCK.fly;
    return { back: FAR * (1 - (1 - k) ** 2), tilt: FLAT * ease(k * 1.15), lift: Math.sin(k * Math.PI) * HIGH + ON_FLOOR * k, home: 0, down: false, over: false };
  }
  const lying = t - KNOCK.fly;
  if (lying < KNOCK.lie) return { back: FAR, tilt: FLAT, lift: ON_FLOOR, home: 0, down: true, over: false };
  const rising = lying - KNOCK.lie;
  if (rising < KNOCK.rise) {
    const k = ease(rising / KNOCK.rise);
    return { back: FAR, tilt: FLAT * (1 - k), lift: ON_FLOOR * (1 - k), home: 0, down: false, over: false };
  }
  const going = rising - KNOCK.rise;
  if (going < KNOCK.back) {
    const k = ease(going / KNOCK.back);
    return { back: FAR * (1 - k), tilt: 0, lift: 0, home: k, down: false, over: false };
  }
  return { back: 0, tilt: 0, lift: 0, home: 1, down: false, over: true };
}

// How loud, and from which side, a sound in the room reaches the teacher. The nearer the teacher
// stands to whoever is making it the louder it is, and looking their way brings it up further,
// so a noise behind you is a murmur until you turn round and walk over. One student is simply
// too loud (data.js marks them): everything they do is louder again, with the bass turned up.

/** Where the teacher's ears are and which way they face (a unit vector on the floor plan). @typedef {{x: number, z: number, fx: number, fz: number}} Ears */

const NEAR = 1.2; // metres: as loud as it gets from here in
const FAR = 9; // ...and as quiet as it gets from here out
const QUIET = 0.28; // how much of a sound carries the length of the room
const LOOK = 0.65; // how much louder it is looked straight at
const BEHIND = 0.8; // ...and how much of it is left with your back to it
const WIDTH = 0.85; // how far to one side a sound can sit

/** What being the loud kid does to a sound: this many times louder, and this much more bass (dB). */
export const LOUD = { gain: 2, bass: 12, below: 220 };

/** @param {number} a @param {number} b @param {number} v */
function smooth(a, b, v) {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/**
 * How a sound made at (x, z) is heard: `gain` multiplies its volume (1 is a sound close by that
 * the teacher isn't looking at), `pan` places it from -1 (left) to 1 (right).
 * @param {Ears} ears
 * @param {number} x
 * @param {number} z
 */
export function heardAt(ears, x, z) {
  const dx = x - ears.x, dz = z - ears.z;
  const d = Math.hypot(dx, dz);
  const carried = QUIET + (1 - QUIET) * (1 - smooth(NEAR, FAR, d));
  if (d < 0.05) return { gain: carried * (1 + LOOK), pan: 0 };
  const ahead = (dx * ears.fx + dz * ears.fz) / d; // 1 dead ahead, -1 directly behind
  // (the teacher's right, on the floor plan, is (-fz, fx))
  const side = (dx * -ears.fz + dz * ears.fx) / d;
  const facing = ahead > 0 ? 1 + LOOK * ahead * ahead : 1 - (1 - BEHIND) * ahead * ahead;
  // right beside you a sound is in both ears
  return { gain: carried * facing, pan: side * WIDTH * Math.min(1, d / NEAR) };
}

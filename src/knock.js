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

/** Metres from the soles of a student's feet to the top of their head, lying on the floor (the tallest of them, and a little over). */
export const BODY = 1.75;
/** Metres the line of them, feet to head, is kept from every wall: they lie with their arms and legs thrown out. */
export const SPRAWL = 0.45;
// Which way to try, when the way they were knocked would put them through a wall: as near to it
// as will do, to one side and then the other, and at the last straight back the way it came.
const TURNS = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180].map((deg) => (deg * Math.PI) / 180);
const FARS = [1, 0.5, 0]; // ...and how far of the full throw, before turning any further
const NEAR_ENOUGH = 1e-6;

/**
 * Where somebody knocked over at (x, z) lands, and which way they lie, so that all of them (feet
 * to head, arms and legs thrown out) ends up inside the room: thrown the way they were knocked
 * and as far as that if there is room for it, less far if not, and otherwise turned aside by as
 * little as it takes. Somebody hard up against a wall comes away from it as they go down. They
 * fall away from whatever hit them unless there is a wall there.
 * @param {number} x where they are
 * @param {number} z
 * @param {number} dx which way they were knocked (a unit vector on the floor)
 * @param {number} dz
 * @param {number} far metres they would be thrown, given the room
 * @param {{minX: number, maxX: number, minZ: number, maxZ: number}} room the walls
 * @returns {{dx: number, dz: number, toX: number, toZ: number}} which way they lie (feet to head), and where their feet end up
 */
export function fallInside(x, z, dx, dz, far, room) {
  // (what is left of the floor once nobody may lie nearer a wall than their arms reach)
  const minX = room.minX + SPRAWL, maxX = room.maxX - SPRAWL, minZ = room.minZ + SPRAWL, maxZ = room.maxZ - SPRAWL;
  if (minX <= maxX && minZ <= maxZ) {
    /** @param {number} px @param {number} pz */
    const inside = (px, pz) => px >= minX - NEAR_ENOUGH && px <= maxX + NEAR_ENOUGH && pz >= minZ - NEAR_ENOUGH && pz <= maxZ + NEAR_ENOUGH;
    for (const turn of TURNS) {
      const cos = Math.cos(turn), sin = Math.sin(turn);
      const wx = dx * cos - dz * sin, wz = dx * sin + dz * cos;
      for (const share of FARS) {
        // their feet end up where they are thrown to (or as near to it as the walls allow), and their head a body's length beyond
        const toX = Math.max(minX, Math.min(maxX, x + wx * far * share)), toZ = Math.max(minZ, Math.min(maxZ, z + wz * far * share));
        if (inside(toX + wx * BODY, toZ + wz * BODY)) return { dx: wx, dz: wz, toX, toZ };
      }
    }
  }
  // (nowhere to lie at all: a room smaller than they are. They drop where they stand.)
  return { dx, dz, toX: x, toZ: z };
}

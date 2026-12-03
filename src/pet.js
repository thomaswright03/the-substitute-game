// The class pet: how big it is, and, once it is out of its tank, how it goes about the room.
// (monster.js is what it looks and sounds like; this is only the sums, so that they can be run
// without a room to draw.) Loose, it goes for whoever is nearest, the teacher as soon as a
// student, and looks again all the time: somebody who comes nearer than the one it was after is
// the one it is after now. Whoever it gets to, it eats. Every one makes it bigger, and a little
// quicker. The class keeps away from it as it does from anything that is after it (roam.js),
// and the ones it runs after tire.
import { PET_TANK, ROOM } from './data.js';

/** Who it is after, when that is the teacher. */
export const TEACHER = 'teacher';

const BABY = 0.1; // metres: the radius of its body the first time it is seen
const PER_FEED = 0.035; // ...and what each feed puts on it, in the tank
const OUT = 0.3; // the size it is when the tank can't hold it
const PER_MEAL = 0.075; // what each one it eats puts on it
const BIGGEST = 0.9; // it gets no bigger than this (the room is 3.15 m high, and an aisle is a metre wide)
const SLOWEST = 1.6; // metres a second, fresh out of the tank (a student runs at about 2.5; the teacher at 3.4)
const PER_MEAL_FASTER = 0.2; // ...and what each one it eats adds
const FASTEST = 3.2; // never quite the teacher's speed
const ARMS = 0.35; // metres beyond its own body that it gets hold of somebody from
const KEEN = 0.8; // somebody else has to be this much nearer (as a share) before it changes its mind about who it is after
const GULP = 1.1; // seconds it takes over each one it eats
const CLIMBS_OUT = 2.2; // seconds between the glass going and its first step
const FLINCH = 0.4; // seconds something that hits it holds it up
const RECOVERS = 0.5; // how fast a student gets their breath back, in seconds of being run after per second of not being
const AHEAD = 0.8; // seconds: how far along its way the class can see it coming
const SLIM = 0.25; // metres: the radius of what the class's running was worked out for (hunt.js); the rest of it is extra room they give it

/** @typedef {{x: number, z: number}} Point */
/** @typedef {{id: string, x: number, z: number}} Prey somebody it can get to, and where: a student by their id, or the teacher (TEACHER) */

/**
 * How big it is: the radius of its body, in metres.
 * @param {number} fed how many times it has been fed
 * @param {number} feeds how many feeds the tank can stand
 * @param {number} eaten how many it has eaten since it got out
 */
export function petRadius(fed, feeds, eaten) {
  if (fed < feeds) return BABY + PER_FEED * fed;
  return Math.min(BIGGEST, OUT + PER_MEAL * eaten);
}

// Its bite, as a share of the recording of it (assets/sfx/petBite.mp3). The first thing it eats
// in a period is heard at the level a first feed always was; everything it has eaten since makes
// the next bite two decibels louder (a quarter as loud again); and it stops at 2.4 times the
// recording, which it reaches at its eleventh meal. (The recording peaks 6.1 dB under full scale:
// the loudest bite, with the pet at the teacher's ear, peaks 1.5 dB over it, and the limiter
// every sound goes through rounds that off. The yell is hotter.)
const BITE_FIRST = 0.283;
const BITE_STEP = 2; // decibels
const BITE_LOUDEST = 2.4;

/**
 * How loud its bite is, as a share of the recording: louder for everything it has eaten already.
 * @param {number} meals how many things it has eaten before this one (feeds, students)
 */
export function biteLevel(meals) {
  return Math.min(BITE_LOUDEST, BITE_FIRST * 10 ** ((BITE_STEP * Math.max(0, meals)) / 20));
}

/** How fast it goes, loose, in metres a second. @param {number} eaten */
export function petSpeed(eaten) {
  return Math.min(FASTEST, SLOWEST + PER_MEAL_FASTER * eaten);
}

/** How near it has to get to somebody to eat them. @param {number} eaten */
export function petReach(eaten) {
  return petRadius(Infinity, 0, eaten) + ARMS;
}

/**
 * @typedef {object} Chase
 * @property {number} x
 * @property {number} z
 * @property {number} yaw the way it faces
 * @property {number} rest seconds it stays where it is: climbing out, swallowing, or rocked back by something
 * @property {string | null} target who it is after: a student's id, or TEACHER
 * @property {Map<string, number>} tired how long each student has been run after, in seconds (it wears off, slowly)
 * @property {import('./roam.js').Threat} threat what the class can see of it
 */

/**
 * It is out: on the floor in front of what is left of its tank, with a moment there before it starts.
 * @param {number} [x]
 * @param {number} [z]
 * @returns {Chase}
 */
export function newChase(x = PET_TANK.x, z = PET_TANK.z + PET_TANK.halfDepth + 0.6) {
  return { x, z, yaw: 0, rest: CLIMBS_OUT, target: null, tired: new Map(), threat: { x, z, next: { x, z }, after: null, chased: 0, size: OUT - SLIM } };
}

/** Something has hit it: it is held up for a moment (and that is all). @param {Chase} c */
export function rockBack(c) {
  c.rest = Math.max(c.rest, FLINCH);
}

/**
 * Who it is after, of those it could get to: whoever is nearest, unless the one it was already
 * after is nearly as near.
 * @param {Chase} c
 * @param {readonly Prey[]} people
 * @returns {Prey | null}
 */
export function nearestPrey(c, people) {
  /** @type {Prey | null} */
  let best = null;
  let least = Infinity;
  for (const p of people) {
    // (the one it has its eye on counts as a little nearer than they are)
    const d = Math.hypot(p.x - c.x, p.z - c.z) * (p.id === c.target ? KEEN : 1);
    if (d < least) { best = p; least = d; }
  }
  return best;
}

/** What the class sees. @param {Chase} c @param {Point | null} aim @param {number} speed @param {number} eaten */
function seen(c, aim, speed, eaten) {
  const dx = aim ? aim.x - c.x : 0, dz = aim ? aim.z - c.z : 0, far = Math.hypot(dx, dz);
  const reach = far > 0.01 ? Math.min(far, speed * AHEAD) / far : 0;
  const t = c.threat;
  t.x = c.x;
  t.z = c.z;
  t.next = { x: c.x + dx * reach, z: c.z + dz * reach };
  t.after = c.target === TEACHER ? null : c.target;
  t.chased = c.target ? c.tired.get(c.target) || 0 : 0;
  t.size = Math.max(0, petRadius(Infinity, 0, eaten) - SLIM);
}

/**
 * One frame of it, loose.
 * @param {Chase} c
 * @param {readonly Prey[]} people everybody it could get to: the students still on their feet, and the teacher
 * @param {number} eaten how many it has eaten
 * @param {number} dt seconds
 * @returns {string | null} who it has got to this frame (a student's id, or TEACHER): they are eaten
 */
export function stepChase(c, people, eaten, dt) {
  const speed = petSpeed(eaten);
  // the ones it is not after get their breath back
  for (const [id, t] of c.tired) {
    if (id === c.target && c.rest <= 0) continue;
    if (t - dt * RECOVERS <= 0) c.tired.delete(id);
    else c.tired.set(id, t - dt * RECOVERS);
  }
  if (c.rest > 0) {
    c.rest = Math.max(0, c.rest - dt);
    seen(c, null, 0, eaten);
    return null;
  }
  const prey = nearestPrey(c, people);
  c.target = prey ? prey.id : null;
  if (!prey) {
    seen(c, null, 0, eaten);
    return null;
  }
  if (prey.id !== TEACHER) c.tired.set(prey.id, (c.tired.get(prey.id) || 0) + dt);
  const dx = prey.x - c.x, dz = prey.z - c.z, far = Math.hypot(dx, dz);
  if (far > 0.01) {
    const step = Math.min(far, speed * dt);
    // (it keeps to the room: it is not going through a wall after anybody)
    const edge = Math.min(0.6, petRadius(Infinity, 0, eaten));
    c.x = Math.max(-ROOM.halfWidth + edge, Math.min(ROOM.halfWidth - edge, c.x + (dx / far) * step));
    c.z = Math.max(ROOM.frontZ + edge, Math.min(ROOM.backZ - edge, c.z + (dz / far) * step));
    c.yaw = Math.atan2(dx, dz);
  }
  // whoever it has got to: the nearest of them, if there is more than one
  const reach = petReach(eaten);
  /** @type {Prey | null} */
  let got = null;
  let least = reach;
  for (const p of people) {
    const d = Math.hypot(p.x - c.x, p.z - c.z);
    if (d < least) { got = p; least = d; }
  }
  if (got) {
    c.rest = GULP;
    c.tired.delete(got.id);
    c.target = null;
    seen(c, null, 0, eaten);
    return got.id;
  }
  seen(c, prey, speed, eaten);
  return null;
}

// Students out of their seats. One who has been acting up for long enough gets up and wanders
// the aisles; one who is about to lose it (and is the leaving kind) makes for the door or a
// window and starts climbing out. Settle them and they walk back and sit down.
//
// This is where they are and how they got there; the rules only know how worked up they are
// (rules.js), and world.js stands the characters where this says.
import { ROOM } from './data.js';
import { WINDOWS } from './decor.js';

const WALK = 1.15; // metres a second, wandering
const HURRY = 1.9; // making for an exit, or being sent back to their seat
// the aisles between and beside the columns of desks, and the open strips across the room
const AISLES = [-3.6, -1.735, 0, 1.735, 3.6];
const ACROSS = [-4.0, -1.72, 0.9, 3.6];

/** @typedef {{x: number, z: number}} Point */
/** @typedef {{kind: 'door' | 'window', at: Point, out: Point}} Exit */

/**
 * Where a student is, off their seat.
 * @typedef {object} Roaming
 * @property {'wander' | 'escape' | 'return'} mode
 * @property {Point} pos
 * @property {number} yaw the way they face
 * @property {Point[]} path the points still to walk to
 * @property {number} wait seconds to stand about before choosing somewhere new
 * @property {Exit | null} exit
 * @property {number} climb how far out of the exit they are, 0 to 1
 * @property {boolean} moving
 * @property {number} bolt seconds before they can change their mind about where to run again
 */

/** @type {Map<string, Roaming>} everyone who is out of their seat */
const roaming = new Map();

/** The exits: the door at the back, and each window. @type {Exit[]} */
const EXITS = [
  { kind: 'door', at: { x: ROOM.doorX, z: ROOM.backZ - 0.5 }, out: { x: ROOM.doorX, z: ROOM.backZ + 0.7 } },
  ...WINDOWS.map((w) => {
    const z = (w.z0 + w.z1) / 2;
    return /** @type {Exit} */ ({ kind: 'window', at: { x: ROOM.halfWidth - 0.4, z }, out: { x: ROOM.halfWidth + 0.65, z } });
  }),
];

/** @param {number} value @param {number[]} among */
function nearest(value, among) {
  return among.reduce((best, v) => (Math.abs(v - value) < Math.abs(best - value) ? v : best));
}

// A way from one point to another along the aisles: sideways to the nearest aisle, along it to
// an open strip, across, and along the far aisle. Never through a desk.
/**
 * @param {Point} from
 * @param {Point} to
 * @returns {Point[]}
 */
export function wayBetween(from, to) {
  const a = nearest(from.x, AISLES), b = nearest(to.x, AISLES);
  /** @type {Point[]} */
  const path = [{ x: a, z: from.z }];
  if (a !== b) {
    // cross on the open strip that makes the trip shortest
    const strip = ACROSS.reduce((best, z) => (Math.abs(z - from.z) + Math.abs(z - to.z) < Math.abs(best - from.z) + Math.abs(best - to.z) ? z : best));
    path.push({ x: a, z: strip }, { x: b, z: strip });
  }
  path.push({ x: b, z: to.z }, { x: to.x, z: to.z });
  // drop steps that go nowhere
  return path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) > 0.02);
}

// Somewhere to run to from whatever is after them: one of the spots furthest from it that isn't
// right across the room from where they stand.
/**
 * @param {Point} from
 * @param {Point} threat
 * @param {() => number} rnd
 */
function awayFrom(from, threat, rnd) {
  /** @type {{spot: Point, score: number}[]} */
  const spots = [];
  for (const x of AISLES) {
    for (const z of ACROSS) {
      const score = Math.hypot(x - threat.x, z - threat.z) - 0.3 * Math.hypot(x - from.x, z - from.z);
      spots.push({ spot: { x, z }, score });
    }
  }
  spots.sort((a, b) => b.score - a.score);
  return spots[Math.floor(rnd() * 4)].spot;
}

const TOO_CLOSE = 3.2; // metres: nearer than this to what they are running from, they run again

/** @param {() => number} rnd */
function somewhere(rnd) {
  return { x: AISLES[Math.floor(rnd() * AISLES.length)], z: ACROSS[Math.floor(rnd() * ACROSS.length)] };
}

/**
 * How a student stands this frame, when off their seat.
 * @typedef {{x: number, y: number, z: number, yaw: number, lean: number, moving: boolean, climbing: number, exit: 'door' | 'window' | null}} Standing
 */

/**
 * Moves one student for this frame.
 * @param {string} id
 * @param {'seat' | 'wander' | 'escape'} want what the rules say they are up to
 * @param {Point} chair where their chair is
 * @param {number} dt seconds
 * @param {number} leaving how far through leaving for good they are, 0 to 1 (drives the climb out)
 * @param {() => number} [rnd]
 * @param {boolean} [panic] running, not strolling (and never standing about)
 * @param {Point | null} [threat] what they are running from, if there is something
 * @returns {Standing | null} null when they are sitting down
 */
export function stepRoam(id, want, chair, dt, leaving, rnd = Math.random, panic = false, threat = null) {
  let r = roaming.get(id);
  if (!r) {
    if (want === 'seat') return null;
    r = { mode: 'wander', pos: { ...chair }, yaw: Math.PI, path: [], wait: 0, exit: null, climb: 0, moving: false, bolt: 0 };
    roaming.set(id, r);
  }

  // a change of plan
  if (want === 'seat' && r.mode !== 'return') {
    r.mode = 'return';
    r.path = wayBetween(r.pos, chair);
    r.exit = null;
  } else if (want === 'escape' && r.mode !== 'escape') {
    r.mode = 'escape';
    // the door, or the nearest window, as the mood takes them
    const windows = EXITS.filter((e) => e.kind === 'window').sort((a, b) => Math.hypot(a.at.x - r.pos.x, a.at.z - r.pos.z) - Math.hypot(b.at.x - r.pos.x, b.at.z - r.pos.z));
    r.exit = rnd() < 0.4 ? EXITS[0] : windows[0];
    r.path = wayBetween(r.pos, r.exit.at);
  } else if (want === 'wander' && r.mode !== 'wander') {
    r.mode = 'wander';
    r.exit = null;
    r.path = wayBetween(r.pos, threat ? awayFrom(r.pos, threat, rnd) : somewhere(rnd));
  }
  // something is after them: when it gets close they are off again, wherever they were headed
  if (threat && r.mode === 'wander' && dt > 0) {
    r.bolt -= dt;
    if (r.bolt <= 0 && Math.hypot(threat.x - r.pos.x, threat.z - r.pos.z) < TOO_CLOSE) {
      r.bolt = 1;
      r.path = wayBetween(r.pos, awayFrom(r.pos, threat, rnd));
    }
  }

  // walk
  const speed = r.mode === 'wander' && !panic ? WALK : HURRY * (panic ? 1.3 : 1);
  let left = speed * dt;
  r.moving = false;
  while (left > 0 && r.path.length) {
    const next = r.path[0];
    const dx = next.x - r.pos.x, dz = next.z - r.pos.z, dist = Math.hypot(dx, dz);
    if (dist <= left) {
      r.pos = { ...next };
      r.path.shift();
      left -= dist;
    } else {
      r.pos.x += (dx / dist) * left;
      r.pos.z += (dz / dist) * left;
      r.yaw = Math.atan2(dx, dz);
      left = 0;
    }
    r.moving = true;
  }

  if (!r.path.length) {
    if (r.mode === 'return') {
      roaming.delete(id);
      return null;
    }
    if (r.mode === 'wander') {
      // stand about for a moment, then somewhere else
      r.wait -= dt;
      // (one who has got away from something stays put, shaking, until it comes for them again)
      if (!threat && (r.wait <= 0 || panic)) {
        r.wait = 0.6 + rnd() * 1.6;
        r.path = wayBetween(r.pos, somewhere(rnd));
      }
      if (threat) r.yaw = Math.atan2(threat.x - r.pos.x, threat.z - r.pos.z); // they can't look away
    }
  }

  // at the exit: out through it, as far as they have got with leaving
  let x = r.pos.x, z = r.pos.z, y = 0, lean = 0;
  r.climb = r.mode === 'escape' && r.exit && !r.path.length ? Math.max(r.climb, Math.min(1, leaving)) : Math.max(0, r.climb - dt * 2);
  if (r.exit && r.climb > 0) {
    const k = r.climb;
    x += (r.exit.out.x - r.exit.at.x) * k;
    z += (r.exit.out.z - r.exit.at.z) * k;
    r.yaw = Math.atan2(r.exit.out.x - r.exit.at.x, r.exit.out.z - r.exit.at.z);
    if (r.exit.kind === 'window') {
      // up onto the sill and over it, head first
      y = Math.sin(Math.min(1, k * 1.6) * Math.PI / 2) * 0.62;
      lean = Math.min(1, k * 1.4) * 1.15;
    }
  }
  return { x, y, z, yaw: r.yaw, lean, moving: r.moving, climbing: r.climb, exit: r.exit ? r.exit.kind : null };
}

/** How far open the door is being pushed by someone leaving through it, 0 to 1. */
export function doorPushed() {
  let open = 0;
  for (const r of roaming.values()) if (r.exit && r.exit.kind === 'door') open = Math.max(open, Math.min(1, r.climb * 2.5));
  return open;
}

/** Whether a student is off their seat (and so not at their desk). @param {string} id */
export function isRoaming(id) {
  return roaming.has(id);
}

/** Sits everyone back down at once (a new period). */
export function resetRoam() {
  roaming.clear();
}

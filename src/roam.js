// Students out of their seats. One who has been acting up for long enough gets up and wanders
// the aisles; one who is about to lose it (and is the leaving kind) makes for a way out and
// gets ready to take it: up onto a window sill, a hand on the door, or drawing a hole in the
// wall. Settle them and they walk back and sit down. Don't, and they go: head first through the
// glass, out of the door at a run, or into the hole, which closes behind them.
//
// This is where they are and how they got there; the rules only know how worked up they are
// (rules.js), and world.js stands the characters where this says.
import { DESK_SPOT, ROOM, STAGE, TIMEOUT } from './data.js';
import { WINDOWS } from './decor.js';

const WALK = 1.15; // metres a second, wandering
const HURRY = 1.9; // making for an exit, or being sent back to their seat
const SPRINT = 3.7; // gone: nobody is going to stop them now
/** Seconds it takes to go through each kind of way out, once they are at it. */
const THROUGH = { window: 0.8, door: 0.55, portal: 1.0 };
const LINGER = 1.2; // seconds a way out is remembered after it has been taken (the door slams, the hole closes)
const GLASS = 0.3; // how far through a dive the glass is met
// the aisles between and beside the columns of desks, and the open strips across the room
const AISLES = [ROOM.colsX[0] - 0.97, (ROOM.colsX[0] + ROOM.colsX[1]) / 2, 0, (ROOM.colsX[2] + ROOM.colsX[3]) / 2, ROOM.colsX[3] + 0.97];
// (in front of the front row, between the rows, behind the back row, and well behind that)
const BETWEEN = (ROOM.rowsZ[0] + 0.65 + ROOM.rowsZ[1] - 0.36) / 2;
const ACROSS = [-4.0, BETWEEN, ROOM.rowsZ[1] + 1.35, 3.6];

/** @typedef {{x: number, z: number}} Point */
/** @typedef {'door' | 'window' | 'portal'} ExitKind */
/** @typedef {{kind: ExitKind, index: number, at: Point, out: Point}} Exit */

/**
 * Where a student is, off their seat.
 * @typedef {object} Roaming
 * @property {'wander' | 'escape' | 'return' | 'gone' | 'called' | 'staged' | 'timeout'} mode ('gone': they have lost it, and are leaving for good; 'called': up to the teacher's desk; 'staged': up to the front of the class; 'timeout': to a chair in the corner, and on it)
 * @property {Point} pos
 * @property {number} yaw the way they face
 * @property {Point[]} path the points still to walk to
 * @property {number} wait seconds to stand about before choosing somewhere new
 * @property {Exit | null} exit
 * @property {number} climb how far out of the exit they are, 0 to 1
 * @property {boolean} moving
 * @property {number} bolt seconds before they can change their mind about where to run again
 * @property {number} goneFor seconds since they lost it
 * @property {number} through how far through their way out they are, 0 to 1
 * @property {number} after seconds since they went through it
 * @property {number} lane which side of an aisle they keep to, -1 to 1: no two walk quite the same line
 * @property {number} pace how fast they are for a student, about 1
 */

/** @type {Map<string, Roaming>} everyone who is out of their seat */
const roaming = new Map();

/** @type {(string | null)[]} who has each chair of the timeout corner, the one right in the corner first */
const corner = TIMEOUT.seats.map(() => null);

/** The chair in the corner that is this student's: theirs already, or the first one free. @param {string} id @returns {Point} */
function cornerSeat(id) {
  let i = corner.indexOf(id);
  if (i < 0) {
    i = corner.indexOf(null);
    // (more of them than there are chairs: the last ones share)
    if (i < 0) i = corner.length - 1;
    else corner[i] = id;
  }
  return { x: TIMEOUT.x, z: TIMEOUT.seats[i] };
}

const LANE = 0.22; // metres to either side of the middle of an aisle a student may keep
const SPREAD = 0.3; // ...and to either side of a spot they may stop at
const ELBOW_ROOM = 0.9; // as near as one chooses to stand to where another is headed

/**
 * Somebody getting up.
 * @param {Point} chair
 * @param {() => number} rnd
 * @returns {Roaming}
 */
function getsUp(chair, rnd) {
  return { mode: 'wander', pos: { ...chair }, yaw: Math.PI, path: [], wait: 0, exit: null, climb: 0, moving: false, bolt: 0, goneFor: 0, through: 0, after: 0, lane: rnd() * 2 - 1, pace: 0.88 + rnd() * 0.26 };
}

/** Where a student is headed (or, with nowhere to go, standing). @param {Roaming} r */
function headed(r) {
  return r.path.length ? r.path[r.path.length - 1] : r.pos;
}

// Of some spots, best first, the best that nobody else is standing on or making for; and not
// the very spot, but somewhere within a step of it.
/**
 * @param {string} id who is choosing
 * @param {Point[]} spots
 * @param {() => number} rnd
 */
function ownSpot(id, spots, rnd) {
  const others = [...roaming].filter(([other, r]) => other !== id && solid(r)).map(([, r]) => headed(r));
  const free = spots.find((spot) => !others.some((o) => Math.hypot(o.x - spot.x, o.z - spot.z) < ELBOW_ROOM)) || spots[0];
  return { x: free.x + (rnd() * 2 - 1) * SPREAD, z: free.z + (rnd() * 2 - 1) * SPREAD };
}

/** Where on the left wall a hole can be made: clear of the cubbies, at the end of an open strip. */
export const PORTALS = [ACROSS[0], ACROSS[1], ACROSS[2]];

/**
 * The ways out: the door at the back, each window, and the spots on the left wall where a hole
 * can be opened. `out` is a metre or so beyond `at`, on the far side.
 * @type {Exit[]}
 */
const EXITS = [
  { kind: 'door', index: 0, at: { x: ROOM.doorX, z: ROOM.backZ - 0.5 }, out: { x: ROOM.doorX, z: ROOM.backZ + 0.5 } },
  ...WINDOWS.map((w, index) => {
    const z = (w.z0 + w.z1) / 2;
    return /** @type {Exit} */ ({ kind: 'window', index, at: { x: ROOM.halfWidth - 0.4, z }, out: { x: ROOM.halfWidth + 0.6, z } });
  }),
  ...PORTALS.map((z, index) => /** @type {Exit} */ ({ kind: 'portal', index, at: { x: -ROOM.halfWidth + 0.6, z }, out: { x: -ROOM.halfWidth - 0.4, z } })),
];

// Which way out: a window, the door or the wall, as the mood takes them; of that kind, the
// nearest one that nobody else is already using.
/**
 * @param {string} id
 * @param {Point} from
 * @param {() => number} rnd
 */
function chooseExit(id, from, rnd) {
  const roll = rnd();
  const kind = roll < 0.4 ? 'window' : roll < 0.7 ? 'door' : 'portal';
  const taken = new Set();
  for (const [other, r] of roaming) if (other !== id && r.exit && r.exit.kind !== 'door') taken.add(r.exit);
  const all = EXITS.filter((e) => e.kind === kind);
  const free = all.filter((e) => !taken.has(e));
  return (free.length ? free : all).sort((a, b) => Math.hypot(a.at.x - from.x, a.at.z - from.z) - Math.hypot(b.at.x - from.x, b.at.z - from.z))[0];
}

/** @param {number} value @param {number[]} among */
function nearest(value, among) {
  return among.reduce((best, v) => (Math.abs(v - value) < Math.abs(best - value) ? v : best));
}

// A way from one point to another along the aisles: sideways to the nearest aisle, along it to
// an open strip, across, and along the far aisle. Never through a desk. `lane` (-1 to 1) is
// which side of the aisles and strips it keeps to, so that two students going opposite ways
// pass each other and don't meet nose to nose.
/**
 * @param {Point} from
 * @param {Point} to
 * @param {number} [lane]
 * @returns {Point[]}
 */
export function wayBetween(from, to, lane = 0) {
  const a = nearest(from.x, AISLES), b = nearest(to.x, AISLES);
  const off = lane * LANE;
  /** @type {Point[]} */
  const path = [{ x: a + off, z: from.z }];
  if (a !== b) {
    // cross on the open strip that makes the trip shortest
    const strip = ACROSS.reduce((best, z) => (Math.abs(z - from.z) + Math.abs(z - to.z) < Math.abs(best - from.z) + Math.abs(best - to.z) ? z : best));
    path.push({ x: a + off, z: strip + off }, { x: b + off, z: strip + off });
  }
  path.push({ x: b + off, z: to.z }, { x: to.x, z: to.z });
  // drop steps that go nowhere
  return path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) > 0.02);
}

// Somewhere to run to from whatever is after them: one of the spots furthest from it that isn't
// right across the room from where they stand.
/**
 * @param {string} id
 * @param {Point} from
 * @param {Point} threat
 * @param {() => number} rnd
 */
function awayFrom(id, from, threat, rnd) {
  /** @type {{spot: Point, score: number}[]} */
  const spots = [];
  for (const x of AISLES) {
    for (const z of ACROSS) {
      const score = Math.hypot(x - threat.x, z - threat.z) - 0.3 * Math.hypot(x - from.x, z - from.z);
      spots.push({ spot: { x, z }, score });
    }
  }
  spots.sort((a, b) => b.score - a.score);
  // (one of the best four, as the fancy takes them; and from there down the list, a spot of their own)
  const first = Math.floor(rnd() * 4);
  return ownSpot(id, [...spots.slice(first), ...spots.slice(0, first)].map((s) => s.spot), rnd);
}

const TOO_CLOSE = 3.2; // metres: nearer than this to what they are running from, they run again

/** @param {string} id @param {() => number} rnd */
function somewhere(id, rnd) {
  const first = { x: AISLES[Math.floor(rnd() * AISLES.length)], z: ACROSS[Math.floor(rnd() * ACROSS.length)] };
  // (that spot if it is free, or else the free one nearest to it)
  const rest = AISLES.flatMap((x) => ACROSS.map((z) => ({ x, z }))).sort((p, q) => Math.hypot(p.x - first.x, p.z - first.z) - Math.hypot(q.x - first.x, q.z - first.z));
  return ownSpot(id, rest, rnd);
}

/**
 * How a student stands this frame, when off their seat. `out`: they have gone through their way
 * out, and there is nothing left of them to see. `sitting`: not standing at all, but on a chair
 * that is not their own (in the timeout corner), at (x, z) and facing `yaw`.
 * @typedef {{x: number, y: number, z: number, yaw: number, lean: number, moving: boolean, climbing: number, exit: ExitKind | null, out: boolean, sitting: boolean}} Standing
 */

/**
 * Walks someone along their path.
 * @param {Roaming} r
 * @param {number} distance metres they can cover this frame
 */
function walk(r, distance) {
  let left = distance;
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
}

/** Whether they have got to their chair in the timeout corner and sat down on it. @param {Roaming} r */
function seatedInCorner(r) {
  return r.mode === 'timeout' && !r.path.length;
}

// Where they are, given where they have walked to and how far into (or through) their way out
// they have got.
/**
 * @param {Roaming} r
 * @returns {Standing}
 */
function standing(r) {
  const e = r.exit;
  let x = r.pos.x, z = r.pos.z, y = 0, lean = 0;
  if (e && (r.climb > 0 || r.through > 0)) {
    const k = r.climb, u = Math.min(1, r.through);
    const far = Math.hypot(e.out.x - e.at.x, e.out.z - e.at.z);
    const ux = (e.out.x - e.at.x) / far, uz = (e.out.z - e.at.z) / far;
    let along = 0; // metres from where they stood, toward the far side
    if (e.kind === 'window') {
      // getting ready: up onto the sill, leaning on the glass
      const up = Math.sin(Math.min(1, k * 1.6) * Math.PI / 2) * 0.62;
      const ready = Math.min(1, k * 1.4);
      // going: a leap that meets the glass head first, and then the drop on the other side
      const leap = Math.min(1, u / GLASS), fall = Math.max(0, (u - GLASS) / (1 - GLASS));
      y = Math.max(0, up + (1 - up) * leap - fall * fall * 1.5);
      lean = ready * 0.45 + (1.45 - ready * 0.45) * leap;
      along = ready * 0.18 + (far * 0.6 - ready * 0.18) * leap + fall * 1.7;
    } else if (e.kind === 'door') {
      // getting ready: the door open a little way, and them in the gap. Going: down the corridor
      along = k * 0.35 + (far + 1.6 - k * 0.35) * u;
    } else {
      // (the hole is opened from where they stand; going is a walk into it)
      along = (far + 0.5) * u;
    }
    x += ux * along;
    z += uz * along;
    r.yaw = Math.atan2(ux, uz);
  }
  return { x, y, z, yaw: r.yaw, lean, moving: r.moving || (r.through > 0 && r.through < 1), climbing: r.climb, exit: e ? e.kind : null, out: r.through >= 1, sitting: seatedInCorner(r) };
}

/**
 * A student has lost it: they are leaving, now, and for good. From wherever they are they run
 * for a way out (the one they were already at, if they were at one) and go through it.
 * @param {string} id
 * @param {Point} chair where their chair is, if they are still in it
 * @param {() => number} [rnd]
 * @returns {ExitKind} how they are going
 */
export function beginExit(id, chair, rnd = Math.random) {
  let r = roaming.get(id);
  if (!r) {
    r = getsUp(chair, rnd);
    roaming.set(id, r);
  }
  const onTheirWay = r.mode === 'escape' && r.exit;
  if (!r.exit) r.exit = chooseExit(id, r.pos, rnd);
  if (!onTheirWay) r.path = wayBetween(r.pos, r.exit.at);
  r.mode = 'gone';
  return r.exit.kind;
}

/** Whether a student is on their way out for good (and can still be seen going). @param {string} id */
export function isLeaving(id) {
  const r = roaming.get(id);
  return !!r && r.mode === 'gone';
}

/**
 * Every way out that somebody is at, or going through, or has just gone through: for whatever
 * draws the hole in the wall, breaks the glass and slams the door (getaway.js).
 * @returns {{id: string, kind: ExitKind, index: number, open: number, through: number, after: number, gone: boolean}[]}
 */
export function getaways() {
  const list = [];
  for (const [id, r] of roaming) {
    if (!r.exit) continue;
    const gone = r.mode === 'gone';
    // how far open their way out stands: as far as they have got with it, or (once they have
    // lost it) all the way, quickly; and shut again after them
    const open = gone ? Math.max(r.climb, Math.min(1, r.goneFor * 3)) * Math.max(0, 1 - r.after / 0.45) : r.climb;
    list.push({ id, kind: r.exit.kind, index: r.exit.index, open, through: Math.min(1, r.through), after: r.after, gone });
  }
  return list;
}

// The front of the room is one open strip: somebody called up there walks up their own aisle
// and then straight to the spot, and goes back the same way. (The long way round by the nearest
// aisle to the spot would take them past it and back.)
const FRONT = ACROSS[0];

/** @param {Point} at */
function atTheFront(at) {
  return at.z < FRONT + 0.45;
}

/** @param {Point} from @param {Point} spot somewhere along the front */
function toTheFront(from, spot) {
  if (atTheFront(from)) return [{ ...spot }];
  const aisle = nearest(from.x, AISLES);
  return [{ x: aisle, z: from.z }, { x: aisle, z: FRONT }, { ...spot }].filter((p, i, path) => i === 0 || Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) > 0.02);
}

/** @param {Point} chair */
function fromTheFront(chair) {
  const aisle = nearest(chair.x, AISLES);
  return [{ x: aisle, z: FRONT }, { x: aisle, z: chair.z }, { ...chair }];
}

/**
 * Moves one student for this frame.
 * @param {string} id
 * @param {'seat' | 'wander' | 'escape' | 'desk' | 'stage' | 'timeout'} want what the rules say they are up to ('desk': called up to the teacher's; 'stage': to the front, to face the class; 'timeout': to the corner by the door, to sit facing the wall)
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
    r = getsUp(chair, rnd);
    roaming.set(id, r);
  }

  // gone: at a run to their way out, through it, and that is the last of them
  if (r.mode === 'gone') {
    r.goneFor += dt;
    walk(r, SPRINT * dt);
    if (!r.path.length && r.exit) {
      if (r.through < 1) r.through = Math.min(1, r.through + dt / THROUGH[r.exit.kind]);
      else r.after += dt;
    }
    const where = standing(r);
    if (r.after > LINGER) roaming.delete(id);
    return where;
  }

  // a change of plan
  if (want === 'seat' && r.mode !== 'return') {
    // (from the front of the room it is along the front and down their own aisle: no detour)
    r.path = atTheFront(r.pos) ? fromTheFront(chair) : wayBetween(r.pos, chair);
    r.mode = 'return';
  } else if (want === 'escape' && r.mode !== 'escape') {
    r.mode = 'escape';
    if (!r.exit) r.exit = chooseExit(id, r.pos, rnd);
    r.path = wayBetween(r.pos, r.exit.at, r.lane);
  } else if (want === 'desk' && r.mode !== 'called') {
    r.mode = 'called';
    r.path = toTheFront(r.pos, DESK_SPOT);
  } else if (want === 'stage' && r.mode !== 'staged') {
    r.mode = 'staged';
    r.path = toTheFront(r.pos, STAGE);
  } else if (want === 'timeout' && r.mode !== 'timeout') {
    // in by the gate and along behind the chairs to their own, so as not to walk through anybody already sitting
    r.mode = 'timeout';
    const seat = cornerSeat(id);
    r.path = [...wayBetween(r.pos, TIMEOUT.gate), { x: TIMEOUT.gate.x, z: seat.z }, seat];
  } else if (want === 'wander' && r.mode !== 'wander') {
    r.mode = 'wander';
    r.exit = null;
    r.path = wayBetween(r.pos, threat ? awayFrom(id, r.pos, threat, rnd) : somewhere(id, rnd), r.lane);
  }
  // something is after them: when it gets close they are off again, wherever they were headed
  if (threat && r.mode === 'wander' && dt > 0) {
    r.bolt -= dt;
    if (r.bolt <= 0 && Math.hypot(threat.x - r.pos.x, threat.z - r.pos.z) < TOO_CLOSE) {
      r.bolt = 1;
      r.path = wayBetween(r.pos, awayFrom(id, r.pos, threat, rnd), r.lane);
    }
  }

  // walk (each at their own pace, when it is up to them)
  walk(r, (r.mode === 'wander' && !panic ? WALK * r.pace : HURRY * (panic ? 1.3 * r.pace : 1)) * dt);

  // at their way out: as ready to take it as they have got with leaving; anywhere else, they
  // come down off it (the hole they were opening shrinks, the door swings to)
  r.climb = r.mode === 'escape' && r.exit && !r.path.length ? Math.max(r.climb, Math.min(1, leaving)) : Math.max(0, r.climb - dt * 2);
  if (r.mode !== 'escape' && r.climb <= 0) r.exit = null;

  if (!r.path.length) {
    if (r.mode === 'return') {
      roaming.delete(id);
      return null;
    }
    // in front of the desk, facing the teacher behind it
    if (r.mode === 'called') r.yaw = Math.PI;
    // out in front, facing the class
    if (r.mode === 'staged') r.yaw = 0;
    // on their chair in the corner, facing the wall
    if (r.mode === 'timeout') r.yaw = TIMEOUT.yaw;
    if (r.mode === 'wander') {
      // stand about for a moment, then somewhere else
      r.wait -= dt;
      // (one who has got away from something stays put, shaking, until it comes for them again)
      if (!threat && (r.wait <= 0 || panic)) {
        r.wait = 0.6 + rnd() * 1.6;
        r.path = wayBetween(r.pos, somewhere(id, rnd), r.lane);
      }
      if (threat) r.yaw = Math.atan2(threat.x - r.pos.x, threat.z - r.pos.z); // they can't look away
    }
  }

  return standing(r);
}

/** How far open the door is being pushed by someone leaving through it, 0 to 1. */
export function doorPushed() {
  let open = 0;
  for (const r of roaming.values()) {
    if (!r.exit || r.exit.kind !== 'door') continue;
    let mine = Math.min(1, r.climb * 2) * 0.5;
    if (r.mode === 'gone') {
      // flung open as they reach it, and slammed behind them
      const away = Math.hypot(r.exit.at.x - r.pos.x, r.exit.at.z - r.pos.z);
      mine = Math.max(mine, 1 - away / 1.6) * Math.max(0, 1 - r.after / 0.16);
    }
    open = Math.max(open, mine);
  }
  return open;
}

const BODY = 0.6; // metres: as close as two students on their feet get to each other
const SIDESTEP = 0.8; // how much of the room two students make for each other is to the side
const EDGE = 0.3; // ...and as close as a shove can put one to a wall

/** @param {Roaming} r */
function solid(r) {
  // (someone sitting in the corner is not on their feet, and is not shoved off their chair)
  return r.through <= 0 && !seatedInCorner(r);
}

/** @param {Roaming} r @param {number} dx @param {number} dz */
function shift(r, dx, dz) {
  r.pos.x = Math.max(-ROOM.halfWidth + EDGE, Math.min(ROOM.halfWidth - EDGE, r.pos.x + dx));
  r.pos.z = Math.max(ROOM.frontZ + EDGE, Math.min(ROOM.backZ - EDGE, r.pos.z + dz));
}

/**
 * Everyone who is on their feet and can be walked into (not someone halfway out of a window).
 * @returns {{id: string, x: number, z: number}[]}
 */
export function onTheirFeet() {
  const list = [];
  for (const [id, r] of roaming) if (solid(r)) list.push({ id, x: r.pos.x, z: r.pos.z });
  return list;
}

/** Somebody has walked into a student: they give this much ground. @param {string} id @param {number} dx @param {number} dz */
export function shove(id, dx, dz) {
  const r = roaming.get(id);
  if (r && solid(r)) shift(r, dx, dz);
}

// Students on their feet don't stand in the same spot: any two that have run into each other
// step apart, and each a little to their own side as well, so that two who meet head on go
// round each other and on their way (and don't stand there pushing).
export function keepApart() {
  const up = [...roaming.values()].filter(solid);
  for (let i = 0; i < up.length; i++) {
    for (let j = i + 1; j < up.length; j++) {
      const a = up[i], b = up[j];
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d >= BODY) continue;
      // (standing on the very same spot: one goes one way and one the other)
      if (d < 1e-4) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
      const half = (BODY - d) / 2;
      // (only somebody who is going somewhere steps round: two standing still just make room)
      const round = a.path.length || b.path.length ? half * SIDESTEP : 0;
      shift(a, -dx * half - dz * round, -dz * half + dx * round);
      shift(b, dx * half + dz * round, dz * half - dx * round);
    }
  }
}

/** Whether a student who was called up has got to the teacher's desk. @param {string} id */
export function reachedDesk(id) {
  const r = roaming.get(id);
  return !!r && r.mode === 'called' && !r.path.length;
}

/** Whether a student who was called to the front has got there. @param {string} id */
export function reachedStage(id) {
  const r = roaming.get(id);
  return !!r && r.mode === 'staged' && !r.path.length;
}

/** Whether a student sent to the timeout corner has got there and sat down. @param {string} id */
export function inTimeout(id) {
  const r = roaming.get(id);
  return !!r && seatedInCorner(r);
}

/** Whether a student is off their seat (and so not at their desk). @param {string} id */
export function isRoaming(id) {
  return roaming.has(id);
}

/** Sits everyone back down at once (a new period). */
export function resetRoam() {
  roaming.clear();
  corner.fill(null);
}

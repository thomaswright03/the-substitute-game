// Students out of their seats. One who has been acting up for long enough gets up and wanders
// the aisles; one who is about to lose it (and is the leaving kind) makes for a way out and
// gets ready to take it: up onto a window sill, a hand on the door, or drawing a hole in the
// wall. Settle them and they walk back and sit down. Don't, and they go: head first through the
// glass, out of the door at a run, or into the hole, which closes behind them.
//
// This is where they are and how they got there; the rules only know how worked up they are
// (rules.js), and world.js stands the characters where this says.
import { BUFFET, DESK_SPOT, PET_TANK, ROOM, STAGE, TEACHER_DESK, TIMEOUT } from './data.js';
import { DECOR_COLLIDERS, WINDOWS } from './decor.js';

const WALK = 1.15; // metres a second, wandering
const HURRY = 1.9; // making for an exit, or being sent back to their seat
const SPRINT = 3.7; // gone: nobody is going to stop them now
const FLUNG = 7.5; // ...and thrown, by somebody much bigger: through the air, at this speed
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
 * @property {'wander' | 'escape' | 'return' | 'gone' | 'called' | 'staged' | 'timeout' | 'grazing' | 'petting'} mode ('petting': up to the class pet, to make friends with it; 'gone': they have lost it, and are leaving for good; 'called': up to the teacher's desk; 'staged': up to the front of the class; 'timeout': to the chair in the corner, and on it; 'grazing': up at the buffet, if there is one)
 * @property {number} [flung] thrown out, not leaving on their own feet: how many metres they have to fly to the window
 * @property {Point} pos
 * @property {number} yaw the way they face
 * @property {Point[]} path the points still to walk to
 * @property {number} wait seconds to stand about before choosing somewhere new
 * @property {Exit | null} exit
 * @property {number} climb how far out of the exit they are, 0 to 1
 * @property {boolean} moving
 * @property {number} goneFor seconds since they lost it
 * @property {number} through how far through their way out they are, 0 to 1
 * @property {number} after seconds since they went through it
 * @property {number} lane which side of an aisle they keep to, -1 to 1: no two walk quite the same line
 * @property {number} pace how fast they are for a student, about 1
 */

/** @type {Map<string, Roaming>} everyone who is out of their seat */
const roaming = new Map();

/** The chair in the timeout corner: there is the one, and whoever is sent there last has it (the rules send the one before back to their desk). @returns {Point} */
function cornerSeat() {
  return { ...TIMEOUT.seat };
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
  return { mode: 'wander', pos: { ...chair }, yaw: Math.PI, path: [], wait: 0, exit: null, climb: 0, moving: false, goneFor: 0, through: 0, after: 0, lane: rnd() * 2 - 1, pace: 0.88 + rnd() * 0.26 };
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

/** Where the class pet stands when it is first out of its tank (pet.js: newChase), and where somebody stands to pet it there. */
const PET_AT = { x: PET_TANK.x, z: PET_TANK.z + PET_TANK.halfDepth + 0.6 };
const PET_SPOT = { x: PET_AT.x - 0.8, z: PET_AT.z + 0.05 };

/** @type {{windows: readonly boolean[]} | null} the ways out that stand open already (null: nobody cares which do) */
let openWays = null;
// Nobody goes out by the door while Triple T is in the room (triplet.js): it is the way he came
// in, and he does not let anybody out of it.
let doorBarred = false;

/**
 * Which ways out are open as they stand: each window (up, or with no glass in it). Whoever makes
 * for a way out from now on takes the nearest of these, if there is one. Null: they choose as the
 * mood takes them, as they always did. (The hole a car leaves in the back wall is not one: it is
 * taped off, breach.js.)
 * @param {{windows: readonly boolean[]} | null} ways
 */
export function setOpenWays(ways) {
  openWays = ways;
}

// Which way out: one that is already open, if any is (the nearest of them); or else a window,
// the door or the wall, as the mood takes them, and of that kind the nearest one that nobody
// else is already using.
/**
 * @param {string} id
 * @param {Point} from
 * @param {() => number} rnd
 */
function chooseExit(id, from, rnd) {
  /** @param {Exit} a @param {Exit} b */
  const nearer = (a, b) => Math.hypot(a.at.x - from.x, a.at.z - from.z) - Math.hypot(b.at.x - from.x, b.at.z - from.z);
  const ways = openWays;
  const open = ways ? EXITS.filter((e) => e.kind === 'window' && ways.windows[e.index]) : [];
  if (open.length) return open.sort(nearer)[0];
  const roll = rnd();
  const kind = roll < 0.4 || (doorBarred && roll < 0.7) ? 'window' : roll < 0.7 ? 'door' : 'portal';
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

// ---- Running from somebody ----
//
// With something in the room that is after them (hunt.js), nobody plans a route. They look again
// about four times a second and take the next stretch of aisle or strip, one crossing at a time,
// and only ever a stretch that takes them further from it: from where it is, and from where it
// is about to be. One with no such stretch left is cornered. They stay where they are, shaking,
// until it is nearly on them, and then they go for it: round it at a sprint, and off across the
// room. (Whether they get past is up to the one with the bat.) That is the only time anybody
// moves toward it. And the one it is after can't keep it up for ever: their legs go.

/**
 * What the class is running from: where it is, where it will be in under a second (`next`), who
 * it is after (`after`), and for how many seconds it has been after them (`chased`). `size` is
 * how much more room it wants than a man with a bat does, in metres (something big is run from
 * sooner, dashed past earlier, and given a wider berth: and where there is not that much floor
 * to either side of it, there is no getting past it). `restless`: nobody stands and watches it:
 * for as long as it is in the room everybody keeps putting distance between it and them, not
 * only the one it is after and whoever it is near.
 * @typedef {Point & {next?: Point, after?: string | null, chased?: number, size?: number, restless?: boolean}} Threat
 */

/**
 * How one of them is running from it.
 * @typedef {object} Flight
 * @property {number} think seconds until they look at it again
 * @property {number} scatter seconds of the first fright left: they run, however far off it is
 * @property {boolean} cornered nowhere to go that isn't nearer to it
 * @property {Dash | null} dash going for it: past it, and away
 * @property {boolean} held standing where they are (and in the way of anyone behind them)
 * @property {'running' | 'waiting' | null} [bolt] making for the doorway, to get out of the room
 *   by it ('waiting': as near to it as they dare, not daring nearer; triplet.js)
 * @property {number} [skid] seconds left of stopping dead, before they run the other way
 */
/**
 * A dash past it: from (x, z) along (dx, dz), keeping out to one `side` of that line while it is
 * still ahead of them (1 or -1; 0 when it is behind them already, and there is only running to
 * do), to `end`.
 * @typedef {Point & {dx: number, dz: number, side: number, end: Point}} Dash
 */
/** @type {WeakMap<Roaming, Flight>} */
const flights = new WeakMap();

const TOO_CLOSE = 3.5; // metres: with it nearer than this (or about to be), they run
const RETHINK = 0.25; // seconds between one look at it and the next
const ON = 0.34; // metres off the middle of an aisle or strip that still counts as being in it
const DASH_AT = 1.8; // metres: how near one who is cornered lets it come before they go for it
const BERTH = 1.0; // ...how wide of it they try to pass
const SQUEEZE = 0.7; // ...how wide, at the least, there has to be room to pass it: nobody runs through it
const LEAD = 0.6; // ...how far ahead of their own feet they steer for
const PAST = 0.6; // ...and how far beyond it, at the least, the dash takes them
const WINDED = 4; // seconds of being the one it is after before their legs start to go
const SPENT = 8; // ...and before they have not got another dash in them

// what one going round it must not run through: the desks (and the chairs behind them), the
// teacher's desk, and the furniture
const IN_THE_WAY = [
  ...ROOM.colsX.flatMap((x) => ROOM.rowsZ.map((z) => ({ minX: x - 0.7, maxX: x + 0.7, minZ: z - 0.5, maxZ: z + 0.85 }))),
  { minX: TEACHER_DESK.x - TEACHER_DESK.halfWidth - 0.2, maxX: TEACHER_DESK.x + TEACHER_DESK.halfWidth + 0.2, minZ: TEACHER_DESK.z - TEACHER_DESK.halfDepth - 0.8, maxZ: TEACHER_DESK.z + TEACHER_DESK.halfDepth + 0.1 },
  ...DECOR_COLLIDERS,
];

/** Whether there is floor to run on here. @param {Point} p */
function clear(p) {
  if (Math.abs(p.x) > ROOM.halfWidth - EDGE || p.z < ROOM.frontZ + EDGE || p.z > ROOM.backZ - EDGE) return false;
  return !IN_THE_WAY.some((b) => p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ);
}

/** Whether a step from where they stand toward `to` starts out nearer to `it`. @param {Roaming} r @param {Point} to @param {Point} it */
function nearer(r, to, it) {
  return (to.x - r.pos.x) * (r.pos.x - it.x) + (to.z - r.pos.z) * (r.pos.z - it.z) < -1e-9;
}

// The next crossing along the aisle and the strip they are standing in, each way; or, in neither
// (still at their desk, or shoved out of line), the aisle to either side.
/** @param {Roaming} r @returns {Point[]} */
function waysFrom(r) {
  const off = r.lane * LANE, x = r.pos.x - off, z = r.pos.z - off;
  const a = nearest(x, AISLES), s = nearest(z, ACROSS);
  /** @param {number} v @param {number[]} among the one before `v` and the one after */
  const either = (v, among) => [among.filter((m) => m < v - 0.05).pop(), among.find((m) => m > v + 0.05)].filter((m) => m !== undefined);
  /** @type {Point[]} */
  const ways = [];
  if (Math.abs(x - a) < ON) for (const to of either(z, ACROSS)) ways.push({ x: a + off, z: to + off });
  if (Math.abs(z - s) < ON) for (const to of either(x, AISLES)) ways.push({ x: to + off, z: s + off });
  // (sideways, and no further than the aisle beside their own desk, whichever side of it they keep to: not through the next one)
  if (!ways.length) for (const to of either(x, AISLES)) if (Math.abs(to - x) < 1.3) ways.push({ x: to + off, z: r.pos.z });
  return ways;
}

// Whether somebody is standing in the way of a step: nobody runs into the back of one who has
// stopped. (They stop short, and that is them cornered too.)
/** @param {string} id @param {Roaming} r @param {Point} to */
function taken(id, r, to) {
  const far = Math.hypot(to.x - r.pos.x, to.z - r.pos.z);
  if (far < 0.05) return true;
  const dx = (to.x - r.pos.x) / far, dz = (to.z - r.pos.z) / far;
  for (const [other, o] of roaming) {
    const theirs = flights.get(o);
    if (other === id || !theirs || !theirs.held || !solid(o)) continue;
    const ox = o.pos.x - r.pos.x, oz = o.pos.z - r.pos.z;
    const along = ox * dx + oz * dz, beside = Math.abs(oz * dx - ox * dz);
    if (along > 0 && along < ELBOW_ROOM && beside < BODY) return true;
  }
  return false;
}

/** A point so far along a dash, and so far out to the side of it. @param {Dash} dash @param {number} along @param {number} out @returns {Point} */
function beside(dash, along, out) {
  return { x: dash.x + dash.dx * along - dash.dz * out, z: dash.z + dash.dz * along + dash.dx * out };
}

/** How far along a dash something is, and how far out to the side. @param {Dash} dash @param {Point} p */
function alongside(dash, p) {
  return { along: (p.x - dash.x) * dash.dx + (p.z - dash.z) * dash.dz, out: (p.z - dash.z) * dash.dx - (p.x - dash.x) * dash.dz };
}

// How far out to the side one on a dash should be, so far along it, to pass that wide of it on
// their side: as far as the floor allows, anyway.
/** @param {Dash} dash @param {number} along @param {Threat} it */
function widePast(dash, along, it) {
  const where = alongside(dash, it), berth = BERTH + (it.size || 0);
  const wanted = dash.side > 0 ? Math.max(0, where.out + berth) : Math.min(0, where.out - berth);
  for (const part of [1, 0.75, 0.5, 0.25]) if (clear(beside(dash, along, wanted * part))) return wanted * part;
  return 0;
}

// The way past it, for one who is cornered: along whichever aisle or strip leaves it furthest to
// one side (stepping out to the other side, where there is floor to step out onto), and on to
// the first crossing beyond it.
/**
 * @param {string} id
 * @param {Roaming} r
 * @param {Threat} it
 * @returns {Dash | null}
 */
function wayPast(id, r, it) {
  const off = r.lane * LANE;
  /** @type {Dash | null} */
  let best = null;
  let widest = SQUEEZE + (it.size || 0);
  for (const to of waysFrom(r)) {
    if (taken(id, r, to)) continue;
    const first = Math.hypot(to.x - r.pos.x, to.z - r.pos.z);
    /** @type {Dash} */
    const dash = { x: r.pos.x, z: r.pos.z, dx: (to.x - r.pos.x) / first, dz: (to.z - r.pos.z) / first, side: 0, end: to };
    const where = alongside(dash, it);
    // (behind them, this way: no getting past to be done, only running)
    if (where.along <= 0) {
      if (widest < 2 + (it.size || 0)) { best = dash; widest = 2 + (it.size || 0); }
      continue;
    }
    // the first crossing far enough beyond it, along the same aisle or strip
    // (a step sideways out from behind a desk is not along either, and goes no further)
    const strip = Math.abs(dash.dx) > Math.abs(dash.dz);
    const crossing = AISLES.some((x) => Math.abs(x + off - to.x) < 0.01) && ACROSS.some((z) => Math.abs(z + off - to.z) < 0.01);
    let far = first;
    while (crossing && far < where.along + PAST) {
      const line = strip ? AISLES : ACROSS, here = (strip ? dash.end.x : dash.end.z) - off;
      const next = (strip ? dash.dx : dash.dz) > 0 ? line.find((m) => m > here + 0.05) : line.filter((m) => m < here - 0.05).pop();
      if (next === undefined) break;
      dash.end = strip ? { x: next + off, z: dash.end.z } : { x: dash.end.x, z: next + off };
      far = Math.hypot(dash.end.x - r.pos.x, dash.end.z - r.pos.z);
    }
    if (far < where.along + PAST) continue; // (it is beyond the end of this way: that is no way past)
    // on the side it isn't on (or, with it dead ahead, whichever side has the more floor)
    for (const side of Math.abs(where.out) < 0.15 ? [1, -1] : [-Math.sign(where.out)]) {
      dash.side = side;
      const room = Math.abs(widePast(dash, where.along, it) - where.out);
      if (room > widest) { best = { ...dash }; widest = room; }
    }
  }
  return best;
}

// One on a dash steers round it as they go: out to their side of it while it is still ahead of
// them, wherever it has got to by now, and straight on for the crossing once they are past.
/** @param {Roaming} r @param {Dash} dash @param {Threat} it */
function steer(r, dash, it) {
  if (!dash.side) return;
  const me = alongside(dash, r.pos).along, there = alongside(dash, it).along;
  const ahead = me + LEAD;
  if (me > there + 0.4 || ahead > alongside(dash, dash.end).along) {
    dash.side = 0;
    r.path = [dash.end];
  } else r.path = [beside(dash, ahead, widePast(dash, ahead, it)), dash.end];
}

/**
 * One student's running from it, for this frame: where they are going next, if anywhere.
 * @param {string} id
 * @param {Roaming} r
 * @param {Threat} it
 * @param {() => number} rnd
 * @param {number} dt
 * @returns {number} how fast they go, in metres a second
 */
function flee(id, r, it, rnd, dt) {
  let f = flights.get(r);
  if (!f) {
    // the first fright: everybody runs, however far off it is
    f = { think: 0, scatter: 1.2 + rnd() * 1.4, cornered: false, dash: null, held: false };
    flights.set(r, f);
    r.path = [];
  }
  // stopping dead, with him suddenly in the way: then they run like everybody else
  if (f.skid && f.skid > 0) {
    f.skid -= dt;
    r.path = [];
    return 0;
  }
  // for the doorway, flat out; at the end of the way there (short of it: nobody gets nearer), they
  // stand and wait for their chance
  if (f.bolt) {
    if (r.path.length) return SPRINT * BOLTS * r.pace;
    f.bolt = 'waiting';
    return 0;
  }
  if (f.dash && r.path.length) {
    steer(r, f.dash, it);
    return SPRINT * r.pace;
  }
  if (f.dash) {
    f.dash = null;
    f.think = 0;
  }
  f.think -= dt;
  f.scatter -= dt;
  const mine = it.after === id, ahead = it.next || it;
  /** @param {Point} to */
  const open = (to) => !nearer(r, to, it) && !nearer(r, to, ahead) && !taken(id, r, to);
  // (the stretch they are on is given up the moment it would take them nearer)
  if (r.path.length && !open(r.path[0])) {
    r.path = [];
    f.think = 0;
  }
  const off = Math.hypot(it.x - r.pos.x, it.z - r.pos.z), size = it.size || 0;
  if (f.think <= 0) {
    f.think = RETHINK;
    f.cornered = false;
    if (mine || f.scatter > 0 || it.restless || off < TOO_CLOSE + size || Math.hypot(ahead.x - r.pos.x, ahead.z - r.pos.z) < TOO_CLOSE + size) {
      // as far from it as the next crossing can put them; of two much alike, the way they were going already
      const going = r.path[0];
      /** @type {Point | null} */
      let best = null;
      let most = -Infinity;
      for (const to of waysFrom(r)) {
        if (!open(to)) continue;
        const same = going && Math.hypot(going.x - to.x, going.z - to.z) < 0.01;
        const score = Math.min(Math.hypot(to.x - it.x, to.z - it.z), Math.hypot(to.x - ahead.x, to.z - ahead.z)) + (same ? 0.5 : 0) + rnd() * 0.2;
        if (score > most) { best = to; most = score; }
      }
      r.path = best ? [best] : [];
      f.cornered = !best;
    }
  }
  // cornered, and it is nearly on them: now or never
  if (f.cornered && !r.path.length && off < DASH_AT + size && !(mine && (it.chased || 0) > SPENT)) {
    f.dash = wayPast(id, r, it);
    if (f.dash) {
      f.cornered = f.held = false;
      r.path = [f.dash.end];
      steer(r, f.dash, it);
      return SPRINT * r.pace;
    }
  }
  f.held = !r.path.length;
  const legs = mine ? Math.max(0.4, 1 - Math.max(0, (it.chased || 0) - WINDED) * 0.4) : 1;
  return HURRY * 1.3 * r.pace * legs;
}

/**
 * Triple T is in the room, or is gone (triplet.js): while he is, nobody goes out of the door. One
 * on their way out of it already goes for the nearest window instead (they have lost it; the rules
 * have them leaving); whoever loses it from now on takes a window or the wall.
 * @param {boolean} on
 */
export function barDoor(on) {
  doorBarred = on;
  if (!on) return;
  for (const r of roaming.values()) {
    if (r.mode !== 'gone' || !r.exit || r.exit.kind !== 'door' || r.through > 0) continue;
    const from = r.pos;
    r.exit = EXITS.filter((e) => e.kind === 'window').sort((a, b) => Math.hypot(a.at.x - from.x, a.at.z - from.z) - Math.hypot(b.at.x - from.x, b.at.z - from.z))[0];
    r.climb = 0;
    r.path = wayBetween(r.pos, r.exit.at);
  }
}

/** As near to the doorway as a student running for it gets, a little inside the room. */
export const DOORWAY = { x: ROOM.doorX, z: ROOM.backZ - 1.5 };
const BOLTS = 0.9; // of a sprint: as fast as they go for the doorway, between the desks

/**
 * A student running from Triple T makes for the doorway instead (triplet.js). Only one who is
 * running from him, and not in the middle of a dash past him. Returns whether they have.
 * @param {string} id
 */
export function boltForDoor(id) {
  const r = roaming.get(id), f = r && flights.get(r);
  if (!r || !f || r.mode !== 'wander' || f.dash || f.bolt) return false;
  f.bolt = 'running';
  r.path = wayBetween(r.pos, DOORWAY, r.lane);
  return true;
}

/** Whether a student is making for the doorway ('running'), or standing short of it waiting for their chance ('waiting'). @param {string} id */
export function bolting(id) {
  const r = roaming.get(id), f = r && flights.get(r);
  return (f && f.bolt) || null;
}

/**
 * ...and gives it up: they stop dead for a moment (`skid`), and then run from him like everybody else,
 * however far off he is.
 * @param {string} id
 * @param {number} [skid] seconds
 */
export function turnBack(id, skid = 0) {
  const r = roaming.get(id), f = r && flights.get(r);
  if (!r || !f) return;
  f.bolt = null;
  f.skid = skid;
  f.think = 0;
  f.scatter = Math.max(f.scatter, skid + 1.2);
  r.path = [];
}

/** Whether a student is going for it: past the thing that is after them, at a sprint. @param {string} id */
export function isDashing(id) {
  const r = roaming.get(id), f = r && flights.get(r);
  return !!f && !!f.dash;
}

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
  if (e && r.flung) {
    // thrown: flat out through the air to the window, head first, and through the glass without
    // touching the sill, and down the far side
    const left = r.path.length ? Math.hypot(e.at.x - r.pos.x, e.at.z - r.pos.z) : 0;
    const flown = 1 - Math.min(1, left / (r.flung || 1));
    const u = Math.min(1, r.through), far = Math.hypot(e.out.x - e.at.x, e.out.z - e.at.z);
    const leap = Math.min(1, u / GLASS), fall = Math.max(0, (u - GLASS) / (1 - GLASS));
    y = Math.max(0, 0.75 + Math.sin(flown * Math.PI * 0.5) * 0.55 - fall * fall * 1.5);
    lean = 1.45;
    const along = far * 0.6 * leap + fall * 1.7;
    x += ((e.out.x - e.at.x) / far) * along;
    z += ((e.out.z - e.at.z) / far) * along;
    if (!r.path.length) r.yaw = Math.atan2(e.out.x - e.at.x, e.out.z - e.at.z);
  } else if (e && (r.climb > 0 || r.through > 0)) {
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

/**
 * A student has been thrown out, by somebody a good deal bigger than they are: from where they
 * were, through the air to the nearest window, and through it (getaway.js breaks the glass).
 * @param {string} id
 * @param {Point} from where they were let go of
 * @returns {number} which window
 */
export function flingOut(id, from) {
  const windows = EXITS.filter((e) => e.kind === 'window');
  const exit = windows.sort((a, b) => Math.hypot(a.at.x - from.x, a.at.z - from.z) - Math.hypot(b.at.x - from.x, b.at.z - from.z))[0];
  const r = getsUp(from, Math.random);
  r.mode = 'gone';
  r.exit = exit;
  r.path = [{ ...exit.at }];
  r.yaw = Math.atan2(exit.at.x - from.x, exit.at.z - from.z);
  // (how far they have to fly: what the arc of it is measured against)
  r.flung = Math.max(0.5, Math.hypot(exit.at.x - from.x, exit.at.z - from.z));
  roaming.set(id, r);
  return exit.index;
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
 * @param {'seat' | 'wander' | 'escape' | 'desk' | 'stage' | 'timeout' | 'buffet' | 'pet'} want what the rules say they are up to ('pet': up to the class pet, which is out; 'desk': called up to the teacher's; 'stage': to the front, to face the class; 'timeout': to the corner by the door, to sit facing the wall; 'buffet': to the tables of food along the window wall)
 * @param {Point} chair where their chair is
 * @param {number} dt seconds
 * @param {number} leaving how far through leaving for good they are, 0 to 1 (drives the climb out)
 * @param {() => number} [rnd]
 * @param {boolean} [panic] running, not strolling (and never standing about)
 * @param {Threat | null} [threat] what they are running from, if there is something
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
    walk(r, (r.flung ? FLUNG : SPRINT) * dt);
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
    // in by the gate, and from there straight to the chair
    r.mode = 'timeout';
    r.path = [...wayBetween(r.pos, TIMEOUT.gate), cornerSeat()];
  } else if (want === 'pet' && r.mode !== 'petting') {
    // up to the class pet, which is out of its tank, to make friends with it (monster.js)
    r.mode = 'petting';
    r.path = toTheFront(r.pos, PET_SPOT);
  } else if (want === 'buffet' && r.mode !== 'grazing') {
    // to a place of their own at the tables
    r.mode = 'grazing';
    r.path = wayBetween(r.pos, ownSpot(id, BUFFET.spots, rnd), r.lane);
  } else if (want === 'wander' && r.mode !== 'wander') {
    r.mode = 'wander';
    r.exit = null;
    // (with something after them, where they go is decided a stretch at a time: see `flee`)
    r.path = threat ? [] : wayBetween(r.pos, somewhere(id, rnd), r.lane);
  }
  // something is after them: they keep away from it, a stretch at a time
  const fleeing = threat && r.mode === 'wander';
  // (one who can't move, laid out on the floor, is in nobody's way)
  const flight = fleeing && dt <= 0 && flights.get(r);
  if (flight) {
    flight.held = false;
    flight.dash = null;
  }

  // walk (each at their own pace, when it is up to them)
  walk(r, (fleeing && dt > 0 ? flee(id, r, threat, rnd, dt) : r.mode === 'wander' && !panic ? WALK * r.pace : HURRY * (panic ? 1.3 * r.pace : 1)) * dt);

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
    // on the chair in the corner, facing straight into it
    if (r.mode === 'timeout') r.yaw = TIMEOUT.yaw;
    // at the buffet, facing the food
    if (r.mode === 'grazing') r.yaw = Math.PI / 2;
    // beside the class pet, facing it
    if (r.mode === 'petting') r.yaw = Math.atan2(PET_TANK.x - r.pos.x, PET_AT.z - r.pos.z);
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
// are stepped apart. Who makes the room is settled, so that it is always made:
//  - one who is going somewhere keeps their line, and one who is standing about makes all the
//    room for them, stepping to the side as well (so that they are walked past, and not pushed
//    along in front);
//  - of two who are both going somewhere, the one who has been up the longer keeps their line and
//    the other makes all the room, stepping round them;
//  - two standing about make room for each other, half each.
// (It used to be half each whoever they were. Two walking to the same spot, or to two spots less
// than a body apart, then pushed each other back exactly as far as each had just stepped forward,
// and the step to the side turned that into a circle: round and round each other they went, at a
// run, and neither ever got there. Sent to four places at a buffet, most of a class did it.)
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
      const room = BODY - d;
      const aGoes = a.path.length > 0, bGoes = b.path.length > 0;
      if (!aGoes && !bGoes) {
        shift(a, -dx * room / 2, -dz * room / 2);
        shift(b, dx * room / 2, dz * room / 2);
      } else if (aGoes) {
        // (`a` keeps their line: they are going somewhere and `b` is not, or both are and `a` was up first)
        shift(b, dx * room + dz * room * SIDESTEP, dz * room - dx * room * SIDESTEP);
      } else shift(a, -dx * room - dz * room * SIDESTEP, -dz * room + dx * room * SIDESTEP);
    }
  }
}

/** Whether a student who was called up has got to the teacher's desk. @param {string} id */
export function reachedDesk(id) {
  const r = roaming.get(id);
  return !!r && r.mode === 'called' && !r.path.length;
}

/** Whether the student who has gone up to the class pet has got to it. @param {string} id */
export function reachedPet(id) {
  const r = roaming.get(id);
  return !!r && r.mode === 'petting' && !r.path.length;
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

/** Whether a student who went up to the buffet has got there. @param {string} id */
export function atBuffet(id) {
  const r = roaming.get(id);
  return !!r && r.mode === 'grazing' && !r.path.length;
}

/** Whether a student is off their seat (and so not at their desk). @param {string} id */
export function isRoaming(id) {
  return roaming.has(id);
}

/** Somebody is gone from the room, from wherever they stood, and not by any way out (the class pet has had them): nobody is there to walk into any more. @param {string} id */
export function takenAway(id) {
  roaming.delete(id);
}

/** Sits everyone back down at once (a new period). */
export function resetRoam() {
  roaming.clear();
  doorBarred = false;
}

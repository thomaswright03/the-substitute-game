// Something the teacher has thrown, as a point with a speed: where the crosshair says it should
// go, how it gets there under gravity, what it bounces off (the walls, the furniture, the floor)
// and where it comes to rest. Numbers only, so that it can be tested without a classroom to
// draw: effects.js has the models, and tells the rules who was hit.
//
// A student is only ever hit by something on its way from the teacher's hand. Once a thrown
// thing has touched anything at all (somebody, a wall, a desk, the floor) it is a thing on the
// floor, however far it still has to bounce or roll: students can walk into it, or stand on it,
// for all it cares.

const GRAVITY = 9.8; // metres a second, every second
export const THROW_SPEED = 11; // metres a second, along the line to what is aimed at
const AIM_REACH = 16; // metres: nothing in the room is further off than this
const AIM_WIDTH = 0.45; // how near a student the crosshair must pass to be a throw at them
const AIM_SQUARE = 0.2; // ...and how near to be right on them
const BODY_WIDTH = 0.32; // how near a student a thrown thing must pass to hit them
const SIZE = 0.05; // the thrown thing's own half-width, against walls and furniture
const BOUNCE = 0.15; // the share of its speed into a surface that it comes back off it with
const GRIP = 0.35; // the share of its speed along a surface that it keeps through a bounce
const SLIDE = 9; // metres a second, every second, lost sliding along the floor or a desk top
const REST_SPEED = 0.25; // on a surface and slower than this, it has stopped
const STEP = 1 / 240; // the longest step it is moved by, in seconds
const LONGEST = 0.25; // the most time one call moves it on by (a stalled frame is not a teleport)

/** @typedef {{x: number, y: number, z: number}} Point */
/** A piece of furniture: solid from the floor up to `top`. @typedef {{minX: number, maxX: number, minZ: number, maxZ: number, top: number}} Box */
/** A student: a line from their middle to their head, with some width to it (`wide`: how much, for something that is not the width of a student). @typedef {{id: string, from: Point, to: Point, wide?: number}} Target */
/**
 * What a thrown thing can meet.
 * @typedef {object} Surroundings
 * @property {{halfWidth: number, frontZ: number, backZ: number, height: number}} room
 * @property {readonly Box[]} boxes
 * @property {readonly Target[]} targets
 * @property {{minX: number, maxX: number, top: number, deep: number} | null} [doorway] a way through the back wall, when the door is off it: how wide and high, and how far the corridor beyond goes
 */
/**
 * A thrown thing.
 * @typedef {object} Body
 * @property {number} x
 * @property {number} y its underside
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {boolean} live it can still hit a student: it has touched nothing since it left the teacher's hand
 * @property {boolean} spent it has hit one
 * @property {boolean} resting it has stopped, where it is
 * @property {number} bounces how many times it has touched something
 */

/**
 * The closest the ray from `o` along `d` (a unit vector) comes to the line from `a` to `b`:
 * how far apart they are there, how far along the ray that is, and the point on the line.
 * @param {Point} o @param {Point} d @param {Point} a @param {Point} b
 */
function nearest(o, d, a, b) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z;
  const uu = ux * ux + uy * uy + uz * uz;
  const ud = ux * d.x + uy * d.y + uz * d.z;
  const uw = ux * wx + uy * wy + uz * wz;
  const dw = d.x * wx + d.y * wy + d.z * wz;
  const denom = uu - ud * ud;
  // how far along the line (0 at `a`, 1 at `b`), then how far along the ray
  let s = denom > 1e-9 ? (uw - ud * dw) / denom : 0;
  s = Math.max(0, Math.min(1, s));
  const t = Math.max(0, s * ud - dw);
  if (uu > 1e-9) s = Math.max(0, Math.min(1, (uw + t * ud) / uu));
  const at = { x: a.x + ux * s, y: a.y + uy * s, z: a.z + uz * s };
  const apart = Math.hypot(o.x + d.x * t - at.x, o.y + d.y * t - at.y, o.z + d.z * t - at.z);
  return { apart, t, at };
}

/**
 * How far along the ray it enters a box (solid from the floor to its top), or Infinity.
 * @param {Point} o @param {Point} d @param {Box} box
 */
function entersBox(o, d, box) {
  let near = 0, far = Infinity;
  /** @type {[number, number, number, number][]} */
  const slabs = [[o.x, d.x, box.minX, box.maxX], [o.y, d.y, 0, box.top], [o.z, d.z, box.minZ, box.maxZ]];
  for (const [from, by, min, max] of slabs) {
    if (Math.abs(by) < 1e-9) {
      if (from < min || from > max) return Infinity;
      continue;
    }
    const a = (min - from) / by, b = (max - from) / by;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return Infinity;
  }
  return near;
}

/**
 * What the crosshair is on: the first thing the line of sight meets. A student it passes close
 * to counts as aimed at (the throw is at them, not past their ear).
 * @param {Point} eye
 * @param {Point} dir a unit vector
 * @param {Surroundings} around
 * @returns {{point: Point, id: string | null}} where a throw should go, and the student it is at (if it is at one)
 */
export function aimAt(eye, dir, around) {
  const { room } = around;
  // the walls, the floor and the ceiling: wherever the line of sight leaves the room
  let reach = AIM_REACH;
  /** @type {[number, number, number, number][]} */
  const sides = [[eye.x, dir.x, -room.halfWidth, room.halfWidth], [eye.y, dir.y, 0, room.height], [eye.z, dir.z, room.frontZ, room.backZ]];
  for (const [from, by, min, max] of sides) {
    if (by > 1e-9) reach = Math.min(reach, (max - from) / by);
    else if (by < -1e-9) reach = Math.min(reach, (min - from) / by);
  }
  // (out by an open doorway in the back wall, the line of sight goes on down the corridor)
  const door = around.doorway;
  if (door && dir.z > 1e-9) {
    const x = eye.x + dir.x * reach, y = eye.y + dir.y * reach, z = eye.z + dir.z * reach;
    if (Math.abs(z - room.backZ) < 1e-6 && x > door.minX && x < door.maxX && y < door.top) reach += door.deep / dir.z;
  }
  reach = Math.max(0.3, reach);
  for (const box of around.boxes) reach = Math.min(reach, Math.max(0.3, entersBox(eye, dir, box)));
  // the students: the nearest one squarely in the line of sight, or else (nobody is) the one it
  // passes closest to. So a look at somebody's face, over the head of whoever sits in front of
  // them, is a throw at the one looked at.
  /** @type {{id: string, at: Point, t: number, apart: number} | null} */
  let best = null;
  for (const target of around.targets) {
    const n = nearest(eye, dir, target.from, target.to);
    // (somebody just the other side of the edge of their own desk is still who is meant)
    if (n.apart > Math.max(AIM_WIDTH, target.wide || 0) || n.t - AIM_WIDTH >= reach) continue;
    const square = n.apart <= AIM_SQUARE, bestSquare = !!best && best.apart <= AIM_SQUARE;
    if (!best || (square ? !bestSquare || n.t < best.t : !bestSquare && n.apart < best.apart)) best = { id: target.id, ...n };
  }
  if (best) return { point: best.at, id: best.id };
  return { point: { x: eye.x + dir.x * reach, y: eye.y + dir.y * reach, z: eye.z + dir.z * reach }, id: null };
}

/**
 * Throws something from `from` so that it arrives at `to`: gravity is allowed for, so it gets
 * there, in the time it would take to cover the distance at the speed of a throw.
 * @param {Point} from
 * @param {Point} to
 * @returns {Body}
 */
export function launch(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const time = Math.max(0.08, Math.hypot(dx, dy, dz) / THROW_SPEED);
  return {
    x: from.x, y: from.y, z: from.z,
    vx: dx / time, vy: dy / time + 0.5 * GRAVITY * time, vz: dz / time,
    live: true, spent: false, resting: false, bounces: 0,
  };
}

/**
 * How far a point is from the line from `a` to `b`.
 * @param {Body} p @param {Point} a @param {Point} b
 */
function apartFrom(p, a, b) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const uu = ux * ux + uy * uy + uz * uz;
  const s = uu > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * ux + (p.y - a.y) * uy + (p.z - a.z) * uz) / uu)) : 0;
  return Math.hypot(p.x - a.x - ux * s, p.y - a.y - uy * s, p.z - a.z - uz * s);
}

/**
 * It has touched something: from here on it is not something that can hit anybody.
 * @param {Body} body
 */
function touched(body) {
  body.bounces++;
  body.live = false;
}

/**
 * One short step of its flight. Returns the student it hit in that step, or null.
 * @param {Body} body
 * @param {number} dt
 * @param {Surroundings} around
 * @returns {string | null}
 */
function step(body, dt, around) {
  const { room } = around;
  const wasY = body.y, wasZ = body.z;
  body.vy -= GRAVITY * dt;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;

  // a student in its way, while it is still a thrown thing and not a thing on the floor
  if (body.live) {
    for (const target of around.targets) {
      if (apartFrom(body, target.from, target.to) > (target.wide || BODY_WIDTH)) continue;
      // it comes back off them a little way, and drops
      body.vx *= -0.12;
      body.vz *= -0.12;
      body.vy = Math.max(body.vy * -BOUNCE, 0.8);
      body.spent = true;
      touched(body);
      return target.id;
    }
  }

  // the walls and the ceiling
  const wallX = room.halfWidth - SIZE;
  if (Math.abs(body.x) > wallX) {
    body.x = Math.sign(body.x) * wallX;
    body.vx *= -BOUNCE;
    body.vy *= GRIP;
    body.vz *= GRIP;
    touched(body);
  }
  // (the back wall may have a doorway in it with no door: through that, the wall is the corridor's far one)
  let back = room.backZ;
  const door = around.doorway;
  if (door && wasZ > room.backZ - SIZE) {
    // already out in the corridor: it has walls of its own
    back += door.deep;
    if (body.x < door.minX + SIZE || body.x > door.maxX - SIZE) {
      body.x = Math.max(door.minX + SIZE, Math.min(door.maxX - SIZE, body.x));
      body.vx *= -BOUNCE;
      touched(body);
    }
  } else if (door && body.x > door.minX && body.x < door.maxX && body.y < door.top) back += door.deep;
  if (body.z < room.frontZ + SIZE || body.z > back - SIZE) {
    body.z = Math.max(room.frontZ + SIZE, Math.min(back - SIZE, body.z));
    body.vz *= -BOUNCE;
    body.vx *= GRIP;
    body.vy *= GRIP;
    touched(body);
  }
  if (body.y > room.height - 2 * SIZE) {
    body.y = room.height - 2 * SIZE;
    body.vy = -Math.abs(body.vy) * BOUNCE;
    touched(body);
  }

  // the furniture: on to its top from above, or off its side
  let floor = 0;
  for (const box of around.boxes) {
    if (body.x < box.minX - SIZE || body.x > box.maxX + SIZE || body.z < box.minZ - SIZE || body.z > box.maxZ + SIZE) continue;
    if (body.y >= box.top || wasY >= box.top - 1e-6) {
      floor = Math.max(floor, box.top);
      continue;
    }
    // into its side: out again by the nearest one
    const outs = [
      { by: body.x - (box.minX - SIZE), x: box.minX - SIZE, z: body.z, alongX: true },
      { by: box.maxX + SIZE - body.x, x: box.maxX + SIZE, z: body.z, alongX: true },
      { by: body.z - (box.minZ - SIZE), x: body.x, z: box.minZ - SIZE, alongX: false },
      { by: box.maxZ + SIZE - body.z, x: body.x, z: box.maxZ + SIZE, alongX: false },
    ];
    const out = outs.reduce((best, o) => (o.by < best.by ? o : best));
    body.x = out.x;
    body.z = out.z;
    if (out.alongX) { body.vx *= -BOUNCE; body.vz *= GRIP; } else { body.vz *= -BOUNCE; body.vx *= GRIP; }
    body.vy *= GRIP;
    touched(body);
  }

  // the floor, or the top of whatever it is over
  if (body.y <= floor) {
    body.y = floor;
    if (body.vy < -0.6) {
      body.vy *= -BOUNCE;
      body.vx *= GRIP;
      body.vz *= GRIP;
      touched(body);
    } else {
      // sliding: it slows down, and stops
      if (body.vy < 0) body.vy = 0;
      const speed = Math.hypot(body.vx, body.vz);
      if (!body.bounces) touched(body);
      const left = Math.max(0, speed - SLIDE * dt);
      if (left < REST_SPEED) {
        body.vx = body.vy = body.vz = 0;
        body.resting = true;
      } else {
        body.vx *= left / speed;
        body.vz *= left / speed;
      }
    }
  }
  return null;
}

/**
 * Moves a thrown thing on by `dt` seconds. Returns the student it hit on the way, or null. (One
 * that has come to rest stays where it is, whatever walks into it.)
 * @param {Body} body
 * @param {number} dt
 * @param {Surroundings} around
 * @returns {string | null}
 */
export function fly(body, dt, around) {
  let left = Math.min(dt, LONGEST);
  /** @type {string | null} */
  let hit = null;
  while (left > 1e-9 && !body.resting) {
    const slice = Math.min(STEP, left);
    hit = step(body, slice, around) || hit;
    left -= slice;
  }
  return hit;
}

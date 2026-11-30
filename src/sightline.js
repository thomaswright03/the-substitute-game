// The line of a shot, once it has left the room: where it crosses the window wall, and whether
// it meets somebody standing outside. Just the geometry (gun.js fires along it), so it can be
// tested.

/**
 * Where a line from (ox, oy, oz) going (dx, dy, dz) crosses the upright plane at `x`: how far
 * along the line, and the height and the place along the wall. Null when it is not going that way.
 * @param {number} ox @param {number} oy @param {number} oz
 * @param {number} dx @param {number} dy @param {number} dz
 * @param {number} x
 * @returns {{far: number, y: number, z: number} | null}
 */
export function crossesWall(ox, oy, oz, dx, dy, dz, x) {
  if (dx <= 1e-9) return null;
  const far = (x - ox) / dx;
  return far > 0 ? { far, y: oy + dy * far, z: oz + dz * far } : null;
}

/**
 * Whether a line from (ox, oy, oz) going (dx, dy, dz) (a unit vector) meets somebody standing at
 * (x, z): an upright body `tall` metres high and `wide` metres across, rounded at the top and at
 * the feet. Returns how far along the line it comes nearest the middle of them, or null when it
 * goes by.
 * @param {number} ox @param {number} oy @param {number} oz
 * @param {number} dx @param {number} dy @param {number} dz
 * @param {number} x @param {number} z
 * @param {number} tall
 * @param {number} wide
 * @returns {number | null}
 */
export function meetsUpright(ox, oy, oz, dx, dy, dz, x, z, tall, wide) {
  const r = wide / 2;
  // the middle line of them, from a up to b
  const ay = Math.min(r, tall / 2), h = Math.max(0, tall - 2 * ay);
  // the nearest the line comes to that upright: a point `t` along the line, and `s` up the upright
  const wx = ox - x, wy = oy - ay, wz = oz - z;
  const b = dy * h, c = h * h, d = dx * wx + dy * wy + dz * wz, e = h * wy;
  const denom = c - b * b; // (the line's own length squared is 1)
  let s = denom > 1e-12 ? Math.max(0, Math.min(1, (e - b * d) / denom)) : 0;
  let t = b * s - d;
  if (t < 0) {
    // (behind where it starts: only what is in front counts)
    t = 0;
    s = c > 1e-12 ? Math.max(0, Math.min(1, e / c)) : 0;
  }
  const gx = wx + dx * t, gy = wy + dy * t - h * s, gz = wz + dz * t;
  return gx * gx + gy * gy + gz * gz <= r * r ? t : null;
}

/** @typedef {{what: 'open' | 'glass' | 'wall', window: number}} PartOfWall what there is at a point on the window wall, and which window it is part of (-1 for none) */

/**
 * What there is at a point on a wall with windows in it, `y` metres up and `z` along: 'open' (the
 * gap under a raised sash, or a window with no glass left in it), 'glass', or 'wall'.
 * @param {{y0: number, y1: number, z0: number, z1: number}[]} frames the window openings
 * @param {(index: number) => number} gap how many metres of each window, up from its sill, have nothing in them (Infinity for a window with no glass at all)
 * @param {number} y
 * @param {number} z
 * @returns {PartOfWall}
 */
export function partOfWall(frames, gap, y, z) {
  const index = frames.findIndex((o) => z >= o.z0 && z <= o.z1 && y >= o.y0 && y <= o.y1);
  if (index < 0) return { what: 'wall', window: -1 };
  return { what: y <= frames[index].y0 + gap(index) ? 'open' : 'glass', window: index };
}

/**
 * How a shot from (ox, oy, oz) going (dx, dy, dz) leaves a room by the window wall at `x`, which
 * is `deep` metres through: 'out' (through an opening, clear of both faces of it), 'glass' (it
 * meets a pane, and is spent on it: `window` is whose), or 'wall' (it meets the wall, or is not
 * going that way at all).
 * @param {number} ox @param {number} oy @param {number} oz
 * @param {number} dx @param {number} dy @param {number} dz
 * @param {number} x
 * @param {number} deep
 * @param {(y: number, z: number) => PartOfWall} at what there is at a point on the wall
 * @returns {{kind: 'out'} | {kind: 'glass', window: number} | {kind: 'wall'}}
 */
export function leavesBy(ox, oy, oz, dx, dy, dz, x, deep, at) {
  for (const face of [x, x + deep]) {
    const there = crossesWall(ox, oy, oz, dx, dy, dz, face);
    const part = there ? at(there.y, there.z) : null;
    if (!part || part.what === 'wall') return { kind: 'wall' };
    if (part.what === 'glass') return { kind: 'glass', window: part.window };
  }
  return { kind: 'out' };
}

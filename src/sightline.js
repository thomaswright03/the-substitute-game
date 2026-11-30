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

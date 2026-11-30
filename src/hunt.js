// How Triple T goes about it: where he is, who he is after, and when the bat comes down.
// (triplet.js is what he looks and sounds like; this is only the hunt, so that it can be run
// without a room to draw.) He walks at whoever is nearest, and breaks into a run when they have
// had long enough to think about it. He stays after that one until they are down. The class
// keeps away from him as best it can (roam.js), and one who is cornered makes a dash for it,
// round him and away: then he lunges at where they were, swings as they come level, and gets
// them or doesn't. One who gets past him has earned it: he picks on somebody else.
import { isDashing } from './roam.js';

// metres a second (a student runs at about 2.5; the teacher at a little over 3)
const STALK = 1.2, CHARGE = 2.9;
const STALKS_FOR = 1.6; // seconds of walking before each charge
const STANDS = 1.8; // seconds he stands over each one he has laid out, choosing the next
const REACH = 0.85; // metres: as near as he has to get to one who is not going anywhere
const SWIPE = 1.3; // ...and as far off as the bat finds one who is running past him
const LUNGE = 0.4; // seconds he keeps going for where somebody was, once they have broken past
const RECOVERS = 0.9; // seconds a swing that met nothing costs him
const LUCK = 0.5; // the chance that it does meet nothing: halved for each time they have got away with it
const LIVES = 3; // ...and nobody gets away with it more often than this
const AHEAD = 0.8; // seconds: how far along his way the class can see him coming

/** @typedef {{x: number, z: number}} Point */
/** @typedef {{id: string, x: number, z: number}} Prey somebody still on their feet, and where */

/**
 * @typedef {object} Hunt
 * @property {number} x
 * @property {number} z
 * @property {number} yaw the way he faces
 * @property {number} rest seconds he stands where he is: in the doorway, over somebody, or getting his balance back
 * @property {string | null} target who he is after
 * @property {number} after seconds he has been after them
 * @property {string | null} slipped who has just got past him: he looks for somebody else first
 * @property {(Point & {left: number}) | null} lunge where the one he is after stood when they broke past him, and for how much longer he keeps going for it
 * @property {Map<string, {d: number, closing: boolean}>} near how near each one running past him was a frame ago, and whether they have come nearer since they set off
 * @property {Map<string, number>} dodges how many times each of them has got away with it
 * @property {import('./roam.js').Threat} threat what the class can see of him: where he is, where he is going, and who for
 */

/**
 * He is in the doorway: a moment there, to be looked at, before he starts.
 * @param {number} x
 * @param {number} z
 * @returns {Hunt}
 */
export function newHunt(x, z) {
  return { x, z, yaw: Math.PI, rest: STANDS, target: null, after: 0, slipped: null, lunge: null, near: new Map(), dodges: new Map(), threat: { x, z, next: { x, z }, after: null, chased: 0 } };
}

/** He gives the class up (something else has his attention now): nobody is being gone after, and he stays where he is. @param {Hunt} h */
export function callOff(h) {
  h.target = null;
  h.after = 0;
  h.lunge = null;
  h.near.clear();
  seen(h, null, 0);
}

/** Whether he has stopped walking and started running. @param {Hunt} h */
export function charging(h) {
  return h.rest <= 0 && h.after > STALKS_FOR;
}

/** What the class sees. @param {Hunt} h @param {Point | null} aim where he is going @param {number} speed */
function seen(h, aim, speed) {
  const dx = aim ? aim.x - h.x : 0, dz = aim ? aim.z - h.z : 0, far = Math.hypot(dx, dz);
  const reach = far > 0.01 ? Math.min(far, speed * AHEAD) / far : 0;
  h.threat.x = h.x;
  h.threat.z = h.z;
  h.threat.next = { x: h.x + dx * reach, z: h.z + dz * reach };
  h.threat.after = h.target;
  h.threat.chased = h.after;
}

/**
 * One frame of it.
 * @param {Hunt} h
 * @param {Prey[]} standing everybody who is still on their feet
 * @param {number} dt seconds
 * @param {() => number} [rnd]
 * @returns {{down: string | null, missed: string | null, nobody: boolean}} who the bat found this frame, who it was swung at and didn't find, and whether there is nobody left to find
 */
export function stepHunt(h, standing, dt, rnd = Math.random) {
  /** @type {{down: string | null, missed: string | null, nobody: boolean}} */
  const out = { down: null, missed: null, nobody: false };
  h.rest = Math.max(0, h.rest - dt);
  if (h.rest > 0) {
    h.near.clear();
    seen(h, null, 0);
    return out;
  }
  // he keeps after one until they are down (or past him), then looks for whoever is nearest
  let quarry = standing.find((s) => s.id === h.target) || null;
  if (!quarry) {
    // (not the one who has just got past him, if there is anybody else)
    const others = standing.filter((s) => s.id !== h.slipped);
    for (const s of others.length ? others : standing) {
      if (!quarry || Math.hypot(s.x - h.x, s.z - h.z) < Math.hypot(quarry.x - h.x, quarry.z - h.z)) quarry = s;
    }
    h.target = quarry ? quarry.id : null;
    h.after = 0;
    h.slipped = null;
    h.lunge = null;
  }
  if (!quarry) {
    out.nobody = true;
    seen(h, null, 0);
    return out;
  }
  h.after += dt;
  const speed = h.after > STALKS_FOR ? CHARGE : STALK;
  // one who breaks past him has wrong-footed him: for a moment he is still going for where they were
  if (isDashing(quarry.id) && !h.near.has(quarry.id)) h.lunge = { x: quarry.x, z: quarry.z, left: LUNGE };
  if (h.lunge && (h.lunge.left -= dt) <= 0) h.lunge = null;
  const aim = h.lunge || quarry;
  const dx = aim.x - h.x, dz = aim.z - h.z, far = Math.hypot(dx, dz);
  if (far > 0.01) {
    const step = Math.min(far, speed * dt);
    h.x += (dx / far) * step;
    h.z += (dz / far) * step;
    h.yaw = Math.atan2(dx, dz);
  }
  for (const s of standing) {
    const d = Math.hypot(s.x - h.x, s.z - h.z);
    if (!isDashing(s.id)) {
      // the one he is after, and close enough: that is all it takes
      h.near.delete(s.id);
      if (s.id === h.target && d < REACH) out.down = s.id;
    } else {
      // one running past him (his own, or anybody's): the bat goes at them as they come level,
      // which is as near as they are going to get. And it finds them, or it doesn't.
      const was = h.near.get(s.id);
      const closing = !!was && (was.closing || d < was.d);
      h.near.set(s.id, { d, closing });
      if (d >= REACH && !(d < SWIPE && closing && was && d > was.d)) continue;
      const got = h.dodges.get(s.id) || 0;
      if (got < LIVES && rnd() < LUCK / 2 ** got) {
        out.missed = s.id;
        h.dodges.set(s.id, got + 1);
      } else out.down = s.id;
    }
    if (out.down || out.missed) break;
  }
  if (out.down) {
    h.rest = STANDS;
    if (out.down === h.target) h.target = null;
  } else if (out.missed) {
    h.rest = RECOVERS;
    if (out.missed === h.target) {
      h.target = null;
      h.slipped = out.missed;
    }
  }
  seen(h, aim, speed);
  return out;
}

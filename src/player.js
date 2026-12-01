// The teacher: position, view direction and walking, with collisions against the desks and walls.
import * as THREE from 'three';
import { ROOM, TEACHER, TEACHER_CHAIR } from './data.js';
import { S } from './session.js';
import { BINDINGS } from './keys.js';
import { keyTurnFactor } from './looking.js';
import { world } from './world.js';
import { onTheirFeet, shove } from './roam.js';

export const EYE_HEIGHT = 1.62;
const SEATED_EYE = 1.2; // sitting in the chair behind the teacher's desk
const SIT_RATE = 9; // how briskly the view sinks into the chair and rises out of it
const PLAYER_RADIUS = 0.35;
const MOVE_SPEED = TEACHER.speed;
const TURN_SPEED = 2.4; // radians per second for keyboard turning, at the usual speed (Settings has a slider: looking.js)
const PITCH_SPEED = 1.2; // radians per second for looking up and down from the keyboard
const EDGE_ASSIST_START = 0.82;
const EDGE_ASSIST_RATE_YAW = 1.1;
const EDGE_ASSIST_RATE_PITCH = 0.85;
const MOVE_STEP = 1 / 30; // movement is integrated in steps no longer than this
const BUMP = PLAYER_RADIUS + 0.27; // metres: how close the teacher can get to a student who is on their feet
const GIVE = 0.15; // how much of a bump the student takes (the rest stops the teacher)

// (`seated`: in the chair behind their desk, see deskside.js; `eye` is how high their eyes are now)
const START = { x: 0, z: TEACHER.startZ, yaw: 0, pitch: -0.05, seated: false, eye: EYE_HEIGHT };
export const player = { ...START };

// Held keys by physical position (KeyboardEvent.code; keys.js says which key walks and which turns), the on-screen stick, and the mouse's hover-look state (set by input.js).
/** @type {Record<string, boolean>} */
export const keys = {};
/** @type {{active: boolean, id: number | null, x: number, y: number}} */
export const joy = { active: false, id: null, x: 0, y: 0 };
export const look = { pointerLocked: false, hoverInside: false, edgeX: 0, edgeY: 0 };

export const camForward = new THREE.Vector3();

export function resetPlayer() {
  Object.assign(player, START);
}

export function releaseKeys() {
  for (const k in keys) keys[k] = false;
}

function clampPitch() {
  player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch));
}

/**
 * @param {number} dx pixels the pointer moved
 * @param {number} dy
 * @param {number} sens radians per pixel
 */
export function applyLookDelta(dx, dy, sens) {
  player.yaw -= dx * sens;
  player.pitch -= dy * sens;
  clampPitch();
}

/** @param {number} dt */
function movePlayer(dt) {
  // edge assist: only while the cursor is actually inside the canvas
  if (!look.pointerLocked && look.hoverInside && !S.seatChartOpen) {
    const ax = Math.abs(look.edgeX), ay = Math.abs(look.edgeY);
    if (ax > EDGE_ASSIST_START) player.yaw -= Math.sign(look.edgeX) * ((ax - EDGE_ASSIST_START) / (1 - EDGE_ASSIST_START)) * EDGE_ASSIST_RATE_YAW * dt;
    if (ay > EDGE_ASSIST_START) player.pitch -= Math.sign(look.edgeY) * ((ay - EDGE_ASSIST_START) / (1 - EDGE_ASSIST_START)) * EDGE_ASSIST_RATE_PITCH * dt;
  }
  const turning = keyTurnFactor();
  if (keys[BINDINGS.turnLeft]) player.yaw += TURN_SPEED * turning * dt;
  if (keys[BINDINGS.turnRight]) player.yaw -= TURN_SPEED * turning * dt;
  // Shift turns the up and down arrows from walking into looking up and down
  const lookMode = keys.ShiftLeft || keys.ShiftRight;
  if (keys.PageUp || (lookMode && keys.ArrowUp)) player.pitch += PITCH_SPEED * turning * dt;
  if (keys.PageDown || (lookMode && keys.ArrowDown)) player.pitch -= PITCH_SPEED * turning * dt;
  clampPitch();

  player.eye += ((player.seated ? SEATED_EYE : EYE_HEIGHT) - player.eye) * Math.min(1, SIT_RATE * dt);
  if (player.seated) {
    // sitting down: they can look about, and that is all
    player.x = TEACHER_CHAIR.x;
    player.z = TEACHER_CHAIR.z;
    return;
  }
  // (rooted to the spot: too near the principal's pit while it is open)
  if (S.pitHeld) return;

  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  let mx = 0, mz = 0;
  if (keys[BINDINGS.forward] || (keys.ArrowUp && !lookMode)) { mx += fx; mz += fz; }
  if (keys[BINDINGS.back] || (keys.ArrowDown && !lookMode)) { mx -= fx; mz -= fz; }
  if (keys[BINDINGS.left]) { mx -= rx; mz -= rz; }
  if (keys[BINDINGS.right]) { mx += rx; mz += rz; }
  mx += fx * -joy.y + rx * joy.x;
  mz += fz * -joy.y + rz * joy.x;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  player.x += mx * MOVE_SPEED * dt;
  player.z += mz * MOVE_SPEED * dt;

  // furniture (the students' desks, the teacher's, the shelves): push out along the shallowest side
  for (const b of world.boxColliders) {
    const cx = Math.max(b.minX, Math.min(b.maxX, player.x)), cz = Math.max(b.minZ, Math.min(b.maxZ, player.z));
    const dx = player.x - cx, dz = player.z - cz;
    const dist = Math.hypot(dx, dz);
    if (dist >= PLAYER_RADIUS) continue;
    if (dist > 0.0001) {
      player.x += (dx / dist) * (PLAYER_RADIUS - dist);
      player.z += (dz / dist) * (PLAYER_RADIUS - dist);
    } else {
      // the centre is inside the box: leave by the nearest edge
      const exits = [[b.minX - PLAYER_RADIUS - player.x, 0], [b.maxX + PLAYER_RADIUS - player.x, 0], [0, b.minZ - PLAYER_RADIUS - player.z], [0, b.maxZ + PLAYER_RADIUS - player.z]];
      exits.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
      player.x += exits[0][0];
      player.z += exits[0][1];
    }
  }
  // students on their feet are in the way too: walk into one and they give a little ground
  for (const s of onTheirFeet()) {
    const dx = player.x - s.x, dz = player.z - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= BUMP || dist < 0.0001) continue;
    const overlap = BUMP - dist;
    player.x += (dx / dist) * overlap * (1 - GIVE);
    player.z += (dz / dist) * overlap * (1 - GIVE);
    shove(s.id, -(dx / dist) * overlap * GIVE, -(dz / dist) * overlap * GIVE);
  }
  // (the side walls can be walked right up to: the aisle beside the outer desks is along them)
  const margin = PLAYER_RADIUS + 0.3, side = PLAYER_RADIUS + 0.1;
  player.x = Math.max(-ROOM.halfWidth + side, Math.min(ROOM.halfWidth - side, player.x));
  player.z = Math.max(ROOM.frontZ + margin, Math.min(ROOM.backZ - margin, player.z));
}

// Advances walking and turning by `dt` seconds, in short steps so it is stable at any frame rate.
// The frame loop passes the same elapsed time it gives the rules, so on a slow machine the
// teacher covers as much ground per second of the period as on a fast one.
/** @param {number} dt */
export function stepPlayer(dt) {
  let left = dt;
  while (left > 1e-6) {
    const step = Math.min(MOVE_STEP, left);
    movePlayer(step);
    left -= step;
  }
}

/** Whether the player is pushing a key or the stick to walk. */
export function wantsToWalk() {
  return !!(keys[BINDINGS.forward] || keys[BINDINGS.back] || keys[BINDINGS.left] || keys[BINDINGS.right]
    || ((keys.ArrowUp || keys.ArrowDown) && !keys.ShiftLeft && !keys.ShiftRight) || Math.hypot(joy.x, joy.y) > 0.35);
}

/** @param {THREE.Camera} camera */
export function syncCamera(camera) {
  camera.position.set(player.x, player.eye, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  camera.updateMatrixWorld(true);
  camera.getWorldDirection(camForward);
}

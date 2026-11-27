// The teacher's own hands, in view the whole time. The left one holds the attendance sheet on a
// clipboard (raised to read while a name is being called); the right one does the work: it
// slaps, throws what it is holding, pats a student calm and calls down the lightning.
//
// The hands hang off the camera, modelled life-size and then shrunk and held close to the eye,
// which looks the same but keeps them from ever poking into a desk or a wall.
import * as THREE from 'three';
import './three-setup.js';
import { STUDENTS } from './data.js';
import { S, name } from './session.js';
import { teacherTaken } from './aliens.js';
import { camera } from './world.js';
import { keys } from './player.js';
import { canvasTexture, redrawTexture } from './textures.js';
import { buildItem } from './items.js';
import { calling } from './call.js';
import { currentLanguage, onLanguageChange, t } from './strings.js';

const SHRINK = 0.3; // the hands are drawn this much smaller...
const DISTANCE = 0.21; // ...this far in front of the eye, in metres

const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b58c, roughness: 0.55 });
const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.85 });
const cuffMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.7 });
const boardMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.6 });
const clipMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 0.8 });

/**
 * Where a hand is and how it is turned: across and up the view as shares of its half-width and
 * half-height (0 is the middle, 1 the edge), nearer or further in metres, and its rotation.
 * @typedef {{x: number, y: number, z: number, rx: number, ry: number, rz: number}} Pose
 */
/** @typedef {{at: number, pose: Pose}[]} Motion a pose to be in at each moment, in seconds */

/**
 * One hand.
 * @typedef {object} Hand
 * @property {THREE.Group} group
 * @property {Pose} rest
 * @property {Pose} now
 * @property {Motion | null} motion
 * @property {number} t seconds into the motion
 */

/** @param {Partial<Pose>} p @returns {Pose} */
const pose = (p) => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, ...p });

const RIGHT_REST = pose({ x: 0.62, y: -0.82, rx: -0.55, ry: -0.5, rz: 0.3 });
const LEFT_REST = pose({ x: -0.62, y: -0.82, rx: -0.55, ry: 0.5, rz: -0.3 });
// holding the clipboard low, then lifting it to read from
const SHEET_LOW = pose({ x: -0.56, y: -0.74, rx: -0.75, ry: 0.45, rz: -0.12 });
const SHEET_UP = pose({ x: -0.42, y: -0.5, z: 0.045, rx: -0.12, ry: 0.3, rz: -0.03 });

/** The right hand's moves. @type {Record<string, Motion>} */
const MOTIONS = {
  // cocked back, swung right across the view, and back to rest
  slap: [
    { at: 0.1, pose: pose({ x: 0.95, y: -0.2, z: 0.02, rx: -0.2, ry: -1.0, rz: -0.5 }) },
    { at: 0.2, pose: pose({ x: -0.25, y: -0.12, z: -0.05, rx: -0.15, ry: 0.9, rz: 0.9 }) },
    { at: 0.3, pose: pose({ x: -0.5, y: -0.35, rx: -0.3, ry: 1.0, rz: 1.1 }) },
    { at: 0.55, pose: RIGHT_REST },
  ],
  // drawn back over the shoulder, then flung forward
  throw: [
    { at: 0.12, pose: pose({ x: 0.85, y: 0.15, z: 0.06, rx: 0.5, ry: -0.4, rz: -0.2 }) },
    { at: 0.22, pose: pose({ x: 0.25, y: -0.15, z: -0.1, rx: -1.0, ry: -0.2, rz: 0.2 }) },
    { at: 0.5, pose: RIGHT_REST },
  ],
  // "settle down": palm out, patting the air twice
  help: [
    { at: 0.12, pose: pose({ x: 0.3, y: -0.3, z: -0.05, rx: -1.1, ry: -0.2, rz: 0.15 }) },
    { at: 0.24, pose: pose({ x: 0.3, y: -0.42, z: -0.05, rx: -1.25, ry: -0.2, rz: 0.15 }) },
    { at: 0.36, pose: pose({ x: 0.3, y: -0.3, z: -0.05, rx: -1.1, ry: -0.2, rz: 0.15 }) },
    { at: 0.48, pose: pose({ x: 0.3, y: -0.42, z: -0.05, rx: -1.25, ry: -0.2, rz: 0.15 }) },
    { at: 0.8, pose: RIGHT_REST },
  ],
  // a hand raised to the heavens, held while the storm gathers, then brought down with the bolt
  zap: [
    { at: 0.25, pose: pose({ x: 0.5, y: 0.3, z: -0.02, rx: 0.1, ry: -0.5, rz: 0.5 }) },
    { at: 1.55, pose: pose({ x: 0.46, y: 0.4, z: -0.02, rx: 0.15, ry: -0.5, rz: 0.45 }) },
    { at: 1.68, pose: pose({ x: 0.2, y: -0.35, z: -0.08, rx: -1.2, ry: -0.3, rz: 0.2 }) },
    { at: 2.2, pose: RIGHT_REST },
  ],
  // the pistol going off (gun.js): kicked up and back, and brought down again
  fire: [
    { at: 0.05, pose: pose({ x: 0.46, y: -0.34, z: 0.045, rx: 0.55, ry: 0.42, rz: 0.1 }) },
    { at: 0.32, pose: pose({ x: 0.44, y: -0.5, z: -0.01, rx: 0.06, ry: 0.42, rz: 0.08 }) },
  ],
};
// holding something out in front, pointed where the teacher is looking (and turned a little, so its side shows)
const AIMING = pose({ x: 0.44, y: -0.5, z: -0.01, rx: 0.06, ry: 0.42, rz: 0.08 });

/** @type {Hand | null} */
let right = null;
/** @type {Hand | null} */
let left = null;
/** @type {THREE.Group | null} */
let rig = null;
/** @type {THREE.Object3D | null} what the right hand is holding, ready to throw */
let held = null;
let heldItem = '';
/** @type {THREE.Texture | null} */
let sheetTex = null;
let sheetShown = '';
let walk = 0;

/**
 * An arm from the elbow up: sleeve, cuff, palm, fingers and thumb. `side` is 1 for the right
 * hand and -1 for the left (the thumb is on the inside).
 * @param {number} side
 */
function buildArm(side) {
  const g = new THREE.Group();
  /** @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {number} x @param {number} y @param {number} z */
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    m.frustumCulled = false;
    g.add(m);
    return m;
  };
  // the wrist is at the origin; the forearm runs down out of view
  add(new THREE.CapsuleGeometry(0.052, 0.62, 5, 14), sleeveMat, 0, -0.39, 0);
  add(new THREE.CylinderGeometry(0.056, 0.056, 0.05, 14), cuffMat, 0, -0.04, 0);
  add(new THREE.SphereGeometry(0.05, 14, 12).scale(0.95, 1.15, 0.5), skinMat, 0, 0.055, 0);
  for (let i = 0; i < 4; i++) {
    const finger = add(new THREE.CapsuleGeometry(0.0125, 0.055 - Math.abs(i - 1.3) * 0.008, 4, 8), skinMat, (i - 1.5) * 0.027, 0.135 - Math.abs(i - 1.3) * 0.006, 0);
    finger.rotation.z = -(i - 1.5) * 0.07;
  }
  const thumb = add(new THREE.CapsuleGeometry(0.014, 0.045, 4, 8), skinMat, -side * 0.062, 0.06, 0.01);
  thumb.rotation.z = side * 0.75;
  return g;
}

/** The attendance sheet, as it stands: who is ticked off, and whose name is next. */
function sheetKey() {
  const a = S.game.attendance;
  return currentLanguage() + '|' + STUDENTS.map((s) => (a.remaining.includes(s.id) ? '-' : 'x')).join('');
}

/** @type {import('./textures.js').Draw} */
function drawSheet(ctx, w, h) {
  const a = S.game.attendance;
  ctx.fillStyle = '#fbf8ee';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#c8341f';
  ctx.fillRect(56, 0, 3, h);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1d2a3a';
  ctx.font = '700 40px Fredoka, sans-serif';
  ctx.fillText(t('attendance.kicker'), 76, 52);
  ctx.strokeStyle = '#9fb4c8';
  ctx.lineWidth = 2;
  const top = 108, row = (h - top - 16) / STUDENTS.length;
  STUDENTS.forEach((s, i) => {
    const y = top + i * row + row / 2;
    const done = !a.remaining.includes(s.id);
    ctx.beginPath();
    ctx.moveTo(20, y + row / 2 - 4);
    ctx.lineTo(w - 20, y + row / 2 - 4);
    ctx.stroke();
    // the box, and its tick
    ctx.strokeStyle = '#1d2a3a';
    ctx.lineWidth = 4;
    ctx.strokeRect(76, y - 17, 34, 34);
    if (done) {
      ctx.strokeStyle = '#2f8f44';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(80, y - 2);
      ctx.lineTo(92, y + 12);
      ctx.lineTo(118, y - 22);
      ctx.stroke();
    }
    ctx.strokeStyle = '#9fb4c8';
    ctx.lineWidth = 2;
    ctx.fillStyle = done ? '#8d98a5' : '#1d2a3a';
    ctx.font = '600 44px Fredoka, sans-serif';
    ctx.fillText(name(s.id), 132, y + 2);
  });
}

function buildClipboard() {
  const g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.34, 0.012), boardMat);
  sheetTex = canvasTexture(drawSheet, 512, 704);
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.225, 0.31), new THREE.MeshStandardMaterial({ map: sheetTex, roughness: 0.9 }));
  paper.position.set(0, -0.008, 0.0075);
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.02), clipMat);
  clip.position.set(0, 0.16, 0.012);
  for (const m of [board, paper, clip]) { m.receiveShadow = true; m.frustumCulled = false; g.add(m); }
  // held from below, facing the reader
  g.position.set(0.06, 0.2, 0.05);
  g.rotation.set(0.2, -0.25, 0.1);
  return g;
}

export function buildHands() {
  rig = new THREE.Group();
  rig.name = 'hands';
  rig.userData.noAO = true;
  rig.scale.setScalar(SHRINK);
  rig.position.z = -DISTANCE;
  rig.visible = false;
  const r = buildArm(1), l = buildArm(-1);
  l.add(buildClipboard());
  rig.add(r, l);
  right = { group: r, rest: RIGHT_REST, now: { ...RIGHT_REST }, motion: null, t: 0 };
  left = { group: l, rest: LEFT_REST, now: { ...LEFT_REST }, motion: null, t: 0 };
  rig.traverse((o) => { o.raycast = () => {}; });
  camera.add(rig);
  onLanguageChange(() => { sheetShown = ''; });
}

/** @type {THREE.Object3D | null} something the right hand holds for good (the pistol: gun.js), in place of what it would throw next */
let kept = null;

/**
 * Puts something in the right hand to keep (held out in front, pointing where the teacher
 * looks), or, with null, takes it out again. Built life-size with its grip at the origin,
 * pointing down its own -z.
 * @param {THREE.Object3D | null} thing
 */
export function holdInRightHand(thing) {
  if (!right) return;
  if (kept) right.group.remove(kept);
  kept = thing;
  right.rest = thing ? AIMING : RIGHT_REST;
  // a fist round the grip: the fingers and thumb are not drawn while it is held
  right.group.children.forEach((part, i) => { if (i >= 3 && part !== thing) part.visible = !thing; });
  if (thing) {
    // (its grip down across the palm, the rest of it standing clear above the fist)
    thing.position.set(0, 0.1, -0.012);
    thing.traverse((o) => { o.frustumCulled = false; o.castShadow = false; o.raycast = () => {}; });
    right.group.add(thing);
  }
}

/**
 * Starts one of the right hand's moves.
 * @param {'slap' | 'throw' | 'help' | 'zap' | 'fire'} move
 */
export function handAction(move) {
  if (!right) return;
  right.motion = MOTIONS[move];
  right.t = 0;
}

/**
 * Where a hand should be, `t` seconds into a motion that began at `from`.
 * @param {Motion} motion
 * @param {number} t
 * @param {Pose} from
 * @returns {Pose | null} null once the motion is over
 */
function along(motion, t, from) {
  let before = { at: 0, pose: from };
  for (const frame of motion) {
    if (t < frame.at) {
      const k = (t - before.at) / (frame.at - before.at);
      const ease = k * k * (3 - 2 * k);
      /** @type {Pose} */
      const out = { ...before.pose };
      for (const key of /** @type {(keyof Pose)[]} */ (Object.keys(out))) out[key] = before.pose[key] + (frame.pose[key] - before.pose[key]) * ease;
      return out;
    }
    before = frame;
  }
  return null;
}

/**
 * Moves a hand toward `target` (at once while a motion is playing it, gently otherwise).
 * @param {Hand} hand
 * @param {Pose} target
 * @param {number} ease 0..1
 * @param {number} halfW
 * @param {number} halfH
 */
function place(hand, target, ease, halfW, halfH) {
  const p = hand.now;
  for (const key of /** @type {(keyof Pose)[]} */ (Object.keys(p))) p[key] += (target[key] - p[key]) * ease;
  hand.group.position.set(p.x * halfW / SHRINK, (p.y * halfH + Math.sin(walk) * 0.004) / SHRINK, p.z / SHRINK);
  hand.group.rotation.set(p.rx, p.ry, p.rz);
}

/** @param {number} dt seconds since the last frame */
export function updateHands(dt) {
  if (!rig || !right || !left) return;
  rig.visible = S.running && !teacherTaken();
  if (!S.running) return;
  const game = S.game;
  // the half-size of the view where the hands are, in metres (not too wide apart on a wide screen)
  const halfH = Math.tan((camera.fov * Math.PI / 180) / 2) * DISTANCE;
  const halfW = halfH * Math.min(camera.aspect, 1.9);
  const walking = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.ArrowUp || keys.ArrowDown;
  if (walking) walk += dt * 9;

  // the right hand: its move, if one is playing, or rest
  let target = right.rest, ease = Math.min(1, dt * 10);
  if (right.motion) {
    right.t += dt;
    const p = along(right.motion, right.t, right.rest);
    if (p) { target = p; ease = 1; } else right.motion = null;
  }
  place(right, target, ease, halfW, halfH);

  // what it holds: the next thing to throw
  const item = game.stash[0] || '';
  if (item !== heldItem) {
    if (held) right.group.remove(held);
    held = null;
    heldItem = item;
    if (item) {
      held = buildItem(/** @type {import('./data.js').ItemId} */ (item));
      held.scale.setScalar(1.2);
      held.position.set(0, 0.07, 0.045);
      held.traverse((o) => { o.frustumCulled = false; o.castShadow = false; o.raycast = () => {}; });
      right.group.add(held);
    }
  }
  // (a hand with a pistol in it has no room for an apple: what would be thrown next stays out of sight)
  if (held) held.visible = !kept;

  // the left hand: the sheet while attendance lasts, lifted to read while a name is called
  const sheet = game.phase === 'attendance' && S.sheetInHand;
  place(left, sheet ? (calling.held ? SHEET_UP : SHEET_LOW) : left.rest, Math.min(1, dt * 9), halfW, halfH);
  const board = left.group.children[left.group.children.length - 1];
  board.visible = sheet;
  if (sheet && sheetTex && sheetShown !== sheetKey()) {
    sheetShown = sheetKey();
    redrawTexture(sheetTex);
  }
}

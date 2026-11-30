// Short visual effects: the hit flash, the thrown item and what lands on the floor. (The
// lightning has a module of its own, lightning.js.)
import * as THREE from 'three';
import { el, restartAnimation, setText } from './dom.js';
import { S } from './session.js';
import { flashPose, scene, world } from './world.js';
import { EYE_HEIGHT, player } from './player.js';
import { freeArea } from './rollcall.js';
import { partsOf } from './characters.js';
import { buildItem } from './items.js';
import { characterData } from './characters.js';
import * as R from './rules.js';
import { pushLog } from './log.js';
import { t } from './strings.js';

export function hitFlash() {
  restartAnimation(el.hitVignette, 'show');
  restartAnimation(el.stage, 'hit');
}

const flightTarget = new THREE.Vector3();
// a thrown item is drawn bigger than life, so it can be told apart in the second it is in the air
const FLIGHT_SCALE = 1.7;
// and an item on the floor is bigger still: it is the clue
const FLOOR_SCALE = 2;
const patchGeo = new THREE.CircleGeometry(0.075, 20);
const patchMat = new THREE.MeshBasicMaterial({ color: 0x1b1a17, transparent: true, opacity: 0.28, depthWrite: false });

/** @param {THREE.Object3D} model */
function disposeModel(model) {
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.geometry === patchGeo) return;
    o.geometry.dispose();
    o.material.dispose();
  });
}

/** @type {THREE.Object3D | null} what a thrower has in their hand while they wind up */
let inHand = null;

function emptyHand() {
  if (!inHand) return;
  inHand.removeFromParent();
  disposeModel(inHand);
  inHand = null;
}

/**
 * A student picks something up off their desk to throw: it is in their raised hand, for all to
 * see, until it leaves it.
 * @param {string} id the thrower
 * @param {import('./data.js').ItemId} item
 */
export function holdToThrow(id, item) {
  emptyHand();
  const { hand } = partsOf(world.students[id]);
  if (!hand) return;
  inHand = buildItem(item);
  inHand.scale.setScalar(FLIGHT_SCALE * 0.75);
  // (in the palm: just beyond the wrist)
  inHand.position.set(0, -0.07, 0.02);
  hand.add(inHand);
}

/**
 * @param {string} id the thrower
 * @param {import('./data.js').ItemId} item what they threw
 */
export function launchProjectile(id, item) {
  clearProjectile();
  const g = world.students[id];
  const { hand, head } = partsOf(g);
  const from = new THREE.Vector3();
  (hand || head || g).getWorldPosition(from);
  const mesh = buildItem(item);
  mesh.scale.setScalar(FLIGHT_SCALE);
  mesh.position.copy(from);
  scene.add(mesh);
  S.projectile = { mesh, from };
  showThreatCue();
}

export function clearProjectile() {
  emptyHand();
  el.threatCue.hidden = true;
  el.seatThreat.hidden = true;
  if (!S.projectile) return;
  scene.remove(S.projectile.mesh);
  disposeModel(S.projectile.mesh);
  S.projectile = null;
}

/** @type {THREE.Object3D[]} what has landed on the floor this period */
const onFloor = [];

/**
 * Drops an item that hit the teacher at their feet, a little behind where they stand.
 * @param {import('./data.js').ItemId} item
 */
export function dropOnFloor(item) {
  const mesh = buildItem(item);
  const behind = 1.0 + Math.random() * 0.35;
  const aside = (Math.random() - 0.5) * 0.7;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  // the teacher looks along (-sin, -cos); behind is the opposite way, aside is across it
  mesh.position.set(player.x + sin * behind + cos * aside, 0, player.z + cos * behind - sin * aside);
  mesh.rotation.y = Math.random() * Math.PI * 2;
  mesh.userData.item = item;
  mesh.scale.setScalar(FLOOR_SCALE);
  mesh.position.y = 0.002;
  // a dark patch under it, so it stands out on the pale floor
  const patch = new THREE.Mesh(patchGeo, patchMat);
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = 0.003;
  mesh.add(patch);
  scene.add(mesh);
  onFloor.push(mesh);
}

export function clearFloor() {
  for (const mesh of onFloor.splice(0)) {
    scene.remove(mesh);
    disposeModel(mesh);
  }
}

// The warning goes at the top of the free play area, under the attendance panel or the banner,
// so it never covers what the player is reading. While the seating chart is open (which can
// fill a small screen) it is shown inside the chart instead.
/** @type {number | null} */
let cueTop = null;
function showThreatCue() {
  if (el.threatCue.hidden !== S.seatChartOpen) el.threatCue.hidden = S.seatChartOpen;
  if (el.seatThreat.hidden === S.seatChartOpen) el.seatThreat.hidden = !S.seatChartOpen;
  if (S.seatChartOpen) return;
  // (from behind: turn round. To your face: keep your eyes on them)
  setText(el.threatCue, t(S.game.throw && S.game.throw.brazen ? 'prompt.throwCueSeen' : 'prompt.throwCue'));
  const top = Math.round(freeArea().top);
  if (top === cueTop) return;
  cueTop = top;
  el.threatCue.style.top = top + 'px';
}

export function updateProjectile() {
  const game = S.game;
  if (!S.projectile || !game.throw || game.throw.phase !== 'flight') return;
  showThreatCue();
  const k = Math.min(1, game.throw.t / game.tuning.throwFlight);
  flightTarget.set(player.x, player.eye - 0.08, player.z);
  S.projectile.mesh.position.lerpVectors(S.projectile.from, flightTarget, k);
  // a lob: up over the desks and down at the teacher's head, tumbling as it comes
  S.projectile.mesh.position.y += Math.sin(k * Math.PI) * 0.6;
  S.projectile.mesh.rotation.x = k * 14;
  S.projectile.mesh.rotation.z = k * 5;
}

/* ---------------- hands-on: slaps, throws and the things on the floor ---------------- */

const SMACK_SECONDS = 1.1;
const FLIGHT_SECONDS = 0.22;
const PICKUP_RADIUS = 0.55;
const starGeo = new THREE.OctahedronGeometry(0.035, 0);
const starMat = new THREE.MeshBasicMaterial({ color: 0xffe14a });

/**
 * @typedef {object} Flight
 * @property {THREE.Object3D} mesh
 * @property {THREE.Vector3} from
 * @property {string} id who it is thrown at
 * @property {number} t
 */
/** @type {Flight[]} */
const flights = [];
/**
 * @typedef {object} Stars
 * @property {THREE.Group} group
 * @property {string} id
 * @property {number} t
 */
/** @type {Stars[]} */
const starRings = [];

/** @param {string} id */
function dizzyStars(id) {
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const star = new THREE.Mesh(starGeo, starMat);
    const a = (i / 5) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2);
    group.add(star);
  }
  scene.add(group);
  starRings.push({ group, id, t: 0 });
}

/**
 * The student's reaction to being hit by the teacher: the head snaps, the eyes pop, stars circle.
 * @param {string} id
 */
function smacked(id) {
  flashPose(id, 'smacked', SMACK_SECONDS);
  dizzyStars(id);
}

/**
 * The teacher's slap lands (the hand is hands.js's): the student sees stars.
 * @param {string} id
 */
export function slapVisual(id) {
  // the hand reaches them a moment into its swing
  setTimeout(() => smacked(id), 170);
}

/**
 * Throws an item from the teacher at a student; it lands in a fraction of a second.
 * @param {string} id
 * @param {import('./data.js').ItemId} item
 */
export function throwAtStudent(id, item) {
  const mesh = buildItem(item);
  mesh.scale.setScalar(FLIGHT_SCALE);
  const from = new THREE.Vector3(player.x, EYE_HEIGHT - 0.25, player.z);
  mesh.position.copy(from);
  scene.add(mesh);
  flights.push({ mesh, from, id, t: 0 });
}

const headTarget = new THREE.Vector3();
/** @param {number} dt */
export function updateHandsOn(dt) {
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i];
    f.t += dt;
    const head = characterData(world.students[f.id]).headWorld;
    if (head) headTarget.copy(head);
    const k = Math.min(1, f.t / FLIGHT_SECONDS);
    f.mesh.position.lerpVectors(f.from, headTarget, k);
    f.mesh.rotation.x += 0.5;
    if (k < 1) continue;
    scene.remove(f.mesh);
    disposeModel(f.mesh);
    flights.splice(i, 1);
    smacked(f.id);
  }
  for (let i = starRings.length - 1; i >= 0; i--) {
    const ring = starRings[i];
    ring.t += dt;
    const head = characterData(world.students[ring.id]).headWorld;
    if (head) ring.group.position.set(head.x, head.y + 0.28, head.z);
    ring.group.rotation.y += dt * 7;
    if (ring.t < SMACK_SECONDS + 0.4) continue;
    scene.remove(ring.group);
    starRings.splice(i, 1);
  }
  // walking over something you were hit with picks it up, to throw back
  for (let i = onFloor.length - 1; i >= 0; i--) {
    const mesh = onFloor[i];
    if (Math.hypot(mesh.position.x - player.x, mesh.position.z - player.z) > PICKUP_RADIUS) {
      mesh.userData.refused = false;
      continue;
    }
    const item = /** @type {import('./data.js').ItemId} */ (mesh.userData.item);
    if (!R.collectItem(S.game, item)) {
      // no hand free for it: said once each time the teacher comes up to it
      if (R.freeHands(S.game) < 1 && !mesh.userData.refused) pushLog(t('log.handsFull'));
      mesh.userData.refused = true;
      continue;
    }
    onFloor.splice(i, 1);
    scene.remove(mesh);
    disposeModel(mesh);
    pushLog(t('log.pickedUp', { item: t('items.' + item) }));
  }
}

export function clearHandsOn() {
  for (const f of flights.splice(0)) { scene.remove(f.mesh); disposeModel(f.mesh); }
  for (const ring of starRings.splice(0)) scene.remove(ring.group);
}

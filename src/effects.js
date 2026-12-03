// Short visual effects: the hit flash, the thrown item (a student's at the teacher, and the
// teacher's at anything) and what lands on the floor. (The lightning has a module of its own,
// lightning.js.)
import * as THREE from 'three';
import { el, restartAnimation, setText } from './dom.js';
import { S } from './session.js';
import { flashPose, scene, world } from './world.js';
import { camForward, player } from './player.js';
import { freeArea } from './rollcall.js';
import { partsOf } from './characters.js';
import { buildItem } from './items.js';
import { characterData } from './characters.js';
import * as R from './rules.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { ROOM, STUDENTS } from './data.js';
import { aimAt, fly, launch } from './flight.js';
import { play } from './audio.js';
import { PET, peltPet, petCatches, petTarget } from './monster.js';
import { peltTripleT, tripleTAt } from './triplet.js';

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
const PICKUP_RADIUS = 0.55;
// something lying where the teacher can't stand (up on a desk, under a chair, against the end
// wall) is picked up from an arm's length off
const REACH = 1.3;
const starGeo = new THREE.OctahedronGeometry(0.035, 0);
const starMat = new THREE.MeshBasicMaterial({ color: 0xffe14a });

/**
 * Something the teacher has thrown, on its way (flight.js has how it flies).
 * @typedef {object} Flight
 * @property {THREE.Object3D} mesh
 * @property {import('./flight.js').Body} body
 * @property {import('./rules.js').Thrown} item
 * @property {boolean} hit it hit somebody on the way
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
 * The student's reaction to being hit by the teacher (a slap, or something thrown): the head
 * snaps, the eyes pop, stars circle.
 * @param {string} id
 */
export function smacked(id) {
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

// (a certain visitor, as something a throw can be at and can hit: not a student, and he takes it his own way)
const HIM = 'tripleT';
/** @type {import('./flight.js').Target[]} */
const targets = [];
/** @type {import('./flight.js').Surroundings} */
const around = { room: ROOM, boxes: world.solids, targets, doorway: null };
// the classroom door's opening, and the corridor behind it: a way for a thrown thing once the door is off its hinges
const DOORWAY = { minX: ROOM.doorX - 0.55, maxX: ROOM.doorX + 0.55, top: 2.1, deep: 2.2 };
/** What a thrown thing can meet, as things stand: the room, the furniture, and every student who is there to be hit. */
function surroundings() {
  targets.length = 0;
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    const head = characterData(g).headWorld;
    // (not one who has gone, nor one a visitor with a bat has already laid out)
    if (!head || !g.visible || S.game.students[s.id].removed || S.floored.has(s.id)) continue;
    // (from the middle of them up to their head)
    targets.push({ id: s.id, from: { x: g.position.x, y: Math.max(0.3, head.y - 0.75), z: g.position.z }, to: head });
  }
  // (and the class pet, if it is out of its tank)
  const pet = petTarget();
  if (pet) targets.push(pet);
  // (the log of him, from his hips to the top of his head)
  const him = tripleTAt();
  // (he came in by the door, and it is not there any more: he can be hit where he stands in the doorway)
  around.doorway = him ? DOORWAY : null;
  if (him) targets.push({ id: HIM, from: { x: him.x, y: 0.6, z: him.z }, to: { x: him.x, y: 1.45, z: him.z } });
  return around;
}

/** The student a throw would be at now (the one the crosshair is on, or passes close to), or null. */
export function thrownAt() {
  const id = aimAt({ x: player.x, y: player.eye, z: player.z }, camForward, surroundings()).id;
  // (a student, that is: not the visitor, and not the class pet)
  return id && S.game.students[id] ? id : null;
}

/**
 * The teacher throws something, at whatever the crosshair is on: it flies there, bounces off
 * what it meets, and lies where it lands (see updateHandsOn).
 * @param {import('./rules.js').Thrown} item
 * @param {'left' | 'right'} hand the one that threw it
 * @param {THREE.Object3D} [model] what it looks like, when it is not one of the classroom's things (the pistol: gun.js)
 */
export function throwFromHand(item, hand, model) {
  const aim = aimAt({ x: player.x, y: player.eye, z: player.z }, camForward, surroundings());
  // it leaves the hand below the eye, and off to that hand's side
  const side = hand === 'left' ? -0.2 : 0.2;
  const from = { x: player.x + Math.cos(player.yaw) * side, y: player.eye - 0.25, z: player.z - Math.sin(player.yaw) * side };
  // (the model lies as it was built; what holds it is what tumbles)
  const mesh = new THREE.Group();
  mesh.add(model || buildItem(/** @type {import('./data.js').ItemId} */ (item)));
  mesh.scale.setScalar(FLIGHT_SCALE);
  mesh.position.set(from.x, from.y, from.z);
  mesh.userData.item = item;
  scene.add(mesh);
  flights.push({ mesh, body: launch(from, aim.point), item, hit: false });
}

/**
 * A thrown thing has stopped: it lies there, to be picked up again.
 * @param {Flight} f
 */
function comeToRest(f) {
  const { mesh, body } = f;
  mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
  mesh.scale.setScalar(FLOOR_SCALE);
  mesh.position.set(body.x, body.y + 0.002, body.z);
  if (body.y < 0.05) {
    const patch = new THREE.Mesh(patchGeo, patchMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.y = 0.003;
    mesh.add(patch);
  }
  // (the teacher threw it from here: it is not picked straight back up before they have moved off)
  mesh.userData.thrown = true;
  const awkward = body.y > 0.3 || Math.min(body.z - ROOM.frontZ, ROOM.backZ - body.z) < 0.7
    || world.boxColliders.some((b) => body.x > b.minX - 0.4 && body.x < b.maxX + 0.4 && body.z > b.minZ - 0.4 && body.z < b.maxZ + 0.4);
  mesh.userData.reach = awkward ? REACH : PICKUP_RADIUS;
  onFloor.push(mesh);
  R.landItem(S.game, f.item);
  if (!f.hit) pushLog(t('log.thrownMissed', { item: t('items.' + f.item) }));
}

/** @param {number} dt */
export function updateHandsOn(dt) {
  if (flights.length) surroundings();
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i];
    const before = f.body.bounces;
    const hit = fly(f.body, dt, around);
    f.mesh.position.set(f.body.x, f.body.y, f.body.z);
    f.mesh.rotation.x += dt * 14;
    f.mesh.rotation.z += dt * 5;
    // into the class pet's tank: eaten, and that is the last of it
    if (!before && f.body.bounces && petCatches(f.body, f.item)) {
      flights.splice(i, 1);
      scene.remove(f.mesh);
      disposeModel(f.mesh);
      continue;
    }
    // off the class pet itself, loose in the room: it rocks back, and the thing drops
    if (hit === PET) f.hit = peltPet(f.item) || f.hit;
    // off a certain visitor it bounces like off anybody: he rocks back and turns to look, and that is all
    else if (hit === HIM) {
      f.hit = true;
      peltTripleT();
      play('bonk', { from: { x: f.body.x, z: f.body.z } });
      pushLog(t('log.peltTripleT', { item: t('items.' + f.item) }));
    }
    // a student in its way takes it as they always have (events.js has the thud and the stars)
    else if (hit && R.pelt(S.game, hit, f.item)) f.hit = true;
    // the first thing it lands on or bounces off that is not somebody: the floor, a desk, a wall.
    // A small thing dropping (one of two recordings the owner picked, whichever comes up), heard
    // from where it landed
    else if (!before && f.body.bounces) play('drop', { from: { x: f.body.x, z: f.body.z } });
    if (!f.body.resting) continue;
    flights.splice(i, 1);
    comeToRest(f);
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
  // walking over something on the floor picks it up, to throw (back)
  for (let i = onFloor.length - 1; i >= 0; i--) {
    const mesh = onFloor[i];
    if (Math.hypot(mesh.position.x - player.x, mesh.position.z - player.z) > (mesh.userData.reach || PICKUP_RADIUS)) {
      mesh.userData.refused = false;
      mesh.userData.thrown = false;
      continue;
    }
    if (mesh.userData.thrown) continue;
    const item = /** @type {import('./rules.js').Thrown} */ (mesh.userData.item);
    if (!R.collectItem(S.game, item)) {
      // no hand free for it: said once each time the teacher comes up to it
      if (R.freeHands(S.game) < 1 && !mesh.userData.refused) pushLog(t('log.handsFull'));
      mesh.userData.refused = true;
      continue;
    }
    onFloor.splice(i, 1);
    scene.remove(mesh);
    disposeModel(mesh);
    // (the pistol says so itself, with what is left in it: gun.js)
    if (item !== 'gun') pushLog(t('log.pickedUp', { item: t('items.' + item) }));
  }
}

export function clearHandsOn() {
  for (const f of flights.splice(0)) { scene.remove(f.mesh); disposeModel(f.mesh); }
  for (const ring of starRings.splice(0)) scene.remove(ring.group);
}

/** What the teacher has thrown that is still in the air, and what is lying about to be picked up (for the tests). */
export function thrownNow() {
  /** @param {THREE.Object3D} mesh */
  const at = (mesh) => ({ item: String(mesh.userData.item), x: mesh.position.x, y: mesh.position.y, z: mesh.position.z });
  return { flying: flights.map((f) => at(f.mesh)), lying: onFloor.map(at) };
}

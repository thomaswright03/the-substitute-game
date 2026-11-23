// An easter egg. Say "Triple T is in the house" out loud and he is: a wooden fellow with a bat
// takes the door off its hinges, the class scatters, and he lays everyone out one by one, the
// teacher last. There is no winning this period. He is made here, in code, like everyone else.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S, name } from './session.js';
import { flashPose, scene, world } from './world.js';
import { player } from './player.js';
import { doorObject } from './decor.js';
import { onPhrase } from './call.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { play } from './audio.js';
import { emit } from './bus.js';
import { el, restartAnimation } from './dom.js';

const SPEED = 3.6; // metres a second: faster than the teacher
const REACH = 0.85;

/**
 * @typedef {object} Visit
 * @property {'knock' | 'hunting' | 'teacher' | 'done'} act
 * @property {number} t seconds into this act
 * @property {THREE.Group} body
 * @property {THREE.Object3D} batArm
 * @property {THREE.Object3D[]} legs
 * @property {number} swing seconds left of a swing of the bat
 * @property {number} drum seconds until the next "tung tung tung"
 * @property {{v: THREE.Vector3, spin: number} | null} door the door's flight across the room
 */
/** @type {Visit | null} */
let visit = null;

/** @param {number} colour @param {number} [roughness] */
const mat = (colour, roughness = 0.7) => new THREE.MeshStandardMaterial({ color: colour, roughness });

// A log on legs: bark-brown body with a paler face cut into it, a deadpan stare, thin limbs,
// and a bat that has seen use.
function build() {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const wood = mat(0x9a6a3c), pale = mat(0xd9b07a, 0.6), dark = mat(0x4a2f1d);
  /** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} m @param {number} x @param {number} y @param {number} z */
  const add = (parent, geo, m, x, y, z) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(g, new THREE.CylinderGeometry(0.2, 0.23, 0.95, 20), wood, 0, 1.0, 0);
  add(g, new THREE.SphereGeometry(0.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), wood, 0, 1.475, 0);
  // the face: a pale oval, two wide eyes that never blink, and a flat little mouth
  add(g, new THREE.SphereGeometry(0.17, 20, 14), pale, 0, 1.2, 0.09).scale.set(1, 1.25, 0.6);
  for (const side of [-1, 1]) {
    add(g, new THREE.SphereGeometry(0.052, 14, 12), mat(0xffffff, 0.2), side * 0.07, 1.27, 0.19);
    add(g, new THREE.SphereGeometry(0.024, 10, 8), mat(0x0b0b0b, 0.2), side * 0.07, 1.27, 0.235);
  }
  add(g, new THREE.BoxGeometry(0.07, 0.014, 0.02), dark, 0, 1.12, 0.2);
  // legs
  const legs = [-1, 1].map((side) => {
    const hip = new THREE.Object3D();
    hip.position.set(side * 0.09, 0.55, 0);
    add(hip, new THREE.CapsuleGeometry(0.03, 0.46, 4, 8), dark, 0, -0.25, 0);
    add(hip, new THREE.CapsuleGeometry(0.045, 0.1, 4, 8).rotateX(Math.PI / 2), mat(0x25262b), 0, -0.52, 0.04);
    g.add(hip);
    return hip;
  });
  // arms: one swinging free, one with the bat
  const idle = new THREE.Object3D();
  idle.position.set(-0.22, 1.2, 0);
  add(idle, new THREE.CapsuleGeometry(0.026, 0.42, 4, 8), dark, 0, -0.22, 0);
  idle.rotation.z = -0.25;
  const batArm = new THREE.Object3D();
  batArm.position.set(0.22, 1.2, 0);
  add(batArm, new THREE.CapsuleGeometry(0.026, 0.42, 4, 8), dark, 0, -0.22, 0);
  add(batArm, new THREE.CylinderGeometry(0.055, 0.022, 0.8, 12), mat(0xe2c08a, 0.5), 0, -0.46, 0.36).rotation.x = Math.PI / 2 - 0.25;
  batArm.rotation.z = 0.2;
  g.add(idle, batArm);
  return { body: g, batArm, legs };
}

/** @param {string} heard */
function saidIt(heard) {
  const said = heard.toLowerCase().replace(/[^a-z\s]/g, ' ');
  return /\btr[iy]p+le?\b/.test(said) && /\b(house|casa|maison|place)\b/.test(said);
}

function arrive() {
  if (visit || !S.running || S.cutscene) return;
  const made = build();
  made.body.position.set(ROOM.doorX, 0, ROOM.backZ + 1.2);
  made.body.rotation.y = Math.PI;
  scene.add(made.body);
  visit = { act: 'knock', t: 0, ...made, swing: 0, drum: 0, door: null };
  S.cutscene = 'tripleT';
  S.floored = new Set();
  pushLog(t('log.tripleTHeard'));
  emit('rulesChanged');
}

/** @returns {string | null} the nearest student still on their feet */
function nextTarget() {
  if (!visit) return null;
  let best = null, bestD = Infinity;
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    if (S.floored.has(s.id) || S.game.students[s.id].removed || !g.visible) continue;
    const d = Math.hypot(g.position.x - visit.body.position.x, g.position.z - visit.body.position.z);
    if (d < bestD) { bestD = d; best = s.id; }
  }
  return best;
}

/**
 * Walks him toward a point. Returns how far off it still is.
 * @param {number} x
 * @param {number} z
 * @param {number} dt
 */
function chase(x, z, dt) {
  if (!visit) return 0;
  const p = visit.body.position;
  const dx = x - p.x, dz = z - p.z, dist = Math.hypot(dx, dz);
  if (dist > 0.01) {
    const step = Math.min(dist, SPEED * dt);
    p.x += (dx / dist) * step;
    p.z += (dz / dist) * step;
    visit.body.rotation.y = Math.atan2(dx, dz);
  }
  return dist;
}

/** @param {number} dt seconds of play since the last frame */
export function updateTripleT(dt) {
  const v = visit;
  if (!v || S.paused) return;
  v.t += dt;
  // the waddle, the swinging legs, and the bat coming down
  const stride = Math.sin(v.t * 14);
  v.body.rotation.z = stride * 0.07;
  v.body.position.y = Math.abs(Math.cos(v.t * 14)) * 0.04;
  v.legs[0].rotation.x = stride * 0.7;
  v.legs[1].rotation.x = -stride * 0.7;
  v.swing = Math.max(0, v.swing - dt);
  v.batArm.rotation.x = v.swing > 0 ? -2.6 + (1 - v.swing / 0.3) * 3.4 : -0.5 + stride * 0.2;
  // his theme, on a hollow log
  v.drum -= dt;
  if (v.drum <= 0) {
    play('tung');
    v.drum = 1.15;
  }
  // the door, if it is still on its way across the room
  const leaf = doorObject();
  if (v.door && leaf) {
    leaf.position.addScaledVector(v.door.v, dt);
    v.door.v.y -= 9.8 * dt;
    leaf.rotation.x -= v.door.spin * dt;
    if (leaf.position.y <= 0.03) {
      leaf.position.y = 0.03;
      leaf.rotation.set(-Math.PI / 2, 0, 0.3);
      v.door = null;
    }
  }

  if (v.act === 'knock') {
    // three knocks, then the door leaves
    if (v.t > 1.5) {
      v.act = 'hunting';
      v.t = 0;
      if (leaf) {
        leaf.userData.broken = true;
        v.door = { v: new THREE.Vector3(0.6, 2.2, -5.5), spin: 5 };
      }
      play('crash');
      restartAnimation(el.stage, 'hit');
      pushLog(t('log.tripleTEnters'));
    }
    return;
  }
  if (v.act === 'hunting') {
    const id = nextTarget();
    if (!id) {
      v.act = 'teacher';
      v.t = 0;
      pushLog(t('log.tripleTYou'));
      return;
    }
    const g = world.students[id];
    if (chase(g.position.x, g.position.z, dt) < REACH && v.swing <= 0) {
      v.swing = 0.3;
      S.floored.add(id);
      flashPose(id, 'smacked', 1.2);
      play('bonk');
      pushLog(t('log.tripleTBonk', { name: name(id) }));
    }
    return;
  }
  if (v.act === 'teacher') {
    if (chase(player.x, player.z, dt) < REACH + 0.2 && v.swing <= 0) {
      v.swing = 0.3;
      v.act = 'done';
      v.t = 0;
      play('bonk');
      play('hit');
      restartAnimation(el.hitVignette, 'show');
      restartAnimation(el.stage, 'hit');
    }
    return;
  }
  // lights out
  if (v.t > 0.7 && S.game.phase !== 'over') {
    R.endSpecial(S.game, 'tripleT');
    emit('rulesChanged');
  }
}

/** Sends him home and hangs the door back up (a new period). */
export function clearTripleT() {
  if (visit) scene.remove(visit.body);
  visit = null;
  S.cutscene = S.cutscene === 'tripleT' ? null : S.cutscene;
  S.floored = new Set();
  const leaf = doorObject();
  if (leaf && leaf.userData.broken) {
    leaf.userData.broken = false;
    const home = leaf.userData.hung;
    if (home) {
      leaf.position.copy(home.position);
      leaf.rotation.set(0, 0, 0);
    }
  }
}

export function setupTripleT() {
  // remember where the door hangs, for putting it back
  const leaf = doorObject();
  if (leaf) leaf.userData.hung = { position: leaf.position.clone() };
  onPhrase((heard) => {
    if (!saidIt(heard) || visit) return false;
    arrive();
    return true;
  });
}

/** Whether he is in the building (for the tests). */
export function tripleTNow() {
  return visit ? { act: visit.act, floored: [...S.floored] } : null;
}

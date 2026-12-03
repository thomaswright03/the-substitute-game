// "YELL AT THEM!": the teacher yells, and it is loud. A blast of wind goes from the teacher to
// the student, who is blown backwards out of their chair, lies on the floor for a couple of
// seconds wondering what happened, and then gets up and goes back to where they were.
// (None of it changes what the yell does to the class: that is the rules' business. knock.js is
// the arithmetic of the fall.)
import * as THREE from 'three';
import './three-setup.js';
import { S } from './session.js';
import { camera, scene, world } from './world.js';
import { characterData, poseCharacter } from './characters.js';
import { play } from './audio.js';
import { ROOM } from './data.js';
import { KNOCK, YELL_SECONDS, fallInside, knockedAt } from './knock.js';

const STREAKS = 46;
const YELL_LEVEL = 1.5; // how loud the yell is played, as a share of its recording
const YELL_DUCKS = 0.2; // ...and what is left of every other sound while it lasts
const BLAST = YELL_SECONDS; // the wind blows for as long as the yell lasts
const DYING = 0.5; // ...and falls away over its last half second
const PAST = 1.4; // metres past the student it carries on
const WHOOSH_SECONDS = 1.5; // how long the gust's recording is, as recorded

const FAR = knockedAt(KNOCK.fly).back; // metres a yell throws them
const SHOT_FAR = FAR * 0.55; // ...and a bullet: a shorter fall
const WALLS = { minX: -ROOM.halfWidth, maxX: ROOM.halfWidth, minZ: ROOM.frontZ, maxZ: ROOM.backZ };
/** @type {Map<string, {t: number, dx: number, dz: number, byX: number, byZ: number, stay: boolean}>} who has been knocked over: how long ago, which way they lie, how far (and which way) they are thrown from where they were, and whether they are staying down */
const knocked = new Map();

/**
 * Knocks somebody over, away from (x, z): the way that takes them if the whole of them will land
 * inside the room, and otherwise as near to it as will (knock.js), so that nobody is ever thrown
 * into a wall or through one, wherever they were standing or sitting.
 * @param {string} id
 * @param {number} dx which way (a unit vector on the floor)
 * @param {number} dz
 * @param {number} far metres
 * @param {boolean} stay
 */
function knockOver(id, dx, dz, far, stay) {
  const g = world.students[id];
  const fall = fallInside(g.position.x, g.position.z, dx, dz, far, WALLS);
  knocked.set(id, { t: 0, dx: fall.dx, dz: fall.dz, byX: fall.toX - g.position.x, byZ: fall.toZ - g.position.z, stay });
}
/** @type {{t: number, from: THREE.Vector3, along: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, far: number} | null} the wind, while it blows */
let blast = null;
/** @type {{delay: number, speed: number, u: number, v: number, long: number}[]} each streak sets off after `delay`, and again when it has gone the distance */
const streaks = [];
/** @type {THREE.InstancedMesh | null} */
let wind = null;
let clock = 0;
const dummy = new THREE.Object3D();
const tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), axis = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function buildWind() {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }), STREAKS);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.noAO = true;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

/**
 * The teacher yells at a student: the sound of it, the wind, and the student going over.
 * @param {string} id
 */
export function yellAt(id) {
  const g = world.students[id];
  if (!g || !g.visible) return;
  // the yell, and the wind under it (quieter, and drawn out to last as long)
  // (the loudest thing in the game, and meant to be: played at the top of what the mix allows,
  // with everything else in the period turned down to a fifth under it for as long as it lasts)
  play('yell', { level: YELL_LEVEL, duck: YELL_DUCKS });
  play('whoosh', { loud: 0.4, rate: WHOOSH_SECONDS / YELL_SECONDS });
  const from = camera.position.clone();
  from.y -= 0.14;
  const head = characterData(g).headWorld;
  const to = head ? head.clone() : g.position.clone().setY(1);
  to.y -= 0.15;
  const along = to.clone().sub(from);
  const far = along.length();
  if (far < 0.01) along.set(0, 0, 1);
  along.normalize();
  const right = new THREE.Vector3().crossVectors(along, UP).normalize();
  blast = { t: 0, from, along, right, up: new THREE.Vector3().crossVectors(right, along), far: far + PAST };
  streaks.length = 0;
  for (let i = 0; i < STREAKS; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
    streaks.push({ delay: Math.random() * 0.3, speed: 9 + Math.random() * 7, u: Math.cos(a) * r, v: Math.sin(a) * r, long: 0.35 + Math.random() * 0.7 });
  }
  if (!wind) wind = buildWind();
  // over they go, away from the teacher
  const flat = Math.hypot(along.x, along.z) || 1;
  knockOver(id, along.x / flat, along.z / flat, FAR, false);
}

/**
 * Somebody goes down and stays down, for the rest of the period: flat on their back where they
 * were, fallen away from (x, z). (The pistol: gun.js.)
 * @param {string} id
 * @param {number} x
 * @param {number} z
 */
export function layOut(id, x, z) {
  const g = world.students[id];
  if (!g) return;
  const dx = g.position.x - x, dz = g.position.z - z, far = Math.hypot(dx, dz) || 1;
  knockOver(id, dx / far, dz / far, SHOT_FAR, true);
}

/** @param {number} dt */
function blow(dt) {
  if (!blast || !wind) return;
  blast.t += dt;
  const b = blast;
  if (b.t >= BLAST) {
    blast = null;
    wind.visible = false;
    return;
  }
  wind.visible = true;
  /** @type {THREE.MeshBasicMaterial} */ (wind.material).opacity = 0.6 * Math.min(1, (BLAST - b.t) / DYING);
  streaks.forEach((s, i) => {
    // (one gust after another: a streak that has gone the distance sets off again from the teacher)
    const since = b.t - s.delay;
    const gone = since <= 0 ? 0 : (since * s.speed) % (b.far + 1.5);
    if (gone <= 0 || gone >= b.far) dummy.scale.setScalar(0);
    else {
      // a cone: tight at the teacher's mouth, a metre across by the time it reaches them
      const wide = 0.06 + (gone / b.far) * 0.55;
      dummy.position.copy(b.from).addScaledVector(b.along, gone).addScaledVector(b.right, s.u * wide).addScaledVector(b.up, s.v * wide);
      dummy.lookAt(axis.copy(dummy.position).add(b.along));
      dummy.scale.set(0.014, 0.014, Math.min(s.long, gone));
    }
    dummy.updateMatrix();
    /** @type {THREE.InstancedMesh} */ (wind).setMatrixAt(i, dummy.matrix);
  });
  wind.instanceMatrix.needsUpdate = true;
}

/**
 * Every frame, after the students have been posed: this poses the ones on the floor again.
 * @param {number} dt seconds (0 while the game is held)
 */
export function updateYell(dt) {
  clock += dt;
  blow(dt);
  for (const [id, k] of knocked) {
    const g = world.students[id];
    k.t += dt;
    // (one who is staying down gets as far as the floor, and no further: a shorter fall than a yell's)
    const at = k.stay ? knockedAt(Math.min(k.t, KNOCK.fly + 0.01)) : knockedAt(k.t);
    if (!g || (!k.stay && (at.over || !g.visible || !S.running))) {
      knocked.delete(id);
      continue;
    }
    // (thrown as far as there was room for: all of the way there once they are down)
    const gone = at.back / FAR;
    const data = characterData(g);
    // what is on their desk stays on it (they are put back in their place, and it with them, every frame)
    const items = data.parts.deskItems;
    if (items && items.parent === g && !k.stay) {
      items.userData.home = { position: items.position.clone(), quaternion: items.quaternion.clone() };
      scene.attach(items);
    }
    const yaw = g.rotation.y;
    // out of the chair: legs out straight, eyes going round
    poseCharacter(g, { kind: at.tilt > 0.2 ? 'smacked' : 'calm', type: null, argueReady: false, age: k.t, standing: true, moving: at.home > 0, lean: 0 }, clock, dt);
    g.position.set(g.position.x + k.byX * gone, at.lift, g.position.z + k.byZ * gone);
    // over backwards, away from the teacher; and, once up again, facing the way they are walking
    turn.setFromAxisAngle(UP, at.home > 0 ? Math.atan2(-k.dx, -k.dz) : yaw);
    tilt.setFromAxisAngle(axis.set(k.dz, 0, -k.dx), at.tilt);
    g.quaternion.copy(tilt).multiply(turn);
    g.updateMatrixWorld(true);
    if (data.headVec && data.parts.headMark) data.headWorld = data.parts.headMark.getWorldPosition(data.headVec);
  }
}

/** A new period: nobody is on the floor, and the air is still. */
export function resetYell() {
  knocked.clear();
  blast = null;
  if (wind) wind.visible = false;
}

/** Who is on the floor, and whether the wind is blowing (for the tests). */
export function yellNow() {
  return {
    wind: blast ? blast.t : null,
    knocked: [...knocked].map(([id, k]) => {
      const at = knockedAt(k.t), g = world.students[id];
      return { id, t: k.t, down: k.stay ? k.t >= KNOCK.fly : at.down, stay: k.stay, back: Math.hypot(k.byX, k.byZ) * (at.back / FAR), tilt: at.tilt, dx: k.dx, dz: k.dz, x: g.position.x, y: g.position.y, z: g.position.z };
    }),
  };
}

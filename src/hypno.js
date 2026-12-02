// Line 4 of the phone: the hypnotist. A stage hypnotist lets himself in at the door (tailcoat,
// cape, top hat, a pocket watch on a chain), goes to the front, swings the watch, and in four
// lines of patter puts the whole class under. He bows, and leaves while they are still under.
//
// What he leaves behind is the rules' business (rules.js: hypnotise): for half a minute every
// student in the room is a perfect student, in their seat, bolt upright, hands folded, eyes
// glazed. Then they come out of it as chickens, for about twenty seconds: clucking, flapping
// their elbows, pecking at their desks, strutting about. Then they shake it off, and are exactly
// as rowdy as they were before he came. The teacher is not hypnotised at any point.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S } from './session.js';
import { scene, world } from './world.js';
import { buildCharacter, characterData, partsOf, setWalking } from './characters.js';
import { applyExpression } from './face.js';
import { walkAlong } from './principal.js';
import { setDoorOpen } from './decor.js';
import { visitorSays } from './shout.js';
import { paceLine } from './lecture.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { play } from './audio.js';
import { speaking, voicePitch } from './voice.js';

const LINES = 4;
const SECONDS = { line: 3.4, sleep: 2.3, bow: 1.4 }; // (`sleep`: how far into his last line the word comes)
const GLIDE = 2.6; // metres a second: he does not hurry, and he does not dawdle
const FRONT = { x: 0, z: -4.75 };
const AISLE = (ROOM.colsX[0] + ROOM.colsX[1]) / 2;
const DOOR = { x: ROOM.doorX, z: ROOM.backZ - 0.5 };
const OUTSIDE = { x: ROOM.doorX, z: ROOM.backZ + 1.4 };

/** @typedef {'in' | 'patter' | 'bow' | 'out' | 'gone'} Phase */
/** @type {{phase: Phase, t: number, said: number, path: {x: number, z: number}[], tick: number, waited: number} | null} */
let visit = null;
/** @type {{man: THREE.Object3D, watch: THREE.Object3D, cape: THREE.Object3D} | null} */
let cast = null;
let cluck = 0; // seconds until the next cluck, while the class is chickens
const headAt = new THREE.Vector3();

/* ---------------- the man ---------------- */

/** @param {number} colour @param {number} [roughness] @param {number} [metalness] */
const paint = (colour, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness });

/** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
function add(parent, geo, material, x, y, z) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

// Tall and thin, in a black tailcoat with a purple tie, a cape lined in red, a top hat, a
// pointed beard and a moustache waxed to two points; and in his right hand, a gold watch on a chain.
function build() {
  const man = buildCharacter({
    id: 'hypnotist', type: null, seated: false,
    look: { skin: 0xd6b196, hair: 0x15121a, style: 'short', shirt: 0x15161a, sleeves: true, tie: 0x7a3fa3, pants: 0x15161a, shoes: 0x0f0f11, headScale: 0.8 },
  });
  man.name = 'hypnotist';
  man.scale.set(1.12, 1.3, 1.12);
  const parts = partsOf(man), J = parts.joints;
  const { radius: r, centreY: cy } = parts.headBall;
  const black = paint(0x15161a, 0.6), red = paint(0xa8201f, 0.75), gold = paint(0xe0b23a, 0.3, 0.85), hair = paint(0x15121a, 0.8);
  // the hat
  add(J.Head, new THREE.CylinderGeometry(r * 0.72, r * 0.68, r * 1.15, 20), black, 0, cy + r * 1.42, 0);
  add(J.Head, new THREE.CylinderGeometry(r * 1.15, r * 1.15, r * 0.06, 24), black, 0, cy + r * 0.86, 0);
  add(J.Head, new THREE.CylinderGeometry(r * 0.73, r * 0.73, r * 0.16, 20), red, 0, cy + r * 0.98, 0);
  // the moustache, in two points, and the beard, in one
  for (const side of [-1, 1]) add(J.Head, new THREE.ConeGeometry(r * 0.07, r * 0.5, 8), hair, side * r * 0.3, cy - r * 0.26, r * 0.93).rotation.z = side * -1.25;
  add(J.Head, new THREE.ConeGeometry(r * 0.16, r * 0.42, 8), hair, 0, cy - r * 0.98, r * 0.72).rotation.x = Math.PI;
  // the tails of his coat, and the cape over them: black outside, red within
  for (const side of [-1, 1]) add(J.Hips, new THREE.BoxGeometry(0.1, 0.34, 0.02), black, side * 0.07, -0.16, -0.11);
  const cape = new THREE.Group();
  cape.position.set(0, 0.33, -0.1);
  add(cape, new THREE.BoxGeometry(0.44, 0.74, 0.015), black, 0, -0.37, -0.012);
  add(cape, new THREE.BoxGeometry(0.42, 0.72, 0.012), red, 0, -0.37, 0);
  add(cape, new THREE.TorusGeometry(0.11, 0.03, 6, 16, Math.PI).rotateX(-Math.PI / 2), red, 0, 0.0, 0.08);
  J.Spine.add(cape);
  // the watch: a chain from his fingers, and the watch on the end of it
  const watch = new THREE.Group();
  watch.position.set(0, -0.06, 0.02);
  add(watch, new THREE.CylinderGeometry(0.003, 0.003, 0.22, 5), gold, 0, -0.11, 0).castShadow = false;
  add(watch, new THREE.CylinderGeometry(0.045, 0.045, 0.014, 18).rotateX(Math.PI / 2), gold, 0, -0.26, 0);
  add(watch, new THREE.CylinderGeometry(0.036, 0.036, 0.016, 18).rotateX(Math.PI / 2), paint(0xfbf8ee, 0.4), 0, -0.26, 0);
  J.WristR.add(watch);
  // (he has done this a thousand times, and enjoys it every time)
  applyExpression(parts.face, { mouthSmile_L: 0.45, mouthSmile_R: 0.45, browDown_L: 0.5, browDown_R: 0.5, eyeSquint_L: 0.35, eyeSquint_R: 0.35 });
  man.visible = false;
  scene.add(man);
  return { man, watch, cape };
}

function theCast() {
  if (!cast) cast = build();
  return cast;
}

/** Who is talking, for the bubble over his head. @type {import('./shout.js').Speaker} */
const SPEAKER = {
  id: 'hypnotist',
  label: 'phone.lines.hypnotist',
  head() {
    if (!cast || !cast.man.visible) return null;
    return partsOf(cast.man).headMark.getWorldPosition(headAt);
  },
};

/* ---------------- the visit ---------------- */

function start() {
  const c = theCast();
  visit = { phase: 'in', t: 0, said: 0, path: [DOOR, { x: AISLE, z: 3.5 }, { x: AISLE, z: -4.2 }, FRONT].map((p) => ({ ...p })), tick: 0, waited: 0 };
  c.man.visible = true;
  c.man.position.set(OUTSIDE.x, 0, OUTSIDE.z);
  c.man.rotation.set(0, Math.PI, 0);
  setWalking(c.man, true);
  pushLog(t('log.hypnoComing'));
}

/** @param {Phase} phase */
function next(phase) {
  if (!visit) return;
  visit.phase = phase;
  visit.t = 0;
}

/** @param {number} dt */
function update(dt) {
  const v = visit;
  if (!v || v.phase === 'gone') return;
  const c = theCast();
  const J = partsOf(c.man).joints;
  // (each line of the patter is given SECONDS.line, and the next waits until he has finished this one)
  if (v.phase === 'patter' && v.said > 0) paceLine(v, dt, v.said * SECONDS.line, speaking(SPEAKER.id));
  else v.t += dt;
  partsOf(c.man).mixer.update(dt);
  J.UpperArmR.rotation.set(J.UpperArmR.rotation.x, 0, -0.14);
  J.UpperArmL.rotation.set(J.UpperArmL.rotation.x, 0, 0.14);
  J.Spine.rotation.x = 0;
  // the cape follows him: out behind when he walks, hanging when he stands
  const walking = v.phase === 'in' || v.phase === 'out';
  c.cape.rotation.x = walking ? -0.35 + Math.sin(v.t * 7) * 0.06 : -0.04;
  c.watch.rotation.z = 0;

  if (walking) {
    setDoorOpen(1);
    if (walkAlong(c.man, v.path, GLIDE, dt)) {
      setWalking(c.man, false);
      if (v.phase === 'out') {
        leave();
        return;
      }
      c.man.rotation.y = 0; // facing the class
      next('patter');
    }
  } else if (v.phase === 'patter') {
    const line = Math.min(LINES - 1, Math.floor(v.t / SECONDS.line));
    if (line >= v.said) {
      v.said = line + 1;
      visitorSays(SPEAKER, 'hypno.lines', line);
    }
    // the watch, held out at arm's length, going back and forth, and ticking as it goes
    const swing = Math.sin(v.t * 3.4);
    J.UpperArmR.rotation.set(-1.45, 0, -0.2);
    J.LowerArmR.rotation.set(-0.15, 0, 0);
    c.watch.rotation.z = swing * 0.7;
    // (his other hand, conducting)
    J.UpperArmL.rotation.set(-0.7 + swing * 0.12, 0, 0.5);
    J.LowerArmL.rotation.set(-1.3, 0, 0);
    v.tick -= dt;
    if (v.tick <= 0 && dt > 0) {
      v.tick = Math.PI / 3.4;
      play('tick', { from: c.man.position });
    }
    // the word itself: and they are under
    if (v.t >= SECONDS.line * (LINES - 1) + SECONDS.sleep && !R.spellbound(S.game)) {
      play('spell', { from: c.man.position });
      R.hypnotise(S.game);
    }
    if (v.t >= SECONDS.line * LINES) next('bow');
  } else if (v.phase === 'bow') {
    // from the waist, one arm across him and the cape held out with the other
    const k = Math.min(1, v.t / SECONDS.bow), down = Math.sin(k * Math.PI);
    J.Spine.rotation.x = down * 0.95;
    J.UpperArmR.rotation.set(-0.6 * down, 0, 0.55 * down - 0.14);
    J.LowerArmR.rotation.set(-1.7 * down, 0, 0);
    J.UpperArmL.rotation.set(0.3 * down, 0, 0.14 + 0.9 * down);
    if (k >= 1) {
      pushLog(t('log.hypnoLeaves'));
      setWalking(c.man, true);
      v.path = [{ x: AISLE, z: -4.2 }, { x: AISLE, z: 3.5 }, DOOR, OUTSIDE].map((p) => ({ ...p }));
      next('out');
    }
  }
}

// Gone. Whatever state he has left the class in, it is the class's now.
function leave() {
  if (!visit) return;
  visit.phase = 'gone';
  if (!cast) return;
  cast.man.visible = false;
  setWalking(cast.man, false);
}

// Shown the door before he has finished: the class goes under all the same.
function skip() {
  if (!visit || visit.phase === 'gone') return;
  if (!R.spellbound(S.game)) R.hypnotise(S.game);
  visit.said = LINES;
  leave();
}

function reset() {
  visit = null;
  cluck = 0;
  if (!cast) return;
  cast.man.visible = false;
  setWalking(cast.man, false);
}

/** @type {import('./visits.js').Visit} */
export const hypnotist = {
  id: 'hypnotist',
  label: 'phone.lines.hypnotist',
  start,
  update,
  finished: () => !visit || visit.phase === 'gone',
  skip,
  reset,
};

/* ---------------- what he leaves behind ---------------- */

/**
 * The class has gone under, has come out of it as chickens, or is itself again (rules.js says
 * when): said in the log.
 * @param {'tranced' | 'chickens' | 'tranceOver'} what
 */
export function tranceNote(what) {
  pushLog(t({ tranced: 'log.hypnoUnder', chickens: 'log.hypnoChickens', tranceOver: 'log.hypnoOver' }[what]));
  if (what === 'chickens') cluck = 0;
}

/**
 * Every frame, visit or no visit: while the class is chickens, it sounds like it.
 * @param {number} dt seconds of play
 */
export function updateTrance(dt) {
  if (!S.running || dt <= 0) return;
  const flock = STUDENTS.filter((s) => R.entranced(S.game, s.id) === 'chickens' && world.students[s.id].visible);
  if (!flock.length) return;
  cluck -= dt;
  if (cluck > 0) return;
  cluck = 0.22 + Math.random() * 0.5;
  const who = flock[Math.floor(Math.random() * flock.length)].id;
  play('cluck', { from: world.students[who].position, who, pitch: voicePitch(who) });
}

/** For tests and diagnostics. */
export function hypnoNow() {
  const c = cast;
  return {
    phase: visit ? visit.phase : null,
    said: visit ? visit.said : 0,
    man: c ? { visible: c.man.visible, x: c.man.position.x, z: c.man.position.z, yaw: c.man.rotation.y, walking: !!characterData(c.man).walking, bow: partsOf(c.man).joints.Spine.rotation.x, watch: c.watch.rotation.z } : null,
    front: FRONT,
  };
}

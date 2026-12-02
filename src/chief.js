// Line 3 of the phone: Chief Sunfire. He rides into the classroom on horseback: in at the door,
// ducking under the frame, or through the hole in the back wall if a supercar has left one
// (breach.js). He stops at the front, turns his horse to face the class, and delivers a land
// acknowledgement on behalf of his people, the Sunfire Nation (who are invented: there is no
// such nation). He is the most dignified and serious person who has ever been in this room, and
// nothing about him is the joke. The joke is everything round him: what he acknowledges
// narrows, line by line, from the mountains and the rivers down to this classroom, the parking
// lot and the vending machine in the hall; his horse is not listening, and eats something off
// a desk; and the class, for once, is silent and still, with its sombreros off if it has any
// (fiesta.js). Then he nods to the teacher, and rides out.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { BREACH, ROOM } from './data.js';
import { S, name } from './session.js';
import { scene } from './world.js';
import { buildCharacter, partsOf } from './characters.js';
import { applyExpression } from './face.js';
import { walkAlong } from './principal.js';
import { setDoorOpen } from './decor.js';
import { player } from './player.js';
import { breachOpen, partTape } from './breach.js';
import { doffSombreros, sombrerosWorn } from './fiesta.js';
import { canvasTexture } from './textures.js';
import { visitorSays } from './shout.js';
import { paceLine } from './lecture.js';
import { speaking } from './voice.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { heard, setLoop, stopLoop } from './audio.js';

const LINES = 6;
const SECONDS = { line: 3.9, turn: 0.9, nod: 1.6 };
const TROT = 3.0; // metres a second
const SIZE = 0.9; // the horse, as a share of the one it was modelled on
const RIDER = 1.15; // ...and the man on it, as a share of a student
const SEAT = { row: 0, col: 2 }; // the desk his horse ends up in front of
const STAND = { x: ROOM.colsX[SEAT.col], z: ROOM.rowsZ[SEAT.row] - 1.55 }; // where it stands, nose to that desk
const AISLE = (ROOM.colsX[0] + ROOM.colsX[1]) / 2;
const NECK_UP = -0.95, NECK_DOWN = 0.3; // radians: the horse's neck, carried, and down to a desk
// when, in lines of the speech, the horse loses interest, takes something, and is done chewing
const HORSE = { looks: 1.4, takes: 2.3, done: 4.6 };
// its hooves: a few seconds of a real horse on a road, cut to go round from one hoof-fall to another (audio.js, assets/sfx/hoof.mp3)
const HOOVES = 'hoof';

/** @typedef {'in' | 'turn' | 'speak' | 'nod' | 'out' | 'gone'} Phase */
/** @type {{phase: Phase, t: number, said: number, path: {x: number, z: number}[], via: 'door' | 'breach', ate: string | null | undefined, doffed: boolean, entered: boolean, from: number, waited: number} | null} */
let visit = null;
/** @type {{horse: THREE.Group, neck: THREE.Object3D, head: THREE.Object3D, legs: {upper: THREE.Object3D, lower: THREE.Object3D, front: boolean}[], tail: THREE.Object3D, ears: THREE.Object3D[], man: THREE.Object3D} | null} */
let cast = null;
const headAt = new THREE.Vector3();

/* ---------------- the horse and its rider ---------------- */

/** @param {number} colour @param {number} [roughness] */
const paint = (colour, roughness = 0.75) => new THREE.MeshStandardMaterial({ color: colour, roughness });

/** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
function add(parent, geo, material, x, y, z) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

/** A blanket for the horse's back: bands of colour, and a row of diamonds. @type {import('./textures.js').Draw} */
function drawBlanket(ctx, w, h) {
  const bands = ['#a8321f', '#1d2a3a', '#e6dcc4', '#2f6a93', '#e6dcc4', '#1d2a3a', '#a8321f'];
  bands.forEach((colour, i) => {
    ctx.fillStyle = colour;
    ctx.fillRect(0, (i / bands.length) * h, w, h / bands.length + 1);
  });
  ctx.fillStyle = '#d9a93a';
  for (let x = 0; x < w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x + 8, h / 2 - 7);
    ctx.lineTo(x + 14, h / 2);
    ctx.lineTo(x + 8, h / 2 + 7);
    ctx.lineTo(x + 2, h / 2);
    ctx.fill();
  }
}

// A paint horse, brown and white, built nose toward +z: a barrel of a body, a neck and a head
// that can go down to a desk, four legs that bend at the knee, a tail.
function buildHorse() {
  const g = new THREE.Group();
  g.name = 'chiefsHorse';
  const coat = paint(0x8a5a3c), white = paint(0xf1ece0), dark = paint(0x2a1d14, 0.85), hoof = paint(0x1d1a17, 0.6);
  add(g, new THREE.CapsuleGeometry(0.3, 0.9, 8, 16).rotateX(Math.PI / 2), coat, 0, 1.12, 0);
  // the white of it: over the rump, and a patch on each flank
  add(g, new THREE.SphereGeometry(0.3, 14, 10), white, 0, 1.15, -0.44).scale.set(1.02, 0.98, 0.7);
  for (const side of [-1, 1]) add(g, new THREE.SphereGeometry(0.2, 12, 8), white, side * 0.16, 1.16, 0.12).scale.set(0.9, 1.1, 1.3);
  // a blanket, where a saddle would be
  add(g, new THREE.CylinderGeometry(0.312, 0.312, 0.62, 18, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: canvasTexture(drawBlanket, 128, 64), roughness: 0.9, side: THREE.DoubleSide }), 0, 1.12, -0.02);
  // the neck, from the withers, and the head on the end of it
  const neck = new THREE.Group();
  neck.position.set(0, 1.28, 0.5);
  add(neck, new THREE.CapsuleGeometry(0.15, 0.5, 6, 12).rotateX(Math.PI / 2), coat, 0, 0, 0.3).scale.set(0.85, 1.25, 1);
  for (let i = 0; i < 6; i++) add(neck, new THREE.BoxGeometry(0.05, 0.12, 0.1), dark, 0, 0.2, 0.08 + i * 0.1);
  const head = new THREE.Group();
  head.position.set(0, 0, 0.62);
  add(head, new THREE.CapsuleGeometry(0.115, 0.3, 6, 12).rotateX(Math.PI / 2), coat, 0, 0, 0.2).scale.set(0.95, 1.1, 1);
  add(head, new THREE.SphereGeometry(0.1, 12, 10), paint(0x4a3327), 0, -0.02, 0.44).scale.set(1, 0.9, 1);
  add(head, new THREE.BoxGeometry(0.07, 0.02, 0.36), white, 0, 0.125, 0.2); // (a blaze down its face)
  const ears = [-1, 1].map((side) => add(head, new THREE.ConeGeometry(0.04, 0.12, 8), coat, side * 0.07, 0.16, 0.02));
  for (const side of [-1, 1]) add(head, new THREE.SphereGeometry(0.026, 10, 8), paint(0x0b0b0b, 0.25), side * 0.105, 0.05, 0.15);
  add(head, new THREE.BoxGeometry(0.05, 0.1, 0.12), dark, 0, 0.16, -0.05); // (a forelock)
  neck.add(head);
  g.add(neck);
  // legs
  const legs = [];
  for (const z of [0.42, -0.44]) {
    for (const side of [-1, 1]) {
      const upper = new THREE.Group();
      upper.position.set(side * 0.17, 0.98, z);
      add(upper, new THREE.CapsuleGeometry(0.075, 0.36, 5, 10), coat, 0, -0.24, 0);
      const lower = new THREE.Group();
      lower.position.set(0, -0.5, 0);
      add(lower, new THREE.CapsuleGeometry(0.05, 0.32, 5, 10), z > 0 && side > 0 ? white : coat, 0, -0.2, 0);
      add(lower, new THREE.CylinderGeometry(0.06, 0.07, 0.08, 10), hoof, 0, -0.44, 0);
      upper.add(lower);
      g.add(upper);
      legs.push({ upper, lower, front: z > 0 });
    }
  }
  const tail = new THREE.Group();
  tail.position.set(0, 1.3, -0.72);
  add(tail, new THREE.CapsuleGeometry(0.06, 0.6, 5, 10), dark, 0, -0.34, 0).scale.set(1, 1, 0.8);
  g.add(tail);
  g.scale.setScalar(SIZE);
  g.visible = false;
  scene.add(g);
  return { horse: g, neck, head, legs, tail, ears };
}

// The man: long dark hair, a buckskin shirt and leggings, a breastplate of pale bars, and a
// headdress of white feathers tipped with black. His face does not move much.
function buildRider() {
  const man = buildCharacter({
    id: 'chief', type: null, seated: false,
    look: { skin: 0xb5794a, hair: 0x17120f, style: 'long', shirt: 0xc9a66b, sleeves: true, pants: 0xb8935a, shoes: 0x8a5a33, headScale: 0.8 },
  });
  man.name = 'chiefSunfire';
  const parts = partsOf(man), J = parts.joints;
  const { radius: r, centreY: cy } = parts.headBall;
  const bone = paint(0xefe6d0, 0.6), bead = paint(0xa8321f, 0.6), feather = paint(0xf6f3ea, 0.8), tip = paint(0x17120f, 0.8);
  // the breastplate, and a fringe along the hem of the shirt
  for (let i = 0; i < 6; i++) add(J.Spine, new THREE.BoxGeometry(0.15, 0.016, 0.014), bone, 0, 0.13 + i * 0.03, 0.123);
  for (const x of [-0.08, 0.08]) add(J.Spine, new THREE.BoxGeometry(0.012, 0.19, 0.016), bead, x, 0.205, 0.125);
  for (let i = 0; i < 9; i++) add(J.Spine, new THREE.BoxGeometry(0.018, 0.06, 0.012), paint(0xb8935a, 0.9), (i - 4) * 0.032, 0.0, 0.118);
  // the headdress: a beaded band across the brow, and the feathers standing up from it, ear to ear
  add(J.Head, new THREE.CylinderGeometry(r * 1.05, r * 1.05, r * 0.2, 20, 1, true, -Math.PI * 0.62, Math.PI * 1.24), bead, 0, cy + r * 0.42, 0);
  for (let i = 0; i < 13; i++) {
    const a = (i / 12 - 0.5) * Math.PI * 1.25; // round the head, from one ear over the brow to the other
    const quill = new THREE.Group();
    quill.position.set(Math.sin(a) * r * 1.02, cy + r * 0.5, Math.cos(a) * r * 1.02);
    quill.rotation.set(0, a, 0);
    add(quill, new THREE.BoxGeometry(r * 0.2, r * 0.9, r * 0.03), feather, 0, r * 0.45, 0);
    add(quill, new THREE.BoxGeometry(r * 0.2, r * 0.22, r * 0.035), tip, 0, r * 0.95, 0);
    // (they lean out a little, the way the real thing fans)
    quill.rotateX(0.3);
    J.Head.add(quill);
  }
  // (grave, and attending to what he is saying)
  applyExpression(parts.face, { browDown_L: 0.35, browDown_R: 0.35, eyeSquint_L: 0.15, eyeSquint_R: 0.15 });
  return man;
}

function theCast() {
  if (cast) return cast;
  const h = buildHorse(), man = buildRider();
  // astride it: his hips on its back, a little behind the withers
  man.scale.setScalar(RIDER / SIZE);
  man.position.set(0, 1.41 - 0.85 * (RIDER / SIZE), -0.06);
  man.rotation.set(0, 0, 0);
  h.horse.add(man);
  cast = { ...h, man };
  return cast;
}

/** Who is talking, for the bubble over his head. @type {import('./shout.js').Speaker} */
const SPEAKER = {
  id: 'chief',
  label: 'phone.lines.chief',
  head() {
    if (!cast || !cast.horse.visible) return null;
    return partsOf(cast.man).headMark.getWorldPosition(headAt);
  },
};

/* ---------------- how they carry themselves ---------------- */

/**
 * The horse's legs, tail and ears for this frame, and the man sitting it.
 * @param {number} clock seconds
 * @param {boolean} moving
 * @param {number} neck radians
 * @param {number} chew 0 to 1: how hard it is chewing
 * @param {number} duck 0 to 1: how far he is bent over its neck (to get under a lintel)
 */
function pose(clock, moving, neck, chew, duck) {
  const c = theCast();
  const stride = clock * 9.5;
  c.legs.forEach((leg, i) => {
    // (diagonal pairs together: a trot)
    const s = moving ? Math.sin(stride + (i === 0 || i === 3 ? 0 : Math.PI)) : 0;
    leg.upper.rotation.x = s * 0.5;
    leg.lower.rotation.x = (leg.front ? -1 : 1) * Math.max(0, leg.front ? s : -s) * 0.75;
  });
  c.horse.position.y = moving ? Math.abs(Math.sin(stride)) * 0.035 : 0;
  c.neck.rotation.x = neck + (moving ? Math.sin(stride * 2) * 0.04 : 0);
  // the head hangs from the neck at about a right angle, and works when it is chewing
  c.head.rotation.x = 1.15 - (neck - NECK_UP) * 0.45 + Math.sin(clock * 11) * 0.09 * chew;
  c.tail.rotation.set(0.25 + Math.sin(clock * 1.7) * 0.12, 0, Math.sin(clock * 2.3) * 0.3);
  // (one ear back, now and then: it has heard speeches before)
  c.ears[0].rotation.x = Math.sin(clock * 0.9) > 0.85 ? -0.7 : 0;
  const J = partsOf(c.man).joints;
  for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
    J['UpperLeg' + side].rotation.set(-1.15, 0, way * 0.5);
    J['LowerLeg' + side].rotation.set(1.25, 0, 0);
    // his hands low, on the reins
    J['UpperArm' + side].rotation.set(-0.55, 0, way * 0.1);
    J['LowerArm' + side].rotation.set(-0.95, 0, 0);
  }
  J.Spine.rotation.x = duck * 0.95;
  J.Head.rotation.set(-duck * 0.5, 0, 0);
}

/** Whose desk the horse is standing at (whoever has that seat this period). */
function deskOwner() {
  const seats = S.game.seats;
  return Object.keys(seats).find((id) => seats[id].row === SEAT.row && seats[id].col === SEAT.col) || null;
}

/* ---------------- the visit ---------------- */

function start() {
  const c = theCast();
  const via = breachOpen() ? 'breach' : 'door';
  const mid = (BREACH.x0 + BREACH.x1) / 2;
  visit = { phase: 'in', t: 0, said: 0, path: [], via, ate: undefined, doffed: false, entered: false, from: 0, waited: 0 };
  // in by the hole in the wall, if there is one; if not, by the door like anybody else
  if (via === 'breach') {
    // (a horse does not stop for caution tape: it is down until he has gone again)
    partTape(true);
    c.horse.position.set(mid, 0, ROOM.backZ + 2.6);
    visit.path = [{ x: mid, z: 4.6 }, { x: 0, z: 3.4 }, { x: 0, z: -4.25 }, { ...STAND }];
  } else {
    c.horse.position.set(ROOM.doorX, 0, ROOM.backZ + 2.6);
    visit.path = [{ x: ROOM.doorX, z: ROOM.backZ - 1.0 }, { x: AISLE, z: 3.5 }, { x: AISLE, z: -4.25 }, { ...STAND }];
  }
  c.horse.rotation.set(0, Math.PI, 0);
  c.horse.visible = true;
  pushLog(t('log.chiefComing'));
}

/** @param {Phase} phase */
function next(phase) {
  if (!visit) return;
  visit.phase = phase;
  visit.t = 0;
}

/** One line of the acknowledgement: for as long as he is speaking, nobody else makes a sound. @param {number} line */
function say(line) {
  const v = visit;
  if (!v) return;
  v.said = line + 1;
  visitorSays(SPEAKER, 'chief.lines', line);
  R.hush(S.game, SECONDS.line + 0.6);
  if (line === 0 && sombrerosWorn()) {
    v.doffed = true;
    doffSombreros(true);
    pushLog(t('log.chiefHats'));
  }
}

// The horse helps itself to what is on the desk in front of it.
function graze() {
  const v = visit, owner = deskOwner();
  if (!v || v.ate !== undefined) return;
  v.ate = owner ? R.eatFromDesk(S.game, owner) : null;
  const who = owner ? name(owner) : '';
  pushLog(v.ate ? t('log.chiefHorseEats', { item: t('items.' + v.ate), name: who }) : t('log.chiefHorseNothing', { name: who }));
}

/** @param {number} dt */
function update(dt) {
  const v = visit;
  if (!v || v.phase === 'gone') return;
  const c = theCast();
  // (he is given SECONDS.line for a line, and takes as long over it as he takes: the next one
  // waits for him, and so does the room)
  if (v.phase === 'speak' && v.said > 0) {
    if (paceLine(v, dt, v.said * SECONDS.line, speaking(SPEAKER.id))) R.hush(S.game, 0.6);
  } else v.t += dt;
  const riding = v.phase === 'in' || v.phase === 'out';
  // under the lintel, or the top of the hole: he bends to it, and straightens again
  const opening = ROOM.backZ - c.horse.position.z;
  const duck = riding ? Math.max(0, 1 - Math.abs(opening - 0.1) / 1.4) : 0;
  let neck = NECK_UP, chew = 0;

  if (riding) {
    const there = walkAlong(c.horse, v.path, TROT, dt);
    if (v.via === 'door') setDoorOpen(1);
    // its hooves, for as long as it is on the move: heard from where it is (and not at all while everything is held still)
    const h = heard(c.horse.position, null);
    setLoop(HOOVES, { gain: dt > 0 ? Math.min(1, h.gain) : 0, pan: h.pan, cutoff: 20000, at: 0 });
    if (v.phase === 'in' && c.horse.position.z < ROOM.backZ - 0.6 && !v.entered) {
      v.entered = true;
      pushLog(t(v.via === 'breach' ? 'log.chiefInByHole' : 'log.chiefInByDoor'));
    }
    if (there && v.phase === 'in') {
      v.from = c.horse.rotation.y;
      next('turn');
    } else if (there) leave();
  } else if (v.phase === 'turn') {
    // round to face the class
    const k = Math.min(1, v.t / SECONDS.turn), e = k * k * (3 - 2 * k);
    const turn = Math.atan2(Math.sin(-v.from), Math.cos(-v.from));
    c.horse.rotation.y = v.from + turn * e;
    if (k >= 1) {
      c.horse.rotation.y = 0;
      next('speak');
    }
  } else if (v.phase === 'speak') {
    const line = Math.min(LINES - 1, Math.floor(v.t / SECONDS.line));
    if (line >= v.said) say(line);
    // meanwhile, the horse
    const at = v.t / SECONDS.line;
    const down = Math.max(0, Math.min(1, (at - HORSE.looks) / 0.25)) * Math.max(0, Math.min(1, (HORSE.done + 0.3 - at) / 0.3));
    neck = NECK_UP + (NECK_DOWN - NECK_UP) * down * down * (3 - 2 * down);
    if (at >= HORSE.takes) graze();
    chew = at >= HORSE.takes && at < HORSE.done + 0.6 && v.ate ? 1 : 0;
    // (his right hand to his chest, for the part about his ancestors)
    if (line === 1 || line === 2) {
      const J = partsOf(c.man).joints;
      pose(v.t, false, neck, chew, 0);
      J.UpperArmR.rotation.set(-0.75, 0, 0.55);
      J.LowerArmR.rotation.set(-2.0, 0, 0);
      return;
    }
    if (v.t >= SECONDS.line * LINES) {
      R.hush(S.game, S.game.tuning.hushAfter);
      next('nod');
    }
  } else if (v.phase === 'nod') {
    // to the teacher, wherever they are: once, and slowly
    pose(v.t, false, neck, 0, 0);
    const J = partsOf(c.man).joints;
    const to = Math.atan2(player.x - c.horse.position.x, player.z - c.horse.position.z) - c.horse.rotation.y;
    const look = Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(to), Math.cos(to))));
    const k = Math.min(1, v.t / SECONDS.nod);
    J.Head.rotation.set(Math.sin(Math.max(0, Math.min(1, (k - 0.3) / 0.5)) * Math.PI) * 0.4, look * Math.min(1, k * 4), 0);
    if (k >= 1) {
      pushLog(t('log.chiefGone'));
      // back the way he came
      const mid = (BREACH.x0 + BREACH.x1) / 2;
      v.path = v.via === 'breach'
        ? [{ x: 0, z: -4.25 }, { x: 0, z: 3.4 }, { x: mid, z: 4.6 }, { x: mid, z: ROOM.backZ + 2.6 }]
        : [{ x: AISLE, z: -4.25 }, { x: AISLE, z: 3.5 }, { x: ROOM.doorX, z: ROOM.backZ - 1.0 }, { x: ROOM.doorX, z: ROOM.backZ + 2.6 }];
      next('out');
    }
    return;
  }
  // (standing, it is quiet)
  if (!riding) stopLoop(HOOVES);
  pose(v.t, riding, neck, chew, duck);
}

// Gone, and the class may put its hats back on.
function leave() {
  if (!visit) return;
  visit.phase = 'gone';
  partTape(false);
  stopLoop(HOOVES);
  if (cast) cast.horse.visible = false;
  if (visit.doffed) doffSombreros(false);
  visit.doffed = false;
}

// Asked to go before he has done: he goes, and the room is quiet behind him all the same.
function skip() {
  if (!visit || visit.phase === 'gone') return;
  R.hush(S.game, S.game.tuning.hushAfter);
  visit.said = LINES;
  leave();
}

function reset() {
  if (visit && visit.doffed) doffSombreros(false);
  partTape(false);
  stopLoop(HOOVES);
  visit = null;
  if (cast) cast.horse.visible = false;
}

/** @type {import('./visits.js').Visit} */
export const chief = {
  id: 'chief',
  label: 'phone.lines.chief',
  start,
  update,
  finished: () => !visit || visit.phase === 'gone',
  skip,
  reset,
};

/** For tests and diagnostics. */
export function chiefNow() {
  const c = cast;
  return {
    phase: visit ? visit.phase : null,
    via: visit ? visit.via : null,
    said: visit ? visit.said : 0,
    ate: visit ? visit.ate : undefined,
    desk: deskOwner(),
    doffed: !!visit && visit.doffed,
    horse: c ? { visible: c.horse.visible, x: c.horse.position.x, z: c.horse.position.z, yaw: c.horse.rotation.y, neck: c.neck.rotation.x } : null,
    rider: c ? { lean: partsOf(c.man).joints.Spine.rotation.x, nod: partsOf(c.man).joints.Head.rotation.x, look: partsOf(c.man).joints.Head.rotation.y } : null,
    stand: STAND,
  };
}

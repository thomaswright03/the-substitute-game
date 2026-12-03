// Line 1 of the phone: the motivational speaker. He does not use the door. A supercar comes
// through the back wall (breach.js: the hole stays for the period), stops with its nose among
// the rubble, and out of it gets a bald man in sunglasses and a shirt a size too small, with a
// cigar and no doubts at all. He walks to the front and tells the class, in six lines, how
// broke they are and where they are headed (lecture.js: the first and the last two are always
// the same, the three between are drawn afresh each time); the last line he says pointing at
// the teacher. The class sinks at his first word and stays sunk. Then he walks back, gets in,
// and reverses out the way he came. He is a type, and nobody in particular: he has no name here.
//
// His car has music on. It is heard from the corridor before the car is seen, quiet and
// muffled like the crowd through shut windows; it is at its loudest, and at one particular bar,
// the instant the wall goes; it drops to a fifth of that under his voice, comes back up when he
// has done, and fades with the car as it backs out of sight.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { BREACH, ROOM, STUDENTS } from './data.js';
import { S, name } from './session.js';
import { flashPose, holdPose, scene, world } from './world.js';
import { buildCharacter, characterData, partsOf, setWalking } from './characters.js';
import { applyExpression } from './face.js';
import { walkAlong } from './principal.js';
import { player } from './player.js';
import { flingOut, isRoaming, onTheirFeet, shove } from './roam.js';
import { openBreach, resetBreach, tapeBreach, updateBreach } from './breach.js';
import { studentSays, visitorSays } from './shout.js';
import { guruAskSlot } from './clips.js';
import { emit } from './bus.js';
import { pushLog } from './log.js';
import { lookup, t } from './strings.js';
import { heard, play, seekLoop, setLoop, stopLoop } from './audio.js';
import { QUESTIONS, askSeconds, askerOf, lineSeconds, paceLine, sessionScript, themeStart } from './lecture.js';
import { speaking } from './voice.js';

// The music in his car: "Hitman" by Kevin MacLeod (THIRD_PARTY_NOTICES.md), as cut for the game
// (assets/sfx/guruTheme.mp3: 82 seconds of it, from 45 seconds into the track), or a placeholder
// if no recording is listed under that name.
const THEME = 'guruTheme';
// Seconds into that recording of the downbeat that has to land on the wall going: where the
// quiet stretch and the build give way to the whole band (56.73 seconds into the full track).
const BURST_AT = 11.73;
// how it is heard: from the corridor (as the crowd is through shut windows: crowd.js), at its
// top, and under his voice
const MUSIC = { outside: 0.11, muffled: 520, top: 0.85, under: 0.17, clear: 20000 };
const CAR = { long: 4.0, wide: 1.66, x: (BREACH.x0 + BREACH.x1) / 2 }; // (small, as supercars go: so is everybody in this room)
const NOSE_AT = 2.9; // metres: where its nose stops, well short of the back row
const PARKED = NOSE_AT + CAR.long / 2; // ...which puts its middle here, and its tail still out in the corridor
const FAR = PARKED + 9; // where it comes from, and goes back to
const DOOR_AT = { x: CAR.x - CAR.wide / 2 - 0.5, z: PARKED - 0.35 }; // where he stands, getting out
const FRONT = { x: 0, z: -4.75 }; // where he lectures from
const AISLE = (ROOM.colsX[0] + ROOM.colsX[1]) / 2;
const SECONDS = { coming: 10, revs: 1.4, burst: 1.0, out: 0.9, look: 1.6, in: 0.7, away: 2.2 }; // (`coming`: long enough for the music to be heard on its way; `revs`: how long before the wall the engine is given some)
const HEAVE = 0.75; // seconds from his hands going down to a student to the student leaving them
const STRUT = 2.7; // metres a second
const WHEEL = 0.31; // metres: the radius of one
const JUMP_WITHIN = 3.7; // metres from where the car stops: whoever is this near jumps

/** @typedef {'coming' | 'burst' | 'out' | 'look' | 'walkIn' | 'lecture' | 'walkOut' | 'in' | 'away' | 'gone'} Phase */
/**
 * (`script`: what happens in the session this time, and `beat` which of it is happening now;
 * `pace`: the clock of that beat, held while whoever is speaking has not finished; `end`: when it
 * is over on that clock; `talker`: who is speaking; `askers`: who has asked each question so far;
 * `toss`: the student he is throwing out, and how far he has got with it; `said`: how many turns
 * of his own he has taken: his opening, each answer (or throw), and his verdict. `empty`: whether
 * he found nobody in the room to talk to, once he has got out and looked: null until then.)
 * @type {{phase: Phase, t: number, clock: number, said: number, empty: boolean | null, path: {x: number, z: number}[], script: import('./lecture.js').Beat[], beat: number, begun: boolean, pace: {t: number, waited: number}, end: number, talker: string | null, askers: (string | null)[], toss: {id: string, stage: 'go' | 'heave' | 'back', t: number} | null, thrown: string | null, revved: boolean} | null}
 */
let visit = null;
/** @type {{car: THREE.Group, wheels: THREE.Object3D[], door: THREE.Object3D, man: THREE.Object3D, ember: THREE.MeshStandardMaterial} | null} */
let cast = null;
/** What the car takes up while it is in the room: nothing walks or flies through it. */
const footprint = { minX: CAR.x - CAR.wide / 2 - 0.05, maxX: CAR.x + CAR.wide / 2 + 0.05, minZ: NOSE_AT - 0.05, maxZ: ROOM.backZ, top: 1.1 };
const headAt = new THREE.Vector3();

/* ---------------- the car and the man ---------------- */

/** @param {number} colour @param {number} roughness @param {number} [metalness] */
const paint = (colour, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness });

/**
 * A slab cut to a side view (`outline`: points along the car and up) and `wide` across.
 * @param {[number, number][]} outline
 * @param {number} wide
 */
function slab(outline, wide) {
  const shape = new THREE.Shape();
  outline.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: wide, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
  // (drawn along x and pushed out along z: lay it along the car, across its width)
  geo.translate(0, 0, -wide / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

// A supercar of no make at all: long, low and wide, in two blues, with nothing written on it.
// It is built nose toward +z.
function buildCar() {
  const g = new THREE.Group();
  g.name = 'supercar';
  const dark = paint(0x1d55c4, 0.24, 0.45), pale = paint(0x0d1a3a, 0.25, 0.5), glass = paint(0x0b0e12, 0.08, 0.7);
  const black = paint(0x101114, 0.7), rim = paint(0xc9ccd1, 0.25, 0.9);
  /** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
  const add = (parent, geo, material, x, y, z) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    parent.add(mesh);
    return mesh;
  };
  const L = CAR.long / 2, W = CAR.wide;
  // the body: a wedge, nose down
  add(g, slab([[-L + 0.1, 0.17], [L - 0.12, 0.17], [L, 0.3], [L - 0.5, 0.5], [0.7, 0.62], [-1.2, 0.72], [-L + 0.05, 0.72], [-L, 0.36]], W - 0.1), dark, 0, 0, 0);
  // the cabin: all glass, set well back
  add(g, slab([[0.85, 0.6], [0.25, 0.98], [-0.5, 1.03], [-1.35, 0.7]], W - 0.44), glass, 0, 0, 0);
  add(g, new THREE.BoxGeometry(0.44, 0.03, 0.8), dark, 0, 1.04, -0.14);
  // the paler flanks, and the scoop behind each door
  for (const side of [-1, 1]) {
    add(g, new THREE.BoxGeometry(0.03, 0.3, 2.0), pale, side * (W / 2 - 0.02), 0.46, -0.4);
    add(g, new THREE.BoxGeometry(0.05, 0.2, 0.4), black, side * (W / 2 - 0.02), 0.52, -1.05);
  }
  // a mouth, lamps, a wing, and the pipes
  add(g, new THREE.BoxGeometry(0.8, 0.12, 0.05), black, 0, 0.3, L - 0.05);
  const lamps = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeaff, emissiveIntensity: 2.2, roughness: 0.3 });
  const tails = new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 1.6, roughness: 0.4 });
  for (const side of [-1, 1]) add(g, new THREE.BoxGeometry(0.34, 0.05, 0.05), lamps, side * 0.55, 0.42, L - 0.2).castShadow = false;
  add(g, new THREE.BoxGeometry(W - 0.5, 0.045, 0.04), tails, 0, 0.62, -L - 0.03).castShadow = false;
  add(g, new THREE.BoxGeometry(W - 0.3, 0.035, 0.34), dark, 0, 0.9, -L + 0.28);
  for (const side of [-1, 1]) add(g, new THREE.BoxGeometry(0.05, 0.2, 0.2), dark, side * 0.55, 0.8, -L + 0.3);
  for (const side of [-1, 1]) add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.12, 12).rotateX(Math.PI / 2), rim, side * 0.16, 0.3, -L - 0.03);
  // the wheels
  const wheels = [];
  for (const z of [1.25, -1.2]) {
    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      add(wheel, new THREE.CylinderGeometry(WHEEL, WHEEL, 0.27, 22).rotateZ(Math.PI / 2), black, 0, 0, 0);
      add(wheel, new THREE.CylinderGeometry(0.2, 0.2, 0.28, 10).rotateZ(Math.PI / 2), rim, 0, 0, 0);
      wheel.position.set(side * (W / 2 - 0.15), WHEEL, z);
      g.add(wheel);
      wheels.push(wheel);
      // (and the arch of the wing over it)
      add(g, new THREE.CylinderGeometry(WHEEL + 0.08, WHEEL + 0.08, 0.36, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), dark, side * (W / 2 - 0.17), WHEEL - 0.02, z);
    }
  }
  // the driver's door: on the left (the car's +x), hung from its front edge
  const door = new THREE.Group();
  add(door, new THREE.BoxGeometry(0.035, 0.34, 1.02), pale, 0, 0, -0.51);
  add(door, new THREE.BoxGeometry(0.03, 0.3, 0.9), glass, -0.01, 0.3, -0.5);
  door.position.set(W / 2 + 0.005, 0.47, 0.4);
  g.add(door);
  g.rotation.y = Math.PI; // nose toward the board
  g.visible = false;
  scene.add(g);
  return { car: g, wheels, door };
}

// The man himself: bald, sunglasses, a tight black shirt, a cigar, and the build of somebody who
// counts his press-ups out loud.
function buildMan() {
  const man = buildCharacter({
    id: 'guru', type: null, seated: false,
    look: { skin: 0xc79a72, hair: 0x1b1b1b, style: 'bald', shirt: 0x17181c, pants: 0x2a2d35, shoes: 0x0f0f11, headScale: 0.8 },
  });
  man.name = 'motivationalSpeaker';
  man.scale.setScalar(1.22);
  const J = partsOf(man).joints;
  J.Spine.scale.set(1.2, 1, 1.12);
  const { radius: r, centreY: cy } = partsOf(man).headBall;
  /** @param {THREE.BufferGeometry} geo @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
  const wear = (geo, material, x, y, z) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.raycast = () => {};
    J.Head.add(mesh);
    return mesh;
  };
  // the sunglasses: two dark lenses, a bridge, and arms back to the ears
  const shades = paint(0x08090b, 0.12, 0.7);
  const eyeY = cy + r * 0.14;
  for (const side of [-1, 1]) {
    wear(new THREE.BoxGeometry(r * 0.7, r * 0.42, r * 0.16), shades, side * r * 0.42, eyeY, r * 1.1);
    wear(new THREE.BoxGeometry(r * 0.05, r * 0.07, r * 1.15), shades, side * r * 0.92, eyeY + r * 0.08, r * 0.55);
  }
  wear(new THREE.BoxGeometry(r * 0.3, r * 0.09, r * 0.12), shades, 0, eyeY + r * 0.12, r * 1.1);
  // the cigar, in the corner of his mouth, lit
  const cigar = wear(new THREE.CylinderGeometry(r * 0.085, r * 0.095, r * 1.1, 10).rotateX(Math.PI / 2), paint(0x3d2413, 0.85), r * 0.42, cy - r * 0.5, r * 1.38);
  cigar.rotation.set(0.18, 0.3, 0);
  const ember = new THREE.MeshStandardMaterial({ color: 0xff5a1a, emissive: 0xff4a10, emissiveIntensity: 2, roughness: 0.6 });
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.08, r * 0.08, r * 0.08, 10).rotateX(Math.PI / 2), ember);
  tip.position.set(0, 0, r * 0.56);
  tip.raycast = () => {};
  cigar.add(tip);
  // (he is pleased with himself)
  applyExpression(partsOf(man).face, { mouthSmile_L: 0.5, mouthSmile_R: 0.2, browDown_L: 0.4, browDown_R: 0.4 });
  man.visible = false;
  scene.add(man);
  return { man, ember };
}

function theCast() {
  if (!cast) cast = { ...buildCar(), ...buildMan() };
  return cast;
}

/** Who is talking, for the bubble over his head. @type {import('./shout.js').Speaker} */
const SPEAKER = {
  id: 'guru',
  label: 'phone.lines.speaker',
  head() {
    if (!cast || !cast.man.visible) return null;
    return partsOf(cast.man).headMark.getWorldPosition(headAt);
  },
};

/* ---------------- the room makes way ---------------- */

/** @param {boolean} on the car is standing in the room */
function takeUpRoom(on) {
  for (const list of [world.boxColliders, world.solids]) {
    const i = list.indexOf(footprint);
    if (on && i < 0) list.push(footprint);
    else if (!on && i >= 0) list.splice(i, 1);
  }
}

// Nobody is under it when it stops: the teacher and anybody on their feet are put to one side.
function clearTheWay() {
  const inWay = (/** @type {number} */ x, /** @type {number} */ z) => z > NOSE_AT - 0.5 && Math.abs(x - CAR.x) < CAR.wide / 2 + 0.45;
  if (!player.seated && inWay(player.x, player.z)) player.x = CAR.x + (player.x < CAR.x ? -1 : 1) * (CAR.wide / 2 + 0.5);
  for (const s of onTheirFeet()) {
    if (inWay(s.x, s.z)) shove(s.id, (s.x < CAR.x ? -1 : 1) * (CAR.wide / 2 + 0.5 - Math.abs(s.x - CAR.x)), 0);
  }
}

/** @param {number} z where the middle of the car is @param {number} rolled metres its wheels have turned through */
function placeCar(z, rolled) {
  const c = theCast();
  c.car.position.set(CAR.x, 0, z);
  for (const wheel of c.wheels) wheel.rotation.x = rolled / WHEEL;
}

/** @param {THREE.Object3D} man @param {number} x @param {number} z */
function face(man, x, z) {
  man.rotation.y = Math.atan2(x - man.position.x, z - man.position.z);
}

/** The students who are in the room to hear it. */
function listeners() {
  return STUDENTS.filter((s) => !S.game.students[s.id].removed).map((s) => s.id);
}

/* ---------------- the visit ---------------- */

/** @param {string} key */
function lines(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

function start() {
  const c = theCast();
  visit = { phase: 'coming', t: 0, clock: 0, said: 0, empty: null, path: [], script: sessionScript(luck), beat: 0, begun: false, pace: { t: 0, waited: 0 }, end: 0, talker: null, askers: [], toss: null, thrown: null, revved: false };
  c.car.visible = true;
  c.man.visible = false;
  c.door.rotation.y = 0;
  placeCar(FAR, 0);
  music();
  pushLog(t('log.guruComing'));
}

// What is heard of the music in his car, for where the visit has got to.
function music() {
  const v = visit;
  if (!v || v.phase === 'gone' || !S.running) {
    stopLoop(THEME);
    return;
  }
  const car = theCast().car.position;
  let gain = MUSIC.top, cutoff = MUSIC.clear;
  if (v.phase === 'coming') {
    // out in the corridor, and getting nearer
    gain = MUSIC.outside * (0.5 + 0.5 * Math.min(1, v.t / SECONDS.coming));
    cutoff = MUSIC.muffled;
  } else if (v.phase === 'lecture' || v.phase === 'look') gain = MUSIC.under;
  else if (v.phase === 'away') {
    // going with the car: quieter as it backs away, and through the wall again once it is out
    const k = Math.min(1, v.t / SECONDS.away);
    gain = MUSIC.top * (1 - k) ** 1.5;
    cutoff = MUSIC.clear * (MUSIC.muffled / MUSIC.clear) ** Math.min(1, k * 2.5);
  }
  // (it starts far enough into itself for the bar that matters to arrive with the car)
  setLoop(THEME, { gain: S.paused ? 0 : gain, pan: heard(car, null).pan * 0.5, cutoff, at: themeStart(BURST_AT, SECONDS.coming) });
}

/** Where in its recording the music is meant to be now (for the tests): the same clock the car keeps. */
function themeAt() {
  const v = visit;
  if (!v || v.phase === 'gone') return null;
  return v.phase === 'coming' ? themeStart(BURST_AT, SECONDS.coming) + v.clock : BURST_AT + v.clock - SECONDS.coming;
}

/** @param {Phase} phase */
function next(phase) {
  if (!visit) return;
  visit.phase = phase;
  visit.t = 0;
}

function crash() {
  openBreach();
  // (the bar that was chosen for this, on the dot, whatever the frames have been doing meanwhile)
  seekLoop(THEME, BURST_AT);
  const at = { x: CAR.x, z: ROOM.backZ - 0.5 };
  play('crash', { from: at });
  play('glass', { from: at });
  pushLog(t('log.guruCrash'));
  // whoever is near where it stops jumps
  let i = 0;
  for (const id of listeners()) {
    const g = world.students[id];
    if (Math.hypot(g.position.x - CAR.x, g.position.z - NOSE_AT) > JUMP_WITHIN) continue;
    flashPose(id, 'shake', 0.8);
    play('gasp', { from: g.position, who: id, delay: 0.05 + i++ * 0.08 });
  }
}

/**
 * Whether anybody is in the room for him to talk to, as he gets out of his car: anybody at all
 * who has not gone, is not sitting in the timeout corner, and has not been laid out. (Somebody
 * who is only out of their seat is somebody: they hear what he has to say, as they always did.)
 */
function anybodyThere() {
  return STUDENTS.some((s) => {
    const st = S.game.students[s.id];
    return !st.removed && !st.detained && world.students[s.id].visible && !S.floored.has(s.id);
  });
}

/** The words of one beat of the session ('' for the one that has none). @param {import('./lecture.js').Beat} beat */
function wordsOf(beat) {
  if (beat.by === 'speaker') return lines(beat.key)[beat.line] || '';
  return beat.by === 'student' ? lines('guru.questions')[beat.question] || '' : '';
}

/** Everybody who could put a hand up and ask him something: in the room, in their seat, and able to speak. */
function couldAsk() {
  return STUDENTS.filter((s) => {
    const st = S.game.students[s.id];
    return !st.removed && !st.detained && !st.atDesk && world.students[s.id].visible && !S.floored.has(s.id) && !isRoaming(s.id);
  }).map((s) => s.id);
}

// The next thing in the session begins: he speaks (and the class takes it), a hand goes up and
// its owner asks, or he sets off down the room toward whoever has just asked the wrong thing.
function beginBeat() {
  const v = visit;
  if (!v) return;
  const beat = v.script[v.beat], c = theCast();
  v.begun = true;
  v.pace.t = v.pace.waited = 0;
  v.talker = null;
  if (beat.by === 'speaker') {
    v.end = lineSeconds(wordsOf(beat));
    v.talker = SPEAKER.id;
    v.said++;
    // (the bubble stays up for as long as the line takes him)
    visitorSays(SPEAKER, beat.key, beat.line, v.end);
    R.shame(S.game, S.game.tuning.lectureShame);
    return;
  }
  if (beat.by === 'student') {
    const who = askerOf(beat.question, couldAsk(), v.askers);
    v.askers.push(who);
    if (!who) {
      // (nobody is left to ask it: he goes without the question, and without answering it)
      v.beat += 2;
      v.begun = false;
      return;
    }
    v.end = askSeconds(wordsOf(beat));
    v.talker = who;
    flashPose(who, 'hand', v.end + 0.5);
    // (it is recorded in the voice of the student whose question it is: anybody else is the placeholder voice)
    studentSays(who, 'guru.questions', beat.question, { slot: who === QUESTIONS[beat.question].asker ? guruAskSlot(beat.question) : null });
    return;
  }
  // the question he does not answer: he goes to whoever asked it
  const who = v.askers[v.askers.length - 1];
  v.said++;
  R.shame(S.game, S.game.tuning.lectureShame);
  v.end = Infinity;
  if (!who || S.game.students[who].removed) {
    v.beat++;
    v.begun = false;
    return;
  }
  const at = world.students[who].position;
  // (beside their desk, on the side toward the middle of the room)
  const beside = at.x + (at.x > 0 ? -0.62 : 0.62);
  v.toss = { id: who, stage: 'go', t: 0 };
  v.path = [{ x: beside, z: FRONT.z + 0.6 }, { x: beside, z: at.z }];
  setWalking(c.man, true);
}

// He throws a student out: down the room to them, both hands, up and over, and back to the front.
/** @param {NonNullable<typeof visit>} v @param {number} dt */
function toss(v, dt) {
  const tz = v.toss, c = theCast();
  if (!tz) return;
  const J = partsOf(c.man).joints, g = world.students[tz.id];
  tz.t += dt;
  if (tz.stage === 'go') {
    if (!walkAlong(c.man, v.path, STRUT * 1.15, dt)) return;
    setWalking(c.man, false);
    face(c.man, g.position.x, g.position.z);
    flashPose(tz.id, 'dread', HEAVE + 0.3);
    tz.stage = 'heave';
    tz.t = 0;
  } else if (tz.stage === 'heave') {
    const k = Math.min(1, tz.t / HEAVE), up = k < 0.45 ? 0 : (k - 0.45) / 0.55;
    for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
      J['UpperArm' + side].rotation.set(-0.9 - up * 2.0, 0, way * 0.25);
      J['LowerArm' + side].rotation.set(-0.6 + up * 0.5, 0, 0);
    }
    J.Spine.rotation.x = 0.35 * (1 - up);
    if (k < 1) return;
    J.Spine.rotation.x = 0;
    // out of his hands: through the air to the nearest window, and through it
    if (R.throwOut(S.game, tz.id)) {
      flingOut(tz.id, { x: g.position.x, z: g.position.z });
      v.thrown = tz.id;
      pushLog(t('log.guruThrows', { name: name(tz.id) }));
      emit('rulesChanged');
    }
    tz.stage = 'back';
    tz.t = 0;
    setWalking(c.man, true);
    v.path = [{ x: c.man.position.x, z: FRONT.z + 0.6 }, { ...FRONT }];
  } else if (walkAlong(c.man, v.path, STRUT, dt)) {
    setWalking(c.man, false);
    c.man.rotation.y = 0; // facing the class again, as if nothing had happened
    v.toss = null;
    v.beat++;
    v.begun = false;
  }
}

// The session, every frame of it: whatever is happening now goes on, and when it is over the
// next thing begins. Returns true once he has said his last word.
/** @param {NonNullable<typeof visit>} v @param {number} dt */
function session(v, dt) {
  while (!v.begun && v.beat < v.script.length) beginBeat();
  if (v.beat >= v.script.length) return true;
  const beat = v.script[v.beat], c = theCast(), J = partsOf(c.man).joints;
  // the class sinks at his first word, and stays sunk for as long as he keeps them: all but
  // whoever has a hand up, and whoever is on their way out of a window
  for (const id of listeners()) if (id !== v.talker && id !== v.thrown && !(v.toss && v.toss.id === id)) holdPose(id, 'deflated', 0.8);
  if (beat.by === 'throw') {
    toss(v, dt);
    return false;
  }
  // (each line is said to its end before the next thing starts: lecture.js)
  paceLine(v.pace, dt, v.end, !!v.talker && speaking(v.talker));
  if (beat.by === 'student' && v.talker) {
    // he points at whoever has their hand up, and hears them out
    const g = world.students[v.talker];
    face(c.man, g.position.x, g.position.z);
    J.UpperArmR.rotation.set(-1.35, 0, -0.05);
    J.LowerArmR.rotation.set(-0.1, 0, 0);
  } else if (beat.by === 'speaker' && beat.key === 'guru.outro') {
    // the last of it is for the class, about the teacher: he turns, and points
    face(c.man, player.x, player.z);
    J.UpperArmR.rotation.set(-1.5, 0, -0.05);
    J.LowerArmR.rotation.set(-0.05, 0, 0);
  } else {
    // counting it off on the air, one hand and then the other
    c.man.rotation.y = 0;
    const count = Math.sin(v.t * 5.2);
    J.UpperArmR.rotation.set(-0.9 - Math.max(0, count) * 0.5, 0, -0.25);
    J.LowerArmR.rotation.set(-1.1 + Math.max(0, count) * 0.6, 0, 0);
    J.UpperArmL.rotation.set(-0.5 - Math.max(0, -count) * 0.4, 0, 0.3);
    J.LowerArmL.rotation.set(-1.2 + Math.max(0, -count) * 0.5, 0, 0);
  }
  if (v.pace.t >= v.end) {
    v.beat++;
    v.begun = false;
  }
  return false;
}

/** @param {number} dt */
function update(dt) {
  const v = visit;
  if (!v || v.phase === 'gone') return;
  // (no period is being played: he holds still, and the music stops)
  if (!S.running) {
    music();
    return;
  }
  const c = theCast();
  const J = partsOf(c.man).joints;
  v.t += dt;
  v.clock += dt;
  updateBreach(dt);
  partsOf(c.man).mixer.update(dt);
  // (the walk swings his arms; what else they do is put back to rest here, and done again below)
  J.UpperArmR.rotation.set(J.UpperArmR.rotation.x, 0, -0.14);
  J.UpperArmL.rotation.set(J.UpperArmL.rotation.x, 0, 0.14);
  c.ember.emissiveIntensity = 1.6 + Math.sin(v.t * 9) * 0.6;

  if (v.phase === 'coming') {
    // heard, and not seen: it is on the far side of the wall until it is not
    const k = Math.min(1, v.t / SECONDS.coming);
    placeCar(FAR + (ROOM.backZ + CAR.long / 2 - FAR) * k * k, v.t * 14);
    if (!v.revved && v.t >= SECONDS.coming - SECONDS.revs) {
      v.revved = true;
      play('engine', { from: { x: CAR.x, z: ROOM.backZ + 2 } });
    }
    if (k >= 1) {
      crash();
      next('burst');
    }
  } else if (v.phase === 'burst') {
    // through the wall and hard on the brakes
    const k = Math.min(1, v.t / SECONDS.burst), e = 1 - (1 - k) * (1 - k);
    const from = ROOM.backZ + CAR.long / 2;
    placeCar(from + (PARKED - from) * e, 21 + e * 4);
    c.car.rotation.x = -Math.sin(k * Math.PI) * 0.035; // (it dips on its nose)
    clearTheWay();
    if (k >= 1) {
      c.car.rotation.x = 0;
      takeUpRoom(true);
      play('slam', { from: DOOR_AT, delay: 0.35 });
      next('out');
    }
  } else if (v.phase === 'out') {
    // the door swings up and out, and there he is
    const k = Math.min(1, v.t / SECONDS.out);
    c.door.rotation.y = -Math.min(1, k * 2.2) * 1.15;
    if (k > 0.45 && !c.man.visible) {
      c.man.visible = true;
      c.man.position.set(DOOR_AT.x, 0, DOOR_AT.z);
      face(c.man, AISLE, 0);
      // (this is the moment it is settled: a room that empties later is lectured as far as it goes)
      v.empty = !anybodyThere();
      pushLog(t(v.empty ? 'log.guruNobody' : 'log.guruOut'));
    }
    if (k >= 1 && v.empty) {
      c.door.rotation.y = 0;
      v.begun = false;
      next('look');
    } else if (k >= 1) {
      c.door.rotation.y = 0;
      setWalking(c.man, true);
      v.path = [{ x: AISLE, z: 3.3 }, { x: AISLE, z: -4.2 }, { ...FRONT }];
      next('walkIn');
    }
  } else if (v.phase === 'look') {
    // nobody to talk to. He does not leave his car's side: he looks the room over, one way and
    // then the other, says the one thing he has to say about it, and gets back in
    face(c.man, 0, -2);
    if (!v.begun) {
      J.Head.rotation.y = Math.sin(Math.min(1, v.t / SECONDS.look) * Math.PI * 2) * 0.85;
      if (v.t >= SECONDS.look) {
        v.begun = true;
        v.pace.t = v.pace.waited = 0;
        v.end = askSeconds(lines('guru.empty')[0] || '');
        visitorSays(SPEAKER, 'guru.empty', 0, v.end);
      }
    } else {
      // (said with a shrug: both hands out, and the corners of his mouth are his own business)
      J.Head.rotation.y = 0;
      const shrug = Math.min(1, v.pace.t / 0.3);
      J.UpperArmR.rotation.set(-0.45 * shrug, 0, -0.14 - 0.4 * shrug);
      J.LowerArmR.rotation.set(-1.25 * shrug, 0, 0);
      J.UpperArmL.rotation.set(-0.45 * shrug, 0, 0.14 + 0.4 * shrug);
      J.LowerArmL.rotation.set(-1.25 * shrug, 0, 0);
      // (to the end of it, however long his recording of it runs: lecture.js)
      paceLine(v.pace, dt, v.end, speaking(SPEAKER.id));
      if (v.pace.t >= v.end) {
        J.LowerArmR.rotation.set(0, 0, 0);
        J.LowerArmL.rotation.set(0, 0, 0);
        face(c.man, CAR.x, DOOR_AT.z);
        next('in');
      }
    }
  } else if (v.phase === 'walkIn') {
    if (walkAlong(c.man, v.path, STRUT, dt)) {
      setWalking(c.man, false);
      c.man.rotation.y = 0; // facing the class
      next('lecture');
    }
  } else if (v.phase === 'lecture') {
    if (session(v, dt)) {
      pushLog(t('log.guruDone'));
      setWalking(c.man, true);
      v.path = [{ x: AISLE, z: -4.2 }, { x: AISLE, z: 3.3 }, { ...DOOR_AT }];
      next('walkOut');
    }
  } else if (v.phase === 'walkOut') {
    if (walkAlong(c.man, v.path, STRUT, dt)) {
      setWalking(c.man, false);
      face(c.man, CAR.x, DOOR_AT.z);
      next('in');
    }
  } else if (v.phase === 'in') {
    const k = Math.min(1, v.t / SECONDS.in);
    c.door.rotation.y = -Math.sin(k * Math.PI) * 1.15;
    if (k > 0.5) c.man.visible = false;
    if (k >= 1) {
      c.door.rotation.y = 0;
      takeUpRoom(false);
      play('slam', { from: DOOR_AT });
      play('engine', { from: { x: CAR.x, z: ROOM.backZ } });
      next('away');
    }
  } else if (v.phase === 'away') {
    // backwards, out through the hole it made
    const k = Math.min(1, v.t / SECONDS.away);
    placeCar(PARKED + (FAR - PARKED) * k * k, 25 - k * k * 9 * 3);
    if (k >= 1) leave();
  }
  music();
}

// Gone: the car and the man with it. The hole stays, taped off.
function leave() {
  if (!visit) return;
  const c = theCast();
  tapeBreach();
  c.car.visible = false;
  c.man.visible = false;
  setWalking(c.man, false);
  takeUpRoom(false);
  visit.phase = 'gone';
  // (what is left of the music dies away in a moment)
  stopLoop(THEME);
  pushLog(t('log.guruGone'));
}

// Sent on his way before he has done: the wall is broken all the same, and the class has had
// the rest of the lecture taken as read.
function skip() {
  if (!visit || visit.phase === 'gone') return;
  openBreach(true);
  // (a room with nobody in it to talk to has had nothing said to it, and nothing is taken as said)
  if (visit.empty ?? !anybodyThere()) {
    visit.empty = true;
    leave();
    return;
  }
  // (what he had still to say is taken as said; nobody else is thrown anywhere)
  const turns = visit.script.filter((beat) => beat.by !== 'student').length;
  for (let turn = visit.said; turn < turns; turn++) R.shame(S.game, S.game.tuning.lectureShame);
  visit.said = turns;
  visit.toss = null;
  leave();
}

function reset() {
  visit = null;
  stopLoop(THEME);
  takeUpRoom(false);
  resetBreach();
  if (!cast) return;
  cast.car.visible = false;
  cast.man.visible = false;
  setWalking(cast.man, false);
}

/** @type {import('./visits.js').Visit} */
export const guru = {
  id: 'speaker',
  label: 'phone.lines.speaker',
  start,
  update,
  finished: () => !visit || visit.phase === 'gone',
  skip,
  reset,
};

/** The dice that pick which questions he is asked (a test may load them). */
let luck = Math.random;

/** Loads the dice (for tests): which three questions come up, and in what order. @param {() => number} rng */
export function guruLuck(rng) {
  luck = rng;
}

/** For tests and diagnostics. */
export function guruNow() {
  const c = cast;
  return {
    phase: visit ? visit.phase : null,
    said: visit ? visit.said : 0,
    // (whether he found nobody to talk to: null until he has got out and looked)
    empty: visit ? visit.empty : null,
    // (the session: each thing that happens in it, which of them is happening now, who has asked what, and who has gone out of a window)
    // (who could be given a question this moment: in their seat, and able to ask it)
    couldAsk: couldAsk(),
    script: visit ? visit.script.map((beat) => ({ by: beat.by, question: 'question' in beat ? beat.question : null, text: wordsOf(beat) })) : [],
    beat: visit ? visit.beat : 0,
    askers: visit ? [...visit.askers] : [],
    thrown: visit ? visit.thrown : null,
    tossing: visit && visit.toss ? visit.toss.stage : null,
    // the music in the car: where in its recording it is meant to be, and the bar that lands on the wall
    theme: { at: themeAt(), burst: BURST_AT, start: themeStart(BURST_AT, SECONDS.coming), coming: SECONDS.coming },
    car: c ? { visible: c.car.visible, x: c.car.position.x, z: c.car.position.z, door: c.door.rotation.y } : null,
    man: c ? { visible: c.man.visible, x: c.man.position.x, z: c.man.position.z, yaw: c.man.rotation.y, walking: !!characterData(c.man).walking, arm: partsOf(c.man).joints.UpperArmR.rotation.x } : null,
    footprint: world.boxColliders.includes(footprint) ? { ...footprint } : null,
    spots: { front: FRONT, door: DOOR_AT, nose: NOSE_AT },
  };
}

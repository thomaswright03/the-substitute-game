// Steve's flute solo. It is on the regular teacher's sheet, so once attendance is done the game
// asks for it: "Steve, come on up." He walks to the front, the teacher sits down at their desk
// (and is not getting up again until it is over), and he plays. Then: silence. Then the class
// laughs at him, and goes on laughing. Then the principal comes in with a bag of rotten tomatoes
// for every student, and they all let him have it, the principal too: Steve puts his arms up,
// for all the good it does, and every tomato leaves its mark where it lands, on him or on the
// floor. There is a box of them for the teacher too, tossed onto their desk as he comes in: for
// as long as the class is throwing, the throw key sends one wherever the teacher is looking.
// The principal gathers the bags, stops at the end of the row (in plain sight of the
// teacher's chair), tells Steve what he is, and leaves.
// Steve goes back to his seat splattered, and stays that way.
// It doesn't start until everybody who is still in the room is in their seat and behaving: the
// whole class is wanted for it.
// And if there is no class (every one of them gone: out of a window, to the principal's office,
// shot), he plays to an empty room. Nobody laughs, because nobody is there to. The principal
// comes in all the same and does the whole class's throwing himself, at the rate of a machine
// gun, before he tells Steve what he is and goes.
import * as THREE from 'three';
import * as R from './rules.js';
import { ROOM, STAGE, STUDENTS, TEACHER_DESK } from './data.js';
import { S, name } from './session.js';
import { camera, ensurePrincipal, scene, world } from './world.js';
import { deskPosition } from './scene.js';
import { partsOf, setWalking } from './characters.js';
import { onTheirFeet, reachedStage } from './roam.js';
import { walkAlong } from './principal.js';
import { camForward, player } from './player.js';
import { handAction } from './hands.js';
import { callsByVoice, onCallKey, onPhrase } from './call.js';
import { play, startBed } from './audio.js';
import { bedSize } from './bed.js';
import { speak } from './voice.js';
import { PRINCIPAL_VOICE } from './clips.js';
import { canvasTexture } from './textures.js';
import { el, setText } from './dom.js';
import { keyLabel } from './keys.js';
import { pushLog } from './log.js';
import { listNames, t } from './strings.js';
import { emit } from './bus.js';

const WHO = 'steve';
/** Seconds each part of it lasts (the walks take as long as they take). */
const SECONDS = { play: 8, hush: 5, laugh: 6, pelt: 13.5, verdict: 3.6 };
// The teacher is in their chair and he is at the front: this much silence, and then he plays.
const BREATH = 1.5;
// with nobody else in the room, the principal on his own: a shorter burst, and a great deal faster
const ALONE = { pelt: 5.25, every: 0.085, perFrame: 4 };
const BETWEEN_ROWS = (ROOM.rowsZ[0] + 0.65 + ROOM.rowsZ[1] - 0.36) / 2;
const DOOR = { x: ROOM.doorX, z: ROOM.backZ - 0.3 };
const DESKS = { x: 0, z: (ROOM.rowsZ[0] + ROOM.rowsZ[1]) / 2 };
const THROW_FROM = { x: 3.3, z: STAGE.z + 1.5 }; // where the principal plants himself to throw
// Where he stops to tell Steve what he is: at the wall end of the aisle between the rows, where
// he has just picked up the last bag. From the teacher's chair that is a clear look down the side
// of the room, with no desk and nobody's head between (by the door, where he used to say it, he
// stood behind the whole of the first column).
const VERDICT_AT = { x: -ROOM.halfWidth + 0.7, z: BETWEEN_ROWS };
const AISLE_BY_WALL = { x: -ROOM.halfWidth + 0.75, z: ROOM.backZ - 2.6 }; // ...and his way from there to the door
// about how long the principal takes to get the bags round (he walks it at 3.2 m/s)
// The class goes on laughing from the end of the silence until the principal has his say: one
// continuous bed of it (audio.js), which breathes with the scene. How loud it is at each stage,
// as a share of full; how much a tomato landing on him lifts it, and for how long; and how long
// between one student's laugh ringing out over the rest and the next.
const LAUGH = { opens: 0.8, bags: 0.86, pelt: [0.86, 1], collect: 0.92, lift: 0.28, swell: 0.4, dies: 0.9, burst: [1.3, 2.4] };
// The class boos him as well as laughing: a second bed under the first, this loud beside it (it
// rises and falls with the laughter, and ends with it). There is no booing until there is a
// recording of some (assets/sfx: `boo`).
const BOO = 0.6;
// The teacher's own box, on their desk (this far from the middle of its top), and their throwing:
// how long the box is in the air on its way there, how soon after one tomato the next can go, and
// how near Steve the line of the throw has to pass to count as on him.
const BOX_AT = { x: TEACHER_DESK.x + 0.1, y: 0.76, z: TEACHER_DESK.z + 0.2 };
const MINE = { flight: 0.7, every: 0.3, wide: 0.45, from: 0.35, low: 0.22 };
const TOMATOES = 30; // in the air at once, at most
const MARKS = 48; // splash marks that stay on him
const FLOOR_MARKS = 40; // ...and on the floor round him
const MISSES = 0.24; // the share of tomatoes that go wide
const SAUCE = new THREE.Color(0xb3160e);

/** @typedef {'off' | 'offer' | 'coming' | 'play' | 'hush' | 'laugh' | 'bags' | 'pelt' | 'collect' | 'verdict' | 'leave' | 'done'} Stage */
/** A tomato in the air (`by`: who threw it: a student's id, 'principal' or 'teacher'). @typedef {{mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, t: number, dur: number, zone: Zone | null, by: string}} Flying */
/** Where on him a tomato lands. @typedef {'head' | 'chest' | 'legs' | 'left' | 'right'} Zone */
/** How he holds his arms up against them: how far forward and how far apart his upper arms are, how bent his elbows, how hunched he is. @typedef {{up: number, out: number, bend: number, hunch: number, side: number}} Guard */

/** Where his arms go to cover each place he has just been hit (always a tomato too late). @type {Record<Zone, Guard>} */
const GUARDS = {
  head: { up: -2.35, out: 0.35, bend: -1.6, hunch: 0.05, side: 0 },
  chest: { up: -1.9, out: 0.25, bend: -1.9, hunch: 0.14, side: 0 },
  legs: { up: -1.4, out: 0.3, bend: -1.2, hunch: 0.3, side: 0 },
  left: { up: -2.05, out: 0.45, bend: -1.5, hunch: 0.1, side: 0.55 },
  right: { up: -2.05, out: 0.45, bend: -1.5, hunch: 0.1, side: -0.55 },
};

const show = {
  /** @type {Stage} */
  stage: 'off',
  t: 0, // seconds into this stage
  clock: 0, // seconds into the show
  quiet: 0, // seconds the teacher has been in their chair with him waiting at the front, before he starts
  /** @type {{x: number, z: number}[]} the principal's path */
  path: [],
  /** @type {Map<string, number>} when each thrower throws next (seconds into the pelting), by id ('principal' for him) */
  next: new Map(),
  /** @type {Map<string, number>} each thrower's arm: seconds since they let go */
  arms: new Map(),
  /** @type {Flying[]} */
  flying: [],
  thrown: 0,
  hits: 0,
  // Steve, on his feet under fire: where his arms are, where they are going (to cover the place
  // the last one landed), and how hard he is flinching from it
  guard: { ...GUARDS.head },
  /** @type {Zone} */
  covering: 'head',
  flinch: 0,
  /** @type {import('./audio.js').Bed | null} the class laughing, for as long as it does */
  laughs: null,
  /** @type {import('./audio.js').Bed | null} ...and booing, under it */
  boos: null,
  // the teacher's box: seconds since the principal let go of it (-1: there is none), where he threw
  // it from, how many the teacher has thrown out of it and how many of those were on him, and
  // when (by the show's clock) the next can go
  box: -1,
  boxFrom: new THREE.Vector3(),
  mine: 0,
  mineHits: 0,
  mineAt: 0,
  loud: 0, // how loud a full laugh is with this many of them in the room
  excite: 0, // how worked up they are by what has just landed on him, 0 to 1
  burstAt: 0, // when (by the show's clock) somebody's laugh may next ring out over the rest
  alone: false, // there is no class to laugh or throw: the principal sees to it by himself
};

/* ---------------- the props ---------------- */

/** @type {{flute: THREE.Object3D, tomatoes: THREE.Mesh[], bags: Map<string, THREE.Object3D>, box: THREE.Group, marks: THREE.Mesh[], floor: THREE.Mesh[], splashes: THREE.Material[], disc: THREE.BufferGeometry} | null} */
let props = null;

// A splash of sauce: a ragged blot with arms and drips flung out of it, a different one each time.
function splashTexture() {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#fff';
    const blot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    const cx = w / 2, cy = h / 2;
    blot(cx, cy, w * 0.2);
    // the lobes of the blot itself
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2, d = w * (0.1 + Math.random() * 0.1);
      blot(cx + Math.cos(a) * d, cy + Math.sin(a) * d, w * (0.07 + Math.random() * 0.08));
    }
    // arms thrown out of it, thinning as they go, and a drop or two beyond each
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2, reach = w * (0.28 + Math.random() * 0.17);
      for (let k = 0; k <= 1; k += 0.08) blot(cx + Math.cos(a) * reach * k, cy + Math.sin(a) * reach * k, w * 0.055 * (1 - k * 0.8));
      if (Math.random() < 0.7) blot(cx + Math.cos(a) * reach * 1.08, cy + Math.sin(a) * reach * 1.08, w * 0.022);
    }
  }, 128, 128);
}

function bagLabel() {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#b98a55';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f6efdc';
    ctx.fillRect(w * 0.08, h * 0.3, w * 0.84, h * 0.46);
    ctx.fillStyle = '#b3160e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const words = t('solo.bag').split(' ');
    const half = Math.ceil(words.length / 2);
    ctx.font = `700 ${Math.floor(h * 0.15)}px Fredoka, sans-serif`;
    ctx.fillText(words.slice(0, half).join(' '), w / 2, h * 0.44, w * 0.8);
    ctx.fillText(words.slice(half).join(' '), w / 2, h * 0.62, w * 0.8);
  }, 256, 256);
}

function build() {
  // the flute: silver, as long as his arm, with its keys and its mouthpiece. It lies along x,
  // the end he blows across at the origin, so it can be held at his lips and out to his right
  const silver = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.22, metalness: 0.85 });
  const flute = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.62, 12), silver);
  tube.rotation.z = Math.PI / 2;
  tube.position.x = -0.23;
  flute.add(tube);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 12), silver);
  lip.rotation.z = Math.PI / 2;
  lip.position.x = 0.02;
  flute.add(lip);
  const gold = new THREE.MeshStandardMaterial({ color: 0xe9c25a, roughness: 0.3, metalness: 0.8 });
  for (let i = 0; i < 7; i++) {
    const key = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10), gold);
    key.position.set(-0.12 - i * 0.055, 0.02, 0);
    flute.add(key);
  }
  flute.traverse((o) => { o.raycast = () => {}; });
  flute.visible = false;
  const red = new THREE.MeshStandardMaterial({ color: 0xc81e12, roughness: 0.45 });
  const tomatoGeo = new THREE.SphereGeometry(0.065, 12, 10);
  const tomatoes = Array.from({ length: TOMATOES }, () => {
    const mesh = new THREE.Mesh(tomatoGeo, red);
    mesh.visible = false;
    mesh.raycast = () => {};
    scene.add(mesh);
    return mesh;
  });
  // the marks they leave: flat splashes of sauce, on him and on the floor
  const splashes = Array.from({ length: 4 }, () => new THREE.MeshStandardMaterial({
    color: SAUCE, roughness: 0.35, map: splashTexture(), transparent: true, alphaTest: 0.4, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  return { flute, tomatoes, bags: new Map(), box: buildBox(red, tomatoGeo), marks: [], floor: [], splashes, disc: new THREE.CircleGeometry(1, 20) };
}

// The teacher's box: a shallow crate, open at the top and heaped, with the same label as the bags
// on the two long sides.
/** @param {THREE.Material} red @param {THREE.BufferGeometry} tomatoGeo */
function buildBox(red, tomatoGeo) {
  const box = new THREE.Group();
  box.name = 'tomatoBox';
  const wood = new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.9 });
  const label = new THREE.MeshStandardMaterial({ map: bagLabel(), roughness: 0.95 });
  const W = 0.3, H = 0.13, D = 0.2, T = 0.012;
  /** @param {number} w @param {number} h @param {number} d @param {number} x @param {number} y @param {number} z @param {THREE.Material | THREE.Material[]} m */
  const slab = (w, h, d, x, y, z, m) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    box.add(mesh);
  };
  slab(W, T, D, 0, T / 2, 0, wood);
  for (const side of [-1, 1]) {
    slab(W, H, T, 0, H / 2, side * (D - T) / 2, [wood, wood, wood, wood, label, label]);
    slab(T, H, D - 2 * T, side * (W - T) / 2, H / 2, 0, wood);
  }
  for (const [x, y, z] of [[-0.085, 0.09, -0.04], [0, 0.095, -0.045], [0.085, 0.09, -0.04], [-0.085, 0.09, 0.045], [0, 0.095, 0.04], [0.085, 0.09, 0.045], [-0.04, 0.15, 0], [0.045, 0.15, 0.005]]) {
    const one = new THREE.Mesh(tomatoGeo, red);
    one.position.set(x, y, z);
    one.scale.setScalar(0.85);
    box.add(one);
  }
  box.traverse((o) => { o.raycast = () => {}; });
  box.rotation.y = 0.18;
  box.visible = false;
  scene.add(box);
  return box;
}

/** A paper bag of them, on a student's desk. @param {string} id */
function giveBag(id) {
  if (!props || props.bags.has(id)) return;
  const paper = new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.95 });
  const label = new THREE.MeshStandardMaterial({ map: bagLabel(), roughness: 0.95 });
  // (the label on the sides that face the front and the back of the room)
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.14), [paper, paper, paper, paper, label, label]);
  const desk = deskPosition(S.game.seats[id]);
  bag.position.set(desk.x + 0.3, 0.745 + 0.14, desk.z - 0.08);
  bag.rotation.y = (id.length % 3 - 1) * 0.2;
  bag.castShadow = true;
  bag.raycast = () => {};
  scene.add(bag);
  props.bags.set(id, bag);
}

/** @param {string} id */
function takeBag(id) {
  const bag = props && props.bags.get(id);
  if (!props || !bag) return;
  scene.remove(bag);
  props.bags.delete(id);
}

/** A splash mark `size` metres across. @param {number} size */
function splash(size) {
  const p = /** @type {NonNullable<typeof props>} */ (props);
  const mark = new THREE.Mesh(p.disc, p.splashes[Math.floor(Math.random() * p.splashes.length)]);
  mark.scale.setScalar(size / 2);
  mark.raycast = () => {};
  mark.renderOrder = 2;
  return mark;
}

const OUT = new THREE.Vector3();
const FACING = new THREE.Vector3(0, 0, 1);

// Sauce on him: a splash mark where the tomato landed, lying on whatever it hit.
/** @param {Zone} zone */
function splatOn(zone) {
  if (!props || props.marks.length >= MARKS) return;
  const parts = partsOf(world.students[WHO]);
  const J = parts.joints;
  const r = () => Math.random() - 0.5;
  const mark = splash(0.13 + Math.random() * 0.1);
  if (zone === 'head') {
    // somewhere on the front of his head, lying on the curve of it
    const ball = parts.headBall;
    const round = r() * 1.7, up = r() * 0.9;
    OUT.set(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up));
    mark.position.copy(OUT).multiplyScalar(ball.radius * 1.015);
    mark.position.y += ball.centreY;
    mark.quaternion.setFromUnitVectors(FACING, OUT);
    mark.scale.multiplyScalar(0.8);
    J.Head.add(mark);
  } else if (zone === 'legs') {
    mark.position.set(r() * 0.05, -0.06 - Math.random() * 0.26, 0.075);
    mark.scale.multiplyScalar(0.7);
    J['UpperLeg' + (Math.random() < 0.5 ? 'L' : 'R')].add(mark);
  } else {
    const x = zone === 'left' ? 0.11 : zone === 'right' ? -0.11 : r() * 0.2;
    mark.position.set(x, 0.06 + Math.random() * 0.26, 0.135);
    J.Spine.add(mark);
  }
  mark.rotateZ(Math.random() * Math.PI * 2);
  props.marks.push(mark);
}

// ...and one that missed him: a splash on the floor where it came down.
/** @param {THREE.Vector3} at */
function splatFloor(at) {
  if (!props) return;
  let mark = props.floor.length >= FLOOR_MARKS ? props.floor.shift() : null;
  if (!mark) {
    mark = splash(1);
    scene.add(mark);
  }
  mark.scale.setScalar(0.16 + Math.random() * 0.16);
  mark.position.set(at.x, 0.012 + props.floor.length * 0.0004, at.z);
  mark.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
  props.floor.push(mark);
}

function cleanUp() {
  if (!props) return;
  for (const mark of [...props.marks, ...props.floor]) mark.removeFromParent();
  props.marks.length = 0;
  props.floor.length = 0;
  for (const id of [...props.bags.keys()]) takeBag(id);
  for (const mesh of props.tomatoes) mesh.visible = false;
  props.box.visible = false;
  props.flute.removeFromParent();
  props.flute.visible = false;
}

/* ---------------- who throws ---------------- */

function throwers() {
  return STUDENTS.filter((s) => s.id !== WHO && !S.game.students[s.id].removed).map((s) => s.id);
}

/**
 * @param {THREE.Vector3} from where it leaves the hand
 * @param {Zone | null} zone null: wide of him
 * @param {string} by who is throwing
 * @param {THREE.Vector3 | null} [wide] where one that is wide of him comes down (anywhere round him, when not given)
 */
function launch(from, zone, by, wide = null) {
  if (!props) return;
  const mesh = props.tomatoes.find((m) => !m.visible);
  if (!mesh) return;
  const g = world.students[WHO];
  const height = zone === 'head' ? 1.2 : zone === 'legs' ? 0.4 : 0.85;
  const to = new THREE.Vector3(g.position.x + (zone === 'left' ? 0.16 : zone === 'right' ? -0.16 : 0), height, g.position.z);
  // (wide of him: it comes down on the floor, to one side of him or past him)
  if (!zone && wide) to.copy(wide);
  else if (!zone) {
    const round = Math.random() * Math.PI * 2, far = 0.45 + Math.random() * 1.1;
    to.set(g.position.x + Math.cos(round) * far * 1.3, 0.02, Math.min(STAGE.z + 1.3, Math.max(STAGE.z - 1.0, g.position.z + Math.sin(round) * far)));
  }
  mesh.visible = true;
  mesh.position.copy(from);
  show.flying.push({ mesh, from, to, t: 0, dur: 0.5 + from.distanceTo(to) * 0.07, zone, by });
  show.thrown++;
}

// A tomato lands on him: it leaves its mark, he flinches, and his arms go to cover the place
// (where the next one won't be).
/** @param {Zone} zone */
function struck(zone) {
  show.hits++;
  splatOn(zone);
  show.covering = zone;
  show.flinch = 1;
}

/** @param {number} dt */
function flyTomatoes(dt) {
  for (let i = show.flying.length - 1; i >= 0; i--) {
    const f = show.flying[i];
    f.t += dt;
    const k = Math.min(1, f.t / f.dur);
    f.mesh.position.lerpVectors(f.from, f.to, k);
    f.mesh.position.y += Math.sin(k * Math.PI) * 0.55;
    if (k < 1) continue;
    f.mesh.visible = false;
    show.flying.splice(i, 1);
    play('splat', { from: f.to });
    if (f.zone) {
      struck(f.zone);
      if (f.by === 'teacher') show.mineHits++;
      cheer(f.by);
    } else splatFloor(f.to);
  }
}

/* ---------------- the show ---------------- */

/** @param {Stage} stage */
function go(stage) {
  show.stage = stage;
  show.t = 0;
  show.quiet = 0;
  emit('rulesChanged');
}

function steveAround() {
  const st = S.game.students[WHO];
  return !!st && !st.removed && !st.detained;
}

/**
 * Who the show is waiting for: everybody still in the room who is acting up, out of their seat
 * or up at the teacher's desk. (Those who have left, by whatever way, are not coming back for it.)
 * @returns {string[]} their ids
 */
function unsettled() {
  const up = new Set(onTheirFeet().map((o) => o.id));
  return STUDENTS.filter((s) => {
    const st = S.game.students[s.id];
    return !st.removed && !st.detained && (st.active || st.atDesk || up.has(s.id));
  }).map((s) => s.id);
}

// The class starts laughing at him: as many voices, and as loud, as there are of them to laugh,
// spread across the desks.
function startLaughing() {
  stopLaughing();
  const size = bedSize(throwers().length, STUDENTS.length - 1);
  const across = size.lanes === 1 ? [0] : size.lanes === 2 ? [-1.7, 1.7] : [-2.6, 0, 2.6];
  show.loud = size.level;
  show.excite = 0;
  show.burstAt = show.clock + LAUGH.burst[0];
  const places = across.map((x) => ({ x: DESKS.x + x, z: DESKS.z }));
  show.laughs = startBed('laughBig', places, size.level * LAUGH.opens);
  show.boos = startBed('boo', places, size.level * LAUGH.opens * BOO);
}

/**
 * The laughter follows the scene: `build` is how far along it has got (a share of full), and on
 * top of that it is lifted by whatever has just hit him, and settles again.
 * @param {number} build
 * @param {number} dt
 */
function swellLaughter(build, dt) {
  show.excite *= Math.exp(-dt / LAUGH.dies);
  const level = show.loud * build * (1 + LAUGH.swell * show.excite);
  if (show.laughs) show.laughs.set(level);
  if (show.boos) show.boos.set(level * BOO);
}

// One has landed on him: the room goes up a notch, and now and then whoever threw it is heard
// laughing over the rest, from where they sit.
/** @param {string} by */
function cheer(by) {
  if (!show.laughs) return;
  show.excite = Math.min(1, show.excite + LAUGH.lift);
  const thrower = world.students[by];
  if (!thrower || show.clock < show.burstAt) return;
  show.burstAt = show.clock + LAUGH.burst[0] + Math.random() * (LAUGH.burst[1] - LAUGH.burst[0]);
  play(Math.random() < 0.65 ? 'laugh' : 'laughClass', { from: thrower.position, who: by, rate: 0.92 + Math.random() * 0.2 });
}

/** The class laughing at him stops (over `fade` seconds, or at once). @param {number} [fade] */
function stopLaughing(fade) {
  if (show.laughs) show.laughs.stop(fade);
  if (show.boos) show.boos.stop(fade);
  show.laughs = show.boos = null;
}

/** Attendance is done: next on the sheet is the solo. */
export function offerSolo() {
  if (show.stage !== 'off' || !steveAround() || !S.running || !R.has(S.game, 'solo')) return;
  go('offer');
}

// "Steve, come on up": he leaves whatever he was doing and comes to the front.
function callSteve() {
  const game = S.game;
  if (show.stage !== 'offer' || !steveAround() || S.cutscene) return false;
  // (the whole class is wanted for it: he isn't called up while anybody is out of their seat or acting up)
  const waiting = unsettled();
  if (waiting.length) {
    pushLog(t('log.soloNotYet', { names: listNames(waiting.map(name)) }));
    return true;
  }
  if (!R.summon(game, WHO)) return false;
  S.onStage = WHO;
  pushLog(t('log.soloCalled'));
  go('coming');
  return true;
}

/** Whether this student going back to their seat is Steve, leaving the stage after his solo. @param {string} id */
export function soloLeaving(id) {
  return id === WHO && show.stage === 'done';
}

/** Whether calling this student up is calling Steve up for his solo (and if so, does). @param {string} id */
export function soloCall(id) {
  return id === WHO && callSteve();
}

/** @param {string} heard */
function askedUp(heard) {
  const said = heard.toLowerCase();
  return /\bste(ve|ven|phen|eve|v)\b/.test(said) && /\b(come|up|solo|flute|play|stage|front)\b/.test(said);
}

function begin() {
  if (!props) props = build();
  S.show = true;
  S.chairLocked = true;
  show.clock = 0;
  show.thrown = show.hits = show.mine = show.mineHits = 0;
  show.box = -1;
  show.mineAt = 0;
  show.alone = false;
  Object.assign(show.guard, GUARDS.head);
  show.covering = 'head';
  show.flinch = 0;
  const g = world.students[WHO];
  // at his lips: it hangs off his head, just under his mouth, and runs out to his right and a
  // little forward and down, the way a flute is held
  const parts = partsOf(g);
  parts.head.add(props.flute);
  props.flute.visible = true;
  props.flute.position.set(0.03, parts.headBall.centreY - parts.headBall.radius * 0.42, parts.headBall.radius * 0.98);
  props.flute.rotation.set(0, -0.3, 0.12);
  play('flute', { from: g.position, who: WHO, loop: true, dur: SECONDS.play, fadeIn: 1.2, fadeOut: 1.6 });
  go('play');
}

function finish() {
  stopLaughing();
  S.show = false;
  S.chairLocked = false;
  if (world.principal) {
    world.principal.visible = false;
    setWalking(world.principal, false);
  }
  if (props) for (const id of [...props.bags.keys()]) takeBag(id);
  if (props) props.flute.visible = props.box.visible = false;
  go('done');
  // (the log says he has gone back to his seat when the rules send him: see soloLeaving)
  if (S.onStage === WHO) {
    R.dismiss(S.game, WHO);
    S.onStage = null;
  }
}

// The teacher's eyes are brought round to where it is happening, for the first moments of each part.
/** @param {{x: number, z: number}} at @param {number} dt */
function lookTo(at, dt) {
  if (show.t > 1.1) return;
  const want = Math.atan2(-(at.x - player.x), -(at.z - player.z));
  const turn = Math.atan2(Math.sin(want - player.yaw), Math.cos(want - player.yaw));
  player.yaw += turn * Math.min(1, 4 * dt);
  player.pitch += (-0.06 - player.pitch) * Math.min(1, 4 * dt);
}

/** @param {THREE.Object3D} p @param {{x: number, z: number}} at */
function face(p, at) {
  p.rotation.y = Math.atan2(at.x - p.position.x, at.z - p.position.z);
}

// Every frame, after the students have been posed (this poses some of them again).
/** @param {number} dt */
export function updateSolo(dt) {
  showPill();
  const stage = show.stage;
  if (stage === 'off' || stage === 'done') {
    if (stage === 'done') poseSauced();
    return;
  }
  if (!S.running || S.game.phase === 'over') return;
  // he is gone, or something has taken the period over: there will be no solo
  if ((stage === 'offer' || stage === 'coming') && (!steveAround() || S.cutscene)) {
    if (S.onStage === WHO) {
      R.dismiss(S.game, WHO);
      S.onStage = null;
    }
    go('off');
    return;
  }
  if (stage === 'offer') return;
  if (stage === 'coming') {
    // (he does not start the moment the chair is sat in: a breath of quiet first)
    show.quiet = reachedStage(WHO) && player.seated ? show.quiet + (S.paused ? 0 : dt) : 0;
    if (show.quiet >= BREATH) begin();
    return;
  }
  if (S.paused) return;
  show.t += dt;
  show.clock += dt;
  const g = world.students[WHO];
  const p = world.principal;

  if (stage === 'play') {
    lookTo(g.position, dt);
    posePlaying(g, 1);
    if (show.t >= SECONDS.play) go('hush');
  } else if (stage === 'hush') {
    // he lowers the flute, takes his bow, and waits for the applause
    posePlaying(g, Math.max(0, 1 - show.t / 0.5));
    const bow = Math.max(0, Math.sin(Math.min(1, Math.max(0, (show.t - 0.8) / 1.6)) * Math.PI));
    g.rotation.x = bow * 0.7;
    if (show.t >= SECONDS.hush) {
      stopLaughing();
      show.alone = !throwers().length;
      if (show.alone) {
        // nobody is left to laugh: the silence simply goes on, until the knock at the door
        if (props) props.flute.visible = false;
        principalComesIn();
      } else {
        // (it goes on, without a break, while the principal comes in, the bags go out and the
        // tomatoes fly: until he has his say at the door)
        startLaughing();
        go('laugh');
      }
    }
  } else if (stage === 'laugh') {
    lookTo(DESKS, dt);
    laughAtHim();
    swellLaughter(LAUGH.opens, dt);
    droop(g, Math.min(1, show.t / 1.5));
    if (props) props.flute.visible = show.t < 2;
    if (show.t >= SECONDS.laugh) principalComesIn();
  } else if (stage === 'bags' && p) {
    lookTo(p.position, dt);
    droop(g, 1);
    laughAtHim();
    swellLaughter(LAUGH.bags, dt);
    partsOf(p).mixer.update(dt);
    const there = walkAlong(p, show.path, 3.2, dt);
    // (at the end of the aisle nearest the teacher's desk, the first thing he does: a box for them)
    if (show.box < 0 && (show.path.length < 3 || there)) tossBox(p);
    flyBox(dt);
    for (const id of throwers()) if (Math.abs(deskPosition(S.game.seats[id]).x - p.position.x) < 0.6 && Math.abs(p.position.z - BETWEEN_ROWS) < 0.3) giveBag(id);
    if (there) {
      for (const id of throwers()) giveBag(id);
      setWalking(p, false);
      face(p, g.position);
      show.next.clear();
      for (const id of [...throwers(), 'principal']) show.next.set(id, show.alone ? 0.4 : 0.2 + Math.random() * 1.4);
      go('pelt');
    }
  } else if (stage === 'pelt' && p) {
    lookTo(g.position, dt);
    face(p, g.position);
    laughAtHim();
    // (it builds as the tomatoes go on landing)
    swellLaughter(LAUGH.pelt[0] + (LAUGH.pelt[1] - LAUGH.pelt[0]) * Math.min(1, show.t / peltSeconds()), dt);
    flyBox(dt);
    pelt(dt, p);
    if (show.t >= peltSeconds() && !show.flying.length) {
      setWalking(p, true);
      // back the way he came, sweeping the bags up as he goes
      show.path = [{ x: ROOM.halfWidth - 0.7, z: BETWEEN_ROWS }, { ...VERDICT_AT }];
      go('collect');
    }
  } else if (stage === 'collect' && p) {
    lookTo(p.position, dt);
    hold(g, dt);
    swellLaughter(LAUGH.collect, dt);
    partsOf(p).mixer.update(dt);
    const there = walkAlong(p, show.path, 4.2, dt);
    if (props) for (const id of [...props.bags.keys()]) if (Math.abs(deskPosition(S.game.seats[id]).x - p.position.x) < 0.6) takeBag(id);
    if (there) {
      if (props) for (const id of [...props.bags.keys()]) takeBag(id);
      // (the teacher's box goes with the last of the bags)
      if (props) props.box.visible = false;
      setWalking(p, false);
      // (the room goes quiet for what he has to say)
      stopLaughing(0.5);
      go('verdict');
    }
  } else if (stage === 'verdict' && p) {
    // at the end of the row he stops, and turns round
    lookTo(p.position, dt);
    hold(g, dt);
    const turned = Math.min(1, show.t / 0.7);
    const toSteve = Math.atan2(g.position.x - p.position.x, g.position.z - p.position.z);
    p.rotation.y += Math.atan2(Math.sin(toSteve - p.rotation.y), Math.cos(toSteve - p.rotation.y)) * turned;
    if (!show.next.has('said') && show.t > 0.9) {
      show.next.set('said', 1);
      pushLog(t('log.soloVerdict'));
      speak(PRINCIPAL_VOICE, t('solo.verdict'), { priority: 3, slot: 'verdict', from: p.position });
    }
    if (show.t >= SECONDS.verdict) {
      setWalking(p, true);
      show.path = [{ ...AISLE_BY_WALL }, { ...DOOR }, { x: DOOR.x, z: ROOM.backZ + 0.8 }];
      go('leave');
    }
  } else if (stage === 'leave' && p) {
    hold(g, dt);
    partsOf(p).mixer.update(dt);
    if (walkAlong(p, show.path, 3.2, dt)) finish();
  } else if (!p) finish();
}

// The principal knocks and comes in: across the room between the rows (a bag for every desk he
// passes, if anybody is sitting at one) and up to the front.
function principalComesIn() {
  ensurePrincipal();
  const pr = world.principal;
  if (pr) {
    pr.visible = true;
    pr.position.set(DOOR.x, 0, DOOR.z);
    setWalking(pr, true);
  }
  play('knock');
  show.path = [{ x: -ROOM.halfWidth + 0.7, z: BETWEEN_ROWS }, { x: ROOM.halfWidth - 0.7, z: BETWEEN_ROWS }, { ...THROW_FROM }];
  pushLog(t(show.alone ? 'log.soloAlone' : 'log.soloBags'));
  go('bags');
}

// The teacher's box leaves his hands...
/** @param {THREE.Object3D} p the principal */
function tossBox(p) {
  if (!props) return;
  show.box = 0;
  partsOf(p).hand.getWorldPosition(show.boxFrom);
  props.box.visible = true;
  props.box.position.copy(show.boxFrom);
  play('throw2', { from: p.position });
  pushLog(t('log.soloBox'));
}

// ...and lands on the teacher's desk, right way up.
/** @param {number} dt */
function flyBox(dt) {
  if (!props || show.box < 0 || show.box >= MINE.flight) return;
  show.box = Math.min(MINE.flight, show.box + dt);
  const k = show.box / MINE.flight;
  props.box.position.set(show.boxFrom.x + (BOX_AT.x - show.boxFrom.x) * k, show.boxFrom.y + (BOX_AT.y - show.boxFrom.y) * k + Math.sin(k * Math.PI) * 0.7, show.boxFrom.z + (BOX_AT.z - show.boxFrom.z) * k);
  props.box.rotation.x = (1 - k) * Math.PI * 2;
  if (k >= 1) play('bonk', { from: BOX_AT });
}

/** Whether the teacher has tomatoes of their own to throw, now. */
function canPelt() {
  return show.stage === 'pelt' && show.box >= MINE.flight && show.t < peltSeconds() && S.running && !S.paused;
}

const AIM = new THREE.Vector3();

/**
 * The throw key, while the tomatoes are flying: one out of the teacher's own box, at wherever
 * they are looking. On Steve if the line of it passes near enough to him (and where on him by
 * where it passes); if not, on the floor where it comes down.
 * @returns {boolean} whether the key was the solo's to take (aim.js: nothing else is thrown then)
 */
export function soloThrow() {
  if (show.stage !== 'pelt' || show.box < 0 || !S.running) return false;
  if (!canPelt() || show.clock < show.mineAt) return true;
  show.mineAt = show.clock + MINE.every;
  const g = world.students[WHO].position, o = camera.position, d = camForward;
  const flat = d.x * d.x + d.z * d.z;
  const along = flat > 1e-6 ? ((g.x - o.x) * d.x + (g.z - o.z) * d.z) / flat : -1;
  /** @type {Zone | null} */
  let zone = null;
  if (along > 0) {
    AIM.copy(d).multiplyScalar(along).add(o);
    const side = Math.hypot(AIM.x - g.x, AIM.z - g.z);
    if (side < MINE.wide && AIM.y > -0.15 && AIM.y < 1.8) zone = AIM.y > 1.08 ? 'head' : AIM.y < 0.55 ? 'legs' : side < 0.1 ? 'chest' : AIM.x > g.x ? 'left' : 'right';
  }
  // (wide of him: down where the line of it meets the floor, or as far as it carries, inside the room)
  const far = d.y < -0.05 ? Math.min(9, o.y / -d.y) : 7;
  AIM.set(Math.max(-ROOM.halfWidth + 0.2, Math.min(ROOM.halfWidth - 0.2, o.x + d.x * far)), 0.02, Math.max(ROOM.frontZ + 0.2, Math.min(ROOM.backZ - 0.2, o.z + d.z * far)));
  const from = new THREE.Vector3(o.x + d.x * MINE.from, o.y - MINE.low, o.z + d.z * MINE.from);
  launch(from, zone, 'teacher', AIM.clone());
  show.mine++;
  handAction('throw');
  play('throw2');
  return true;
}

/** How long the tomatoes fly for. */
function peltSeconds() {
  return show.alone ? ALONE.pelt : SECONDS.pelt;
}

// The thirteen and a half seconds: everybody throws, as fast as they can get them out of the bag.
// (Or the five and a bit, when there is nobody but the principal to throw: one after another
// without a breath between them, like a machine gun.)
/** @param {number} dt @param {THREE.Object3D} p the principal */
function pelt(dt, p) {
  const g = world.students[WHO];
  const zones = /** @type {Zone[]} */ (['head', 'chest', 'chest', 'legs', 'left', 'right']);
  /** @param {THREE.Object3D} thrower @param {string} by */
  const fling = (thrower, by) => launch(partsOf(thrower).hand.getWorldPosition(new THREE.Vector3()), Math.random() < MISSES ? null : zones[Math.floor(Math.random() * zones.length)], by);
  if (show.t < peltSeconds()) {
    for (const [id, at] of show.next) {
      if (show.t < at) continue;
      if (show.alone) {
        // (as many as a slow frame owes him, within reason)
        let due = at;
        for (let i = 0; i < ALONE.perFrame && show.t >= due; i++, due += ALONE.every) fling(p, 'principal');
        show.next.set(id, Math.max(due, show.t - ALONE.every));
        show.arms.set(id, 0);
        continue;
      }
      show.next.set(id, show.t + 0.9 + Math.random() * 1.6);
      const thrower = id === 'principal' ? p : world.students[id];
      if (!thrower || (id !== 'principal' && S.game.students[id].removed)) continue;
      show.arms.set(id, 0);
      fling(thrower, id);
    }
  }
  // each thrower's arm: up and over as it goes, then back down (his, alone, as fast as he throws)
  for (const [id, since] of show.arms) {
    const thrower = id === 'principal' ? p : world.students[id];
    const k = since / (show.alone ? ALONE.every : 0.45);
    if (thrower && k < 1) {
      const parts = partsOf(thrower);
      parts.arm.rotation.set(-2.7 + k * 2.0, 0, -0.3);
      parts.armBones[1].rotation.set(-1.2 * (1 - k), 0, 0);
    }
    show.arms.set(id, since + dt);
  }
  flyTomatoes(dt);
  hold(g, dt, false);
}

// Steve under fire: on his feet, where he was put, with his arms up between him and the class.
// They go to wherever the last tomato landed, which is never where the next one does, and he
// ducks his head behind them and flinches at every one.
/** @param {THREE.Object3D} g @param {number} dt @param {boolean} [flying] whether the tomatoes still in the air are flown on here */
function hold(g, dt, flying = true) {
  if (flying && dt > 0) flyTomatoes(dt);
  const G = show.guard, want = GUARDS[show.covering];
  const k = Math.min(1, dt * 7);
  G.up += (want.up - G.up) * k;
  G.out += (want.out - G.out) * k;
  G.bend += (want.bend - G.bend) * k;
  G.hunch += (want.hunch - G.hunch) * k;
  G.side += (want.side - G.side) * k;
  show.flinch = Math.max(0, show.flinch - dt * 3.5);
  g.rotation.x = 0;
  g.rotation.z = 0;
  g.position.y = 0;
  g.position.z = STAGE.z;
  const parts = partsOf(g);
  const J = parts.joints;
  const shake = Math.sin(show.clock * 31) * 0.06 * show.flinch;
  for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
    J['UpperArm' + side].rotation.set(G.up + shake, 0, way * -G.out + G.side);
    J['LowerArm' + side].rotation.set(G.bend - show.flinch * 0.25, 0, 0);
  }
  J.Spine.rotation.x = G.hunch + show.flinch * 0.07;
  parts.head.rotation.x = parts.headRest.x + 0.22 + show.flinch * 0.28;
}

// Playing: the flute up at his mouth, held out to one side, and swaying with it. `k` 1 is
// playing; 0 has lowered it again.
/** @param {THREE.Object3D} g @param {number} k */
function posePlaying(g, k) {
  const parts = partsOf(g);
  const J = parts.joints;
  const sway = Math.sin(show.clock * 2.6) * 0.06 * k;
  g.rotation.z = sway;
  // turned a little to his left, so the flute (out to his right) shows to the whole room
  g.rotation.y = 0.45 * k;
  // right arm out to the side with the hand up on the far keys; left arm across his chest with
  // the hand up by his mouth
  J.UpperArmR.rotation.set(-1.25 * k, 0, -1.0 * k);
  J.LowerArmR.rotation.set(-2.0 * k, 0, 0);
  J.UpperArmL.rotation.set(-1.7 * k, 0, -0.75 * k);
  J.LowerArmL.rotation.set(-1.9 * k, 0, 0);
  parts.head.rotation.z = parts.headRest.z - 0.1 * k + sway * 0.5;
  if (props) {
    props.flute.visible = true;
    // lowered again: off his lips and down to his chest
    props.flute.position.y = parts.headBall.centreY - parts.headBall.radius * (0.42 + (1 - k) * 1.6);
  }
}

// After the laughing starts: shoulders down, head down, the flute at his side.
/** @param {THREE.Object3D} g @param {number} k */
function droop(g, k) {
  const parts = partsOf(g);
  parts.head.rotation.x = parts.headRest.x + 0.45 * k;
  parts.joints.Spine.rotation.x = 0.16 * k;
}

// The class, laughing at him: heads back, shoulders going.
function laughAtHim() {
  for (const id of throwers()) {
    const g = world.students[id];
    const parts = partsOf(g);
    const beat = Math.sin(show.clock * 17 + id.length * 1.3);
    parts.head.rotation.x = parts.headRest.x - 0.3 + beat * 0.08;
    parts.joints.Spine.rotation.x = -0.1 + beat * 0.05;
    g.position.y += Math.max(0, beat) * 0.012;
  }
}

// For the rest of the period: he sits there, sauce and all, with his head down.
function poseSauced() {
  if (!props || !props.marks.length || !S.running) return;
  const g = world.students[WHO];
  if (!g.visible) return;
  const parts = partsOf(g);
  parts.head.rotation.x = parts.headRest.x + 0.3;
}

/* ---------------- what the teacher is told ---------------- */

/** @type {string | null} what the plan wants once the solo has nothing to say (hangman.js) */
let planLine = null;

/** Puts a line in the pill for whenever the solo has none of its own; null takes it out again. @param {string | null} text */
export function setPlanLine(text) {
  planLine = text;
}

function showPill() {
  const stage = show.stage;
  /** @type {string | null} */
  let text = null;
  if (S.running && !S.paused && !S.cutscene && S.game.phase !== 'over') {
    if (stage === 'offer') {
      const waiting = unsettled();
      text = waiting.length ? t('solo.settleFirst', { names: listNames(waiting.map(name)) })
        : t(callsByVoice() ? 'solo.offerVoice' : 'solo.offerKey', { rollCallKey: keyLabel('rollCall') });
    }
    else if (stage === 'coming' && !player.seated) text = t('solo.sit', { helpKey: keyLabel('help') });
    else if (canPelt()) text = t('solo.throw', { peltKey: keyLabel('pelt') });
    else if (stage === 'verdict' && show.next.has('said')) text = '“' + t('solo.verdict') + '”';
    else if (stage === 'off' || stage === 'done') text = planLine;
  }
  if (el.showPill.hidden === !!text) el.showPill.hidden = !text;
  // (on a touch screen the pill itself is what is tapped to throw: see setupSolo)
  el.showPill.classList.toggle('tap', !!text && S.isTouch && canPelt());
  if (text) setText(el.showPill, text);
}

/** For tests and diagnostics. */
export function soloNow() {
  return {
    stage: show.stage,
    t: show.t,
    thrown: show.thrown,
    hits: show.hits,
    bags: props ? props.bags.size : 0,
    box: !!props && props.box.visible && show.box >= MINE.flight,
    mine: show.mine,
    mineHits: show.mineHits,
    alone: show.alone,
    marks: props ? props.marks.length : 0,
    floor: props ? props.floor.length : 0,
    waiting: unsettled(),
    upright: Math.abs(world.students[WHO].rotation.x) < 0.01 && Math.abs(world.students[WHO].rotation.z) < 0.01,
    locked: !!S.chairLocked,
  };
}

/** A new period: he is clean, and the solo is still to come. */
export function resetSolo() {
  stopLaughing();
  cleanUp();
  show.stage = 'off';
  show.t = show.clock = show.quiet = 0;
  show.path = [];
  show.next.clear();
  show.arms.clear();
  show.flying.length = 0;
  show.thrown = show.hits = show.mine = show.mineHits = 0;
  show.box = -1;
  show.mineAt = 0;
  show.alone = false;
  Object.assign(show.guard, GUARDS.head);
  show.covering = 'head';
  show.flinch = 0;
  S.show = false;
  S.chairLocked = false;
  S.onStage = null;
  showPill();
}

export function setupSolo() {
  // (before the desk's own listeners: "Steve, come on up" is for the solo, not a word at the desk)
  onPhrase((heard, done) => show.stage === 'offer' && askedUp(heard) && (unsettled().length ? done && callSteve() : callSteve()));
  // without a microphone: the call key, looking at Steve
  onCallKey(() => show.stage === 'offer' && S.aim.studentId === WHO && callSteve());
  // on a touch screen, a tap on the pill that says so throws a tomato
  el.showPill.addEventListener('click', () => { if (S.isTouch) soloThrow(); });
}

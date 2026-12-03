// The class pet. A baby monster in a glass tank on a stand in the front corner, with a card on
// the stand that says what it is. It is small, round and green, it watches the teacher, and it
// is hungry: anything the teacher is carrying can be fed to it (the help key, close by) or thrown
// into its tank from across the room. Every feed is gone in a gulp, and it is a size bigger.
// At the feed before the last the glass cracks. At the last it is too big for the tank: the
// glass goes, and it is out.
//
// Getting out is a scene, and the teacher is made to watch it: rooted where they stand, their
// eyes turned to it and held there, the class as still as they are. Steve gets up, goes over to
// it, says that he thinks it is friendly, and pets it. For a few seconds it lets him. Then it
// eats him, a limb at a time (cartoon: each one is simply not there any more, with a chomp), and
// the rest of him in one; it grows; and that is the end of anybody standing still. (If Steve is
// not in the room, whoever is nearest goes instead, and says nothing.) Seen once, the skip key
// looks away until it is over.
//
// Loose, it is not a cutscene. The period goes on and the teacher's hands and feet are their own.
// It goes for whoever is nearest (pet.js), student or teacher, and eats them; every student it
// eats makes it bigger and a little quicker; the class runs from it (roam.js); and if it gets to
// the teacher, that is the period. Nothing stops it. A round from the pistol, or something
// thrown, rocks it back for a moment, and that is all.
//
// While something else has the room (a menu, the principal, a show, another visitor) it stands
// where it is, and nobody runs from it; when that is over it carries on.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { PET_TANK, STUDENTS } from './data.js';
import { S, frozen, name } from './session.js';
import { PET_FRIEND } from './clips.js';
import { studentReacts } from './shout.js';
import { keyLabel } from './keys.js';
import { flashPose, scene, world } from './world.js';
import { partsOf } from './characters.js';
import { camForward, player } from './player.js';
import { TEACHER, biteLevel, newChase, petRadius, petReach, rockBack, stepChase } from './pet.js';
import { reachedPet, takenAway } from './roam.js';
import { burstGlass } from './getaway.js';
import { buildItem } from './items.js';
import { canvasTexture, redrawTexture } from './textures.js';
import { darken } from './dark.js';
import { onLanguageChange, t } from './strings.js';
import { pushLog } from './log.js';
import { play } from './audio.js';
import { emit } from './bus.js';
import { el, restartAnimation } from './dom.js';

/** What a thrown thing that has hit it says it hit (flight.js knows it by this, as it knows a student by their id). */
export const PET = 'classPet';

const T = PET_TANK;
const WIDE = T.halfWidth * 2, DEEP = T.halfDepth * 2, TALL = T.top - T.standTop;
const BED = 0.04; // metres of sand in the bottom of the tank
const GULPS = 0.6; // seconds a swallow takes to go down
const HOPS = 0.45; // ...and the hop that goes with it
const FLINCH = 0.45; // seconds it takes to rock back from something that has hit it, and come upright again
const HAND_TO_MOUTH = 0.28; // seconds something fed to it by hand is in the air
const JUMPS_OUT = 0.55; // seconds from the glass going to its feet being on the floor
const SWALLOWS = 0.75; // seconds the teacher gets to look down its throat
const CATCH = 0.14; // metres outside the glass that still counts as in the tank, for something thrown at it
// The scene when it gets out, in seconds: the longest it waits for somebody to walk over to it,
// how long it lets itself be petted, how long between one bite and the next, and how long it
// takes to grow and roar when it has finished.
const SCENE = { comes: 9, pets: 3.4, bite: 0.8, grows: 1.5 };
/** What it eats of them, in order: the arm that was petting it first. Then the rest, in one. */
const LIMBS = ['UpperArmR', 'UpperArmL', 'UpperLegR', 'UpperLegL'];
const SEEN_KEY = 'substitute.seen.petScene';

/** @param {number} colour @param {number} [roughness] */
const mat = (colour, roughness = 0.6) => new THREE.MeshStandardMaterial({ color: colour, roughness });

/**
 * @typedef {object} Model
 * @property {THREE.Group} root it stands on y = 0, and is one metre in the body before it is scaled
 * @property {THREE.Group} body what squashes and stretches
 * @property {THREE.Group} mouth
 * @property {THREE.Group[]} eyes
 * @property {THREE.Mesh[]} pupils
 * @property {THREE.Mesh[]} brows
 * @property {THREE.Mesh[]} feet
 * @property {THREE.Group[]} arms
 */

// Round, green, pale in the belly, two eyes a little too big for it, two stubby horns, and a
// mouth that is mostly a smile until it opens.
/** @returns {Model} */
function buildMonster() {
  const root = new THREE.Group();
  root.name = 'classPet';
  root.rotation.order = 'YXZ';
  const skin = mat(0x6fcf8f, 0.55), pale = mat(0xdaf4c2, 0.6), dark = mat(0x3f9a68, 0.6), horn = mat(0xf3e6c4, 0.4);
  const white = mat(0xffffff, 0.25), black = mat(0x15151a, 0.2), gum = mat(0x7a1430, 0.5), tooth = mat(0xfffbef, 0.3);
  /** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} m @param {number} x @param {number} y @param {number} z */
  const add = (parent, geo, m, x, y, z) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const body = new THREE.Group();
  body.position.y = 1;
  root.add(body);
  add(body, new THREE.SphereGeometry(1, 28, 20), skin, 0, 0, 0).scale.set(1, 0.94, 0.96);
  add(body, new THREE.SphereGeometry(0.72, 22, 16), pale, 0, -0.24, 0.4).scale.set(1, 0.9, 0.72);
  // spots down its back, and a stub of a tail
  for (const [x, y, z, r] of [[-0.45, 0.5, -0.66, 0.17], [0.3, 0.68, -0.58, 0.13], [0.55, 0.15, -0.74, 0.15], [-0.12, 0.2, -0.9, 0.11]]) {
    add(body, new THREE.SphereGeometry(r, 10, 8), dark, x, y, z).scale.setScalar(1);
  }
  add(body, new THREE.ConeGeometry(0.2, 0.5, 10), skin, 0, -0.45, -0.98).rotation.x = -1.9;
  for (const side of [-1, 1]) add(body, new THREE.ConeGeometry(0.13, 0.36, 10), horn, side * 0.42, 0.86, 0.05).rotation.z = -side * 0.45;
  // the eyes: each a group, so that it can blink
  /** @type {THREE.Group[]} */
  const eyes = [];
  /** @type {THREE.Mesh[]} */
  const pupils = [], brows = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.34, 0.34, 0.8);
    add(eye, new THREE.SphereGeometry(0.27, 18, 14), white, 0, 0, 0).scale.z = 0.7;
    const pupil = add(eye, new THREE.SphereGeometry(0.13, 14, 10), black, 0, 0, 0.14);
    pupil.scale.z = 0.5;
    add(pupil, new THREE.SphereGeometry(0.04, 8, 6), white, 0.04, 0.05, 0.1);
    body.add(eye);
    eyes.push(eye);
    pupils.push(pupil);
    // (a brow it only has once it is out: the inner end down)
    const brow = add(body, new THREE.BoxGeometry(0.4, 0.08, 0.1), dark, side * 0.34, 0.66, 0.84);
    brow.rotation.z = side * 0.5;
    brow.visible = false;
    brows.push(brow);
  }
  // the mouth: shut, it is a line with one tooth over it; open, it is most of its face
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.2, 0.86);
  add(mouth, new THREE.SphereGeometry(0.36, 20, 14), gum, 0, 0, 0).scale.set(1.3, 1, 0.4);
  for (const x of [-0.3, -0.1, 0.1, 0.3]) add(mouth, new THREE.ConeGeometry(0.06, 0.16, 6), tooth, x, 0.24 - Math.abs(x) * 0.25, 0.1).rotation.x = Math.PI;
  for (const x of [-0.2, 0, 0.2]) add(mouth, new THREE.ConeGeometry(0.05, 0.13, 6), tooth, x, -0.24 + Math.abs(x) * 0.25, 0.1);
  body.add(mouth);
  add(body, new THREE.ConeGeometry(0.045, 0.11, 6), tooth, 0.16, -0.21, 0.97).rotation.x = Math.PI;
  // feet, and two short arms
  const feet = [-1, 1].map((side) => {
    const foot = add(root, new THREE.SphereGeometry(0.3, 14, 10), dark, side * 0.45, 0.13, 0.25);
    foot.scale.set(1, 0.45, 1.5);
    return foot;
  });
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.9, 0.05, 0.2);
    add(arm, new THREE.CapsuleGeometry(0.1, 0.3, 4, 8), skin, side * 0.14, -0.12, 0).rotation.z = side * 0.9;
    body.add(arm);
    return arm;
  });
  return { root, body, mouth, eyes, pupils, brows, feet, arms };
}

/** The card on the stand. @type {import('./textures.js').Draw} */
function drawLabel(ctx, w, h) {
  ctx.fillStyle = '#fbf8ee';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#2f6a93';
  ctx.lineWidth = 10;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.fillStyle = '#1d2a3a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = t('pet.label');
  let size = 96;
  do {
    ctx.font = '700 ' + size + 'px Fredoka, sans-serif';
    size -= 6;
  } while (size > 30 && ctx.measureText(text).width > w - 60);
  ctx.fillText(text, w / 2, h / 2 + 4);
}

/** A crack across the glass, from where it is leaning on it. @type {import('./textures.js').Draw} */
function drawCrack(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  let seed = 23;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.lineCap = 'round';
  const cx = w * 0.46, cy = h * 0.6;
  for (let i = 0; i < 11; i++) {
    let a = (i / 11) * Math.PI * 2 + rnd() * 0.4, x = cx, y = cy;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 7; step++) {
      a += (rnd() - 0.5) * 0.7;
      x += Math.cos(a) * w * 0.07;
      y += Math.sin(a) * h * 0.11;
      ctx.lineTo(x, y);
      // (a branch, now and then)
      if (rnd() < 0.3) {
        ctx.lineTo(x + Math.cos(a + 1) * w * 0.04, y + Math.sin(a + 1) * h * 0.06);
        ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.arc(cx, cy, w * 0.025, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * @typedef {object} Built
 * @property {Model} pet
 * @property {THREE.Object3D[]} glass the panes and the rim round the top of them: what goes when it gets out
 * @property {THREE.Mesh} crack
 * @property {THREE.Object3D} tank the stand and the glass, all of it
 * @property {object[]} solids what the teacher walks round and thrown things bounce off, while the tank is there
 */
/** @type {Built | null} */
let built = null;

/** A thing fed to it by hand, on its way from the hand to its mouth. @typedef {{mesh: THREE.Object3D, from: THREE.Vector3, t: number, fed: import('./rules.js').RuleEvent & {type: 'petFed'}}} Morsel */

const state = {
  fed: 0, // how many feeds have gone down (the rules count one from the moment it leaves the hand)
  shown: petRadius(0, 1, 0), // the size it is drawn at, which follows the size it is
  clock: 0,
  hop: 0,
  gulp: 0,
  flinch: 0,
  blink: 3,
  /** @type {import('./pet.js').Chase | null} its way round the room, once it is out */
  chase: null,
  out: 0, // seconds since the glass went
  step: 0, // metres until its next footfall
  swallow: -1, // seconds into swallowing the teacher (-1: it has not got them)
  dark: false, // the lights are out, and it was this that put them out
  bites: 0, // how many times it has bitten this period
  loud: 0, // ...and how loud the last of them was, as a share of the recording
  /** @type {Morsel[]} */
  morsels: [],
  /** @type {{who: string, act: 'comes' | 'pets' | 'eats' | 'grows', t: number, bites: number, canSkip: boolean} | null} the scene of it getting out, while that plays */
  scene: null,
};

/** The tank, the stand under it, and the pet in it (once, when the classroom is built). */
export function buildClassPet() {
  const g = new THREE.Group();
  g.name = 'petTank';
  g.position.set(T.x, 0, T.z);
  /** @param {number} w @param {number} h @param {number} d @param {THREE.Material} m @param {number} x @param {number} y @param {number} z */
  const box = (w, h, d, m, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  // the stand: a little cupboard, with the card on its front
  const wood = mat(0x8a5a34, 0.6), woodDark = mat(0x5f3d22, 0.6), trim = mat(0x23262b, 0.5);
  box(WIDE + 0.06, T.standTop - 0.03, DEEP + 0.04, wood, 0, (T.standTop - 0.03) / 2, 0);
  box(WIDE + 0.12, 0.03, DEEP + 0.1, woodDark, 0, T.standTop - 0.015, 0);
  box(0.012, T.standTop - 0.16, 0.01, woodDark, 0, (T.standTop - 0.03) / 2, DEEP / 2 + 0.022);
  const label = canvasTexture(drawLabel, 512, 160);
  onLanguageChange(() => redrawTexture(label));
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.156), new THREE.MeshStandardMaterial({ map: label, roughness: 0.8 }));
  card.name = 'petLabel';
  card.position.set(0, T.standTop - 0.2, DEEP / 2 + 0.03);
  g.add(card);
  // the tank: sand, a dish, a few stones, and glass all round
  box(WIDE - 0.02, BED, DEEP - 0.02, mat(0xd9c48f, 0.95), 0, T.standTop + BED / 2, 0);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.03, 14), mat(0x3b6fb3, 0.4));
  dish.position.set(-WIDE / 2 + 0.13, T.standTop + BED + 0.015, -DEEP / 2 + 0.11);
  g.add(dish);
  for (const [x, z, r] of [[0.36, -0.2, 0.04], [0.4, -0.12, 0.028], [-0.3, 0.2, 0.03]]) {
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(0x8d8f93, 0.9));
    stone.position.set(x, T.standTop + BED + r * 0.6, z);
    g.add(stone);
  }
  /** @type {THREE.Object3D[]} */
  const glass = [];
  const pane = new THREE.MeshStandardMaterial({ color: 0xcfeaf5, roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false });
  const midY = T.standTop + TALL / 2;
  for (const [w, d, x, z] of [[WIDE, 0.012, 0, DEEP / 2], [WIDE, 0.012, 0, -DEEP / 2], [0.012, DEEP, WIDE / 2, 0], [0.012, DEEP, -WIDE / 2, 0]]) {
    const sheet = box(w, TALL, d, pane, x, midY, z);
    sheet.castShadow = false;
    sheet.receiveShadow = false;
    sheet.userData.noAO = true;
    sheet.raycast = () => {};
    glass.push(sheet);
  }
  // (a rim round the bottom, which stays, and one round the top, which doesn't)
  for (const y of [T.standTop + 0.012, T.top]) {
    for (const [w, d, x, z] of [[WIDE + 0.03, 0.024, 0, DEEP / 2], [WIDE + 0.03, 0.024, 0, -DEEP / 2], [0.024, DEEP + 0.03, WIDE / 2, 0], [0.024, DEEP + 0.03, -WIDE / 2, 0]]) {
      const bar = box(w, 0.024, d, trim, x, y, z);
      if (y === T.top) glass.push(bar);
    }
  }
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(WIDE - 0.03, TALL - 0.03), new THREE.MeshBasicMaterial({ map: canvasTexture(drawCrack, 512, 256), transparent: true, depthWrite: false }));
  crack.position.set(0, midY, DEEP / 2 + 0.008);
  crack.visible = false;
  crack.userData.noAO = true;
  crack.raycast = () => {};
  g.add(crack);
  scene.add(g);
  const pet = buildMonster();
  scene.add(pet.root);
  built = { pet, glass, crack, tank: g, solids: [] };
  // the teacher walks round it, and what is thrown at it bounces off it (or is eaten: see petCatches)
  const solid = { minX: T.x - T.halfWidth - 0.04, maxX: T.x + T.halfWidth + 0.04, minZ: T.z - T.halfDepth - 0.1, maxZ: T.z + T.halfDepth + 0.03 };
  built.solids = [solid, { ...solid, top: T.top }];
  resetPet();
}

/** How many feeds the tank can stand, this period. */
function feeds() {
  return S.game.tuning.petFeeds;
}

/** Where it is, as the tests and the pistol see it: in the tank whole, in it cracked, or out. */
function stage() {
  return state.chase ? 'loose' : state.fed >= feeds() - 1 ? 'cracked' : 'tank';
}

/** The size it is (what it is drawn at follows this): by its feeds in the tank, by who it has eaten once out. */
function size() {
  return state.chase ? petRadius(1, 1, S.game.tally.eaten) : petRadius(state.fed, feeds(), 0);
}

/**
 * Its bite: heard from where it is, and louder for everything it has eaten before (pet.js).
 * @param {{x: number, z: number}} from
 * @param {number} meals how many things it had eaten before the one this bite is for
 */
function bite(from, meals) {
  state.bites++;
  state.loud = biteLevel(meals);
  play('petBite', { from, level: state.loud });
}

/** How many things it has eaten so far: its feeds, and whoever it has had since. */
function meals() {
  return state.fed + S.game.tally.eaten;
}

/** Where its mouth is. @param {THREE.Vector3} into */
function mouthAt(into) {
  const b = built;
  if (!b) return into.set(T.x, T.top, T.z);
  into.copy(b.pet.root.position);
  into.y += state.shown * 0.8;
  return into;
}

/* ---------------- fed ---------------- */

const tmp = new THREE.Vector3();

/**
 * It has been fed (the rules say so): out of the teacher's hand, in which case the thing is on
 * its way to its mouth, or thrown in, in which case it is there already.
 * @param {import('./rules.js').RuleEvent & {type: 'petFed'}} fed
 */
export function petFedNow(fed) {
  if (!built) return;
  if (fed.by !== 'hand') {
    swallowed(fed);
    return;
  }
  const mesh = buildItem(fed.item);
  mesh.scale.setScalar(1.7);
  const from = new THREE.Vector3(player.x + camForward.x * 0.35, player.eye - 0.3, player.z + camForward.z * 0.35);
  mesh.position.copy(from);
  scene.add(mesh);
  state.morsels.push({ mesh, from, t: 0, fed });
}

/** @param {THREE.Object3D} mesh */
function dispose(mesh) {
  scene.remove(mesh);
  mesh.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    o.material.dispose();
  });
}

/** It has gone down: a gulp, a hop, and a size bigger (and, at the last, more than the glass will take). @param {import('./rules.js').RuleEvent & {type: 'petFed'}} fed */
function swallowed(fed) {
  const b = built;
  if (!b) return;
  const item = t('items.' + fed.item);
  state.fed = fed.fed;
  state.gulp = GULPS;
  state.hop = HOPS;
  // (this feed is counted already: the ones before it are what make it louder)
  bite(T, meals() - 1);
  if (fed.state === 'tank') pushLog(t('log.petFed', { item }));
  else if (fed.state === 'cracked') {
    b.crack.visible = true;
    play('glassCrack', { from: T, delay: 0.3 });
    pushLog(t('log.petCracked', { item }));
  } else {
    // out: the glass all over the floor, and it on the floor in front of it
    b.crack.visible = false;
    for (const part of b.glass) part.visible = false;
    burstGlass({ x: T.x, y: T.standTop + TALL / 2, z: T.z + T.halfDepth }, WIDE, TALL);
    state.chase = newChase();
    state.out = 0;
    for (const brow of b.pet.brows) brow.visible = true;
    play('petRoar', { from: T, delay: 0.35 });
    restartAnimation(el.stage, 'hit');
    pushLog(t('log.petLoose', { item }));
    beginScene();
  }
  // the first thing it is given, each period: a word to the wise (it is not only apples it eats)
  if (fed.fed === 1 && fed.state !== 'loose') pushLog(t('log.petAnything'));
}

/** @param {number} dt */
function flyMorsels(dt) {
  for (let i = state.morsels.length - 1; i >= 0; i--) {
    const m = state.morsels[i];
    m.t += dt;
    const k = Math.min(1, m.t / HAND_TO_MOUTH);
    m.mesh.position.lerpVectors(m.from, mouthAt(tmp), k);
    m.mesh.position.y += Math.sin(k * Math.PI) * 0.18;
    m.mesh.rotation.x = k * 9;
    if (k < 1) continue;
    state.morsels.splice(i, 1);
    dispose(m.mesh);
    swallowed(m.fed);
  }
}

/** @type {{id: string, position: THREE.Vector3}[]} */
const THINGS = [{ id: 'pet', position: new THREE.Vector3(T.x, T.standTop + TALL / 2, T.z + T.halfDepth) }];
/** @type {{id: string, position: THREE.Vector3}[]} */
const NOTHING = [];

/** The tank, as something to look at and feed (aim.js), for as long as there is something in it. */
export function petThings() {
  return built && S.game.pet.state !== 'loose' && R.has(S.game, 'pet') ? THINGS : NOTHING;
}

/**
 * Something the teacher threw has just touched something for the first time. If what it touched
 * was the tank (the glass, or the rim, or the sand inside it), the pet has it: it is eaten.
 * @param {{x: number, y: number, z: number}} at where the thrown thing is
 * @param {import('./rules.js').Thrown} item
 * @returns {boolean} whether it was eaten (it is gone: nothing is left to land)
 */
export function petCatches(at, item) {
  if (!built || state.chase || !R.has(S.game, 'pet')) return false;
  if (Math.abs(at.x - T.x) > T.halfWidth + CATCH || Math.abs(at.z - T.z) > T.halfDepth + CATCH) return false;
  if (at.y < T.standTop - 0.04 || at.y > T.top + 0.3) return false;
  return R.petFed(S.game, item, 'throw');
}

/* ---------------- getting out: the scene ---------------- */

/** Whether the scene has been seen before on this browser (then it can be skipped). */
function sceneSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}

/** Who goes up to it: Steve, if he is in the room and on his feet or in his seat; if not, whoever is nearest it. */
function petter() {
  /** @type {string | null} */
  let best = null;
  let least = Infinity;
  for (const s of STUDENTS) {
    const st = S.game.students[s.id], g = world.students[s.id];
    if (st.removed || st.detained || !g.visible || S.floored.has(s.id) || S.lifted.has(s.id)) continue;
    if (s.id === PET_FRIEND) return s.id;
    const far = Math.hypot(g.position.x - T.x, g.position.z - T.z);
    if (far < least) { best = s.id; least = far; }
  }
  return best;
}

// It is out. If there is anybody to come and say hello to it, everything stops for that.
function beginScene() {
  const who = S.running && S.game.phase !== 'over' && S.game.tuning.petScene ? petter() : null;
  if (!who) return;
  state.scene = { who, act: 'comes', t: 0, bites: 0, canSkip: sceneSeen() };
  S.show = true; // (the class is held where it is, and the period with it)
  S.rooted = true; // (...and the teacher, who cannot so much as look away)
  S.petting = who;
  pushLog(t('log.petFriend', { name: name(who) }));
  if (state.scene.canSkip && !S.isTouch) pushLog(t('log.petSkipHint', { skipKey: keyLabel('skip') }));
  emit('rulesChanged');
}

/** Their arms and legs are their own again (they are out of sight by now, or it is a new period). @param {string} who */
function wholeAgain(who) {
  const g = world.students[who];
  if (!g) return;
  const J = partsOf(g).joints;
  for (const limb of LIMBS) J[limb].scale.setScalar(1);
}

/** The last of them goes down, and it is over: the class pet is a size bigger, and everybody can move. @param {boolean} [skipped] */
function endScene(skipped = false) {
  const sc = state.scene, c = state.chase;
  if (!sc) return;
  state.scene = null;
  if (!S.game.students[sc.who].removed && R.eatStudent(S.game, sc.who)) takenAway(sc.who);
  wholeAgain(sc.who);
  S.show = false;
  S.rooted = false;
  S.petting = null;
  if (c) c.rest = 0.5;
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* it will be seen again */ }
  if (skipped) pushLog(t('log.petSkipped', { name: name(sc.who) }));
  emit('rulesChanged');
}

/** The skip key, while the scene plays: a scene seen before is looked away from. Returns whether there was one to skip. */
export function skipPetScene() {
  const sc = state.scene;
  if (!sc || !sc.canSkip || !S.running || S.paused) return false;
  endScene(true);
  return true;
}

/** @param {number} dt */
function playScene(dt) {
  const sc = state.scene, c = state.chase;
  if (!sc || !c) return;
  // (the period ended some other way, or whoever it was is not there any more: nothing to play)
  if (!S.running || S.game.phase === 'over') {
    state.scene = null;
    wholeAgain(sc.who);
    S.show = S.rooted = false;
    S.petting = null;
    return;
  }
  sc.t += dt;
  state.out += dt;
  c.rest = Math.max(c.rest, 1); // (it stays where it landed until this is over)
  const g = world.students[sc.who];
  // the teacher's eyes are brought round to it, and kept on it
  const want = Math.atan2(-(c.x - player.x), -(c.z - player.z));
  const far = Math.hypot(c.x - player.x, c.z - player.z) || 1;
  const k = Math.min(1, 5 * dt);
  player.yaw += Math.atan2(Math.sin(want - player.yaw), Math.cos(want - player.yaw)) * k;
  player.pitch += (Math.atan2(Math.max(0.5, state.shown) - player.eye, far) - player.pitch) * k;
  // it turns to whoever has come to see it
  c.yaw = Math.atan2(g.position.x - c.x, g.position.z - c.z);
  const J = partsOf(g).joints;
  if (sc.act === 'comes') {
    if (!reachedPet(sc.who) && sc.t < SCENE.comes) return;
    sc.act = 'pets';
    sc.t = 0;
    // (only Steve has the line for it)
    if (sc.who === PET_FRIEND) studentReacts(sc.who, 'pet');
    pushLog(t('log.petPetting', { name: name(sc.who) }));
  } else if (sc.act === 'pets') {
    // a hand out to the top of its head, and to and fro
    J.UpperArmR.rotation.set(-1.15 + Math.sin(sc.t * 7) * 0.12, 0, -0.1);
    J.LowerArmR.rotation.set(-0.35 + Math.sin(sc.t * 7) * 0.2, 0, 0);
    J.Spine.rotation.x = 0.22;
    if (sc.t < SCENE.pets) return;
    sc.act = 'eats';
    sc.t = 0;
    flashPose(sc.who, 'dread', SCENE.bite * (LIMBS.length + 2));
    pushLog(t('log.petLimbs', { name: name(sc.who) }));
  } else if (sc.act === 'eats') {
    // a bite at a time: each limb is there, and then it is not
    const due = Math.min(LIMBS.length + 1, Math.floor(sc.t / SCENE.bite) + 1);
    while (sc.bites < due) {
      const bitten = sc.bites++;
      state.gulp = GULPS;
      state.hop = HOPS;
      // (one student, however many bites they take: every one of them as loud as the first)
      bite(c, meals());
      if (bitten < LIMBS.length) J[LIMBS[bitten]].scale.setScalar(0.0001);
      else {
        // ...and the rest of them, in one
        if (R.eatStudent(S.game, sc.who)) takenAway(sc.who);
        wholeAgain(sc.who);
        S.petting = null;
        restartAnimation(el.stage, 'hit');
        play('petRoar', { from: c, delay: 0.45 });
        pushLog(t('log.petFinished', { name: name(sc.who) }));
        sc.act = 'grows';
        sc.t = 0;
        emit('rulesChanged');
      }
    }
  } else if (sc.t >= SCENE.grows) endScene();
}

/* ---------------- loose ---------------- */

/** Everybody it could get to: the students still in the room and on their feet (or in their seats), and the teacher. */
function prey() {
  /** @type {import('./pet.js').Prey[]} */
  const people = [{ id: TEACHER, x: player.x, z: player.z }];
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    if (S.game.students[s.id].removed || !g.visible || S.floored.has(s.id) || S.lifted.has(s.id)) continue;
    people.push({ id: s.id, x: g.position.x, z: g.position.z });
  }
  return people;
}

/** @param {number} dt */
function roam(dt) {
  const c = state.chase;
  if (!c) return;
  const mine = S.threat === c.threat;
  // the period is over, or something else has the room: it stands where it is, and nobody runs from it
  if (!S.running || S.game.phase === 'over' || frozen()) {
    if (mine) S.threat = null;
    return;
  }
  S.threat = c.threat;
  state.out += dt;
  const eaten = S.game.tally.eaten;
  const was = { x: c.x, z: c.z };
  const got = stepChase(c, prey(), eaten, Math.min(dt, 0.5));
  // its footfalls: heavier, and further apart, the bigger it has got
  state.step -= Math.hypot(c.x - was.x, c.z - was.z);
  if (state.step <= 0 && (c.x !== was.x || c.z !== was.z)) {
    state.step = 0.5 + state.shown * 0.9;
    play('footstep', { from: c, loud: Math.min(1, 0.25 + state.shown * 0.8), rate: Math.max(0.55, 1.15 - state.shown * 0.6) });
  }
  if (got === TEACHER) {
    state.swallow = 0;
    bite(c, meals());
    restartAnimation(el.hitVignette, 'show');
    pushLog(t('log.petAteYou'));
  } else if (got && R.eatStudent(S.game, got)) {
    // gone, in one: nobody is left standing there to be walked into
    takenAway(got);
    state.gulp = GULPS;
    bite(c, meals() - 1);
    restartAnimation(el.stage, 'hit');
    pushLog(t('log.petAte', { name: name(got) }));
    emit('rulesChanged');
  }
}

// It has the teacher: its mouth, from the inside, for as long as it takes to shut. Then the dark,
// and the end of the period.
/** @param {number} dt */
function swallowing(dt) {
  const b = built;
  if (!b || S.game.phase === 'over') return;
  state.swallow += dt;
  const k = Math.min(1, state.swallow / SWALLOWS);
  const r = Math.max(0.55, state.shown) * (1 + k * 0.5);
  // (its mouth is on the front of it, this far up: the teacher is never inside it, only about to be)
  const far = r * 1.02 + 0.15 + (1 - k) * 0.7;
  const g = b.pet.root;
  g.scale.setScalar(r);
  g.position.set(player.x + camForward.x * far, Math.max(0, player.eye - r * 0.8), player.z + camForward.z * far);
  g.rotation.set(0, Math.atan2(-camForward.x, -camForward.z), 0);
  // (and it opens until there is nothing else to see)
  b.pet.mouth.scale.set(1 + k * 2, 1.2 + k * 2.6, 1 + k);
  for (const eye of b.pet.eyes) eye.scale.y = 1;
  if (k > 0.55) {
    state.dark = true;
    darken((k - 0.55) / 0.45);
  }
  if (k < 1) return;
  R.endSpecial(S.game, 'eaten');
  emit('rulesChanged');
}

/* ---------------- how it stands, every frame ---------------- */

/** @param {number} dt */
function pose(dt) {
  const b = built;
  if (!b) return;
  const { root, body, mouth, eyes, pupils, feet, arms } = b.pet;
  const c = state.chase;
  const want = size();
  state.shown += (want - state.shown) * Math.min(1, dt * 4);
  const r = state.shown;
  root.scale.setScalar(r);
  state.hop = Math.max(0, state.hop - dt);
  state.gulp = Math.max(0, state.gulp - dt);
  state.flinch = Math.max(0, state.flinch - dt);
  state.blink -= dt;
  if (state.blink < -0.12) state.blink = 1.5 + Math.random() * 3.5;
  for (const eye of eyes) eye.scale.y = state.blink < 0 ? 0.1 : 1;
  // a swallow: it bulges as it goes down
  const down = state.gulp > 0 ? Math.sin((1 - state.gulp / GULPS) * Math.PI) : 0;
  const breath = Math.sin(state.clock * 2.6) * 0.03;
  body.scale.set(1 + down * 0.16 - breath * 0.5, 1 - down * 0.12 + breath, 1 + down * 0.16 - breath * 0.5);
  const hop = state.hop > 0 ? Math.sin((1 - state.hop / HOPS) * Math.PI) : 0;
  // what it is looking at: the teacher from its tank, and whoever it is after once it is out
  let lookX = player.x, lookZ = player.z;
  let open = 0.1, reach = 0, wave = 0;
  if (!c) {
    // in its tank: it watches the teacher, and gets excited when they come near with something to eat
    const near = Math.hypot(player.x - T.x, player.z - T.z);
    const hungry = S.running && near < 4 && R.petFood(S.game) !== null;
    const bounce = hungry ? Math.abs(Math.sin(state.clock * 7)) * 0.05 : 0;
    root.position.set(T.x, T.standTop + BED + hop * 0.1 + bounce, T.z);
    root.rotation.set(0, Math.atan2(lookX - T.x, lookZ - T.z), 0);
    open = hungry ? 0.4 + Math.sin(state.clock * 7) * 0.12 : 0.1;
    wave = hungry ? 0.9 + Math.sin(state.clock * 9) * 0.5 : 0;
    // (something is on its way to its mouth: wide)
    if (state.morsels.length) open = 1;
  } else {
    // out: over the edge of the tank and down, a roar, and then after them
    const jump = Math.min(1, state.out / JUMPS_OUT);
    const moving = c.rest <= 0;
    const pace = 6 + (1 - Math.min(1, r)) * 5;
    const stride = moving ? Math.sin(state.clock * pace) : 0;
    const lift = moving ? Math.abs(Math.cos(state.clock * pace)) * 0.09 * r : 0;
    root.position.set(T.x + (c.x - T.x) * jump, (1 - jump) * (T.standTop + BED) + Math.sin(jump * Math.PI) * 0.3 + lift, T.z + (c.z - T.z) * jump);
    root.rotation.set(-0.45 * Math.sin(Math.PI * Math.sqrt(1 - state.flinch / FLINCH)), c.yaw, stride * 0.1);
    feet[0].position.z = 0.25 + stride * 0.25;
    feet[1].position.z = 0.25 - stride * 0.25;
    const target = c.target === TEACHER ? { x: player.x, z: player.z } : c.target ? world.students[c.target].position : null;
    if (target) { lookX = target.x; lookZ = target.z; }
    const off = target ? Math.hypot(target.x - c.x, target.z - c.z) : Infinity;
    // (the roar, just out; then chomping as it comes, and wide when it is nearly on somebody)
    const roaring = state.out > JUMPS_OUT && state.out < JUMPS_OUT + 1.3;
    open = roaring ? 1.1 : !moving ? 0.25 : off < petReach(S.game.tally.eaten) + 1.2 ? 1 : 0.45 + Math.sin(state.clock * 9) * 0.3;
    reach = moving ? 1 : roaring ? 1.4 : 0;
  }
  if (state.gulp > 0) open = Math.max(0.05, state.gulp / GULPS > 0.7 ? 1 : 0.05);
  mouth.scale.set(1, Math.max(0.05, open), 1);
  // its eyes follow what it is looking at, as far as they can
  const yaw = root.rotation.y;
  const dx = lookX - root.position.x, dz = lookZ - root.position.z, far = Math.hypot(dx, dz) || 1;
  const side = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / far;
  for (const pupil of pupils) pupil.position.x = Math.max(-0.09, Math.min(0.09, side * 0.09));
  arms.forEach((arm, i) => {
    const sign = i ? 1 : -1;
    arm.rotation.z = sign * wave;
    arm.rotation.x = -reach * (1.1 + Math.sin(state.clock * 8 + i) * 0.25);
  });
}

/** @param {number} dt seconds since the last frame */
export function updatePet(dt) {
  if (!built) return;
  // (a menu over the class holds it as it holds them)
  const time = S.paused || S.disciplineTarget !== null ? 0 : dt;
  state.clock += time;
  flyMorsels(time);
  if (state.swallow >= 0) {
    swallowing(time);
    return;
  }
  if (state.scene) {
    playScene(time);
    pose(time);
    // (petted, it shuts its eyes; with its mouth full, or roaring at the end of it, it does not)
    const sc = /** @type {typeof state.scene} */ (state.scene), b = built;
    if (sc && b && sc.act === 'pets') for (const eye of b.pet.eyes) eye.scale.y = 0.25;
    if (sc && b && sc.act === 'grows') b.pet.mouth.scale.set(1, 1.1, 1);
    return;
  }
  roam(time);
  if (state.swallow < 0) pose(time);
}

/* ---------------- hit ---------------- */

/** Whether it is out, and past the moment it takes to get out: there to be hit, and to hit. */
function about() {
  return !!state.chase && state.out > JUMPS_OUT && state.swallow < 0 && S.running;
}

/**
 * Where a thrown thing has to pass to hit it, once it is out: a line up its middle, and how wide
 * of that still counts (flight.js). Null while it is in its tank.
 * @returns {import('./flight.js').Target | null}
 */
export function petTarget() {
  const c = state.chase;
  if (!c || !about()) return null;
  const r = state.shown;
  return { id: PET, from: { x: c.x, y: r * 0.7, z: c.z }, to: { x: c.x, y: r * 1.3, z: c.z }, wide: r * 0.8 };
}

/** It rocks back. */
function flinch() {
  state.flinch = FLINCH;
  if (state.chase) rockBack(state.chase);
}

/**
 * Something the teacher threw has hit it. It bounces off.
 * @param {import('./rules.js').Thrown} item
 */
export function peltPet(item) {
  if (!about()) return false;
  flinch();
  play('bonk', { from: state.chase });
  pushLog(t('log.petPelted', { item: t('items.' + item) }));
  return true;
}

/** @type {THREE.Intersection[]} */
const met = [];

/**
 * How far along a line of sight it is (the pistol's: gun.js), in its tank or out of it. Infinity
 * when the line goes by it.
 * @param {THREE.Raycaster} sight
 */
export function petOnLine(sight) {
  if (!built || state.swallow >= 0) return Infinity;
  met.length = 0;
  sight.intersectObject(built.pet.root, true, met);
  return met.length ? met[0].distance : Infinity;
}

/** A round has found it. It flinches. */
export function shootPet() {
  flinch();
}

/* ---------------- a new period ---------------- */

/** Back in its tank, as small as it started, with the glass whole. */
export function resetPet() {
  for (const m of state.morsels.splice(0)) dispose(m.mesh);
  if (state.chase && S.threat === state.chase.threat) S.threat = null;
  if (state.dark) darken(0);
  if (state.scene) {
    wholeAgain(state.scene.who);
    S.show = S.rooted = false;
  }
  S.petting = null;
  S.rooted = false;
  Object.assign(state, { fed: 0, shown: petRadius(0, 1, 0), hop: 0, gulp: 0, flinch: 0, chase: null, out: 0, step: 0, swallow: -1, dark: false, bites: 0, loud: 0, scene: null });
  const b = built;
  if (!b) return;
  // (on a day of the school week with no class pet, the corner is empty: no tank, nothing in it, nothing to walk round)
  const here = R.has(S.game, 'pet');
  b.tank.visible = b.pet.root.visible = here;
  const [wall, block] = b.solids;
  for (const [list, solid] of /** @type {[object[], object][]} */ ([[world.boxColliders, wall], [world.solids, block]])) {
    const at = list.indexOf(solid);
    if (here && at < 0) list.push(solid);
    if (!here && at >= 0) list.splice(at, 1);
  }
  b.crack.visible = false;
  for (const part of b.glass) part.visible = true;
  for (const brow of b.pet.brows) brow.visible = false;
  b.pet.mouth.scale.set(1, 0.1, 1);
  b.pet.root.rotation.set(0, 0, 0);
  for (const foot of b.pet.feet) foot.position.z = 0.25;
  pose(0);
}

/** How it is (for the tests): where, how big, how often fed, who it is after, and what is left of the glass. */
export function petNow() {
  const b = built;
  const at = b ? b.pet.root.position : { x: T.x, y: 0, z: T.z };
  return {
    stage: stage(),
    // (the scene of it getting out, while that plays: who has gone up to it, what is happening, and whether it can be skipped)
    scene: state.scene ? { who: state.scene.who, act: state.scene.act, bites: state.scene.bites, canSkip: state.scene.canSkip } : null,
    fed: state.fed,
    radius: state.shown,
    at: { x: at.x, y: at.y, z: at.z },
    after: state.chase ? state.chase.target : null,
    resting: state.chase ? state.chase.rest : 0,
    glass: !b || b.glass[0].visible ? (b && b.crack.visible ? 'cracked' : 'whole') : 'gone',
    feeding: state.morsels.length,
    flinching: state.flinch > 0,
    swallowing: state.swallow >= 0,
    bites: state.bites,
    biteLevel: state.loud,
    tank: { ...T },
  };
}

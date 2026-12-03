// Line 2 of the phone: "Order food". What turns up for one phone call is the joke. At once a
// mariachi band (trumpet, violin, guitar and guitarrón) comes in at the door, playing, and lines
// up along the wall; three caterers carry tables in over their heads and lay out a whole Mexican
// buffet along the windows (hot trays, a stack of tortillas, a salsa bar, a piñata over it);
// and one more man, wearing a tower of sombreros, sends one spinning onto every head in the room,
// the teacher's last. Everybody is cheerful, good at this, and quick. When they are done they
// wave and go. The buffet and the sombreros stay for the period, and the class is up at the
// food a few at a time (rules.js).
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { BUFFET, ROOM, STUDENTS } from './data.js';
import { S } from './session.js';
import { camera, scene, world } from './world.js';
import { buildCharacter, characterData, partsOf, setWalking } from './characters.js';
import { applyExpression } from './face.js';
import { walkAlong } from './principal.js';
import { setDoorOpen } from './decor.js';
import { player } from './player.js';
import { canvasTexture } from './textures.js';
import { visitorSays } from './shout.js';
import { speaking } from './voice.js';
import { LINE_PATIENCE } from './lecture.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { heard, setLoop, stopLoop } from './audio.js';
import { atBuffet } from './roam.js';

const DOOR = { x: ROOM.doorX, z: ROOM.backZ - 0.5 };
const OUTSIDE = { x: ROOM.doorX, z: ROOM.backZ + 1.4 };
const INSIDE = { x: ROOM.doorX + 0.5, z: 4.9 }; // a step into the room, where everybody turns
const BAND_AT = [1.5, 2.25, 3.0, 3.75].map((z) => ({ x: -3.5, z })); // along the wall by the cubbies, facing the room
const SERVE_X = BUFFET.tables[0].x - BUFFET.wide / 2 - 0.42; // where a caterer stands to their table
const AISLE_END = { x: 0, z: -1.7 }; // how far up the middle of the room the man with the sombreros goes
const QUICK = 3.5; // metres a second: everybody here is in a hurry, and enjoying it
const SECONDS = { setDown: 0.35, dish: 0.36, toss: 0.4, flight: 0.55, wave: 0.6 };
const ENTER = { band: 0, caterers: 1.0, hats: 2.3 }; // when each lot starts coming in, and...
const GAP = 0.38; // ...how far behind each other they are
const LOOP = 'mariachi';
const BREATH = 0.35; // seconds between one of them finishing a line and the next of them starting theirs
const BRIM_UP = 0.255; // metres above the teacher's eyes their own brim sits: a strip of it shows along the top of the view
const HEAD = 0.185; // metres: a student's head (characters.js), which a sombrero is made to fit

/** @typedef {{x: number, z: number}} Point */
/**
 * One of the people who come.
 * @typedef {object} Actor
 * @property {'trumpet' | 'violin' | 'guitar' | 'guitarron' | 'caterer' | 'hats'} role
 * @property {THREE.Object3D} g
 * @property {Record<string, THREE.Object3D>} J their joints
 * @property {number} at when they come in, seconds into the visit
 * @property {Point[]} path
 * @property {'waiting' | 'in' | 'work' | 'out' | 'gone'} doing
 * @property {number} t seconds into what they are doing
 * @property {number} done how many things they have done of it (dishes laid, hats thrown)
 * @property {number} which of their kind they are
 * @property {THREE.Vector3} headAt
 */
/** @typedef {{mesh: THREE.Object3D, from: THREE.Vector3, to: string | null, t: number}} Flying a sombrero in the air, and whose head it is for (null: the teacher's) */

/** @type {{actors: Actor[], tables: {group: THREE.Group, dishes: THREE.Object3D[], box: {minX: number, maxX: number, minZ: number, maxZ: number, top: number}}[], pinata: THREE.Object3D, stack: THREE.Object3D[], brim: THREE.Object3D} | null} */
let cast = null;
/**
 * (`lines`: what they have still to say, in the order it came up; `waited`: how long the next of
 * those has been kept waiting for a voice to finish; `breath`: the pause before the next; `held`:
 * how long any line has had to wait, all told)
 * @type {{t: number, flying: Flying[], todo: (string | null)[], laid: boolean, cheered: number, tossAt: number, leaveAt: number, lines: {who: import('./shout.js').Speaker, key: string}[], waited: number, breath: number, held: number} | null}
 */
let visit = null;
/** @type {Map<string, THREE.Object3D>} the sombrero on each student's head */
const worn = new Map();
let teacherHat = 0; // seconds since the teacher got theirs (0: they have none)
let found = false; // the class has been seen at the buffet, and it has been said
let off = false; // the class has its sombreros off, out of respect (chief.js)

/* ---------------- things ---------------- */

/** @param {number} colour @param {number} [roughness] @param {number} [metalness] */
const paint = (colour, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness });
const STRAW = paint(0xe2bf62, 0.85), RED = paint(0xc8341f, 0.7), FELT = paint(0x17181c, 0.8), SILVER = paint(0xc9ccd1, 0.35, 0.8);
const WOOD = paint(0x9a6a3c, 0.6), BRASS = paint(0xd9a93a, 0.3, 0.85), WHITE = paint(0xf4f4f0, 0.6);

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

const BRIM = new THREE.LatheGeometry([[0.13, 0], [0.26, -0.018], [0.33, 0.005], [0.36, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
const CROWN = new THREE.CylinderGeometry(0.095, 0.158, 0.2, 20).translate(0, 0.1, 0);
const BAND = new THREE.CylinderGeometry(0.162, 0.166, 0.04, 20).translate(0, 0.03, 0);
const TRIM = new THREE.TorusGeometry(0.36, 0.012, 6, 28).rotateX(Math.PI / 2).translate(0, 0.06, 0);

/**
 * A sombrero, sized for a head of radius `r`. `dark`: the band's own, black felt and silver.
 * @param {number} r
 * @param {boolean} [dark]
 */
function sombrero(r, dark = false) {
  const g = new THREE.Group();
  g.name = 'sombrero';
  const main = dark ? FELT : STRAW, trim = dark ? SILVER : RED;
  const brim = add(g, BRIM, main, 0, 0, 0);
  /** @type {THREE.MeshStandardMaterial} */ (brim.material).side = THREE.DoubleSide;
  add(g, CROWN, main, 0, 0, 0);
  add(g, BAND, trim, 0, 0, 0);
  add(g, TRIM, trim, 0, 0, 0);
  g.scale.setScalar(r / HEAD);
  return g;
}

// How high on a head a hat sits: on the hair, whatever there is of it (a hard hat counts).
/** @param {THREE.Object3D} character */
function hatHeight(character) {
  const parts = partsOf(character);
  const { radius: r, centreY: cy } = parts.headBall;
  let top = cy + r;
  for (const child of parts.head.children) {
    const mesh = /** @type {THREE.Mesh} */ (child);
    if (!mesh.isMesh || !mesh.geometry) continue;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    if (box) top = Math.max(top, box.max.y * mesh.scale.y + mesh.position.y);
  }
  return Math.max(cy + r * 0.55, Math.min(cy + r * 1.3, top - r * 0.45));
}

/** Puts a sombrero on a student's head, to stay. @param {string} id @param {THREE.Object3D} [hat] */
function crown(id, hat) {
  const g = world.students[id];
  if (!g || worn.has(id)) {
    if (hat) hat.removeFromParent();
    return;
  }
  const parts = partsOf(g);
  const mine = hat || sombrero(parts.headBall.radius);
  mine.scale.setScalar(parts.headBall.radius / HEAD);
  parts.head.add(mine);
  mine.position.set(0, hatHeight(g), 0);
  mine.rotation.set(0.06, Math.random() * 6, -0.05);
  mine.visible = !off;
  worn.set(id, mine);
}

/** A cloth in the stripes of a serape, for a table. @type {import('./textures.js').Draw} */
function drawCloth(ctx, w, h) {
  const stripes = ['#c8341f', '#f2b93b', '#3f8f44', '#f4f4f0', '#2f6fb5', '#e0652b', '#c8341f', '#7a3fa3', '#f2b93b'];
  stripes.forEach((colour, i) => {
    ctx.fillStyle = colour;
    ctx.fillRect(0, (i / stripes.length) * h, w, h / stripes.length + 1);
  });
}

/** @param {number} radius @param {number} colour what is in it */
function bowl(radius, colour) {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(radius, radius * 0.62, radius * 0.7, 16), paint(0x9a4f2c, 0.6), 0, radius * 0.35, 0);
  add(g, new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 0.01, 16), paint(colour, 0.8), 0, radius * 0.7, 0);
  return g;
}

/** A hot tray on its stand, with a flame under it. @param {number} colour what is in it */
function tray(colour) {
  const g = new THREE.Group();
  add(g, new THREE.BoxGeometry(0.42, 0.07, 0.3), SILVER, 0, 0.15, 0);
  add(g, new THREE.BoxGeometry(0.38, 0.012, 0.26), paint(colour, 0.85), 0, 0.186, 0);
  for (const x of [-0.17, 0.17]) add(g, new THREE.BoxGeometry(0.02, 0.12, 0.26), SILVER, x, 0.06, 0);
  add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), paint(0x2b2d31), 0, 0.015, 0);
  add(g, new THREE.ConeGeometry(0.018, 0.05, 8), new THREE.MeshStandardMaterial({ color: 0xffb030, emissive: 0xff8a10, emissiveIntensity: 2 }), 0, 0.055, 0).castShadow = false;
  return g;
}

/** What goes on each table, with where on it (along the table, and across). */
function dishesFor(/** @type {number} */ which) {
  /** @type {[THREE.Object3D, number, number][]} */
  const list = [];
  if (which === 0) {
    // the hot trays: rice, beans, and something that was a pig
    [0xe39a4a, 0x5a3320, 0x9a5630].forEach((colour, i) => list.push([tray(colour), (i - 1) * 0.33, 0]));
    const plates = new THREE.Group();
    for (let i = 0; i < 9; i++) add(plates, new THREE.CylinderGeometry(0.1, 0.085, 0.012, 18), WHITE, 0, 0.006 + i * 0.013, 0);
    list.push([plates, -0.4, -0.2]);
  } else if (which === 1) {
    // tortillas in a stack, shells in a row, guacamole and limes
    const stack = new THREE.Group();
    add(stack, new THREE.CylinderGeometry(0.15, 0.13, 0.05, 18), paint(0xb5651d, 0.9), 0, 0.025, 0);
    add(stack, new THREE.CylinderGeometry(0.115, 0.115, 0.14, 18), paint(0xf0deb0, 0.9), 0, 0.12, 0);
    list.push([stack, -0.32, 0.02]);
    const shells = new THREE.Group();
    for (let i = 0; i < 6; i++) add(shells, new THREE.TorusGeometry(0.07, 0.022, 6, 12, Math.PI).rotateY(Math.PI / 2), paint(0xf2c14e, 0.8), 0, 0.03, (i - 2.5) * 0.06).scale.set(1, 1, 0.5);
    list.push([shells, 0.02, 0.12]);
    list.push([bowl(0.11, 0x6fae3f), 0.3, -0.12]);
    const limes = bowl(0.08, 0x3f8f44);
    for (let i = 0; i < 5; i++) add(limes, new THREE.SphereGeometry(0.028, 8, 6), paint(0x6fbf3a, 0.6), Math.cos(i * 1.3) * 0.035, 0.075, Math.sin(i * 1.3) * 0.035);
    list.push([limes, 0.02, -0.17]);
    list.push([bowl(0.1, 0xf4f4f0), 0.34, 0.14]);
  } else {
    // the salsa bar, the chips, and a jug of something pink
    [0xc8341f, 0x4f9a3a, 0xe0652b, 0x7a1f14].forEach((colour, i) => list.push([bowl(0.075, colour), -0.36 + i * 0.19, 0.14]));
    const chips = bowl(0.15, 0xf2c14e);
    for (let i = 0; i < 9; i++) {
      const chip = add(chips, new THREE.ConeGeometry(0.045, 0.012, 3), paint(0xf2b93b, 0.8), Math.cos(i * 2.4) * 0.07, 0.12 + (i % 3) * 0.016, Math.sin(i * 2.4) * 0.07);
      chip.rotation.set(i, i * 2, i * 3);
    }
    list.push([chips, -0.18, -0.13]);
    const jug = new THREE.Group();
    add(jug, new THREE.CylinderGeometry(0.075, 0.065, 0.24, 16), new THREE.MeshStandardMaterial({ color: 0xff8fa8, roughness: 0.15, transparent: true, opacity: 0.85 }), 0, 0.12, 0);
    add(jug, new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI).rotateZ(-Math.PI / 2), WHITE, 0.075, 0.13, 0);
    list.push([jug, 0.28, -0.12]);
  }
  return list;
}

/** A table with its cloth on, long along the wall, and everything that will be put on it (not yet showing). @param {number} which */
function buildTable(which) {
  const g = new THREE.Group();
  g.name = 'buffetTable' + which;
  const { wide, long } = BUFFET;
  add(g, new THREE.BoxGeometry(wide, 0.04, long), WOOD, 0, 0.72, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(g, new THREE.BoxGeometry(0.04, 0.7, 0.04), paint(0x2b2d31, 0.5), x * (wide / 2 - 0.05), 0.35, z * (long / 2 - 0.05));
  const cloth = new THREE.MeshStandardMaterial({ map: canvasTexture(drawCloth, 64, 256), roughness: 0.9 });
  add(g, new THREE.BoxGeometry(wide + 0.04, 0.012, long + 0.04), cloth, 0, 0.746, 0);
  add(g, new THREE.BoxGeometry(0.012, 0.3, long + 0.04), cloth, -wide / 2 - 0.02, 0.6, 0); // (hanging down the room side)
  const dishes = dishesFor(which).map(([dish, along, across]) => {
    dish.position.set(across, 0.752, along);
    dish.visible = false;
    g.add(dish);
    return dish;
  });
  g.visible = false;
  scene.add(g);
  const at = BUFFET.tables[which];
  return { group: g, dishes, box: { minX: at.x - wide / 2, maxX: at.x + wide / 2, minZ: at.z - long / 2, maxZ: at.z + long / 2, top: 0.76 } };
}

// A star of a piñata, on a string from the ceiling, over where the class stands to eat.
function buildPinata() {
  const g = new THREE.Group();
  g.name = 'pinata';
  const colours = [0xe14b34, 0xf2b93b, 0x3f8f44, 0x2f6fb5, 0xc4338a, 0xe0652b, 0x26a69a];
  add(g, new THREE.SphereGeometry(0.17, 16, 12), paint(0xf2b93b, 0.9), 0, 0, 0);
  colours.forEach((colour, i) => {
    const up = i === 0, a = ((i - 1) / 6) * Math.PI * 2;
    const dir = up ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(Math.cos(a), 0.25, Math.sin(a)).normalize();
    const point = add(g, new THREE.ConeGeometry(0.075, 0.3, 10).translate(0, 0.15, 0), paint(colour, 0.9), dir.x * 0.13, dir.y * 0.13, dir.z * 0.13);
    point.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    add(point, new THREE.SphereGeometry(0.03, 8, 6), paint(0xf4f4f0, 0.9), 0, 0.3, 0);
  });
  const height = ROOM.height - 2.2;
  add(g, new THREE.CylinderGeometry(0.006, 0.006, height, 6), paint(0xf4f4f0, 0.9), 0, 0.17 + height / 2, 0).castShadow = false;
  g.position.set(BUFFET.spots[0].x + 0.35, 2.03, BUFFET.tables[1].z);
  g.visible = false;
  scene.add(g);
  return g;
}

// The teacher's own sombrero, as the teacher sees it: the underside of its brim, along the top
// of the view.
function buildBrim() {
  const g = new THREE.Group();
  g.name = 'teacherSombrero';
  g.userData.noAO = true;
  const under = new THREE.MeshStandardMaterial({ color: 0xd9b458, roughness: 0.9, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.42, 40, 1), under);
  ring.rotation.x = Math.PI / 2;
  const edge = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 6, 40).rotateX(Math.PI / 2), RED);
  g.add(ring, edge);
  g.traverse((o) => { o.raycast = () => {}; });
  g.position.set(0, BRIM_UP, 0);
  g.visible = false;
  camera.add(g);
  return g;
}

/* ---------------- people ---------------- */

/** @type {import('./characters.js').Look[]} */
const FACES = [
  { skin: 0xc68b5c, hair: 0x1b1b1b, style: 'short', shirt: 0, pants: 0, shoes: 0x15161a, headScale: 0.8 },
  { skin: 0xd9a679, hair: 0x23201f, style: 'short', shirt: 0, pants: 0, shoes: 0x15161a, headScale: 0.8 },
  { skin: 0xb5794a, hair: 0x2a1d14, style: 'flat', shirt: 0, pants: 0, shoes: 0x15161a, headScale: 0.8 },
  { skin: 0xe0b08a, hair: 0x1b1b1b, style: 'short', shirt: 0, pants: 0, shoes: 0x15161a, headScale: 0.8 },
];

/**
 * @param {Actor['role']} role
 * @param {number} which
 * @param {number} at
 * @returns {Actor}
 */
function person(role, which, at) {
  const band = role !== 'caterer' && role !== 'hats';
  const who = FACES[(which + (band ? 0 : role === 'hats' ? 3 : 1)) % FACES.length];
  // the band in black and silver, with a red tie; the caterers in whites; the man with the hats in the brightest shirt he owns
  const look = band ? { ...who, shirt: 0x17181c, sleeves: true, tie: 0xc8341f, pants: 0x17181c }
    : role === 'caterer' ? { ...who, shirt: 0xf4f4f0, sleeves: true, pants: 0x2b2d31 }
      : { ...who, shirt: 0xe0652b, pants: 0x4b5a8a };
  const g = buildCharacter({ id: 'fiesta-' + role + which, type: null, seated: false, look });
  g.name = 'fiesta-' + role + (role === 'caterer' ? which : '');
  g.scale.setScalar(1.2);
  const parts = partsOf(g), J = parts.joints;
  const { radius: r, centreY: cy } = parts.headBall;
  applyExpression(parts.face, { mouthSmile_L: 0.9, mouthSmile_R: 0.9, eyeSquint_L: 0.3, eyeSquint_R: 0.3 });
  // a moustache, for those who play
  if (band) add(J.Head, new THREE.CapsuleGeometry(r * 0.08, r * 0.4, 4, 8).rotateZ(Math.PI / 2), paint(0x1b1b1b, 0.8), 0, cy - r * 0.27, r * 0.95);
  if (band) {
    const hat = sombrero(r, true);
    hat.position.set(0, hatHeight(g), 0);
    J.Head.add(hat);
  }
  if (role === 'trumpet') {
    // held to his lips, bell out in front
    const horn = new THREE.Group();
    add(horn, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8).rotateX(Math.PI / 2), BRASS, 0, 0, 0.17);
    add(horn, new THREE.ConeGeometry(0.06, 0.12, 14, 1, true).rotateX(-Math.PI / 2), BRASS, 0, 0, 0.38);
    for (let i = 0; i < 3; i++) add(horn, new THREE.CylinderGeometry(0.011, 0.011, 0.07, 8), BRASS, 0, 0.02, 0.14 + i * 0.035);
    horn.position.set(0, cy - r * 0.42, r * 0.95);
    J.Head.add(horn);
  } else if (role === 'violin') {
    // under his chin, and the bow in his other hand
    const fiddle = new THREE.Group();
    add(fiddle, new THREE.BoxGeometry(0.13, 0.035, 0.24), paint(0x8a4b2a, 0.45), 0, 0, 0.1);
    add(fiddle, new THREE.BoxGeometry(0.025, 0.02, 0.2), paint(0x2a1d14, 0.5), 0, 0.012, 0.3);
    fiddle.position.set(0.1, 0.33, 0.08);
    fiddle.rotation.set(-0.15, 0.75, 0.2);
    J.Spine.add(fiddle);
    add(J.WristR, new THREE.CylinderGeometry(0.005, 0.005, 0.46, 6).rotateZ(Math.PI / 2), paint(0xe6dcc4, 0.6), 0.14, -0.03, 0.02);
  } else if (role === 'guitar' || role === 'guitarron') {
    // across the front of him: the guitarrón is the same thing, twice the size and half the notes
    const big = role === 'guitarron' ? 1.55 : 1;
    const guitar = new THREE.Group();
    add(guitar, new THREE.CylinderGeometry(0.15, 0.15, 0.08, 18).rotateX(Math.PI / 2), paint(role === 'guitarron' ? 0x7a4a26 : 0xc98a3c, 0.4), 0, 0, 0).scale.set(1, 1.2, 1);
    add(guitar, new THREE.CylinderGeometry(0.105, 0.105, 0.08, 18).rotateX(Math.PI / 2), paint(role === 'guitarron' ? 0x7a4a26 : 0xc98a3c, 0.4), 0, 0.2, 0);
    add(guitar, new THREE.CylinderGeometry(0.04, 0.04, 0.085, 14).rotateX(Math.PI / 2), paint(0x15161a, 0.6), 0, 0.06, 0);
    add(guitar, new THREE.BoxGeometry(0.04, 0.4, 0.025), paint(0x2a1d14, 0.5), 0, 0.5, 0.02);
    guitar.scale.setScalar(big);
    guitar.position.set(-0.03, role === 'guitarron' ? 0.1 : 0.14, 0.17 + (big - 1) * 0.06);
    guitar.rotation.z = -1.05;
    J.Spine.add(guitar);
  } else if (role === 'caterer') {
    // an apron, and a paper cap
    add(J.Spine, new THREE.BoxGeometry(0.24, 0.3, 0.02), RED, 0, 0.1, 0.125);
    add(J.Head, new THREE.CylinderGeometry(r * 0.8, r * 0.86, r * 0.42, 16), WHITE, 0, cy + r * 0.92, 0);
  }
  g.visible = false;
  scene.add(g);
  return { role, g, J, at, path: [], doing: 'waiting', t: 0, done: 0, which, headAt: new THREE.Vector3() };
}

function theCast() {
  if (cast) return cast;
  /** @type {Actor[]} */
  const actors = [];
  /** @type {Actor['role'][]} */
  const band = ['trumpet', 'violin', 'guitar', 'guitarron'];
  band.forEach((role, i) => actors.push(person(role, i, ENTER.band + i * GAP)));
  for (let i = 0; i < 3; i++) actors.push(person('caterer', i, ENTER.caterers + i * GAP));
  const hats = person('hats', 0, ENTER.hats);
  actors.push(hats);
  // the tower of sombreros he comes in under: one for every student, and one over
  const stack = [];
  const base = hatHeight(hats.g);
  for (let i = 0; i <= STUDENTS.length; i++) {
    const hat = sombrero(partsOf(hats.g).headBall.radius);
    hat.position.set(0, base + i * 0.062, 0);
    hat.rotation.y = i * 0.9;
    hats.J.Head.add(hat);
    stack.push(hat);
  }
  cast = { actors, tables: [0, 1, 2].map(buildTable), pinata: buildPinata(), stack, brim: buildBrim() };
  return cast;
}

/** Who is talking, for the bubble over their head. @param {Actor} actor @returns {import('./shout.js').Speaker} */
function speaker(actor) {
  return {
    id: actor.role === 'hats' ? 'hatMan' : 'caterer', // (as the recordings know them: clips.js)
    label: actor.role === 'hats' ? 'fiesta.hatMan' : 'fiesta.caterer',
    head: () => (actor.g.visible ? partsOf(actor.g).headMark.getWorldPosition(actor.headAt) : null),
  };
}

/* ---------------- what stays ---------------- */

/** @param {number} which the table is standing in its place, with `dishes` of its things laid out */
function standTable(which, dishes = Infinity) {
  const c = theCast(), table = c.tables[which], at = BUFFET.tables[which];
  if (table.group.parent !== scene) scene.add(table.group);
  table.group.position.set(at.x, 0, at.z);
  table.group.rotation.set(0, 0, 0);
  table.group.scale.setScalar(1);
  table.group.visible = true;
  table.dishes.forEach((dish, i) => { dish.visible = i < dishes; dish.scale.setScalar(1); });
  for (const list of [world.boxColliders, world.solids]) if (!list.includes(table.box)) list.push(table.box);
}

// The food is out: the class cheers up, and from now on some of them are up at it.
function serve() {
  if (!visit || visit.laid) return;
  visit.laid = true;
  theCast().pinata.visible = true;
  R.cheer(S.game, S.game.tuning.buffetCheer);
  R.openBuffet(S.game);
  pushLog(t('log.fiestaBuffet'));
}

/** The students who are in the room to be given one. */
function heads() {
  return STUDENTS.filter((s) => !S.game.students[s.id].removed && world.students[s.id].visible).map((s) => s.id);
}

function crownTeacher() {
  if (teacherHat > 0) return;
  teacherHat = 0.0001;
  pushLog(t('log.fiestaTeacher'));
}

/**
 * The class takes its sombreros off (and puts them on again): somebody is speaking who is owed it.
 * @param {boolean} on off
 */
export function doffSombreros(on) {
  off = on;
  for (const hat of worn.values()) hat.visible = !on;
}

/** Whether anybody in the class has a sombrero to take off. */
export function sombrerosWorn() {
  return worn.size > 0;
}

/* ---------------- the visit ---------------- */

function start() {
  const c = theCast();
  visit = { t: 0, flying: [], todo: [], laid: false, cheered: 0, tossAt: 0, leaveAt: Infinity, lines: [], waited: 0, breath: 0, held: 0 };
  for (const actor of c.actors) {
    actor.doing = 'waiting';
    actor.t = 0;
    actor.done = 0;
    actor.g.visible = false;
    setWalking(actor.g, false);
  }
  c.stack.forEach((hat) => { hat.visible = true; });
  c.tables.forEach((table, i) => {
    // (each over the head of the caterer who brings it)
    const carrier = c.actors.filter((a) => a.role === 'caterer')[i];
    carrier.g.add(table.group);
    table.group.position.set(0, 1.5, 0);
    table.group.rotation.set(0, 0, 0);
    table.group.scale.setScalar(1 / 1.2);
    table.group.visible = true;
    table.dishes.forEach((dish) => { dish.visible = false; });
  });
  pushLog(t('log.fiestaBand'));
}

/** @param {Actor} actor @param {Point[]} path */
function go(actor, path) {
  actor.path = path.map((p) => ({ ...p }));
  setWalking(actor.g, true);
}

/** Where each of them goes when they come in, and what they do there. @param {Actor} actor */
function comeIn(actor) {
  actor.g.visible = true;
  actor.g.position.set(OUTSIDE.x, 0, OUTSIDE.z);
  actor.doing = 'in';
  actor.t = 0;
  if (actor.role === 'caterer') {
    const table = BUFFET.tables[actor.which];
    go(actor, [DOOR, INSIDE, { x: SERVE_X - 0.5, z: 4.75 }, { x: SERVE_X, z: table.z }]);
    if (actor.which === 0) pushLog(t('log.fiestaCaterers'));
  } else if (actor.role === 'hats') {
    go(actor, [DOOR, INSIDE, { x: 0, z: 4.3 }, AISLE_END]);
    pushLog(t('log.fiestaHats'));
    // nearest first, as he comes up the room; the teacher's is the last
    if (visit) {
      visit.todo = heads().sort((a, b) => world.students[b].position.z - world.students[a].position.z);
      visit.todo.push(null);
    }
  } else go(actor, [DOOR, INSIDE, BAND_AT[actor.which]]);
}

/** @param {Actor} actor */
function goHome(actor) {
  actor.doing = 'out';
  actor.t = 0;
  const from = actor.role === 'caterer' ? [{ x: SERVE_X - 0.5, z: 4.75 }] : actor.role === 'hats' ? [{ x: 0, z: 4.3 }] : [];
  go(actor, [...from, INSIDE, DOOR, OUTSIDE]);
}

/** @param {THREE.Object3D} g @param {number} x @param {number} z */
function face(g, x, z) {
  g.rotation.y = Math.atan2(x - g.position.x, z - g.position.z);
}

// A musician, playing: each does with their hands what their instrument wants, and all of them
// keep time with their knees.
/** @param {Actor} actor @param {number} clock */
function play(actor, clock) {
  const J = actor.J, beat = clock * 9.2;
  actor.g.position.y = Math.abs(Math.sin(beat / 2)) * 0.018;
  J.Spine.rotation.z = Math.sin(beat / 2) * 0.05;
  if (actor.role === 'trumpet') {
    J.Head.rotation.x = -0.18;
    J.UpperArmR.rotation.set(-1.25, 0, 0.45);
    J.LowerArmR.rotation.set(-1.75, 0, 0);
    J.UpperArmL.rotation.set(-1.2, 0, -0.45);
    J.LowerArmL.rotation.set(-1.8, 0, 0);
  } else if (actor.role === 'violin') {
    J.Head.rotation.z = 0.22;
    J.UpperArmL.rotation.set(-0.9, 0, -0.3);
    J.LowerArmL.rotation.set(-1.9, 0, 0);
    J.UpperArmR.rotation.set(-1.0 + Math.sin(beat) * 0.22, 0, 0.15);
    J.LowerArmR.rotation.set(-1.5 - Math.sin(beat) * 0.35, 0, 0);
  } else {
    J.UpperArmL.rotation.set(-0.75, 0, 0.55);
    J.LowerArmL.rotation.set(-1.5, 0, 0);
    J.UpperArmR.rotation.set(-0.35, 0, -0.1);
    J.LowerArmR.rotation.set(-1.25 + Math.sin(beat * (actor.role === 'guitarron' ? 0.5 : 2)) * 0.28, 0, 0);
  }
}

/** @param {Actor} actor @param {number} dt */
function stepActor(actor, dt) {
  const v = visit, c = theCast();
  if (!v || actor.doing === 'gone') return;
  if (actor.doing === 'waiting') {
    if (v.t >= actor.at) comeIn(actor);
    else return;
  }
  const J = actor.J, band = actor.role !== 'caterer' && actor.role !== 'hats';
  actor.t += dt;
  partsOf(actor.g).mixer.update(dt);
  actor.g.position.y = 0;
  J.Spine.rotation.z = 0;
  J.Head.rotation.set(0, 0, 0);
  for (const side of ['L', 'R']) J['UpperArm' + side].rotation.set(J['UpperArm' + side].rotation.x, 0, side === 'L' ? 0.14 : -0.14);
  const walking = actor.doing === 'in' || actor.doing === 'out';
  const arrived = walking && walkAlong(actor.g, actor.path, QUICK, dt);
  // (the band plays from the corridor to the wall and all the way out again)
  if (band) play(actor, v.t + actor.which * 0.2);

  if (actor.role === 'caterer') {
    const table = c.tables[actor.which], at = BUFFET.tables[actor.which];
    if (actor.doing === 'in') {
      // both arms straight up, under the table
      for (const side of ['L', 'R']) {
        J['UpperArm' + side].rotation.set(-3.0, 0, side === 'L' ? 0.2 : -0.2);
        J['LowerArm' + side].rotation.set(-0.1, 0, 0);
      }
      if (arrived) {
        setWalking(actor.g, false);
        face(actor.g, at.x, at.z);
        actor.doing = 'work';
        actor.t = 0;
        actor.done = -1; // (the table itself first)
      }
    } else if (actor.doing === 'work') {
      if (actor.done < 0) {
        // down it comes, into its place
        const k = Math.min(1, actor.t / SECONDS.setDown), e = k * k * (3 - 2 * k);
        if (table.group.parent !== scene) {
          table.group.position.set(actor.g.position.x, 1.5 * 1.2, actor.g.position.z);
          table.group.scale.setScalar(1);
          table.group.rotation.y = actor.g.rotation.y;
          scene.add(table.group);
          table.group.userData.from = table.group.position.clone();
          table.group.userData.turned = table.group.rotation.y;
        }
        /** @type {THREE.Vector3} */
        const from = table.group.userData.from;
        table.group.position.set(from.x + (at.x - from.x) * e, from.y * (1 - e), from.z + (at.z - from.z) * e);
        table.group.rotation.y = table.group.userData.turned * (1 - e);
        for (const side of ['L', 'R']) J['UpperArm' + side].rotation.set(-3.0 + e * 1.9, 0, 0);
        if (k >= 1) {
          standTable(actor.which, 0);
          actor.done = 0;
          actor.t = 0;
        }
      } else {
        // and everything onto it, one thing after another, with both hands
        const due = Math.min(table.dishes.length, Math.floor(actor.t / SECONDS.dish) + 1);
        while (actor.done < due) table.dishes[actor.done++].visible = true;
        table.dishes.forEach((dish, i) => {
          const age = actor.t - i * SECONDS.dish;
          dish.scale.setScalar(age >= 0 && age < 0.18 ? 0.3 + (age / 0.18) * 0.85 : 1);
        });
        const reach = Math.sin(actor.t * 17);
        J.UpperArmR.rotation.set(-1.2 - Math.max(0, reach) * 0.4, 0, -0.1);
        J.LowerArmR.rotation.set(-0.5, 0, 0);
        J.UpperArmL.rotation.set(-1.2 - Math.max(0, -reach) * 0.4, 0, 0.1);
        J.LowerArmL.rotation.set(-0.5, 0, 0);
        if (actor.t >= table.dishes.length * SECONDS.dish + 0.25) {
          // (the last of them to finish hangs the piñata, and that is the buffet laid)
          if (c.actors.filter((a) => a.role === 'caterer').every((a) => a === actor || a.doing === 'out' || a.doing === 'gone')) {
            serve();
            say(actor, 'fiesta.enjoy');
          }
          goHome(actor);
        }
      }
    }
  } else if (actor.role === 'hats') {
    if (actor.doing === 'in') {
      // one after another as he walks, off the top of the stack, without looking
      if (v.todo.length && v.t >= v.tossAt && actor.g.position.z < 4.6) toss(actor);
      if (arrived) {
        setWalking(actor.g, false);
        actor.doing = 'work';
        actor.t = 0;
      }
    } else if (actor.doing === 'work') {
      // whoever is left, from where he stands; then he is off
      if (v.todo.length) {
        if (v.t >= v.tossAt) toss(actor);
      } else if (v.t >= v.tossAt + SECONDS.wave) goHome(actor);
    }
    if (v.t < v.tossAt - SECONDS.toss + 0.22 && actor.doing !== 'out') {
      // (the arm that has just thrown one)
      J.UpperArmR.rotation.set(-2.2, 0, -0.5);
      J.LowerArmR.rotation.set(-0.4, 0, 0);
    }
  } else if (actor.doing === 'in' && arrived) {
    setWalking(actor.g, false);
    actor.g.rotation.y = Math.PI / 2; // backs to the wall
    actor.doing = 'work';
    actor.t = 0;
  } else if (actor.doing === 'work') {
    // the band is the last to go: when everybody else has left the room
    const others = c.actors.filter((a) => a.role === 'caterer' || a.role === 'hats');
    if (v.leaveAt === Infinity && others.every((a) => a.doing === 'gone') && !v.lines.length) {
      v.leaveAt = v.t + 0.5;
      pushLog(t('log.fiestaGone'));
    }
    // (in file, the trumpet first)
    if (v.t >= v.leaveAt + actor.which * GAP * 0.7) goHome(actor);
  }
  if (actor.doing === 'out' && arrived) {
    actor.doing = 'gone';
    actor.g.visible = false;
    setWalking(actor.g, false);
  }
}

// The next sombrero off the top of the stack, on its way to the next head.
/** @param {Actor} actor */
function toss(actor) {
  const v = visit, c = theCast();
  if (!v) return;
  const to = /** @type {string | null} */ (v.todo.shift());
  v.tossAt = v.t + SECONDS.toss;
  const top = c.stack.filter((hat) => hat.visible).pop();
  if (top) top.visible = false;
  const from = partsOf(actor.g).headMark.getWorldPosition(new THREE.Vector3());
  from.y += 0.5;
  const mesh = sombrero(HEAD);
  mesh.position.copy(from);
  scene.add(mesh);
  v.flying.push({ mesh, from, to, t: 0 });
  if (to === null) say(actor, 'fiesta.forTeacher');
}

// They have two things to say between them (the man with the hats, and whichever caterer lays
// the last dish), and nothing decides which comes first. Only one voice is heard at a time
// (voice.js: a new line stops the one being said), so each waits its turn: a line is said when
// nobody of theirs is still saying one, and a breath after that.
/** @param {Actor} actor @param {string} key the string-table key of the line */
function say(actor, key) {
  if (visit) visit.lines.push({ who: speaker(actor), key });
}

/** Whether one of them is in the middle of a line. */
function talking() {
  return speaking('hatMan') || speaking('caterer');
}

/** @param {number} dt */
function sayNext(dt) {
  const v = visit;
  if (!v) return;
  if (talking() && v.waited < LINE_PATIENCE) {
    // (a voice that never says it has finished is not waited on for ever: lecture.js)
    v.breath = BREATH;
    if (v.lines.length) { v.waited += dt; v.held += dt; }
    return;
  }
  v.breath = Math.max(0, v.breath - dt);
  if (!v.lines.length || v.breath > 0) return;
  const next = v.lines[0];
  v.lines.shift();
  v.waited = 0;
  v.breath = BREATH;
  visitorSays(next.who, next.key, 0);
}

const target = new THREE.Vector3();
/** @param {number} dt */
function fly(dt) {
  const v = visit;
  if (!v) return;
  for (const f of [...v.flying]) {
    f.t += dt;
    const k = Math.min(1, f.t / SECONDS.flight);
    if (f.to === null) target.set(player.x, player.eye + 0.2, player.z);
    else {
      const g = world.students[f.to];
      partsOf(g).headMark.getWorldPosition(target);
      target.y += 0.12;
    }
    f.mesh.position.lerpVectors(f.from, target, k);
    f.mesh.position.y += Math.sin(k * Math.PI) * 0.7;
    f.mesh.rotation.y += dt * 18;
    f.mesh.rotation.z = Math.sin(k * Math.PI) * 0.3;
    if (k < 1) continue;
    v.flying.splice(v.flying.indexOf(f), 1);
    scene.remove(f.mesh);
    if (f.to === null) crownTeacher();
    else crown(f.to, f.mesh);
  }
}

// The band is heard from where it stands (and from the corridor, coming and going).
function music() {
  const c = cast;
  const playing = !!c && !!visit && S.running && !S.paused && c.actors.some((a) => a.which < 4 && a.role !== 'caterer' && a.role !== 'hats' && a.doing !== 'waiting' && a.doing !== 'gone');
  if (!playing) {
    stopLoop(LOOP);
    return;
  }
  const lead = /** @type {NonNullable<typeof cast>} */ (c).actors[0].g.position;
  const h = heard(lead, null);
  setLoop(LOOP, { gain: Math.min(0.9, 0.75 * h.gain), pan: h.pan, cutoff: lead.z > ROOM.backZ ? 1400 : 20000 });
}

/** @param {number} dt */
function update(dt) {
  const v = visit;
  if (!v) return;
  const c = theCast();
  if (S.running && !done()) {
    v.t += dt;
    for (const actor of c.actors) stepActor(actor, dt);
    sayNext(dt);
    fly(dt);
    // (the door stands open for as long as they are coming and going)
    setDoorOpen(1);
    if (!v.cheered && c.actors[0].doing !== 'waiting') {
      v.cheered = 1;
      R.cheer(S.game, S.game.tuning.bandCheer);
    }
  }
  music();
}

function done() {
  return !visit || !cast || (cast.actors.every((a) => a.doing === 'gone') && !visit.flying.length);
}

// Sent on their way at once: everything they came to do is done all the same.
function skip() {
  const v = visit, c = theCast();
  if (!v) return;
  for (const actor of c.actors) {
    actor.doing = 'gone';
    actor.g.visible = false;
    setWalking(actor.g, false);
  }
  for (const f of v.flying) scene.remove(f.mesh);
  v.flying.length = 0;
  v.todo.length = 0;
  v.lines.length = 0;
  c.tables.forEach((_, i) => standTable(i));
  if (!v.cheered) R.cheer(S.game, S.game.tuning.bandCheer);
  v.cheered = 1;
  serve();
  for (const id of heads()) crown(id);
  crownTeacher();
  music();
}

function reset() {
  visit = null;
  off = false;
  stopLoop(LOOP);
  for (const hat of worn.values()) hat.removeFromParent();
  worn.clear();
  teacherHat = 0;
  found = false;
  if (!cast) return;
  cast.brim.visible = false;
  cast.pinata.visible = false;
  for (const actor of cast.actors) {
    actor.doing = 'gone';
    actor.g.visible = false;
    setWalking(actor.g, false);
  }
  for (const table of cast.tables) {
    table.group.visible = false;
    for (const list of [world.boxColliders, world.solids]) {
      const i = list.indexOf(table.box);
      if (i >= 0) list.splice(i, 1);
    }
  }
}

/** @type {import('./visits.js').Visit} */
export const fiesta = {
  id: 'food',
  label: 'phone.lines.food',
  start,
  update,
  finished: done,
  skip,
  reset,
};

/**
 * Every frame, visit or no visit: the teacher's sombrero settles onto their head, and stays
 * there; and the first of the class to go up to the buffet is remarked on.
 * @param {number} dt
 */
export function updateFiesta(dt) {
  if (!cast) return;
  if (!found && S.running && S.game.buffet.open && S.game.roster.some((s) => R.grazing(S.game, s.id))) {
    found = true;
    pushLog(t('log.fiestaGrazing'));
  }
  // whoever has got to the tables eats (and will be sorry: gas.js)
  if (S.running && S.game.buffet.open) for (const s of STUDENTS) if (R.grazing(S.game, s.id) && atBuffet(s.id)) R.eat(S.game, s.id);
  if (teacherHat > 0) teacherHat += dt;
  cast.brim.visible = teacherHat > 0 && S.running;
  // (it drops into place from above)
  const k = Math.min(1, teacherHat / 0.3);
  cast.brim.position.y = BRIM_UP + (1 - k * (2 - k)) * 0.25;
}

/** For tests and diagnostics. */
export function fiestaNow() {
  const c = cast;
  return {
    t: visit ? visit.t : null,
    laid: !!visit && visit.laid,
    people: c ? c.actors.map((a) => ({ role: a.role, doing: a.doing, visible: a.g.visible, x: a.g.position.x, z: a.g.position.z, yaw: a.g.rotation.y })) : [],
    tables: c ? c.tables.map((table) => ({ visible: table.group.visible && table.group.parent === scene, x: table.group.position.x, y: table.group.position.y, z: table.group.position.z, dishes: table.dishes.filter((d) => d.visible).length, of: table.dishes.length, solid: world.boxColliders.includes(table.box) })) : [],
    pinata: !!c && c.pinata.visible,
    sombreros: [...worn.keys()],
    off,
    teacher: teacherHat > 0,
    brim: !!c && c.brim.visible,
    stack: c ? c.stack.filter((hat) => hat.visible).length : 0,
    flying: visit ? visit.flying.length : 0,
    // (lines of theirs waiting for one of them to finish speaking, and how long any has had to wait)
    unsaid: visit ? visit.lines.length : 0,
    held: visit ? visit.held : 0,
    walking: c ? c.actors.filter((a) => !!characterData(a.g).walking).length : 0,
  };
}

// What makes the room a classroom: the trim on the walls, the door, the windows and the view
// through them, the lights in the ceiling, and everything standing about or hanging up (shelves
// of books, cubbies and backpacks, posters, a clock that tells the lesson's time, plants, a rug).
import * as THREE from 'three';
import './three-setup.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BREACH, ROOM, TIMEOUT } from './data.js';
import { THE_NUMBER } from './mentalist.js';
import { canvasTexture, corkTexture, outsideTexture, posterTexture, rugTexture, seeded } from './textures.js';

const W = ROOM.halfWidth, FRONT = ROOM.frontZ, BACK = ROOM.backZ, H = ROOM.height;

/** How high the chair rail (and the window sills) run, in metres. */
export const RAIL_Y = 0.95;

/** The windows, in the wall on the teacher's right as they face the class from the board (+x). */
export const WINDOWS = [-4.4, -1.7, 1.0, 3.7].map((z) => ({ x: W, z0: z - 1.0, z1: z + 1.0, y0: RAIL_Y, y1: 2.65 }));

/** What the teacher can't walk through: {minX, maxX, minZ, maxZ} boxes, in metres. */
/** Where the cubbies, the bin and the tall plant stand (the corner by the door is kept clear for the timeout chairs). */
const CUBBIES_Z = 3.3, BIN = { x: -1.72, z: BACK - 0.35 }, PLANT = { x: W - 0.45, z: FRONT + 0.5 };

/** What the teacher can't walk through: {minX, maxX, minZ, maxZ} boxes, in metres. (`top`: how high each stands, for what is thrown at it.) */
export const DECOR_COLLIDERS = [
  { minX: 0.95, maxX: 3.45, minZ: BACK - 0.42, maxZ: BACK, top: 1.5 }, // the bookshelf
  { minX: -W, maxX: -W + 0.46, minZ: CUBBIES_Z - 1.15, maxZ: CUBBIES_Z + 1.15, top: 1.14 }, // the cubbies
  { minX: PLANT.x - 0.4, maxX: PLANT.x + 0.4, minZ: PLANT.z - 0.4, maxZ: PLANT.z + 0.4, top: 1.5 }, // the tall plant in its pot
  { minX: BIN.x - 0.2, maxX: BIN.x + 0.2, minZ: BIN.z - 0.2, maxZ: BACK, top: 0.4 }, // the bin
  // the timeout chair in the corner, and whoever is sitting on it
  { minX: -W, maxX: TIMEOUT.seat.x + 0.4, minZ: TIMEOUT.seat.z - 0.4, maxZ: BACK, top: 0.45 },
];

const trimMat = new THREE.MeshStandardMaterial({ color: 0xf2ecdd, roughness: 0.55 });
const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3c, roughness: 0.55 });
const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x6e4526, roughness: 0.6 });
const metalMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 0.85 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.5 });

/**
 * @param {number} w
 * @param {number} h
 * @param {number} d
 * @param {THREE.Material} mat
 * @param {number} x
 * @param {number} y
 * @param {number} z
 */
export function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

/**
 * @template {THREE.Object3D} T
 * @param {T} obj
 * @param {boolean} [receive]
 */
export function shadows(obj, receive = true) {
  obj.traverse((o) => {
    if (/** @type {THREE.Mesh} */ (o).isMesh) {
      o.castShadow = true;
      o.receiveShadow = receive;
    }
  });
  return obj;
}

/**
 * Welds everything that never moves into one mesh for each material, so the room is drawn in a
 * handful of steps instead of hundreds. What must stay its own object (a moving part, glass, a
 * mesh drawn many times over) is marked userData.keep and carried across as it is.
 * @param {THREE.Object3D} root positioned where it will stand; the result stands at the origin
 */
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  /** @type {Map<string, {material: THREE.Material, cast: boolean, receive: boolean, parts: THREE.BufferGeometry[]}>} */
  const buckets = new Map();
  /** @type {THREE.Object3D[]} */
  const kept = [];
  /** @param {THREE.Object3D} o */
  const walk = (o) => {
    const mesh = /** @type {THREE.Mesh} */ (o);
    if (o.userData.keep || o.userData.noAO || /** @type {THREE.InstancedMesh} */ (o).isInstancedMesh) {
      kept.push(o);
      return;
    }
    if (mesh.isMesh && !Array.isArray(mesh.material)) {
      const key = mesh.material.uuid + (mesh.castShadow ? 'c' : '-') + (mesh.receiveShadow ? 'r' : '-');
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, bucket = { material: mesh.material, cast: mesh.castShadow, receive: mesh.receiveShadow, parts: [] });
      const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      bucket.parts.push(geo.applyMatrix4(mesh.matrixWorld));
    }
    for (const child of [...o.children]) walk(child);
  };
  walk(root);
  const out = new THREE.Group();
  out.name = root.name;
  for (const b of buckets.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(b.parts), b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    out.add(mesh);
  }
  for (const o of kept) {
    const m = o.matrixWorld.clone();
    o.removeFromParent();
    m.decompose(o.position, o.quaternion, o.scale);
    out.add(o);
  }
  return out;
}

/* ---------------- trim ---------------- */

/**
 * A strip of trim along a wall, from `a` to `b` (metres along the wall), at height `y`.
 * @param {'front' | 'back' | 'left' | 'right'} wall
 * @param {number} a
 * @param {number} b
 * @param {number} y the middle of the strip
 * @param {number} tall
 * @param {number} proud how far it stands off the wall
 */
function strip(wall, a, b, y, tall, proud) {
  const len = b - a, mid = (a + b) / 2;
  if (wall === 'front') return box(len, tall, proud, trimMat, mid, y, FRONT + proud / 2);
  if (wall === 'back') return box(len, tall, proud, trimMat, mid, y, BACK - proud / 2);
  if (wall === 'left') return box(proud, tall, len, trimMat, -W + proud / 2, y, mid);
  return box(proud, tall, len, trimMat, W - proud / 2, y, mid);
}

/** @param {THREE.Group} g */
function addTrim(g) {
  const doorL = ROOM.doorX - 0.68, doorR = ROOM.doorX + 0.68;
  // skirting boards (the back wall's breaks for the door)
  g.add(strip('front', -W, W, 0.06, 0.12, 0.03), strip('left', FRONT, BACK, 0.06, 0.12, 0.03), strip('right', FRONT, BACK, 0.06, 0.12, 0.03));
  g.add(strip('back', -W, doorL, 0.06, 0.12, 0.03), strip('back', doorR, BREACH.x0, 0.06, 0.12, 0.03), strip('back', BREACH.x1, W, 0.06, 0.12, 0.03));
  // the chair rail, where the panelling ends (the chalkboard and the door interrupt it)
  g.add(strip('front', -W, -2.5, RAIL_Y, 0.07, 0.035), strip('front', 2.5, W, RAIL_Y, 0.07, 0.035));
  g.add(strip('left', FRONT, BACK, RAIL_Y, 0.07, 0.035));
  g.add(strip('back', -W, doorL, RAIL_Y, 0.07, 0.035), strip('back', doorR, BREACH.x0, RAIL_Y, 0.07, 0.035), strip('back', BREACH.x1, W, RAIL_Y, 0.07, 0.035));
  // (the skirting and the rail across the stretch of the back wall that can be broken through
  // are a piece of their own: they go when the wall does)
  const loose = new THREE.Group();
  loose.name = 'breachTrim';
  loose.userData.keep = true;
  loose.add(shadows(strip('back', BREACH.x0, BREACH.x1, 0.06, 0.12, 0.03)), shadows(strip('back', BREACH.x0, BREACH.x1, RAIL_Y, 0.07, 0.035)));
  g.add(loose);
  // the cornice
  for (const wall of /** @type {const} */ (['front', 'back'])) g.add(strip(wall, -W, W, H - 0.05, 0.1, 0.05));
  for (const wall of /** @type {const} */ (['left', 'right'])) g.add(strip(wall, FRONT, BACK, H - 0.05, 0.1, 0.05));
}

/* ---------------- the windows ---------------- */

/** @type {THREE.Mesh[]} each window's pane, in the order of WINDOWS */
const panes = [];
/** @type {THREE.Mesh[]} ...and its lower sash, the part that slides up when the window is opened */
const sashes = [];

/** A window's glass (for whoever means to go through it: getaway.js). @param {number} index */
export function windowPane(index) {
  return panes[index] || null;
}

/** A window's lower sash, which stands at y = 0 when the window is shut (crowd.js lifts it). @param {number} index */
export function windowSash(index) {
  return sashes[index] || null;
}

const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdff1ff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 2.5 });

/** @param {THREE.Group} g */
function addWindows(g) {
  // the view: one long painting of the schoolyard, well outside, and brighter than anything indoors
  const view = new THREE.Mesh(new THREE.PlaneGeometry(36, 9), new THREE.MeshBasicMaterial({ map: outsideTexture(), color: new THREE.Color(1.25, 1.25, 1.25), fog: false }));
  view.rotation.y = -Math.PI / 2;
  view.position.set(W + 9, 5.58 - 4.5 + 1.2, 0);
  view.raycast = () => {};
  view.userData.noAO = true;
  view.name = 'outside';
  g.add(view);

  for (const o of WINDOWS) {
    const zMid = (o.z0 + o.z1) / 2, wide = o.z1 - o.z0, tall = o.y1 - o.y0, yMid = (o.y0 + o.y1) / 2;
    const deep = 0.28, x = W + deep / 2;
    // the reveal: the thickness of the wall, all the way round the opening
    g.add(box(deep, 0.05, wide, trimMat, x, o.y1 + 0.025, zMid), box(deep, 0.05, wide, trimMat, x, o.y0 - 0.025, zMid));
    g.add(box(deep, tall + 0.1, 0.05, trimMat, x, yMid, o.z0 - 0.025), box(deep, tall + 0.1, 0.05, trimMat, x, yMid, o.z1 + 0.025));
    // the casing on the room's side, and a deep sill
    g.add(box(0.04, 0.09, wide + 0.2, trimMat, W - 0.02, o.y1 + 0.045, zMid));
    g.add(box(0.04, tall, 0.09, trimMat, W - 0.02, yMid, o.z0 - 0.045), box(0.04, tall, 0.09, trimMat, W - 0.02, yMid, o.z1 + 0.045));
    g.add(box(0.2, 0.05, wide + 0.24, trimMat, W - 0.08, o.y0 - 0.025, zMid));
    // the frame, and the upper sash fixed in it: a mullion and a transom, which throw their cross onto the floor
    const sx = W + 0.2, split = tall * 0.62;
    g.add(box(0.05, 0.06, wide, trimMat, sx, o.y1 - 0.03, zMid));
    g.add(box(0.05, tall, 0.06, trimMat, sx, yMid, o.z0 + 0.03), box(0.05, tall, 0.06, trimMat, sx, yMid, o.z1 - 0.03));
    g.add(box(0.045, tall - split, 0.045, trimMat, sx, o.y0 + (tall + split) / 2, zMid), box(0.045, 0.045, wide, trimMat, sx, o.y0 + split, zMid));
    // the lower sash, a step nearer the room: it slides up behind the upper one (one piece, so it moves as one)
    const lx = sx - 0.045;
    const lower = new THREE.Mesh(mergeGeometries([
      new THREE.BoxGeometry(0.04, 0.06, wide - 0.12).translate(lx, o.y0 + 0.03, zMid),
      new THREE.BoxGeometry(0.04, 0.05, wide - 0.12).translate(lx, o.y0 + split - 0.03, zMid),
      new THREE.BoxGeometry(0.04, split, 0.05).translate(lx, o.y0 + split / 2, o.z0 + 0.085),
      new THREE.BoxGeometry(0.04, split, 0.05).translate(lx, o.y0 + split / 2, o.z1 - 0.085),
      new THREE.BoxGeometry(0.04, split, 0.045).translate(lx, o.y0 + split / 2, zMid),
    ]), trimMat);
    lower.userData.keep = true;
    lower.raycast = () => {};
    sashes.push(lower);
    g.add(lower);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), glassMat);
    glass.rotation.y = -Math.PI / 2;
    glass.position.set(sx, yMid, zMid);
    glass.raycast = () => {};
    glass.userData.noAO = true;
    panes.push(glass);
    g.add(glass);
    // a roller blind, pulled most of the way up
    const blind = box(0.03, 0.22, wide - 0.08, new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 }), W + 0.12, o.y1 - 0.11, zMid);
    g.add(blind);
  }
  // radiators under two of the windows
  const radMat = new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.4, metalness: 0.3 });
  for (const o of [WINDOWS[0], WINDOWS[2]]) {
    const zMid = (o.z0 + o.z1) / 2;
    for (let i = 0; i < 12; i++) g.add(box(0.09, 0.5, 0.07, radMat, W - 0.1, 0.42, zMid - 0.66 + i * 0.12));
    g.add(box(0.05, 0.04, 1.5, radMat, W - 0.1, 0.69, zMid), box(0.05, 0.04, 1.5, radMat, W - 0.1, 0.15, zMid));
  }
}

/* ---------------- the ceiling lights ---------------- */

/** @param {THREE.Group} g */
function addCeilingLights(g) {
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.24, 1.08) });
  for (const x of [-2.2, 2.2]) {
    for (const z of [-4.2, 0, 4.2]) {
      g.add(box(1.34, 0.05, 0.7, trimMat, x, H - 0.025, z));
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.58), glow);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, H - 0.052, z);
      g.add(panel);
      g.add(box(0.02, 0.012, 0.58, trimMat, x, H - 0.056, z));
    }
  }
}

/* ---------------- the door ---------------- */

/** @type {THREE.Group | null} the door itself, hung on its hinges */
let doorLeaf = null;

/**
 * The number on the back of the door, in red house paint, by somebody with a wide brush and no
 * ruler: it has run a little, and it has been there all week. (The man from line 4 of the phone
 * knows about it: hypno.js.)
 * @type {import('./textures.js').Draw}
 */
function drawDoorNumber(ctx, w, h) {
  const text = String(THE_NUMBER);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 ' + Math.round(h * 0.72) + 'px Fredoka, "Trebuchet MS", sans-serif';
  ctx.lineJoin = 'round';
  // (two coats, the under one darker and a little out of place)
  ctx.save();
  ctx.translate(w / 2, h * 0.42);
  ctx.rotate(-0.045);
  ctx.fillStyle = '#8f1a14';
  ctx.fillText(text, 4, 5);
  ctx.fillStyle = '#ee3b2c';
  ctx.fillText(text, 0, 0);
  ctx.restore();
  // ...and where it ran
  const rnd = seeded(THE_NUMBER);
  ctx.fillStyle = '#ee3b2c';
  for (let i = 0; i < 7; i++) {
    const x = w * (0.2 + rnd() * 0.6), top = h * (0.62 + rnd() * 0.1), len = h * (0.08 + rnd() * 0.2), wide = 3 + rnd() * 4;
    ctx.fillRect(x, top, wide, len);
    ctx.beginPath();
    ctx.arc(x + wide / 2, top + len, wide * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** @param {THREE.Group} g */
function addDoor(g) {
  const x = ROOM.doorX, z = BACK;
  const door = new THREE.Group();
  // the leaf hangs from its left edge, so it can swing (and be knocked clean off)
  const leaf = new THREE.Group();
  const h = 0.56; // from the hinge to the middle of the door
  leaf.add(box(1.12, 2.16, 0.045, woodMat, h, 1.08, -0.035));
  // two sunk panels below, a window above, a kick plate and a handle
  for (const [py, ph] of [[0.5, 0.56], [1.12, 0.5]]) leaf.add(box(0.82, ph, 0.012, woodDarkMat, h, py, -0.062));
  leaf.add(box(0.5, 0.56, 0.012, new THREE.MeshStandardMaterial({ color: 0xcfe6f5, roughness: 0.1, metalness: 0.2, emissive: 0x6f8fa5, emissiveIntensity: 0.5 }), h, 1.72, -0.062));
  leaf.add(box(0.56, 0.04, 0.02, woodDarkMat, h, 1.72, -0.066), box(0.04, 0.6, 0.02, woodDarkMat, h, 1.72, -0.066));
  leaf.add(box(1.0, 0.2, 0.008, metalMat, h, 0.13, -0.062));
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 10), metalMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(h + 0.4, 1.05, -0.1);
  leaf.add(handle, box(0.05, 0.16, 0.012, metalMat, h + 0.44, 1.05, -0.064));
  // the number, on the side of it that faces the room
  const paintOn = canvasTexture(drawDoorNumber, 512, 364);
  // (it is bright, as house paint on dark wood is: it can be read from the front of the room)
  const number = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.74), new THREE.MeshStandardMaterial({ map: paintOn, emissive: 0xffffff, emissiveMap: paintOn, emissiveIntensity: 0.4, transparent: true, roughness: 0.5, depthWrite: false }));
  number.name = 'doorNumber';
  number.position.set(h, 0.94, -0.071);
  number.rotation.y = Math.PI;
  leaf.add(number);
  leaf.position.x = -h;
  leaf.userData.keep = true;
  doorLeaf = leaf;
  door.add(leaf);
  // the dark of the corridor behind it, and the frame
  door.add(box(1.12, 2.16, 0.01, blackMat, 0, 1.08, 0.004));
  door.add(box(0.1, 2.26, 0.1, trimMat, -0.61, 1.13, -0.05), box(0.1, 2.26, 0.1, trimMat, 0.61, 1.13, -0.05), box(1.32, 0.1, 0.1, trimMat, 0, 2.21, -0.05));
  door.position.set(x, 0, z);
  g.add(door);
}

/**
 * Swings the door: 0 is shut, 1 wide open into the room.
 * @param {number} open
 */
export function setDoorOpen(open) {
  if (doorLeaf && !doorLeaf.userData.broken) doorLeaf.rotation.y = open * 1.75;
}

/** The door, for whatever wants to do worse to it than open it. */
export function doorObject() {
  return doorLeaf;
}

/* ---------------- shelves, cubbies and what's in them ---------------- */

/** @param {THREE.Group} g */
function addBookshelf(g) {
  const shelf = new THREE.Group();
  const wide = 2.4, tall = 1.5, deep = 0.36;
  shelf.add(box(0.04, tall, deep, woodMat, -wide / 2, tall / 2, 0), box(0.04, tall, deep, woodMat, wide / 2, tall / 2, 0));
  shelf.add(box(wide, tall, 0.02, woodDarkMat, 0, tall / 2, deep / 2 - 0.01));
  const levels = [0.06, 0.52, 0.98, tall - 0.02];
  for (const y of levels) shelf.add(box(wide + 0.04, 0.04, deep, woodMat, 0, y, 0));
  // books: one mesh, many copies, each its own size and colour
  const rnd = seeded(71);
  const spines = [0xc8341f, 0x2f6a93, 0x3f8f44, 0xf2b93b, 0x7a4fa3, 0xe07b39, 0x2c8c8c, 0xb5475f, 0x4a5a78, 0xe8dcc0];
  /** @type {{x: number, y: number, w: number, h: number, d: number, lean: number, colour: number}[]} */
  const books = [];
  for (const y of levels.slice(0, 3)) {
    let x = -wide / 2 + 0.06;
    while (x < wide / 2 - 0.12) {
      const w = 0.03 + rnd() * 0.035, h = 0.24 + rnd() * 0.14, d = 0.2 + rnd() * 0.08;
      // now and then a gap, or a book leaning on its neighbour
      if (rnd() < 0.07) { x += 0.1 + rnd() * 0.15; continue; }
      books.push({ x: x + w / 2, y: y + 0.02 + h / 2, w, h, d, lean: rnd() < 0.08 ? 0.22 : 0, colour: spines[Math.floor(rnd() * spines.length)] });
      x += w + 0.004;
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), books.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), colour = new THREE.Color();
  books.forEach((b, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), b.lean);
    m.compose(new THREE.Vector3(b.x, b.y, -0.02), q, new THREE.Vector3(b.w, b.h, b.d));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, colour.setHex(b.colour));
  });
  shelf.add(mesh);
  // on top: a globe, a plant and a little stack of books
  const globe = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), new THREE.MeshStandardMaterial({ map: posterTexture('map', 512, 256), roughness: 0.45 }));
  ball.rotation.z = 0.4;
  ball.position.y = 0.26;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.03, 16), woodDarkMat);
  base.position.y = 0.015;
  const arm = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.008, 6, 20, Math.PI), metalMat);
  arm.position.y = 0.26;
  arm.rotation.z = -Math.PI / 2 + 0.4;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 6), metalMat);
  post.position.y = 0.06;
  globe.add(ball, base, arm, post);
  globe.position.set(-0.7, tall, 0);
  shelf.add(globe);
  shelf.add(plant(0.75, tall, 0, 0.75));
  [0x2f6a93, 0xf2b93b, 0xc8341f].forEach((c, i) => {
    const book = box(0.3 - i * 0.03, 0.045, 0.21, new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }), 0.05, tall + 0.043 + i * 0.045, 0);
    book.rotation.y = (i - 1) * 0.2;
    shelf.add(book);
  });
  shelf.rotation.y = Math.PI;
  shelf.position.set(2.2, 0, BACK - deep / 2 - 0.02);
  g.add(shelf);
}

const leafMats = [0.26, 0.31, 0.36].map((light) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.32, 0.5, light), roughness: 0.7, flatShading: true }));
const potMat = new THREE.MeshStandardMaterial({ color: 0xc46a3e, roughness: 0.8 });

/**
 * A potted plant, `scale` times life size.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} scale
 */
function plant(x, y, z, scale) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.24, 14), potMat);
  pot.position.y = 0.12;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.04, 14), new THREE.MeshStandardMaterial({ color: 0xb35c33, roughness: 0.8 }));
  rim.position.y = 0.24;
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.01, 14), new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 1 }));
  soil.position.y = 0.255;
  g.add(pot, rim, soil);
  const rnd = seeded(81);
  const leafGeo = new THREE.SphereGeometry(1, 8, 6);
  for (let i = 0; i < 11; i++) {
    const leaf = new THREE.Mesh(leafGeo, leafMats[i % leafMats.length]);
    const a = (i / 11) * Math.PI * 2 + rnd(), tilt = 0.35 + rnd() * 0.75, len = 0.24 + rnd() * 0.2;
    leaf.scale.set(0.07, len, 0.025);
    leaf.rotation.set(0, a, 0);
    leaf.rotateZ(tilt);
    leaf.position.set(0, 0.26, 0);
    leaf.translateY(len * 0.9);
    g.add(leaf);
  }
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  return g;
}

/** @param {THREE.Group} g */
function addCubbies(g) {
  const cub = new THREE.Group();
  const cols = 4, rows = 2, cw = 0.55, ch = 0.55, deep = 0.44;
  const wide = cols * cw, tall = rows * ch;
  for (let i = 0; i <= cols; i++) cub.add(box(0.03, tall, deep, woodMat, -wide / 2 + i * cw, tall / 2 + 0.04, 0));
  for (let j = 0; j <= rows; j++) cub.add(box(wide + 0.03, 0.03, deep, woodMat, 0, 0.04 + j * ch, 0));
  cub.add(box(wide, tall, 0.02, woodDarkMat, 0, tall / 2 + 0.04, -deep / 2 + 0.01));
  const rnd = seeded(91);
  const packs = [0xe14b34, 0x2f6a93, 0x6cb56f, 0xf2b93b, 0x7a4fa3, 0xef8a3c, 0x2c8c8c, 0xd9457a];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (i === 2 && j === 1) continue; // someone forgot theirs
      const colour = packs[(i * rows + j) % packs.length];
      const mat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85 });
      const pocket = new THREE.MeshStandardMaterial({ color: new THREE.Color(colour).multiplyScalar(0.7), roughness: 0.85 });
      const pack = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.16, 4, 10), mat);
      body.scale.set(1.15, 1, 0.8);
      body.position.y = 0.21;
      pack.add(body, box(0.2, 0.13, 0.05, pocket, 0, 0.14, 0.1));
      pack.position.set(-wide / 2 + (i + 0.5) * cw + (rnd() - 0.5) * 0.08, 0.055 + j * ch, 0.02);
      pack.rotation.y = (rnd() - 0.5) * 0.5;
      cub.add(pack);
    }
  }
  // lunch boxes on top
  [0x4f86ad, 0xe14b34, 0xf2b93b].forEach((c, i) => {
    cub.add(box(0.24, 0.16, 0.14, new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }), -0.7 + i * 0.52, tall + 0.135, 0.02));
    cub.add(box(0.1, 0.02, 0.03, blackMat, -0.7 + i * 0.52, tall + 0.225, 0.02));
  });
  cub.rotation.y = Math.PI / 2;
  // (along the wall toward its middle: the corner by the door is for the timeout chairs)
  cub.position.set(-W + deep / 2 + 0.02, 0, CUBBIES_Z);
  g.add(cub);
}

/* ---------------- on the walls ---------------- */

/**
 * A poster or a board, hung on a wall. `at` is its middle: metres along the wall and up it.
 * @param {'front' | 'back' | 'left'} wall
 * @param {THREE.Texture} tex
 * @param {number} wide
 * @param {number} tall
 * @param {number} along
 * @param {number} up
 * @param {THREE.Material | null} [frame]
 */
function hang(wall, tex, wide, tall, along, up, frame = null) {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  face.position.z = frame ? 0.026 : 0.006;
  face.receiveShadow = true;
  g.add(face);
  if (frame) {
    const f = 0.05;
    g.add(box(wide + f * 2, f, 0.04, frame, 0, tall / 2 + f / 2, 0.02), box(wide + f * 2, f, 0.04, frame, 0, -tall / 2 - f / 2, 0.02));
    g.add(box(f, tall, 0.04, frame, -wide / 2 - f / 2, 0, 0.02), box(f, tall, 0.04, frame, wide / 2 + f / 2, 0, 0.02));
    g.add(box(wide, tall, 0.02, frame, 0, 0, 0.01));
  }
  if (wall === 'front') g.position.set(along, up, FRONT);
  else if (wall === 'back') { g.position.set(along, up, BACK); g.rotation.y = Math.PI; } else { g.position.set(-W, up, along); g.rotation.y = Math.PI / 2; }
  return g;
}

/** @type {{hour: THREE.Object3D, minute: THREE.Object3D} | null} */
let clockHands = null;

/** @param {THREE.Group} g */
function addClock(g) {
  const clock = new THREE.Group();
  const face = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#fbf8ee';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d1f22';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 34px Fredoka, sans-serif';
    for (let i = 1; i <= 12; i++) {
      const a = i * Math.PI / 6;
      ctx.fillText(String(i), w / 2 + Math.sin(a) * w * 0.37, h / 2 - Math.cos(a) * h * 0.37 + 2);
    }
    for (let i = 0; i < 60; i++) {
      const a = i * Math.PI / 30, long = i % 5 === 0;
      ctx.fillRect(w / 2 + Math.sin(a) * w * 0.465 - 1, h / 2 - Math.cos(a) * h * 0.465 - 1, long ? 3 : 2, long ? 3 : 2);
    }
  }, 256, 256);
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }));
  dial.position.z = 0.047;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.05, 40), blackMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.z = 0.02;
  const hour = new THREE.Group(), minute = new THREE.Group();
  hour.add(box(0.018, 0.1, 0.006, blackMat, 0, 0.045, 0));
  minute.add(box(0.012, 0.16, 0.006, blackMat, 0, 0.07, 0));
  hour.userData.keep = minute.userData.keep = true;
  hour.position.z = 0.052;
  minute.position.z = 0.058;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), new THREE.MeshStandardMaterial({ color: 0xc8341f }));
  pin.rotation.x = Math.PI / 2;
  pin.position.z = 0.062;
  clock.add(rim, dial, hour, minute, pin);
  clock.position.set(3.5, 2.55, FRONT);
  clockHands = { hour, minute };
  setWallClock(9, 0);
  g.add(clock);
}

/**
 * Sets the clock on the wall.
 * @param {number} hours
 * @param {number} minutes may carry a fraction
 */
export function setWallClock(hours, minutes) {
  if (!clockHands) return;
  clockHands.minute.rotation.z = -(minutes / 60) * Math.PI * 2;
  clockHands.hour.rotation.z = -((hours % 12) + minutes / 60) / 12 * Math.PI * 2;
}

/** @param {THREE.Group} g */
function addWallHangings(g) {
  const frame = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.65 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xe9dfc8, roughness: 0.7 });
  // by the board
  g.add(hang('front', posterTexture('rainbow', 384, 512), 0.9, 1.2, -3.55, 1.95, pale));
  g.add(hang('front', posterTexture('shapes', 512, 384), 1.0, 0.75, 3.5, 1.6, pale));
  // the left wall: the alphabet high up, a map, and the cork board of the class's work
  g.add(hang('left', posterTexture('alphabet', 2048, 128), 7.2, 0.45, -1.2, 2.72));
  g.add(hang('left', posterTexture('map', 1024, 512), 2.2, 1.1, -3.4, 1.75, frame));
  // (the cork board stops short of the alphabet above it)
  g.add(hang('left', corkTexture(), 2.6, 1.4, 0.9, 1.72, frame));
  // the back wall: the planets over the bookshelf, numbers along the top
  g.add(hang('back', posterTexture('planets', 1024, 512), 2.0, 1.0, 2.2, 2.25, frame));
  // (...which end before the planets begin)
  g.add(hang('back', posterTexture('numbers', 1024, 128), 3.6, 0.45, -0.9, 2.72));
}

/* ---------------- on the floor ---------------- */

/** @param {THREE.Group} g */
function addFloorThings(g) {
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(1.4, 0.004, 3.7);
  rug.receiveShadow = true;
  g.add(rug);
  // a bin by the door (on the side away from the timeout corner), with a few bad shots around it
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.36, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x4a5a66, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }));
  bin.position.set(BIN.x, 0.18, BIN.z);
  g.add(bin);
  const paper = new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.95, flatShading: true });
  for (const [dx, dz, s] of [[0.3, -0.15, 0.035], [-0.2, -0.27, 0.03], [0.05, -0.43, 0.028]]) {
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), paper);
    ball.position.set(BIN.x + dx, s * 0.9, BIN.z + dz);
    g.add(ball);
  }
  // a tall plant in the front corner by the windows
  g.add(plant(PLANT.x, 0, PLANT.z, 2.1));
}

/**
 * Builds everything above into the room.
 * @param {THREE.Scene} scene
 */
export function buildDecor(scene) {
  const g = new THREE.Group();
  g.name = 'decor';
  addTrim(g);
  addDoor(g);
  addBookshelf(g);
  addCubbies(g);
  addWallHangings(g);
  addClock(g);
  addFloorThings(g);
  shadows(g);
  // these neither cast shadows nor take them: they are light, or outside
  const bright = new THREE.Group();
  addWindows(bright);
  bright.traverse((o) => {
    const mesh = /** @type {THREE.Mesh} */ (o);
    if (mesh.isMesh && mesh.material === trimMat) { mesh.castShadow = true; mesh.receiveShadow = true; }
  });
  // the lights in the ceiling are their own piece: they go where the roof goes (aliens.js)
  const lights = new THREE.Group();
  lights.name = 'ceilingLights';
  addCeilingLights(lights);
  scene.add(mergeStatic(g), mergeStatic(bright), mergeStatic(lights));
}

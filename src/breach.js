// A hole in the back wall. Something heavy came through it (guru.js), between the emergency
// panel and the bookshelf, and it stays for the rest of the period: a ragged gap from the floor to above head
// height, the thickness of the wall showing round its edge, rubble on the floor in front of it,
// and the corridor beyond. Once it is there, it is a way in for whoever comes next (chief.js).
// It is not a way out for the class: when the car that made it has gone, there is caution tape
// across it, corner to corner and once straight over, and nobody goes through that. (A man on a
// horse does: the tape is down for as long as he is in the room, and up again behind him.)
import * as THREE from 'three';
import './three-setup.js';
import { BREACH, ROOM } from './data.js';
import { scene } from './world.js';
import { canvasTexture, redrawTexture, seeded } from './textures.js';
import { onLanguageChange, t } from './strings.js';

const THICK = 0.24; // metres of wall
const CORRIDOR = 2.6; // ...and of corridor beyond it
const FLIGHT = 0.85; // seconds the rubble takes to land

/** @typedef {{mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, turn: THREE.Euler, lift: number}} Chunk */
/** @type {{wall: THREE.Mesh, whole: THREE.BufferGeometry, holed: THREE.BufferGeometry, trim: THREE.Object3D | null, group: THREE.Group, chunks: Chunk[], tape: THREE.Group} | null} */
let built = null;
let open = false;
let age = 0; // seconds since the wall went
let taped = false; // the tape has been strung across it
let parted = false; // ...and is down for the moment, for somebody coming through

/** The edge of the hole, from its foot on one side to its foot on the other: (x, y) in the room's own metres. */
function outline() {
  const rnd = seeded(41);
  /** @type {[number, number][]} */
  const points = [];
  const { x0, x1, top } = BREACH;
  const wide = x1 - x0;
  // up one side, over the top and down the other: an arch, shaken
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * (i / steps);
    const jx = i === 0 || i === steps ? 0 : (rnd() - 0.5) * 0.09, jy = i === 0 || i === steps ? 0 : (rnd() - 0.5) * 0.2;
    // (squarer than a half circle: wide at the bottom, where a car is)
    const sx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.45, sy = Math.sin(a) ** 0.55;
    points.push([x0 + wide / 2 - (sx * wide) / 2 + jx, Math.max(0, sy * top + jy)]);
  }
  points[0][1] = 0;
  points[steps][1] = 0;
  return points;
}

// The back wall with the hole cut out of it: the same sheet, painted the same (scene.js hangs it
// facing the room, turned half round, so along it runs the other way from the room's x).
/** @param {THREE.Mesh} wall @param {[number, number][]} edge */
function holedWall(wall, edge) {
  const w = ROOM.halfWidth * 2, h = ROOM.height;
  const sheet = new THREE.Shape();
  sheet.moveTo(-w / 2, -h / 2);
  // (the edge runs from x0 to x1 in the room; on the wall's own face that is from right to left)
  for (const [x, y] of [...edge].reverse()) sheet.lineTo(-x, y - h / 2);
  sheet.lineTo(w / 2, -h / 2);
  sheet.lineTo(w / 2, h / 2);
  sheet.lineTo(-w / 2, h / 2);
  sheet.closePath();
  const geo = new THREE.ShapeGeometry(sheet);
  const at = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) + w / 2) / w, (at.getY(i) + h / 2) / h);
  return geo;
}

/** What a broken wall is made of: plaster on the face, brick behind. @type {import('./textures.js').Draw} */
function drawBrick(ctx, w, h) {
  ctx.fillStyle = '#8f4f3a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#c9b9a4';
  for (let y = 0; y < h; y += 16) {
    ctx.fillRect(0, y, w, 2);
    for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) ctx.fillRect(x, y, 2, 16);
  }
}

/** The corridor's far wall: paint, a rail, and a row of lockers. @type {import('./textures.js').Draw} */
function drawLockers(ctx, w, h) {
  ctx.fillStyle = '#d8d2bd';
  ctx.fillRect(0, 0, w, h);
  const top = h * 0.3;
  for (let i = 0; i < 9; i++) {
    const x = (i / 9) * w;
    ctx.fillStyle = i % 2 ? '#4f7f8f' : '#467483';
    ctx.fillRect(x + 2, top, w / 9 - 4, h - top);
    ctx.fillStyle = '#2c4a55';
    for (let v = 0; v < 4; v++) ctx.fillRect(x + w / 36, top + 14 + v * 7, w / 18, 3);
    ctx.fillStyle = '#c9c2b0';
    ctx.fillRect(x + w / 9 - 14, top + (h - top) * 0.5, 5, 14);
  }
}

/** Caution tape, a metre of it: yellow, the word, and a run of black slashes. @type {import('./textures.js').Draw} */
function drawTape(ctx, w, h) {
  ctx.fillStyle = '#f4c20d';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#16161a';
  ctx.font = `800 ${Math.floor(h * 0.62)}px Fredoka, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(t('guru.tape'), w * 0.36, h * 0.54, w * 0.62);
  for (let i = 0; i < 4; i++) {
    const x = w * (0.74 + i * 0.065);
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + h * 0.7, 0);
    ctx.lineTo(x + h * 0.7 + w * 0.03, 0);
    ctx.lineTo(x + w * 0.03, h);
    ctx.fill();
  }
}

// The tape: three lengths of it across the hole, on the room's side of the wall, each stuck to
// the wall at both ends.
function buildTape() {
  const tape = new THREE.Group();
  tape.name = 'breachTape';
  const print = canvasTexture(drawTape, 512, 48);
  print.wrapS = THREE.RepeatWrapping;
  onLanguageChange(() => redrawTexture(print));
  const material = new THREE.MeshStandardMaterial({ map: print, roughness: 0.6, side: THREE.DoubleSide });
  const { x0, x1 } = BREACH;
  const WIDE = 0.085, OVER = 0.16; // metres: how wide the tape is, and how far onto the wall each end goes
  /** @type {[number, number, number][]} each length: how high it is at one side of the hole, and at the other, and how far off the wall */
  const lengths = [[1.52, 0.42, 0.02], [0.38, 1.58, 0.03], [0.98, 1.1, 0.04]];
  for (const [ya, yb, off] of lengths) {
    const ax = x0 - OVER, bx = x1 + OVER, long = Math.hypot(bx - ax, yb - ya);
    const geo = new THREE.PlaneGeometry(long, WIDE);
    // (the print repeats every metre along it)
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * long);
    const strip = new THREE.Mesh(geo, material);
    strip.position.set((ax + bx) / 2, (ya + yb) / 2, ROOM.backZ - off);
    // (it faces the room, and reads the right way round from inside it)
    strip.rotation.set(0, Math.PI, -Math.atan2(yb - ya, bx - ax));
    strip.castShadow = true;
    strip.raycast = () => {};
    tape.add(strip);
  }
  tape.visible = false;
  scene.add(tape);
  return tape;
}

function build() {
  const wall = /** @type {THREE.Mesh} */ (scene.getObjectByName('wallBack'));
  const edge = outline();
  const group = new THREE.Group();
  group.name = 'breach';
  const brick = new THREE.MeshStandardMaterial({ map: canvasTexture(drawBrick, 64, 64), roughness: 0.95, side: THREE.DoubleSide });
  // the thickness of the wall, round the edge of the hole
  const rim = [];
  const uvs = [];
  for (let i = 0; i < edge.length - 1; i++) {
    const [ax, ay] = edge[i], [bx, by] = edge[i + 1];
    const z0 = ROOM.backZ, z1 = ROOM.backZ + THICK;
    rim.push(ax, ay, z0, bx, by, z0, bx, by, z1, ax, ay, z0, bx, by, z1, ax, ay, z1);
    const run = Math.hypot(bx - ax, by - ay) * 2;
    uvs.push(0, 0, run, 0, run, 0.6, 0, 0, run, 0.6, 0, 0.6);
  }
  const rimGeo = new THREE.BufferGeometry();
  rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rim, 3));
  rimGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  rimGeo.computeVertexNormals();
  /** @type {THREE.Texture} */ (brick.map).wrapS = /** @type {THREE.Texture} */ (brick.map).wrapT = THREE.RepeatWrapping;
  const edgeMesh = new THREE.Mesh(rimGeo, brick);
  edgeMesh.receiveShadow = true;
  group.add(edgeMesh);

  // the corridor beyond: its floor, its far wall of lockers, a ceiling, and dark to either side
  const { x0, x1 } = BREACH;
  const midX = (x0 + x1) / 2, span = x1 - x0 + 4.4;
  const lino = new THREE.MeshStandardMaterial({ color: 0x9aa39c, roughness: 0.55 });
  const paint = new THREE.MeshStandardMaterial({ map: canvasTexture(drawLockers, 512, 256), roughness: 0.8 });
  const dim = new THREE.MeshStandardMaterial({ color: 0x4a4f52, roughness: 1 });
  /** @param {number} w @param {number} h @param {THREE.Material} material @param {number} x @param {number} y @param {number} z @param {number} rx @param {number} ry */
  const sheet = (w, h, material, x, y, z, rx, ry) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  sheet(span, CORRIDOR, lino, midX, 0.002, ROOM.backZ + THICK + CORRIDOR / 2 - 0.01, -Math.PI / 2, 0);
  sheet(span, ROOM.height, paint, midX, ROOM.height / 2, ROOM.backZ + THICK + CORRIDOR, 0, Math.PI);
  sheet(span, CORRIDOR, dim, midX, ROOM.height - 0.4, ROOM.backZ + THICK + CORRIDOR / 2, Math.PI / 2, 0);
  for (const side of [-1, 1]) sheet(CORRIDOR, ROOM.height, dim, midX + side * span / 2, ROOM.height / 2, ROOM.backZ + THICK + CORRIDOR / 2, 0, -side * Math.PI / 2);

  // rubble: bricks and lumps of plaster, thrown into the room and lying where they landed
  const rnd = seeded(7);
  const plaster = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.95 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x6f9c94, roughness: 0.9 });
  /** @type {Chunk[]} */
  const chunks = [];
  for (let i = 0; i < 26; i++) {
    const big = i < 8;
    const size = big ? 0.14 + rnd() * 0.12 : 0.05 + rnd() * 0.07;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size * (1 + rnd()), size * (0.5 + rnd() * 0.5), size), [brick, plaster, panel][i % 3]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    // (to either side of where the car comes through, and a scatter further up the room)
    const side = i % 2 ? -1 : 1;
    const out = big ? 0.3 + rnd() * 0.9 : 0.4 + rnd() * 2.6;
    const to = new THREE.Vector3(side > 0 ? x1 - 0.05 - rnd() * 0.5 + rnd() * rnd() * 0.5 : x0 + 0.05 + rnd() * 0.5 - rnd() * rnd() * 0.5, size * 0.3, ROOM.backZ - out);
    if (!big && i % 5 === 0) to.x = x0 + rnd() * (x1 - x0); // a few in the middle, small enough to drive over
    const from = new THREE.Vector3(x0 + rnd() * (x1 - x0), 0.3 + rnd() * 1.4, ROOM.backZ);
    chunks.push({ mesh, from, to, turn: new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6), lift: 0.3 + rnd() * 0.9 });
    group.add(mesh);
  }
  group.visible = false;
  scene.add(group);
  return { wall, whole: wall.geometry, holed: holedWall(wall, edge), trim: scene.getObjectByName('breachTrim') || null, group, chunks, tape: buildTape() };
}

/** @param {number} k how far through its flight the rubble is, 0 to 1 */
function throwRubble(k) {
  if (!built) return;
  const e = 1 - (1 - k) * (1 - k);
  for (const c of built.chunks) {
    c.mesh.position.lerpVectors(c.from, c.to, e);
    c.mesh.position.y += Math.sin(Math.PI * k) * c.lift * (1 - k * 0.3);
    c.mesh.rotation.set(c.turn.x * (1 - e * 0.5), c.turn.y, c.turn.z * (1 - e * 0.5));
  }
}

/**
 * The wall goes. (`settled`: with the rubble already lying where it fell.)
 * @param {boolean} [settled]
 */
export function openBreach(settled = false) {
  if (!built) built = build();
  if (!open) age = 0;
  open = true;
  built.wall.geometry = built.holed;
  if (built.trim) built.trim.visible = false;
  built.group.visible = true;
  if (settled) age = FLIGHT;
  throwRubble(Math.min(1, age / FLIGHT));
}

/** What made the hole has gone: caution tape goes up across it, and stays for the period. */
export function tapeBreach() {
  if (!built || !open) return;
  taped = true;
  built.tape.visible = !parted;
}

/** Somebody is coming in by it (true: the tape is down while they are in the room), or has gone again (false: it is back up). @param {boolean} on */
export function partTape(on) {
  parted = on;
  if (built) built.tape.visible = taped && !parted;
}

/** Whether there is a hole in the back wall this period. */
export function breachOpen() {
  return open;
}

/** Every frame while the dust is still settling. @param {number} dt */
export function updateBreach(dt) {
  if (!open || age >= FLIGHT) return;
  age = Math.min(FLIGHT, age + dt);
  throwRubble(age / FLIGHT);
}

/** A new period: the wall is whole again. */
export function resetBreach() {
  open = false;
  age = 0;
  taped = parted = false;
  if (!built) return;
  built.tape.visible = false;
  built.wall.geometry = built.whole;
  if (built.trim) built.trim.visible = true;
  built.group.visible = false;
}

/** For tests and diagnostics. */
export function breachNow() {
  return { open, settled: open && age >= FLIGHT, taped, tapeShown: !!built && built.tape.visible, ...BREACH };
}

// What a student leaves behind when they lose it and go (roam.js has them go; this is the mess).
//  - Through a window: the pane bursts outward, and stays burst for the rest of the period.
//    (A round from the pistol does the same to a pane: gun.js.)
//  - Out of the door: it slams behind them.
//  - Through the wall: a hole opens where they are standing, swirling, as wide as they have got
//    with leaving. They walk into it and it closes behind them, and the wall is a wall again.
import * as THREE from 'three';
import './three-setup.js';
import { ROOM } from './data.js';
import { scene } from './world.js';
import { windowPane } from './decor.js';
import { PORTALS, getaways } from './roam.js';
import { canvasTexture } from './textures.js';
import { play } from './audio.js';

const SHARDS = 64; // to a pane
const SHARD_LIFE = 1.5; // seconds
const PORTAL_Y = 0.98, PORTAL_WIDE = 0.52, PORTAL_TALL = 0.92; // metres: the middle of it, and its half-axes
const GLASS_MET = 0.3; // how far through a dive the glass goes (roam.js: GLASS)

/** @typedef {{root: THREE.Group, swirl: THREE.Texture, size: number}} Portal */
/** @type {Map<number, Portal>} the holes in the wall that have been opened this period, by spot */
const portals = new Map();
/** @type {Map<number, THREE.Mesh>} what is left in the frame of each broken window */
const broken = new Map();
/** @type {Map<string, {through: number, after: number, open: number}>} how each leaver stood a frame ago */
const seen = new Map();

/** @typedef {{at: THREE.Vector3, v: THREE.Vector3, turn: THREE.Euler, spin: THREE.Vector3, size: number, life: number}} Shard */
/** @type {Shard[]} */
const shards = [];
/** @type {THREE.InstancedMesh | null} */
let shardMesh = null;
/** @type {THREE.Texture | null} */
let jagged = null;
/** @type {THREE.Texture | null} */
let swirlArt = null;
const dummy = new THREE.Object3D();

/* ---------------- the hole in the wall ---------------- */

// A whirlpool, seen from above: dark at the middle, bright arms winding out to a hot rim.
function swirlTexture() {
  return canvasTexture((ctx, w, h) => {
    const cx = w / 2, cy = h / 2, r = w / 2;
    const fill = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    fill.addColorStop(0, '#05010f');
    fill.addColorStop(0.35, '#2a0a5e');
    fill.addColorStop(0.7, '#7b2ff7');
    fill.addColorStop(0.92, '#35e0ff');
    fill.addColorStop(1, '#eaffff');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 5; arm++) {
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const k = i / 60, a = arm * (Math.PI * 2 / 5) + k * 5.2, d = r * (0.08 + k * 0.9);
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = arm % 2 ? 'rgba(120, 240, 255, 0.55)' : 'rgba(230, 170, 255, 0.5)';
      ctx.lineWidth = r * 0.05;
      ctx.stroke();
    }
  }, 256, 256);
}

/** @param {number} spot which of roam.js's PORTALS */
function portalAt(spot) {
  let p = portals.get(spot);
  if (p) return p;
  if (!swirlArt) swirlArt = swirlTexture();
  const swirl = swirlArt.clone();
  swirl.center.set(0.5, 0.5);
  swirl.needsUpdate = true;
  const root = new THREE.Group();
  // (solid, so that whoever walks into it is hidden by it as they go)
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ map: swirl }));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 48), new THREE.MeshBasicMaterial({ color: 0xbff6ff }));
  root.add(disc, rim);
  root.traverse((o) => {
    o.raycast = () => {};
    o.userData.noAO = true;
  });
  root.rotation.y = Math.PI / 2; // on the left wall, facing the room
  root.position.set(-ROOM.halfWidth + 0.06, PORTAL_Y, PORTALS[spot]);
  root.visible = false;
  scene.add(root);
  p = { root, swirl, size: 0 };
  portals.set(spot, p);
  return p;
}

/* ---------------- the window ---------------- */

// What stays in the frame: teeth of glass round the edge, and the cracks running out from the hole.
function jaggedTexture() {
  return canvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    ctx.fillStyle = 'rgba(214, 238, 255, 0.5)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    // teeth, pointing in from every edge
    /** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} nx @param {number} ny */
    const edge = (x0, y0, x1, y1, nx, ny) => {
      const teeth = 9;
      for (let i = 0; i < teeth; i++) {
        const a = i / teeth, b = (i + 0.4 + rnd() * 0.6) / teeth, mid = (a + b) / 2, deep = (0.06 + rnd() * 0.2) * Math.min(w, h);
        ctx.beginPath();
        ctx.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a);
        ctx.lineTo(x0 + (x1 - x0) * b, y0 + (y1 - y0) * b);
        ctx.lineTo(x0 + (x1 - x0) * mid + nx * deep, y0 + (y1 - y0) * mid + ny * deep);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    };
    edge(0, 0, w, 0, 0, 1);
    edge(0, h, w, h, 0, -1);
    edge(0, 0, 0, h, 1, 0);
    edge(w, 0, w, h, -1, 0);
    // cracks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      let x = w / 2 + Math.cos(a) * w * 0.3, y = h * 0.62 + Math.sin(a) * h * 0.24;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 4; step++) {
        x += Math.cos(a + (rnd() - 0.5)) * w * 0.07;
        y += Math.sin(a + (rnd() - 0.5)) * h * 0.07;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, 512, 512);
}

function buildShards() {
  const piece = new THREE.BufferGeometry();
  piece.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.4, 0, 0.5, -0.25, 0, 0.05, 0.55, 0], 3));
  piece.computeVertexNormals();
  shardMesh = new THREE.InstancedMesh(piece, new THREE.MeshBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }), SHARDS);
  shardMesh.count = 0;
  shardMesh.frustumCulled = false;
  shardMesh.raycast = () => {};
  shardMesh.userData.noAO = true;
  scene.add(shardMesh);
}

/**
 * A window goes: the pane is gone, its pieces fly out into the yard, and the teeth stay.
 * @param {number} index which window
 */
function shatter(index) {
  const pane = windowPane(index);
  if (!pane || broken.has(index)) return;
  pane.visible = false;
  if (!jagged) jagged = jaggedTexture();
  const left = new THREE.Mesh(pane.geometry, new THREE.MeshBasicMaterial({ map: jagged, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  left.position.copy(pane.position);
  left.quaternion.copy(pane.quaternion);
  left.scale.copy(pane.scale); // (an open window has less glass in it to break: crowd.js)
  left.raycast = () => {};
  left.userData.noAO = true;
  scene.add(left);
  broken.set(index, left);

  if (!shardMesh) buildShards();
  shards.length = 0;
  for (let i = 0; i < SHARDS; i++) {
    // from the lower half of the pane, where they went through; most of it outward, some back in
    const out = Math.random() < 0.82 ? 1 : -0.45;
    shards.push({
      at: new THREE.Vector3(pane.position.x, 0.95 + Math.random() * 1.15, pane.position.z + (Math.random() - 0.5) * 1.5),
      v: new THREE.Vector3(out * (1.2 + Math.random() * 3.2), 0.4 + Math.random() * 2.6, (Math.random() - 0.5) * 3),
      turn: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      spin: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16),
      size: 0.05 + Math.random() * 0.13,
      life: SHARD_LIFE * (0.6 + Math.random() * 0.4),
    });
  }
  play('glass');
}

/** @param {number} dt */
function flyShards(dt) {
  if (!shardMesh || !shards.length) return;
  let live = 0;
  for (const s of shards) {
    s.life -= dt;
    if (s.life <= 0) continue;
    s.v.y -= 9.8 * dt;
    s.at.addScaledVector(s.v, dt);
    if (s.at.y < 0.02) {
      // it lands, and lies there for what is left of its time
      s.at.y = 0.02;
      s.v.set(0, 0, 0);
      s.spin.set(0, 0, 0);
    }
    s.turn.x += s.spin.x * dt;
    s.turn.y += s.spin.y * dt;
    s.turn.z += s.spin.z * dt;
    dummy.position.copy(s.at);
    dummy.rotation.copy(s.turn);
    dummy.scale.setScalar(s.size * Math.min(1, s.life / 0.3));
    dummy.updateMatrix();
    shardMesh.setMatrixAt(live++, dummy.matrix);
  }
  shardMesh.count = live;
  shardMesh.instanceMatrix.needsUpdate = true;
  if (!live) shards.length = 0;
}

/* ---------------- every frame ---------------- */

/** @param {number} dt seconds of play since the last frame (0 while the game is held) */
export function updateGetaways(dt) {
  /** @type {Map<number, number>} how wide each hole stands this frame */
  const wide = new Map();
  const here = new Set();
  for (const g of getaways()) {
    here.add(g.id);
    const was = seen.get(g.id) || { through: 0, after: 0, open: 0 };
    if (g.kind === 'portal') {
      wide.set(g.index, Math.max(wide.get(g.index) || 0, g.open));
      if (g.open > 0.02 && was.open <= 0.02 && g.after === 0) play('portalOpen');
      if (g.after > 0 && was.after === 0) play('portalShut');
    } else if (g.kind === 'window') {
      if (g.through >= GLASS_MET * 0.8 && was.through < GLASS_MET * 0.8) shatter(g.index);
    } else if (g.kind === 'door' && g.after >= 0.16 && was.after < 0.16) play('slam');
    // (through the hole a car left in the wall there is nothing to break, open or shut)
    seen.set(g.id, { through: g.through, after: g.after, open: g.open });
  }
  for (const id of seen.keys()) if (!here.has(id)) seen.delete(id);

  for (const spot of new Set([...wide.keys(), ...portals.keys()])) {
    const want = wide.get(spot) || 0;
    if (want <= 0 && !portals.has(spot)) continue;
    const p = portalAt(spot);
    // (it follows what is wanted of it quickly, not at once: it has a little weight)
    p.size += (want - p.size) * Math.min(1, dt * 14);
    if (want <= 0 && p.size < 0.01) p.size = 0;
    p.root.visible = p.size > 0;
    const k = p.size, bounce = k + Math.sin(k * Math.PI) * 0.12;
    p.root.scale.set(PORTAL_WIDE * bounce, PORTAL_TALL * bounce, 1);
    p.swirl.rotation -= dt * 2.6;
  }
  flyShards(dt);
}

/** A new period: the glass is back in the windows, and the wall never had a hole in it. */
export function resetGetaways() {
  for (const [index, left] of broken) {
    scene.remove(left);
    /** @type {THREE.Material} */ (left.material).dispose();
    const pane = windowPane(index);
    if (pane) pane.visible = true;
  }
  broken.clear();
  for (const p of portals.values()) {
    p.size = 0;
    p.root.visible = false;
  }
  shards.length = 0;
  if (shardMesh) shardMesh.count = 0;
  seen.clear();
}

/**
 * A window is broken by something other than a student going through it (a round from the
 * pistol: gun.js). It looks and sounds the same, and stays broken for as long.
 * @param {number} index which window
 * @returns {boolean} whether there was glass there to break
 */
export function breakWindow(index) {
  if (broken.has(index) || !windowPane(index)) return false;
  shatter(index);
  return true;
}

/**
 * Glass that is not a window goes (the class pet's tank: monster.js): its pieces fly out into the
 * room from a box of it `wide` across and `tall` high, centred on `at`, and it sounds the same.
 * @param {{x: number, y: number, z: number}} at
 * @param {number} wide
 * @param {number} tall
 */
export function burstGlass(at, wide, tall) {
  if (!shardMesh) buildShards();
  shards.length = 0;
  for (let i = 0; i < SHARDS; i++) {
    shards.push({
      at: new THREE.Vector3(at.x + (Math.random() - 0.5) * wide, at.y + (Math.random() - 0.5) * tall, at.z + (Math.random() - 0.5) * 0.3),
      // (out into the room, mostly, and to both sides)
      v: new THREE.Vector3((Math.random() - 0.5) * 5, 0.6 + Math.random() * 2.8, 0.5 + Math.random() * 3.6),
      turn: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      spin: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16),
      size: 0.04 + Math.random() * 0.1,
      life: SHARD_LIFE * (0.6 + Math.random() * 0.4),
    });
  }
  play('glass');
}

/** Whether a window has no glass left in it this period. @param {number} index */
export function windowBroken(index) {
  return broken.has(index);
}

/** What has been broken and opened (for the tests). */
export function getawaysNow() {
  return { brokenWindows: [...broken.keys()], portals: [...portals].filter(([, p]) => p.size > 0).map(([spot, p]) => ({ spot, size: p.size })), leaving: getaways() };
}

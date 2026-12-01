// What the buffet does to whoever eats from it (rules.js: eat, and the bouts that follow). Each
// time one of them goes off there is a puff of green gas from their seat, which rises, spreads
// and thins; they double over and clutch their stomach, and now and then say something about
// it; whoever is beside them leans away with a hand over their nose. With several of them at it
// a green haze gathers low in the room (haze.js), thicker the more of them there are, which an
// open window clears in a few seconds and shut ones keep in.
//
// One who is hypnotised still goes off, but that is all: no fuss from them, and none from
// anybody near them.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S, name } from './session.js';
import { flashPose, scene, world } from './world.js';
import { partsOf } from './characters.js';
import { canvasTexture } from './textures.js';
import { lettingIn } from './crowd.js';
import { studentReacts } from './shout.js';
import { stepHaze } from './haze.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { play } from './audio.js';

const PUFFS = 48; // the most there are in the air at once
const PER_BOUT = 6;
const LIFE = 2.6; // seconds a puff lasts
const NEAR = 2.3; // metres: whoever is this close leans away
const SAYS = 0.45; // how often the one it happened to has something to say about it...
const LINE_GAP = 4; // ...but not within this many seconds of the last thing anybody said about it
const EW = 0.5; // how often, when they say nothing, a neighbour does
const HAZE_NOTED = 0.3; // how thick the haze is when the log first mentions it
const lessMotion = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

/** @typedef {{sprite: THREE.Sprite, age: number, from: THREE.Vector3, drift: THREE.Vector3, size: number}} Puff */
/** @type {{puffs: Puff[], haze: THREE.Mesh[], cloud: THREE.Texture} | null} */
let made = null;
let level = 0; // how thick the haze is, 0 to 1
let lastLine = -Infinity; // game time somebody last said something about it
let hazeNoted = false;
/** @type {Set<string>} who the log has already said it of */
const noted = new Set();
const at = new THREE.Vector3();

/** A soft green cloud: thick in the middle, nothing at the edge. @type {import('./textures.js').Draw} */
function drawPuff(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(140, 215, 50, 1)');
  g.addColorStop(0.5, 'rgba(115, 195, 45, 0.7)');
  g.addColorStop(1, 'rgba(100, 170, 50, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** The haze, from above: patches of it, thicker here and thinner there. @type {import('./textures.js').Draw} */
function drawHaze(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const x = rnd() * w, y = rnd() * h, r = (0.1 + rnd() * 0.16) * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(140, 205, 70, 0.5)');
    g.addColorStop(1, 'rgba(120, 190, 60, 0)');
    ctx.fillStyle = g;
    // (drawn again across each edge, so that it joins up with itself)
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) ctx.fillRect(x - r + dx, y - r + dy, r * 2, r * 2);
  }
}

function build() {
  const cloud = canvasTexture(drawPuff, 64, 64);
  /** @type {Puff[]} */
  const puffs = [];
  for (let i = 0; i < PUFFS; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud, transparent: true, opacity: 0, depthWrite: false }));
    sprite.visible = false;
    sprite.raycast = () => {};
    sprite.userData.noAO = true;
    scene.add(sprite);
    puffs.push({ sprite, age: Infinity, from: new THREE.Vector3(), drift: new THREE.Vector3(), size: 0.3 });
  }
  // the haze: three sheets of it, one above the other, from the floor to desk height
  const sheet = canvasTexture(drawHaze, 256, 256);
  sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping;
  const haze = [0.22, 0.5, 0.8].map((y, i) => {
    const map = sheet.clone();
    map.needsUpdate = true;
    map.offset.set(i * 0.37, i * 0.21);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.halfWidth * 2, ROOM.backZ - ROOM.frontZ), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, y, (ROOM.frontZ + ROOM.backZ) / 2);
    mesh.visible = false;
    mesh.raycast = () => {};
    mesh.userData.noAO = true;
    mesh.renderOrder = 2;
    scene.add(mesh);
    return mesh;
  });
  return { puffs, haze, cloud };
}

/** The students the food has caught up with, who are in the room. */
function affected() {
  return STUDENTS.filter((s) => R.gassy(S.game, s.id) && /** @type {NonNullable<import('./rules.js').StudentState['gas']>} */ (S.game.students[s.id].gas).count > 0);
}

/**
 * One of them goes off (rules.js: 'gas').
 * @param {string} id
 * @param {boolean} quiet they are hypnotised: it happens, and nobody makes anything of it
 */
export function gasFrom(id, quiet) {
  const g = world.students[id];
  if (!g || !g.visible) return;
  if (!made) made = build();
  // from their seat (from behind them, if they are on their feet), at about the height of it
  partsOf(g).joints.Hips.getWorldPosition(at);
  const back = g.rotation.y + Math.PI;
  at.x += Math.sin(back) * 0.2;
  at.z += Math.cos(back) * 0.2;
  const still = !!lessMotion && lessMotion.matches;
  const free = made.puffs.filter((p) => p.age >= LIFE).slice(0, PER_BOUT);
  free.forEach((p, i) => {
    p.age = -i * 0.07; // (one after another, in a quick run)
    p.from.set(at.x + (Math.random() - 0.5) * 0.16, at.y - 0.04 + Math.random() * 0.1, at.z + (Math.random() - 0.5) * 0.16);
    // (with less motion asked for, it appears where it is and fades there)
    if (still) p.drift.set(0, 0, 0);
    else p.drift.set(Math.sin(back) * 0.25 + (Math.random() - 0.5) * 0.45, 0.6 + Math.random() * 0.35, Math.cos(back) * 0.25 + (Math.random() - 0.5) * 0.45);
    p.size = 0.3 + Math.random() * 0.14;
  });
  play('fart', { from: g.position, who: id });
  if (quiet) return;

  flashPose(id, 'queasy', S.game.tuning.gasBout);
  if (!noted.has(id)) {
    noted.add(id);
    pushLog(t('log.gasFirst', { name: name(id) }));
  }
  // whoever is near leans away from it
  const near = STUDENTS.map((s) => s.id).filter((other) => {
    const o = world.students[other];
    return other !== id && o.visible && !S.game.students[other].removed && R.entranced(S.game, other) === null
      && !(S.game.students[other].gas && S.game.elapsed < /** @type {{until: number}} */ (S.game.students[other].gas).until)
      && Math.hypot(o.position.x - g.position.x, o.position.z - g.position.z) < NEAR;
  });
  for (const other of near) {
    // (the way a seated student faces, a lean toward the room's +x is a lean to their own left)
    flashPose(other, 'recoil', 1.7, { side: world.students[other].position.x >= g.position.x ? -1 : 1 });
  }
  // now and then they have something to say about it; and when they don't, somebody beside them may
  if (S.game.elapsed - lastLine < LINE_GAP) return;
  if (Math.random() < SAYS) {
    lastLine = S.game.elapsed;
    studentReacts(id, 'gas');
  } else if (near.length && Math.random() < EW) {
    lastLine = S.game.elapsed;
    studentReacts(near[Math.floor(Math.random() * near.length)], 'gasNear');
  }
}

/**
 * Every frame: the puffs rise and thin, and the haze gathers or clears.
 * @param {number} dt seconds of play (0 while everything is held still)
 */
export function updateGas(dt) {
  const count = S.running ? affected().length : 0;
  level = S.running ? stepHaze(level, count, lettingIn(), dt) : 0;
  if (!made) {
    if (level < 0.004) return;
    made = build();
  }
  const still = !!lessMotion && lessMotion.matches;
  for (const p of made.puffs) {
    if (p.age >= LIFE) {
      p.sprite.visible = false;
      continue;
    }
    p.age += dt;
    const k = Math.max(0, p.age) / LIFE;
    p.sprite.visible = p.age >= 0 && k < 1 && S.running;
    if (!p.sprite.visible) continue;
    // up and out, slowing as it goes; bigger and thinner all the while
    const e = 1 - (1 - k) * (1 - k);
    p.sprite.position.set(p.from.x + p.drift.x * e * 1.2, p.from.y + p.drift.y * e * 1.6, p.from.z + p.drift.z * e * 1.2);
    const size = still ? p.size * 2 : p.size * (1 + k * 2.2);
    p.sprite.scale.set(size, size, 1);
    /** @type {THREE.SpriteMaterial} */ (p.sprite.material).opacity = 0.95 * Math.min(1, k * 10) * (1 - k) ** 1.2;
  }
  made.haze.forEach((mesh, i) => {
    const material = /** @type {THREE.MeshBasicMaterial} */ (mesh.material);
    material.opacity = level * [0.3, 0.22, 0.13][i];
    mesh.visible = level > 0.004;
    // (it drifts, very slowly, each sheet its own way; not at all with less motion asked for)
    if (!still && material.map) material.map.offset.x += dt * 0.006 * (i % 2 ? -1 : 1);
  });
  if (!hazeNoted && level >= HAZE_NOTED) {
    hazeNoted = true;
    pushLog(t('log.gasHaze'));
  }
}

/** A new period: the air is clear. */
export function resetGas() {
  level = 0;
  lastLine = -Infinity;
  hazeNoted = false;
  noted.clear();
  if (!made) return;
  for (const p of made.puffs) {
    p.age = Infinity;
    p.sprite.visible = false;
  }
  for (const mesh of made.haze) mesh.visible = false;
}

/** For tests and diagnostics. */
export function gasNow() {
  return {
    haze: level,
    hazeShown: !!made && made.haze.some((mesh) => mesh.visible),
    puffs: made ? made.puffs.filter((p) => p.sprite.visible).length : 0,
    pending: made ? made.puffs.filter((p) => p.age < LIFE).length : 0,
    affected: affected().map((s) => s.id),
    open: lettingIn(),
    noted: [...noted],
  };
}

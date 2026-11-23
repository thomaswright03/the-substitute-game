// The lightning. Zapping a student is a small show in three acts: a storm cloud gathers over
// their head while the room darkens and they stare up at it; a forked bolt comes down, lighting
// the room and showing their skeleton for an instant, as bolts do; and they are left scorched
// black, smoking and blinking, until the soot wears off.
import * as THREE from 'three';
import { el, restartAnimation } from './dom.js';
import { flashPose, scene, setExposureScale, world } from './world.js';
import { characterData, setSooty, setXray } from './characters.js';
import { play } from './audio.js';

const FLICKER_SECONDS = 0.5; // the bolt strikes three times in this
const FRIED_SECONDS = 2.6;
const SOOT_SECONDS = 9;
const CLOUD_HEIGHT = 0.62; // above the middle of the head, metres

const cloudMat = new THREE.MeshStandardMaterial({ color: 0x343844, roughness: 1 });
const cloudDarkMat = new THREE.MeshStandardMaterial({ color: 0x22252e, roughness: 1 });
const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.6, 8) });
const boltGeo = new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0);
const puffGeo = new THREE.SphereGeometry(1, 10, 8);

/**
 * One storm, over one student.
 * @typedef {object} Storm
 * @property {string} id
 * @property {'gathering' | 'striking' | 'smoking'} act
 * @property {number} t seconds into this act
 * @property {number} gather how long the cloud takes to gather
 * @property {THREE.Group} cloud
 * @property {THREE.PointLight} glow the light inside the cloud, and of the bolt
 * @property {THREE.Group} bolt
 * @property {number} forks how many times the bolt has been redrawn
 * @property {{mesh: THREE.Mesh, rise: number, drift: number, born: number}[]} smoke
 */
/** @type {Storm[]} */
const storms = [];
/** @type {Map<string, number>} who is still sooty, and for how many more seconds */
const sooty = new Map();

/** @param {string} id */
function headOf(id) {
  const g = world.students[id];
  return characterData(g).headWorld || g.position;
}

function buildCloud() {
  const cloud = new THREE.Group();
  const blobs = [[0, 0, 0, 0.2], [0.2, -0.02, 0.04, 0.16], [-0.2, -0.03, -0.02, 0.17], [0.09, 0.09, -0.05, 0.15], [-0.1, 0.08, 0.06, 0.14], [0.33, -0.05, -0.03, 0.11], [-0.34, -0.05, 0.03, 0.11], [0.02, -0.07, 0.12, 0.13], [0, -0.06, -0.13, 0.13]];
  blobs.forEach(([x, y, z, r], i) => {
    const blob = new THREE.Mesh(puffGeo, i % 3 === 2 ? cloudDarkMat : cloudMat);
    blob.position.set(x, y, z);
    blob.scale.setScalar(r);
    blob.castShadow = true;
    cloud.add(blob);
  });
  cloud.userData.noAO = true;
  return cloud;
}

// A jagged path from `from` down to `to`: each piece knocked sideways, less so near the ends.
/**
 * @param {THREE.Vector3} from
 * @param {THREE.Vector3} to
 * @param {number} pieces
 * @param {number} wander
 */
function jaggedPath(from, to, pieces, wander) {
  const points = [from.clone()];
  for (let i = 1; i < pieces; i++) {
    const k = i / pieces;
    const p = from.clone().lerp(to, k);
    const slack = Math.sin(k * Math.PI) * wander;
    p.x += (Math.random() - 0.5) * slack;
    p.z += (Math.random() - 0.5) * slack;
    points.push(p);
  }
  points.push(to.clone());
  return points;
}

/**
 * Draws a path as a chain of glowing rods.
 * @param {THREE.Group} into
 * @param {THREE.Vector3[]} points
 * @param {number} thick
 */
function drawPath(into, points, thick) {
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const rod = new THREE.Mesh(boltGeo, boltMat);
    rod.position.copy(a);
    rod.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    rod.scale.set(thick, a.distanceTo(b), thick);
    into.add(rod);
  }
}

// The bolt, drawn afresh: from the cloud to the top of the head, with a fork or two that miss.
/** @param {Storm} storm */
function forkBolt(storm) {
  storm.bolt.clear();
  const head = headOf(storm.id);
  const from = new THREE.Vector3(head.x, head.y + CLOUD_HEIGHT - 0.05, head.z);
  const to = new THREE.Vector3(head.x, head.y + 0.16, head.z);
  const main = jaggedPath(from, to, 6, 0.22);
  drawPath(storm.bolt, main, 0.014);
  for (let f = 0; f < 2; f++) {
    const start = main[1 + Math.floor(Math.random() * 3)];
    const end = start.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, -0.25 - Math.random() * 0.25, (Math.random() - 0.5) * 0.7));
    drawPath(storm.bolt, jaggedPath(start, end, 3, 0.12), 0.007);
  }
  storm.forks++;
}

/**
 * Act one: the cloud starts to gather over a student, who has `seconds` to regret everything.
 * @param {string} id
 * @param {number} seconds
 */
export function gatherStorm(id, seconds) {
  const cloud = buildCloud();
  cloud.scale.setScalar(0.01);
  const glow = new THREE.PointLight(0xbfd4ff, 0, 5, 1.6);
  const bolt = new THREE.Group();
  bolt.userData.noAO = true;
  scene.add(cloud, glow, bolt);
  storms.push({ id, act: 'gathering', t: 0, gather: seconds, cloud, glow, bolt, forks: 0, smoke: [] });
  flashPose(id, 'dread', seconds + 0.2);
  play('zapCharge');
}

/**
 * Act two: the bolt lands.
 * @param {string} id
 */
export function strike(id) {
  let storm = storms.find((s) => s.id === id && s.act === 'gathering');
  if (!storm) {
    // struck out of a clear sky (the cloud never got its turn): gather and strike at once
    gatherStorm(id, 0);
    storm = storms[storms.length - 1];
    storm.cloud.scale.setScalar(1);
  }
  storm.act = 'striking';
  storm.t = 0;
  restartAnimation(el.flash, 'zap');
  restartAnimation(el.stage, 'hit');
  play('zap');
  forkBolt(storm);
  flashPose(id, 'fried', FRIED_SECONDS);
}

/** @param {Storm} storm */
function puff(storm) {
  const head = headOf(storm.id);
  const mesh = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: 0x55585e, transparent: true, opacity: 0.55, depthWrite: false }));
  mesh.position.set(head.x + (Math.random() - 0.5) * 0.16, head.y + 0.16, head.z + (Math.random() - 0.5) * 0.16);
  mesh.scale.setScalar(0.04);
  mesh.userData.noAO = true;
  scene.add(mesh);
  storm.smoke.push({ mesh, rise: 0.28 + Math.random() * 0.2, drift: (Math.random() - 0.5) * 0.12, born: storm.t });
}

/** @param {Storm} storm */
function endStorm(storm) {
  scene.remove(storm.cloud, storm.glow, storm.bolt);
  for (const s of storm.smoke) {
    scene.remove(s.mesh);
    /** @type {THREE.Material} */ (s.mesh.material).dispose();
  }
  const g = world.students[storm.id];
  if (g) setXray(g, false);
}

/** @param {number} dt seconds of play since the last frame */
export function updateLightning(dt) {
  let dim = 0;
  for (let i = storms.length - 1; i >= 0; i--) {
    const storm = storms[i];
    const g = world.students[storm.id];
    storm.t += dt;
    const head = headOf(storm.id);
    storm.cloud.position.set(head.x, head.y + CLOUD_HEIGHT, head.z);
    storm.glow.position.set(head.x, head.y + CLOUD_HEIGHT - 0.12, head.z);

    if (storm.act === 'gathering') {
      // the cloud swells and churns, flickering from inside, faster as it fills
      const k = Math.min(1, storm.t / Math.max(0.01, storm.gather));
      const grown = 1 - Math.pow(1 - k, 2.2);
      storm.cloud.scale.setScalar(Math.max(0.01, grown * (1 + Math.sin(storm.t * 26) * 0.04 * k)));
      storm.cloud.rotation.y += dt * (0.6 + k * 2.5);
      storm.glow.intensity = Math.random() < 0.12 + k * 0.3 ? 2 + k * 9 : 0;
      dim = Math.max(dim, k * 0.68);
    } else if (storm.act === 'striking') {
      // three strikes in quick succession: bolt and bones on, then off, then on again
      const beat = Math.floor(storm.t / (FLICKER_SECONDS / 6));
      const lit = beat % 2 === 0 && storm.t < FLICKER_SECONDS;
      if (lit && Math.floor(beat / 2) + 1 > storm.forks) forkBolt(storm);
      storm.bolt.visible = lit;
      storm.glow.intensity = lit ? 22 : 0;
      if (g) setXray(g, lit);
      // each flash shows the bones in a darkened room, as a lightning flash does
      dim = Math.max(dim, lit ? 0.8 : 0.35);
      if (storm.t >= FLICKER_SECONDS) {
        storm.act = 'smoking';
        storm.t = 0;
        storm.bolt.visible = false;
        storm.glow.intensity = 0;
        if (g) {
          setXray(g, false);
          setSooty(g, true);
          sooty.set(storm.id, SOOT_SECONDS);
        }
      }
    } else {
      // the cloud thins away, its work done, and smoke rises off the student
      const k = Math.min(1, storm.t / 1.2);
      storm.cloud.scale.setScalar(Math.max(0.01, 1 - k));
      dim = Math.max(dim, (1 - k) * 0.5);
      if (storm.t < FRIED_SECONDS && storm.smoke.length < storm.t * 7) puff(storm);
      for (const s of storm.smoke) {
        const age = storm.t - s.born;
        s.mesh.position.y += s.rise * dt;
        s.mesh.position.x += s.drift * dt;
        s.mesh.scale.setScalar(0.04 + age * 0.09);
        /** @type {THREE.MeshBasicMaterial} */ (s.mesh.material).opacity = Math.max(0, 0.55 - age * 0.3);
      }
      if (storm.t > FRIED_SECONDS + 2) {
        endStorm(storm);
        storms.splice(i, 1);
      }
    }
  }
  // the soot wears off
  for (const [id, left] of sooty) {
    if (left - dt > 0) {
      sooty.set(id, left - dt);
      continue;
    }
    sooty.delete(id);
    const g = world.students[id];
    if (g) setSooty(g, false);
  }
  setExposureScale(1 - dim);
}

/** Clears every storm and all the soot (a new period, or the end of one). */
export function clearLightning() {
  for (const storm of storms.splice(0)) endStorm(storm);
  for (const id of sooty.keys()) {
    const g = world.students[id];
    if (g) setSooty(g, false);
  }
  sooty.clear();
  setExposureScale(1);
}

/** Whether anything is still going on (for the tests). */
export function stormsNow() {
  return storms.map((s) => ({ id: s.id, act: s.act }));
}

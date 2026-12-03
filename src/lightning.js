// The lightning. Zapping a student is a storm indoors, slowed down enough to watch:
//  - storm clouds roll in under the ceiling, from the windows across, until they cover all of it;
//    the daylight goes out of the windows and the room dims, and the cloud flickers from inside;
//  - a faint leader works its way down out of the cloud over the student, in jagged steps, with
//    side branches that grope about and die out (bolt.js has the shape and the timing);
//  - it connects: the return stroke lights the whole channel at once, the room is thrown into
//    hard light and shadow from where the bolt is, the windows flash, things on the desks
//    jump, and the student shows as a skeleton; two dimmer re-strikes follow down the same channel;
//  - they are left scorched black and smoking while the clouds thin away, and the soot wears off.
// The rules decide when it lands (zapStrike, at the end of the build-up): the leader sets out so
// as to arrive at that moment. With "Flashing lights" off (Settings), or a device that asks for
// less motion, nothing flickers: the light swells once, gently, and fades (flashes.js).
//
// What it costs. The bolt's light is one more light in the room, with shadows of its own, and a
// renderer builds a different shader for every material in the room for every different set of
// lights it is drawn under: the first storm of a visit used to stop the game for as long as that
// took, at the moment lightning was chosen. So the storm is put up once behind the start screen,
// with nothing of it showing (warmLightning), and the shaders are built there; after that the
// renderer has them. And the light's shadows, which are the whole room drawn six more times, are
// drawn again only when the light has moved, not on every frame it shines.
import * as THREE from 'three';
import { ROOM } from './data.js';
import { el, restartAnimation } from './dom.js';
import { flashPose, scene, setExposureScale, world } from './world.js';
import { characterData, setSooty, setXray, struckSamples } from './characters.js';
import { play } from './audio.js';
import { darken } from './dark.js';
import { STRIKE, boltSegments, boltShape, flickerLevel, leaderReach, strokeLevel } from './bolt.js';
import { gentleFlashes } from './flashes.js';
import { leanGraphics } from './lean.js';

/**
 * How many seconds into the thunder's recording the crack falls. The recording is started this
 * long before the bolt connects, so the return stroke lands exactly on it: the leader plays out
 * under whatever comes before the crack, and the channel fades under the rumble after it.
 * (assets/sfx/thunder.mp3 has a twentieth of a second of quiet before its crack.)
 */
const THUNDER_CRACK_AT = 0.05;
/** How loud the thunder is played, as a share of its recording (the owner: louder). */
const THUNDER_LEVEL = 1.7;
/** Frames the storm is kept up, unseen, while its shaders are built (see the top of this file). */
const WARM_FRAMES = 3;

const FRIED_SECONDS = 2.6;
const SOOT_SECONDS = 9;
// the clouds: how long they take to cover the ceiling, how long they stay after the bolt, how
// long they take to thin away, and how much of the room's light they take with them
const SKY = { gather: 1.0, linger: 1.3, clear: 1.5, dim: 0.5, top: ROOM.height - 0.2 };
const JUMP = { reach: 1.9, seconds: 0.34 }; // things on desks this near the target hop

/** @typedef {import('./bolt.js').Point} Point */
/** A storm cloud's puff: where it hangs, how big, when the cloud front reaches it (0 to 1), and how it churns. @typedef {{x: number, y: number, z: number, r: number, squash: number, delay: number, phase: number}} Puff */
/** Something on a desk that jumps at the strike. @typedef {{anchor: THREE.Object3D, rest: number, delay: number, height: number}} Hop */

/**
 * One strike, on one student.
 * @typedef {object} Storm
 * @property {string} id
 * @property {'gathering' | 'leader' | 'striking' | 'smoking'} act
 * @property {number} t seconds since the clouds started to gather
 * @property {number} connectAt when (on that clock) the bolt is due to connect
 * @property {number} s seconds since it did (negative until then)
 * @property {boolean} auto nobody is going to say when: it connects when the leader arrives
 * @property {boolean} thunder the thunder has been set going
 * @property {{x: number, z: number}[]} flickers where in the cloud each flicker ahead of the bolt is
 * @property {Point} from the top of the channel, in the cloud
 * @property {Point} to the top of the student's head
 * @property {import('./bolt.js').Segment[]} segments the bolt, once the leader has set out
 * @property {{core: THREE.InstancedMesh, glow: THREE.InstancedMesh, halo: THREE.InstancedMesh, spark: THREE.InstancedMesh} | null} bolt
 * @property {Hop[]} hops
 * @property {{mesh: THREE.Mesh, rise: number, drift: number, born: number}[]} smoke
 */
/** @type {Storm[]} */
const storms = [];
/** @type {Map<string, number>} who is still sooty, and for how many more seconds */
const sooty = new Map();

/* ---------------- the clouds, and the light of the bolt ---------------- */

const puffGeo = new THREE.SphereGeometry(1, 12, 9);
const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 7, 1, true).translate(0, 0.5, 0);

// A material that is lit like any other, and also glows by itself with whatever colour each of
// its instances is given: a cloud lit from inside.
function cloudMaterial() {
  const material = new THREE.MeshStandardMaterial({ color: 0x4b505d, roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', '')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\n\ttotalEmissiveRadiance += vColor;\n#endif');
  };
  material.customProgramCacheKey = () => 'storm-cloud';
  return material;
}

// The glow round the channel: brightest looked at square on, fading to nothing at the edge of
// each rod, so it is a soft sleeve of light from wherever it is seen.
/** @param {number} power how quickly it falls away towards the edge */
function glowMaterial(power) {
  return new THREE.ShaderMaterial({
    uniforms: { power: { value: power } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vGlow;
      void main() {
        mat4 where = modelMatrix * instanceMatrix;
        vec4 seen = viewMatrix * where * vec4(position, 1.0);
        vNormal = mat3(viewMatrix) * mat3(where) * normal;
        vView = -seen.xyz;
        vGlow = instanceColor;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `
      uniform float power;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vGlow;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        gl_FragColor = vec4(vGlow * pow(facing, power), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
// (each puff of smoke wears a copy of this, to fade by itself; this one is never thrown away, so
// the shader they share is kept from one strike to the next)
const smokeMat = new THREE.MeshBasicMaterial({ color: 0x55585e, transparent: true, opacity: 0.55, depthWrite: false });
const glowMat = glowMaterial(1.6);
const haloMat = glowMaterial(2.6);

/**
 * The storm overhead, shared by every strike: the clouds, the dark above them, and the one light
 * the bolt (or a flicker in the cloud) throws.
 * (`lit`: whether the light was shining last frame; `shadows`: how many times its shadows have been drawn)
 * @type {{deck: THREE.InstancedMesh, lid: THREE.Mesh, light: THREE.PointLight, puffs: Puff[], up: boolean, cover: number, level: number, lit: boolean, shadows: number} | null}
 */
let sky = null;
/** @type {{left: number, things: THREE.Object3D[]} | null} the storm is up only to have its shaders built: frames still to go, and what else is in the room for it */
let warming = null;

function buildSky() {
  // puffs on a loose grid over the whole ceiling, wall to wall, each hanging a little differently
  /** @type {Puff[]} */
  const puffs = [];
  const W = ROOM.halfWidth, step = 0.7;
  for (let x = -W; x <= W + 0.01; x += step) {
    for (let z = ROOM.frontZ; z <= ROOM.backZ + 0.01; z += step) {
      const r = 0.52 + Math.random() * 0.3;
      puffs.push({
        x: x + (Math.random() - 0.5) * 0.4,
        y: SKY.top - Math.random() * 0.14,
        z: z + (Math.random() - 0.5) * 0.4,
        r,
        squash: 0.42 + Math.random() * 0.16,
        // the front comes in at the windows (the wall at +x) and rolls across the room
        delay: Math.min(1, Math.max(0, (W - x) / (2 * W) * 0.8 + Math.random() * 0.2)),
        phase: Math.random() * Math.PI * 2,
      });
    }
  }
  const deck = new THREE.InstancedMesh(puffGeo, cloudMaterial(), puffs.length);
  deck.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  deck.frustumCulled = false;
  deck.userData.noAO = true;
  deck.raycast = () => {};
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < puffs.length; i++) deck.setColorAt(i, black);
  // behind the puffs, the dark they are part of: no gap between two of them shows the ceiling
  const lid = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, ROOM.backZ - ROOM.frontZ), new THREE.MeshBasicMaterial({ color: 0x15171d, transparent: true, opacity: 0 }));
  lid.rotation.x = Math.PI / 2;
  lid.position.set(0, ROOM.height - 0.07, (ROOM.frontZ + ROOM.backZ) / 2);
  lid.userData.noAO = true;
  lid.raycast = () => {};
  const light = new THREE.PointLight(0xcfdcff, 0, 16, 1.5);
  light.userData.own = true; // (dark.js leaves it alone when it dims the room's own lights)
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  light.shadow.camera.near = 0.08;
  light.shadow.camera.far = 14;
  light.shadow.bias = -0.004;
  light.shadow.radius = 1;
  // (its shadows are drawn only while it shines: see below)
  light.shadow.autoUpdate = false;
  return { deck, lid, light, puffs, up: false, cover: 0, level: 0, lit: false, shadows: 0 };
}

/** The storm is in the room (`up`), or has gone. @param {boolean} up */
function raiseSky(up) {
  if (!sky) {
    if (!up) return;
    sky = buildSky();
  }
  if (sky.up === up) return;
  sky.up = up;
  if (up) scene.add(sky.deck, sky.lid, sky.light);
  else {
    scene.remove(sky.deck, sky.lid, sky.light);
    sky.cover = sky.level = 0;
    sky.light.intensity = 0;
    sky.lit = false;
  }
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), DIR = new THREE.Vector3(), COL = new THREE.Color();
const smooth = (/** @type {number} */ k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

/**
 * Draws the clouds: how much of the ceiling they have covered (0 to 1), and what is glowing
 * inside them, where.
 * @param {number} cover
 * @param {number} clock seconds, for the churning
 * @param {{x: number, z: number, level: number, reach: number}[]} glows
 */
function drawSky(cover, clock, glows) {
  const s = /** @type {NonNullable<typeof sky>} */ (sky);
  s.cover = cover;
  /** @type {THREE.MeshBasicMaterial} */ (s.lid.material).opacity = smooth(cover * 1.4);
  s.puffs.forEach((p, i) => {
    // each puff swells as the front passes it, and goes on turning over slowly
    const grown = smooth((cover * 1.35 - p.delay) / 0.35);
    const churn = 1 + Math.sin(clock * 1.7 + p.phase) * 0.06;
    P.set(p.x + Math.sin(clock * 0.5 + p.phase) * 0.05, p.y, p.z + Math.cos(clock * 0.4 + p.phase) * 0.05);
    SC.set(p.r * churn, p.r * p.squash * (2 - churn), p.r * churn).multiplyScalar(Math.max(0.0001, grown));
    Q.setFromAxisAngle(UP, p.phase + clock * 0.12);
    s.deck.setMatrixAt(i, M.compose(P, Q, SC));
    let lit = 0;
    for (const g of glows) {
      const near = 1 - Math.hypot(p.x - g.x, p.z - g.z) / g.reach;
      if (near > 0) lit += g.level * near * near;
    }
    s.deck.setColorAt(i, COL.setRGB(0.5 * lit, 0.58 * lit, 1.0 * lit));
  });
  s.deck.instanceMatrix.needsUpdate = true;
  if (s.deck.instanceColor) s.deck.instanceColor.needsUpdate = true;
}

/* ---------------- the bolt ---------------- */

/** @param {string} id */
function headOf(id) {
  const g = world.students[id];
  return characterData(g).headWorld || g.position;
}

/** @param {THREE.Material} material @param {number} count */
function rods(material, count) {
  const mesh = new THREE.InstancedMesh(rodGeo, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  mesh.raycast = () => {};
  for (let i = 0; i < count; i++) mesh.setColorAt(i, COL.setRGB(0, 0, 0));
  scene.add(mesh);
  return mesh;
}

// The leader sets out: a new shape, from somewhere in the cloud over the student to the top of
// their head, and the rods and sleeves of light to draw it with.
/** @param {Storm} storm */
function sendLeader(storm) {
  const head = headOf(storm.id);
  storm.to = { x: head.x, y: head.y + 0.14, z: head.z };
  storm.from = { x: head.x + (Math.random() - 0.5) * 0.7, y: SKY.top, z: head.z + (Math.random() - 0.5) * 0.7 };
  storm.segments = boltSegments(boltShape(storm.from, storm.to));
  const count = storm.segments.length;
  const spark = new THREE.InstancedMesh(puffGeo, haloMat, 1);
  spark.frustumCulled = false;
  spark.userData.noAO = true;
  spark.raycast = () => {};
  spark.setColorAt(0, COL.setRGB(0, 0, 0));
  scene.add(spark);
  storm.bolt = { core: rods(coreMat, count), glow: rods(glowMat, count), halo: rods(haloMat, count), spark };
  storm.act = 'leader';
}

/**
 * Draws the bolt as it is now: the leader as far as it has got, or the channel as brightly as
 * the stroke is burning.
 * @param {Storm} storm
 * @param {number} level the stroke's brightness, 0 to 1
 * @param {boolean} gentle
 */
function drawBolt(storm, level, gentle) {
  const b = storm.bolt;
  if (!b) return;
  const coming = storm.s < 0;
  const since = storm.t - (storm.connectAt - STRIKE.leader);
  // (gently: it slides down instead of stepping, and nothing flares at its tip)
  const reach = !coming ? 1 : gentle ? Math.max(0, Math.min(1, since / STRIKE.leader)) : leaderReach(since);
  const stepBack = 1 / STRIKE.steps + 1e-6;
  const firstStroke = storm.s < STRIKE.strokes[1].at;
  storm.segments.forEach((seg, i) => {
    let bright = 0, thick = 0;
    if (seg.at <= reach + 1e-6) {
      if (coming) {
        // the newest step is the bright one; a branch that has stopped growing dies away
        const tip = !gentle && seg.at > reach - stepBack;
        if (seg.main) bright = tip ? 0.38 : STRIKE.leaderLevel;
        else bright = seg.end < reach - 2 * stepBack ? 0.025 : tip ? 0.24 : 0.07;
        thick = seg.main ? 0.005 : 0.0035;
      } else if (seg.main) {
        bright = level;
        thick = 0.005 + 0.017 * level;
      } else if (firstStroke && !gentle) {
        // the branches light with the return stroke, once, and are gone
        bright = level * 0.32;
        thick = 0.004 + 0.006 * level;
      }
    }
    if (bright <= 0.004) {
      SC.set(0, 0, 0);
      M.compose(P.set(seg.a.x, seg.a.y, seg.a.z), Q.identity(), SC);
      b.core.setMatrixAt(i, M);
      b.glow.setMatrixAt(i, M);
      b.halo.setMatrixAt(i, M);
      return;
    }
    P.set(seg.a.x, seg.a.y, seg.a.z);
    DIR.set(seg.b.x - seg.a.x, seg.b.y - seg.a.y, seg.b.z - seg.a.z);
    const length = DIR.length();
    Q.setFromUnitVectors(UP, DIR.divideScalar(length || 1));
    // (each piece runs a touch past its end, into the next: no gaps at the kinks)
    b.core.setMatrixAt(i, M.compose(P, Q, SC.set(thick, length * 1.03, thick)));
    b.core.setColorAt(i, COL.setRGB(0.86, 0.92, 1.15).multiplyScalar(0.6 + 3.4 * bright));
    const sleeve = thick * 3.5 + 0.012 * bright;
    b.glow.setMatrixAt(i, M.compose(P, Q, SC.set(sleeve, length * 1.03, sleeve)));
    b.glow.setColorAt(i, COL.setRGB(0.5, 0.56, 1.0).multiplyScalar(0.2 + 1.0 * bright));
    const wide = thick * 9 + 0.07 * bright;
    b.halo.setMatrixAt(i, M.compose(P, Q, SC.set(wide, length * 1.03, wide)));
    b.halo.setColorAt(i, COL.setRGB(0.44, 0.34, 1.0).multiplyScalar(0.04 + 0.34 * bright));
  });
  // (with the graphics turned right down the bolt is its bright core alone: the two sleeves of
  // light round it are see-through layers drawn over the whole length of it)
  b.glow.visible = b.halo.visible = !leanGraphics();
  for (const mesh of [b.core, b.glow, b.halo]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  // where it lands: a ball of light on the top of their head
  const burst = coming ? 0 : level;
  b.spark.setMatrixAt(0, M.compose(P.set(storm.to.x, storm.to.y, storm.to.z), Q.identity(), SC.setScalar(burst > 0.004 ? 0.05 + 0.2 * burst : 0)));
  b.spark.setColorAt(0, COL.setRGB(0.75, 0.8, 1.0).multiplyScalar(1.3 * burst));
  b.spark.instanceMatrix.needsUpdate = true;
  if (b.spark.instanceColor) b.spark.instanceColor.needsUpdate = true;
}

/* ---------------- a strike, act by act ---------------- */

/**
 * @param {string} id
 * @param {number} seconds until the bolt lands
 * @param {boolean} auto whether it lands by itself when that time is up
 */
function addStorm(id, seconds, auto) {
  const head = headOf(id);
  /** @type {Storm} */
  const storm = {
    id, act: 'gathering', t: 0, connectAt: seconds, s: -1, auto, thunder: false,
    // (the flickers ahead of the bolt are elsewhere in the cloud, not over the student)
    flickers: STRIKE.flickers.map(() => ({ x: (Math.random() - 0.5) * 2 * (ROOM.halfWidth - 1), z: ROOM.frontZ + 1 + Math.random() * (ROOM.backZ - ROOM.frontZ - 2) })),
    from: { x: head.x, y: SKY.top, z: head.z }, to: { x: head.x, y: head.y, z: head.z },
    segments: [], bolt: null, hops: [], smoke: [],
  };
  storms.push(storm);
  raiseSky(true);
  return storm;
}

/**
 * The clouds start to gather: the student has `seconds` to regret everything before the bolt
 * lands (the rules say when, with strike()).
 * @param {string} id
 * @param {number} seconds
 */
export function gatherStorm(id, seconds) {
  addStorm(id, seconds, false);
  flashPose(id, 'dread', seconds + 0.2);
  play('zapCharge');
}

/** The thunder, started so that its crack falls on the connection. @param {Storm} storm @param {number} early seconds still to go before the bolt connects */
function soundThunder(storm, early) {
  if (storm.thunder) return;
  storm.thunder = true;
  // (late in starting it: the recording is picked up further in, and the crack still lands)
  const skip = Math.max(0, THUNDER_CRACK_AT - early);
  play('thunder', skip > 0.02 ? { skip, level: THUNDER_LEVEL } : { level: THUNDER_LEVEL });
}

// The bolt connects: the return stroke.
/** @param {Storm} storm */
function connect(storm) {
  if (storm.s >= 0) return;
  if (!storm.bolt) sendLeader(storm);
  storm.connectAt = storm.t;
  storm.s = 0;
  storm.act = 'striking';
  soundThunder(storm, 0);
  const gentle = gentleFlashes();
  if (!gentle) {
    restartAnimation(el.flash, 'zap');
    restartAnimation(el.stage, 'hit');
  }
  flashPose(storm.id, 'fried', FRIED_SECONDS);
  const g = world.students[storm.id];
  if (g) {
    // (scorched from this moment: between the strokes it is the soot that shows, not their clothes)
    setSooty(g, true);
    sooty.set(storm.id, SOOT_SECONDS + STRIKE.over);
  }
  // what is on the desks round about jumps, the nearest first and highest
  for (const other of Object.values(world.students)) {
    const anchor = characterData(other).parts.deskItems;
    if (!anchor || !anchor.parent) continue;
    const far = Math.hypot(anchor.getWorldPosition(P).x - storm.to.x, P.z - storm.to.z);
    if (far > JUMP.reach) continue;
    storm.hops.push({ anchor, rest: anchor.position.y, delay: far * 0.07, height: (0.13 - 0.05 * (far / JUMP.reach)) * (0.7 + Math.random() * 0.5) });
  }
}

/**
 * The bolt lands (the rules' zapStrike).
 * @param {string} id
 */
export function strike(id) {
  const storm = storms.find((s) => s.id === id && s.s < 0);
  // (struck out of a clear sky, with no build-up: the clouds, the leader and the bolt, in short order)
  if (!storm) addStorm(id, STRIKE.leader, true);
  else connect(storm);
}

/** @param {Storm} storm */
function puff(storm) {
  const head = headOf(storm.id);
  const mesh = new THREE.Mesh(puffGeo, smokeMat.clone());
  mesh.position.set(head.x + (Math.random() - 0.5) * 0.16, head.y + 0.16, head.z + (Math.random() - 0.5) * 0.16);
  mesh.scale.setScalar(0.04);
  mesh.userData.noAO = true;
  mesh.raycast = () => {};
  scene.add(mesh);
  storm.smoke.push({ mesh, rise: 0.28 + Math.random() * 0.2, drift: (Math.random() - 0.5) * 0.12, born: storm.s });
}

/** @param {Storm} storm */
function dropBolt(storm) {
  if (!storm.bolt) return;
  for (const mesh of Object.values(storm.bolt)) {
    scene.remove(mesh);
    mesh.dispose();
  }
  storm.bolt = null;
}

/** @param {Storm} storm */
function endStorm(storm) {
  dropBolt(storm);
  for (const hop of storm.hops) hop.anchor.position.y = hop.rest;
  for (const s of storm.smoke) {
    scene.remove(s.mesh);
    /** @type {THREE.Material} */ (s.mesh.material).dispose();
  }
  const g = world.students[storm.id];
  if (g) setXray(g, false);
}

let clock = 0; // seconds of storm so far, for the clouds' churning
/** @type {THREE.MeshBasicMaterial | null | undefined} the view through the windows (undefined: not looked for yet) */
let view;

/** @param {number} dt seconds of play since the last frame */
export function updateLightning(dt) {
  const gentle = gentleFlashes();
  let cover = 0, level = 0, flash = 0;
  /** @type {{x: number, z: number, level: number, reach: number}[]} */
  const glows = [];
  /** @type {{x: number, y: number, z: number, power: number} | null} where the light is thrown from this frame, and how hard */
  let lamp = null;
  for (let i = storms.length - 1; i >= 0; i--) {
    const storm = storms[i];
    const g = world.students[storm.id];
    storm.t += dt;
    if (storm.s >= 0) storm.s += dt;

    if (storm.s < 0) {
      // the clouds come over; the leader sets out in time to arrive when the bolt is due
      const early = storm.connectAt - storm.t;
      cover = Math.max(cover, smooth(storm.t / Math.min(SKY.gather, Math.max(0.2, storm.connectAt))));
      if (early <= STRIKE.leader && !storm.bolt) sendLeader(storm);
      if (early <= THUNDER_CRACK_AT) soundThunder(storm, Math.max(0, early));
      // (a strike out of a clear sky has no time for them)
      const flicker = storm.auto ? { level: 0, which: -1 } : flickerLevel(-early, gentle);
      if (flicker.which >= 0) {
        const at = storm.flickers[flicker.which];
        glows.push({ ...at, level: flicker.level * 2.2, reach: 2.6 });
        flash = Math.max(flash, flicker.level * 0.35);
        if (!lamp || lamp.power < flicker.level * 9) lamp = { x: at.x, y: SKY.top - 0.5, z: at.z, power: flicker.level * 9 };
      }
      if (storm.bolt) {
        // the leader lights the cloud it comes out of, a little
        glows.push({ x: storm.from.x, z: storm.from.z, level: gentle ? 0.25 : 0.4, reach: 1.6 });
        drawBolt(storm, 0, gentle);
        // (the rules have the last word on when it lands; left to itself it lands on arrival,
        // and it never hangs in the air waiting for a word that isn't coming)
        if (early <= (storm.auto ? 0 : -0.5)) connect(storm);
      }
      continue;
    }

    const now = strokeLevel(storm.s, gentle);
    level = Math.max(level, now);
    flash = Math.max(flash, now);
    // the clouds stay for the strokes, and a moment more, then thin away
    cover = Math.max(cover, 1 - smooth((storm.s - SKY.linger) / SKY.clear));
    if (storm.s < STRIKE.over) {
      drawBolt(storm, now, gentle);
      glows.push({ x: storm.from.x, z: storm.from.z, level: now * 1.5, reach: 3.4 });
      const power = now * (gentle ? 12 : 26);
      if (!lamp || lamp.power < power) lamp = { x: (storm.from.x + storm.to.x) / 2, y: storm.to.y + (storm.from.y - storm.to.y) * 0.45, z: (storm.from.z + storm.to.z) / 2 + 0.06, power };
      // bones in the light of each stroke, soot between them
      if (g) setXray(g, gentle ? storm.s > 0.12 && storm.s < 0.6 : now > 0.2);
    } else if (storm.act === 'striking') {
      storm.act = 'smoking';
      dropBolt(storm);
      if (g) setXray(g, false);
    }
    for (const hop of storm.hops) {
      const k = (storm.s - hop.delay) / JUMP.seconds;
      hop.anchor.position.y = hop.rest + (k > 0 && k < 1 ? Math.sin(k * Math.PI) * hop.height : 0);
    }
    // smoke rises off them
    if (storm.s > 0.15 && storm.s < FRIED_SECONDS && storm.smoke.length < (storm.s - 0.15) * 7) puff(storm);
    for (const s of storm.smoke) {
      const age = storm.s - s.born;
      s.mesh.position.y += s.rise * dt;
      s.mesh.position.x += s.drift * dt;
      s.mesh.scale.setScalar(0.04 + age * 0.09);
      /** @type {THREE.MeshBasicMaterial} */ (s.mesh.material).opacity = Math.max(0, 0.55 - age * 0.3);
    }
    if (storm.s > Math.max(FRIED_SECONDS + 2, SKY.linger + SKY.clear)) {
      endStorm(storm);
      storms.splice(i, 1);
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
  // (up only to have its shaders built: nothing of it is drawn, and it comes down by itself)
  if (!sky || !sky.up || (warming && !storms.length)) return;
  // the last of the clouds has gone (whoever was under them may be smoking yet)
  if (cover <= 0 && !storms.some((s) => s.s < 0)) {
    calmSky();
    return;
  }
  clock += dt;
  sky.level = level;
  drawSky(cover, clock, glows);
  // the daylight goes with the clouds, and comes back with them gone; each stroke lights the
  // windows from outside and lifts the whole picture a little
  const dim = SKY.dim * cover;
  darken(dim);
  if (view === undefined) view = /** @type {THREE.MeshBasicMaterial | null} */ (/** @type {THREE.Mesh | undefined} */ (scene.getObjectByName('outside'))?.material ?? null);
  // (darken() has just set the view's colour afresh, so this is added once, not frame upon frame)
  if (view && flash > 0 && dim > 0) view.color.addScalar(flash * (gentle ? 0.4 : 0.9));
  setExposureScale(1 + flash * (gentle ? 0.12 : 0.1));
  // the bolt's light: hard, from where the channel is, and with it the shadows of everything
  // in the room (drawn only while it shines)
  if (lamp && lamp.power > 0.02) {
    // (the shadows are the room drawn six times over: again only when the light has come on, or
    // moved, and nothing in the room moves far in the tenth of a second a stroke lasts)
    const moved = !sky.lit || P.set(lamp.x, lamp.y, lamp.z).distanceToSquared(sky.light.position) > 0.0004;
    sky.light.position.set(lamp.x, lamp.y, lamp.z);
    sky.light.intensity = lamp.power;
    sky.lit = true;
    if (moved) {
      sky.light.shadow.needsUpdate = true;
      sky.shadows++;
    }
  } else {
    sky.light.intensity = 0;
    sky.lit = false;
  }
}

/* ---------------- ahead of time ---------------- */

/**
 * Puts the storm up with nothing of it showing, for a few frames: the clouds at no size, the
 * light at no brightness, and one of everything a strike draws (the bolt's three layers, a bone,
 * soot). Every shader a strike needs is built in those frames, the room's own for the extra
 * light included, and its shadows are drawn once: all of it where a stall is not seen (behind
 * the start screen, or just after the graphics level has changed), not when lightning is chosen.
 */
export function warmLightning() {
  if (warming || (sky && sky.up)) return;
  raiseSky(true);
  const s = /** @type {NonNullable<typeof sky>} */ (sky);
  drawSky(0, 0, []);
  s.light.intensity = 0;
  s.light.shadow.needsUpdate = true;
  s.shadows++;
  const smoke = new THREE.Mesh(puffGeo, smokeMat);
  smoke.scale.setScalar(1e-5);
  smoke.frustumCulled = false;
  smoke.raycast = () => {};
  const things = [rods(coreMat, 1), rods(glowMat, 1), rods(haloMat, 1), struckSamples(), smoke];
  M.compose(P.set(0, SKY.top, 0), Q.identity(), SC.set(0, 0, 0));
  for (const thing of things) {
    if (thing instanceof THREE.InstancedMesh) thing.setMatrixAt(0, M);
    else {
      thing.position.set(0, SKY.top, 0);
      scene.add(thing);
    }
  }
  warming = { left: WARM_FRAMES, things };
}

/** Every frame, whatever is on screen: counts the frames of a warm-up, and takes the storm down again after it. */
export function stepWarmup() {
  if (!warming || --warming.left > 0) return;
  for (const thing of warming.things) {
    scene.remove(thing);
    if (thing instanceof THREE.InstancedMesh) thing.dispose();
  }
  warming = null;
  // (unless a real one has started meanwhile)
  if (!storms.length) raiseSky(false);
}

/** The storm is over: the room's own light back as it was, and the clouds out of it. */
function calmSky() {
  darken(0);
  setExposureScale(1);
  raiseSky(false);
}

/** Clears every storm and all the soot (a new period, or the end of one). */
export function clearLightning() {
  for (const storm of storms.splice(0)) endStorm(storm);
  for (const id of sooty.keys()) {
    const g = world.students[id];
    if (g) setSooty(g, false);
  }
  sooty.clear();
  // (a storm that is up only to be made ready is left to come down by itself)
  if (sky && sky.up && !warming) calmSky();
  else setExposureScale(1);
}

/** Whether anything is still going on (for the tests). */
export function stormsNow() {
  return storms.map((s) => ({ id: s.id, act: s.act }));
}

/** The storm in detail (for the tests): the clouds, the light, and each bolt. */
export function lightningNow() {
  const puffs = sky ? sky.puffs : [];
  return {
    gentle: gentleFlashes(),
    crackAt: THUNDER_CRACK_AT,
    clouds: !!sky && sky.up,
    cover: sky ? sky.cover : 0,
    level: sky ? sky.level : 0,
    light: sky && sky.up ? sky.light.intensity : 0,
    // (how many times the bolt's light has had its shadows drawn, and whether the storm is up only to be made ready)
    shadows: sky ? sky.shadows : 0,
    warming: !!warming,
    // how far the clouds reach, wall to wall (the edge of the outermost puffs)
    deck: puffs.length ? {
      puffs: puffs.length,
      x: [Math.min(...puffs.map((p) => p.x - p.r)), Math.max(...puffs.map((p) => p.x + p.r))],
      z: [Math.min(...puffs.map((p) => p.z - p.r)), Math.max(...puffs.map((p) => p.z + p.r))],
      lowest: Math.min(...puffs.map((p) => p.y - p.r * p.squash)),
    } : null,
    bolts: storms.filter((s) => s.segments.length).map((s) => ({
      id: s.id,
      drawn: !!s.bolt,
      pieces: s.segments.length,
      main: s.segments.filter((seg) => seg.main).length,
      shown: s.s >= 0 ? s.segments.length : s.segments.filter((seg) => seg.at <= leaderReach(s.t - (s.connectAt - STRIKE.leader)) + 1e-6).length,
      from: s.from,
      to: s.to,
      since: s.s,
      thunder: s.thunder,
    })),
    hopping: storms.reduce((n, s) => n + s.hops.length, 0),
  };
}

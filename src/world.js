// The three.js side: renderer, camera, the classroom and its characters, and the students'
// body language each frame.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { STUDENTS, TEACHER_DESK } from './data.js';
import * as R from './rules.js';
import { el } from './dom.js';
import { S } from './session.js';
import { CHAIR, DESK, buildDesks, buildRoom, deskPosition, seatPosition, setSunShadows } from './scene.js';
import { setAtmosphere, updateAtmosphere } from './atmosphere.js';
import { updateProtest } from './protest.js';
import { DECOR_COLLIDERS, setDoorOpen } from './decor.js';
import { beginExit, doorPushed, isLeaving, keepApart, resetRoam, stepRoam } from './roam.js';
import { showDeskItems } from './items.js';
import { buildCharacter, characterData, poseCharacter } from './characters.js';

/** @typedef {import('./characters.js').PoseState} PoseState */
/** @typedef {import('./data.js').StudentConfig} StudentConfig */
/** @typedef {import('./rules.js').StudentState} StudentState */

/** @type {THREE.WebGLRenderer | null} created by createRenderer(), once the page knows WebGL works */
let renderer = null;
/** @type {EffectComposer | null} */
let composer = null;
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 60);
camera.rotation.order = 'YXZ';
// the camera is in the scene so that what hangs off it (the teacher's hands) is drawn
scene.add(camera);

/**
 * The classroom's contents: the students (by id), the principal once his
 * model has arrived, and what the teacher bumps into.
 */
export const world = {
  /** @type {Record<string, THREE.Object3D>} */
  students: {},
  /** @type {THREE.Object3D | null} */
  principal: null,
  /** @type {Promise<THREE.Object3D> | null} */
  principalPromise: null,
  /** @type {{minX: number, maxX: number, minZ: number, maxZ: number}[]} */
  boxColliders: [],
  /** @type {import('./flight.js').Box[]} what a thrown thing lands on or bounces off: the furniture, each piece as high as it stands */
  solids: [],
};

// The frame is drawn in linear light into a floating-point buffer, then finished in passes:
// ambient occlusion (the soft dark where things meet), bloom (the glow of the windows and the
// lights), a grade (a vignette and a touch of warmth), and last the tone mapping that fits it
// all onto a screen.
const EXPOSURE = 1.0;
const Grade = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = texel.rgb;
      // richer colour, and shadows that lean cool while the light leans warm
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, 1.12);
      c *= mix(vec3(0.96, 0.99, 1.06), vec3(1.04, 1.0, 0.95), smoothstep(0.0, 0.7, luma));
      // the corners fall away
      vec2 d = vUv - 0.5;
      c *= 1.0 - smoothstep(0.25, 0.95, dot(d, d) * 2.0) * 0.42;
      // a breath of grain, so flat walls aren't dead flat
      c += (hash(vUv * 900.0) - 0.5) * 0.012;
      gl_FragColor = vec4(max(c, 0.0), texel.a);
    }`,
};

// The ambient occlusion pass draws the room's depth for itself. Light and glass have none: the
// shafts of sun, the window panes and the view outside (marked userData.noAO) are left out of it.
class RoomAOPass extends GTAOPass {
  // soft shading doesn't need every pixel: it is worked out at half size and spread back
  /**
   * @param {number} width
   * @param {number} height
   */
  setSize(width, height) {
    super.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  _overrideVisibility() {
    const cache = /** @type {THREE.Object3D[]} */ (/** @type {any} */ (this)._visibilityCache);
    this.scene.traverse((o) => {
      const skip = /** @type {THREE.Points} */ (o).isPoints || /** @type {THREE.Line} */ (o).isLine || o.userData.noAO;
      if (skip && o.visible) {
        o.visible = false;
        cache.push(o);
      }
    });
  }
}

/** @type {UnrealBloomPass | null} */
let bloomPass = null;
/** @type {GTAOPass | null} */
let aoPass = null;
/** @type {ShaderPass | null} */
let gradePass = null;

// The graphics levels, from the full look down to the cheapest. A slow device steps down them
// one at a time (see quality.js): first the pixel ratio, then the glow (with it go the ambient
// occlusion and the shafts of sunlight), then the shadows (and the finishing passes), and last
// the resolution itself (drawn at 60% and scaled up), since a device that still can't keep up is
// usually limited by how many pixels it can fill.
export const QUALITY_LEVELS = [
  { name: 'high', pixelRatio: 2, bloom: true, shadows: true },
  { name: 'medium', pixelRatio: 1, bloom: true, shadows: true },
  { name: 'low', pixelRatio: 1, bloom: false, shadows: true },
  { name: 'veryLow', pixelRatio: 1, bloom: false, shadows: false },
  { name: 'minimum', pixelRatio: 0.6, bloom: false, shadows: false },
];
let qualityLevel = 0;

/** @param {number} level an index into QUALITY_LEVELS */
export function setQualityLevel(level) {
  qualityLevel = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, level));
  if (!renderer) return;
  const q = QUALITY_LEVELS[qualityLevel];
  const ratio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
  renderer.setPixelRatio(ratio);
  if (composer) {
    // at two device pixels to the dot the edges are fine enough without multisampling
    const samples = ratio > 1.5 ? 0 : 4;
    for (const target of [composer.renderTarget1, composer.renderTarget2]) {
      if (target.samples === samples) continue;
      target.samples = samples;
      target.dispose();
    }
    composer.setPixelRatio(ratio);
  }
  if (bloomPass) bloomPass.enabled = q.bloom;
  if (aoPass) aoPass.enabled = q.bloom;
  setAtmosphere(q.bloom);
  setSunShadows(q.shadows);
  if (renderer.shadowMap.enabled !== q.shadows) {
    renderer.shadowMap.enabled = q.shadows;
    // materials are compiled for shadows on or off: have them rebuilt
    scene.traverse((o) => {
      const material = /** @type {THREE.Mesh} */ (o).material;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) m.needsUpdate = true;
    });
  }
  resizeRenderer(stageW, stageH);
}

// What is drawn now (for the settings and the tests).
/** How many shader programs the renderer has built and still holds (for the tests: a stall is very often one being built). */
export function shaderCount() {
  return renderer && renderer.info.programs ? renderer.info.programs.length : 0;
}

export function renderState() {
  return {
    level: qualityLevel,
    pixelRatio: renderer ? renderer.getPixelRatio() : 1,
    bloom: !!(composer && bloomPass && bloomPass.enabled),
    shadows: !!(renderer && renderer.shadowMap.enabled),
  };
}

export function createRenderer() {
  const r = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = EXPOSURE;
  renderer = r;
  // the room lights itself a little: its own reflections, blurred, on every surface
  const pmrem = new THREE.PMREMGenerator(r);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  pmrem.dispose();
  // the finishing passes are an enhancement; without them the loop falls back to a plain render
  try {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const c = new EffectComposer(r, target);
    c.addPass(new RenderPass(scene, camera));
    const ao = new RoomAOPass(scene, camera, 1, 1);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 8 });
    ao.blendIntensity = 0.9;
    c.addPass(ao);
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.6, 1.0);
    c.addPass(bloom);
    const grade = new ShaderPass(Grade);
    c.addPass(grade);
    c.addPass(new OutputPass());
    composer = c;
    bloomPass = bloom;
    aoPass = ao;
    gradePass = grade;
  } catch (err) {
    console.warn('Finishing passes disabled:', err);
    composer = null;
    bloomPass = null;
    aoPass = null;
    gradePass = null;
  }
  setQualityLevel(qualityLevel);
}

let stageW = 1, stageH = 1; // the stage's size in CSS pixels, kept by resizeRenderer

/**
 * @param {number} w the stage's size in CSS pixels
 * @param {number} h
 */
export function resizeRenderer(w, h) {
  stageW = w;
  stageH = h;
  if (!renderer) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (composer) composer.setSize(w, h);
}

/**
 * Dims the whole picture, as when a storm cloud gathers indoors: 1 is normal, less is darker.
 * @param {number} scale
 */
export function setExposureScale(scale) {
  if (renderer) renderer.toneMappingExposure = EXPOSURE * scale;
}

/** @param {number} dt seconds since the last frame, for what drifts in the air */
export function updateAir(dt) {
  updateAtmosphere(dt, renderer ? renderer.domElement.height : 720);
  updateProtest(dt);
}

export function render() {
  // the finishing passes go with the shadows: below that, the frame is drawn straight to the screen
  if (composer && QUALITY_LEVELS[qualityLevel].shadows) {
    if (gradePass) gradePass.uniforms.time.value = (performance.now() / 1000) % 10;
    composer.render();
  } else if (renderer) renderer.render(scene, camera);
}

function waitForFonts() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  const fonts = Promise.all([
    document.fonts.load('600 64px Fredoka'),
    document.fonts.load('700 52px Fredoka'),
  ]).catch(() => {});
  return Promise.race([fonts, new Promise((r) => setTimeout(r, 3000))]);
}

/**
 * Builds the room and everyone in it. onProgress(fraction) reports how far it has got.
 * @param {(fraction: number) => void} onProgress
 */
export async function buildWorld(onProgress) {
  onProgress(0);
  await waitForFonts();
  buildRoom(scene);
  setSunShadows(QUALITY_LEVELS[qualityLevel].shadows);

  // desks stay put; students move between them when seats are swapped
  const places = STUDENTS.map((s) => deskPosition(s));
  scene.add(buildDesks(places));
  // each desk and the chair behind it is a box the teacher walks round (a little over the size of
  // the desk top, and back as far as the chair goes)
  for (const d of places) world.boxColliders.push({ minX: d.x - 0.56, maxX: d.x + 0.56, minZ: d.z - 0.37, maxZ: d.z + 0.72 });
  const td = TEACHER_DESK;
  world.boxColliders.push({ minX: td.x - td.halfWidth, maxX: td.x + td.halfWidth, minZ: td.z - td.halfDepth, maxZ: td.z + td.halfDepth });
  world.boxColliders.push(...DECOR_COLLIDERS);
  // (for what is thrown: the desk tops, without the chairs behind them, whose sitters are what gets hit)
  for (const d of places) world.solids.push({ minX: d.x - 0.56, maxX: d.x + 0.56, minZ: d.z - 0.37, maxZ: d.z + 0.36, top: DESK.topY });
  world.solids.push({ minX: td.x - td.halfWidth, maxX: td.x + td.halfWidth, minZ: td.z - td.halfDepth, maxZ: td.z + td.halfDepth, top: 0.76 }, ...DECOR_COLLIDERS);
  for (const s of STUDENTS) {
    const group = buildCharacter({ id: s.id, type: s.type });
    group.name = 'student-' + s.id;
    placeInSeat(group, s);
    scene.add(group);
    world.students[s.id] = group;
  }
  onProgress(1);
}

// The principal is built the first time he is needed (or asked for): he stands out of sight
// until someone is sent to the office.
/** @returns {Promise<THREE.Object3D>} */
export function ensurePrincipal() {
  if (!world.principalPromise) {
    const p = buildCharacter({ id: 'principal', type: null, seated: false });
    p.scale.setScalar(1.2);
    p.visible = false;
    p.name = 'principal';
    scene.add(p);
    world.principal = p;
    world.principalPromise = Promise.resolve(p);
  }
  return world.principalPromise;
}

/* ---------------- students: seats and poses ---------------- */

/**
 * Where a seated student's group goes so that their hips rest on the chair of `seat`.
 * @param {THREE.Object3D} group
 * @param {import('./rules.js').Seat} seat
 */
function seatTarget(group, seat) {
  const p = seatPosition(seat);
  const o = characterData(group).seatOffset;
  return { x: p.x + o.x, y: p.y + o.y, z: p.z + o.z };
}

/**
 * @param {THREE.Object3D} group
 * @param {import('./rules.js').Seat} seat
 */
function placeInSeat(group, seat) {
  const p = seatTarget(group, seat);
  group.position.set(p.x, p.y, p.z);
}

// The students' own clock, in seconds: it runs with the frames' real time, so every animation
// plays at the same speed at any frame rate, and it stands still while the game is paused.
let animT = 0;

/** @type {Record<string, {kind: PoseState['kind'], from: number, until: number, side: number, beat: number, toward: string | null, laugh: boolean}>} a short pose, by student id */
const flashPoses = {};
/**
 * @param {string} id
 * @param {PoseState['kind']} kind
 * @param {number} seconds
 * @param {{side?: number, beat?: number, toward?: string, laugh?: boolean}} [how] for the class's
 *   reactions at hangman (reactions.js): which way, and on what beat. For 'gawk' (asides.js):
 *   the student who is turned to and looked at, and whether it is to laugh at them
 */
export function flashPose(id, kind, seconds, how = {}) {
  flashPoses[id] = { kind, from: animT, until: animT + seconds, side: how.side || 0, beat: how.beat || 0, toward: how.toward || null, laugh: !!how.laugh };
}

/**
 * How far round somebody has to turn to face one of the class, wherever in the room that one
 * is: radians, anticlockwise seen from above, between a half turn one way and a half turn the other.
 * @param {THREE.Object3D} g who is turning
 * @param {number} facing the way they face now (their yaw)
 * @param {string | null | undefined} at the student to face
 */
function turnToward(g, facing, at) {
  const other = at ? world.students[at] : null;
  if (!other) return 0;
  const turn = Math.atan2(other.position.x - g.position.x, other.position.z - g.position.z) - facing;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

/**
 * Keeps a pose a student is already holding for at least `seconds` more, without starting it
 * again (starting it again would play its beginning again). One who is not holding it takes it up.
 * @param {string} id
 * @param {PoseState['kind']} kind
 * @param {number} seconds
 */
export function holdPose(id, kind, seconds) {
  const pose = flashPoses[id];
  if (pose && pose.kind === kind && pose.until > animT) pose.until = Math.max(pose.until, animT + seconds);
  else flashPose(id, kind, seconds);
}

export function resetStudentVisuals() {
  resetRoam();
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    g.visible = true;
    g.rotation.set(0, Math.PI, 0);
    placeInSeat(g, s);
    const items = characterData(g).parts.deskItems;
    if (items && items.parent !== g) backWithOwner(items, g);
    const data = characterData(g);
    delete data.seatAnim;
    delete data.spinYaw;
    delete flashPoses[s.id];
  }
  if (world.principal) world.principal.visible = false;
}

/**
 * Slides two students to their new desks after a swap.
 * @param {string[]} ids
 */
export function animateSeatSwap(ids) {
  const now = animT;
  for (const id of ids) {
    const g = world.students[id];
    const to = seatTarget(g, S.game.seats[id]);
    characterData(g).seatAnim = { fromX: g.position.x, fromZ: g.position.z, toX: to.x, toZ: to.z, t0: now, dur: 0.6 };
  }
}

/** @type {PoseState} */
const poseState = { kind: 'calm', type: null, argueReady: false, age: 0 };
/**
 * @param {PoseState['kind']} kind
 * @param {PoseState['type']} [type]
 * @param {boolean} [argueReady]
 * @param {number} [age] seconds since a short pose began
 * @param {number} [span] ...and how many it lasts
 */
function pose(kind, type = null, argueReady = false, age = 0, span = 0) {
  poseState.kind = kind;
  poseState.type = type;
  poseState.argueReady = argueReady;
  poseState.age = age;
  poseState.span = span;
  poseState.side = poseState.beat = poseState.yaw = 0;
  poseState.toward = null;
  poseState.laugh = false;
  return poseState;
}

const THROW_THROUGH = 0.5; // seconds the throwing arm takes to come through and drop

/**
 * The pose for one student this frame (one shared object, used at once by poseCharacter).
 * @param {StudentConfig} s
 * @param {StudentState} st
 * @param {number} now
 */
function poseStateFor(s, st, now) {
  const game = S.game;
  const f = flashPoses[s.id];
  if (f && now < f.until) {
    const flash = pose(f.kind, null, false, now - f.from, f.until - f.from);
    flash.side = f.side;
    flash.beat = f.beat;
    flash.toward = f.toward;
    flash.laugh = f.laugh;
    return flash;
  }
  if (game.throw && game.throw.id === s.id) {
    // leaning back and winding up (0 to 1), then the arm coming through as it leaves the hand
    const th = game.throw;
    if (th.phase === 'windup') return pose('throwing', null, false, th.t / game.tuning.throwWindup);
    if (th.t < THROW_THROUGH) return pose('throwing', null, false, 1 + th.t / THROW_THROUGH);
  }
  // what a hypnotist has made of them (one on the timeout chair clucks where they sit)
  const spell = R.entranced(game, s.id);
  if (spell === 'chickens') return pose('chicken');
  if (spell === 'under') return pose('tranced');
  if (st.detained) return pose('detained');
  if (st.active) return pose('active', s.type, s.type === 'argue' && R.argueReady(game, s.id));
  return pose('calm');
}

const _restAt = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const _restM = new THREE.Matrix4(), _homeM = new THREE.Matrix4(), _invM = new THREE.Matrix4();
const _restQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));

// The things on a desk ride along with whoever sits at it (so they go with them to another desk),
// but they lie on the desk, not on the student: when the student rocks in their seat, leans,
// shakes or spins, their things stay as they were. `at`: where the student sits, before whatever
// they are doing has moved them.
/**
 * @param {THREE.Object3D} g the student
 * @param {THREE.Object3D} items
 * @param {THREE.Vector3} at
 */
function steadyDeskItems(g, items, at) {
  const rest = items.userData.rest;
  if (!rest) return;
  _restM.compose(at, _restQ, g.scale);
  _homeM.compose(rest.position, rest.quaternion, _one);
  g.updateMatrix();
  _invM.copy(g.matrix).invert().multiply(_restM).multiply(_homeM).decompose(items.position, items.quaternion, items.scale);
}

// The things on a desk ride along with their seated owner (so they follow a change of seats).
// When the owner gets up, they are left where they lie; when the owner sits down again, they
// are the owner's once more, in their place on whichever desk that now is.
/** @param {THREE.Object3D} items */
function leaveOnDesk(items) {
  items.userData.home = { position: items.position.clone(), quaternion: items.quaternion.clone() };
  scene.attach(items);
}

/**
 * @param {THREE.Object3D} items
 * @param {THREE.Object3D} owner
 */
function backWithOwner(items, owner) {
  owner.add(items);
  const home = items.userData.home;
  if (home) {
    items.position.copy(home.position);
    items.quaternion.copy(home.quaternion);
    items.scale.setScalar(1);
  }
}

// What a student is up to, as far as leaving their seat goes: an acting-up student who is far
// enough gone wanders, and one about to lose it (if they are the kind who walks out) makes for
// an exit.
/**
 * @param {StudentConfig} s
 * @param {StudentState} st
 */
function roamWant(s, st) {
  // (the one who has gone up to the class pet, to make friends with it: monster.js)
  if (S.petting === s.id && !st.removed) return 'pet';
  if (st.atDesk && !st.removed) return S.onStage === s.id ? 'stage' : 'desk';
  // given a timeout: to the corner by the door, and there they stay
  if (st.detained && !st.removed) return 'timeout';
  // hypnotised (hypno.js): in their seat while they are under; out of it, strutting, as chickens
  const spell = R.entranced(S.game, s.id);
  if (spell === 'under' && !st.removed) return 'seat';
  if (spell === 'chickens' && !st.removed) return 'wander';
  // helping themselves at the buffet (fiesta.js), if one has been laid on
  if (R.grazing(S.game, s.id) && !st.active && !st.removed) return 'buffet';
  if (!st.active || st.detained || st.removed) return 'seat';
  if (s.fail === 'LEAVE' && st.warnedHigh) return 'escape';
  return st.up && st.escalation >= S.game.tuning.upAt - 15 ? 'wander' : 'seat';
}

// Poses every student for this frame. dt is the time the frame took, in seconds, or 0 to hold
// every student still.
/** @param {number} dt */
export function updateStudents(dt) {
  animT += dt;
  const now = animT;
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    const data = characterData(g);
    const st = S.game.students[s.id];
    const beingMarchedOut = S.principalSeq && S.principalSeq.id === s.id;
    const leavingNow = isLeaving(s.id); // lost it, and on their way out of a window, the door or the wall
    // (one who has been shot is gone from the class, but not from the floor: yell.js lays them out)
    if (st.removed && !st.shot && !beingMarchedOut && !leavingNow) {
      g.visible = false;
      data.headWorld = null;
      continue;
    }
    g.visible = true;
    // (what is on their desk stays on it when the principal carries them off)
    if (beingMarchedOut && data.parts.deskItems && data.parts.deskItems.parent === g) leaveOnDesk(data.parts.deskItems);
    // (and when they are shot: left as it lay while they sat there, not from wherever the fall has thrown them)
    if (st.shot && data.parts.deskItems && data.parts.deskItems.parent === g) {
      placeInSeat(g, S.game.seats[s.id]);
      g.rotation.set(0, Math.PI, 0);
      leaveOnDesk(data.parts.deskItems);
    }
    // (what they are winding up to throw is in their hand, not on the desk)
    const winding = S.game.throw && S.game.throw.id === s.id ? S.game.throw.item : null;
    if (data.parts.deskItems) showDeskItems(data.parts.deskItems, S.game.kit, winding ? st.items.filter((item) => item !== winding) : st.items);
    if (!beingMarchedOut) {
      // off their seat (wandering, making for an exit, or on the way back), or sitting in it
      const chair = seatPosition(S.game.seats[s.id]);
      const leaving = (st.escalation - S.game.tuning.warnAt) / (S.game.tuning.failAt - S.game.tuning.warnAt);
      // (one who has just been shouted at stands stock still)
      const lift = S.lifted.get(s.id);
      if (lift && lift.gone) {
        // up the beam and out of sight
        g.visible = false;
        data.headWorld = null;
        continue;
      }
      // (running: from whoever has taken the period over, or from something loose in the room)
      const floored = S.floored.has(s.id) || st.shot, panic = (S.cutscene !== null || S.threat !== null) && !S.dreading && !st.shot;
      // (one who has just been shouted at stands stock still, and so does a class that has fallen
      // silent, or is watching the class pet get out: but not with something after them. The clock
      // those are timed by can be stopped for as long as the thing is in the room, and a class that
      // was hushed when Triple T walked in stood where it was for the whole of his visit)
      const still = !panic && S.petting !== s.id && (S.game.elapsed < st.frozenUntil || R.hushed(S.game) || S.rooted);
      const up = stepRoam(s.id, panic ? 'wander' : roamWant(s, st), chair, floored || lift || S.dreading || still ? 0 : dt, leaving, Math.random, panic, panic ? S.threat : null);
      if (up && up.out) {
        // through it, and gone
        g.visible = false;
        data.headWorld = null;
        continue;
      }
      const items = data.parts.deskItems;
      /** @type {THREE.Vector3 | null} where they sit, if they are sitting at their desk */
      let seatedAt = null;
      if (up) {
        // what is on their desk stays on it
        if (items && items.parent === g) leaveOnDesk(items);
        delete data.seatAnim;
        if (up.sitting) {
          // on a chair that is not their own (the timeout corner): hips on its seat as at their
          // own desk, turned the way that chair faces
          const o = data.seatOffset, turn = up.yaw - Math.PI, cos = Math.cos(turn), sin = Math.sin(turn);
          g.position.set(up.x + o.x * cos + o.z * sin, CHAIR.seatTop + o.y, up.z - o.x * sin + o.z * cos);
        } else g.position.set(up.x, up.y, up.z);
        g.rotation.y = up.yaw;
      } else {
        // (one on the floor for the rest of the period is not sitting at it: their things stay where they are)
        if (items && items.parent !== g && !st.shot) backWithOwner(items, g);
        seatedAt = _restAt;
        const an = data.seatAnim;
        if (an) {
          const k = Math.min(1, (now - an.t0) / an.dur);
          const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          g.position.x = an.fromX + (an.toX - an.fromX) * ease;
          g.position.z = an.fromZ + (an.toZ - an.fromZ) * ease;
          if (k >= 1) delete data.seatAnim;
          _restAt.copy(g.position);
        } else {
          placeInSeat(g, S.game.seats[s.id]);
          _restAt.copy(g.position);
          // close to losing it: the student fidgets, as their ring shakes (hud.js)
          if (st.active && st.escalation >= S.game.tuning.hud.danger) g.position.x += Math.sin(now * 20) * 0.02;
        }
      }
      const state = poseStateFor(s, st, now);
      // (turned to look at somebody: how far round that is from here, as they sit or stand now)
      if (state.kind === 'gawk') state.yaw = turnToward(g, up ? up.yaw : Math.PI, state.toward);
      state.standing = !!up && !up.sitting;
      state.moving = !!up && up.moving && !floored;
      state.lean = up ? up.lean : 0;
      if (floored) {
        // laid out flat on their back, seeing stars
        if (state.kind !== 'smacked') state.kind = 'fried';
        state.lean = -1.45;
        g.position.y = 0.12;
      } else if ((panic || S.dreading) && state.kind !== 'smacked') state.kind = 'dread';
      if (lift) {
        // in the saucer's beam, turning slowly as they rise; or stood in a tube aboard it
        if (items && items.parent === g) leaveOnDesk(items);
        state.standing = true;
        state.moving = false;
        state.lean = 0;
        if (lift.at) {
          g.position.set(lift.at.x, lift.at.y, lift.at.z);
          g.rotation.y = lift.at.yaw;
        } else {
          g.position.y = lift.y;
          g.rotation.y = (up ? up.yaw : Math.PI) + lift.spin;
        }
        state.kind = 'dread';
      }
      poseCharacter(g, state, now, dt);
      if (seatedAt && items && items.parent === g) steadyDeskItems(g, items, seatedAt);
      // (a seated student is posed facing the board: this one's chair faces the wall)
      if (up && up.sitting && !lift) g.rotation.y = up.yaw;
    }
    g.updateMatrixWorld(true);
    const head = data.parts.headMark;
    if (!data.headVec) data.headVec = new THREE.Vector3();
    // (someone who has gone under the floor has no head to hang a name or a word over)
    data.headWorld = head && g.position.y > -0.4 ? head.getWorldPosition(data.headVec) : null;
  }
  // two who have run into each other step apart (they are where this puts them from the next frame)
  if (dt > 0) keepApart();
  setDoorOpen(doorPushed());
}

/**
 * A student has lost it (the rules say so): they run for a way out and take it.
 * @param {string} id
 * @returns {import('./roam.js').ExitKind} which way they are going
 */
export function sendOut(id) {
  return beginExit(id, seatPosition(S.game.seats[id]));
}

// Screen position of a world point, in stage pixels. Returns one shared object, overwritten by
// the next call, since it runs for every student every frame.
const tmpV = new THREE.Vector3();
const projected = { x: 0, y: 0, onScreen: false };
/** @param {THREE.Vector3} worldPos */
export function project(worldPos) {
  const p = tmpV.copy(worldPos).project(camera);
  projected.x = (p.x * 0.5 + 0.5) * stageW;
  projected.y = (-p.y * 0.5 + 0.5) * stageH;
  projected.onScreen = p.z < 1 && p.z > -1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05;
  return projected;
}

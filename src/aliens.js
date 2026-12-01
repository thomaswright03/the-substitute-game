// What the emergency button does. An alarm; the roof lifts off and tumbles away; the sky goes
// black and fills with stars; a saucer comes down over the open classroom and takes the class
// up its beam one at a time, the teacher last; and the teacher wakes up aboard, watched. Three
// of the crew have something to say about the state the teacher is in, one after another, each
// with the words over its own head.
// Everything here is undone by clearAliens() before the next period.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S, name } from './session.js';
import { camera, project, scene, setExposureScale, world } from './world.js';
import { player, EYE_HEIGHT } from './player.js';
import { hideAtmosphere } from './atmosphere.js';
import { setProtestLight } from './protest.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { play } from './audio.js';
import { emit } from './bus.js';
import { el, setText } from './dom.js';
import { freeArea, placeBubble } from './rollcall.js';

const SHIP_Y = 300; // the starship's deck is this far up, well out of sight of the school
const HOVER = 8.5; // how high over the floor the saucer hangs
const ARRIVES_FROM = 44; // ...and how high up it first shows
// Aboard, once the teacher has come round enough to see who is looking down at them: what three
// of the crew say, in turn. `alien` is which of them (counting from the teacher's left: the one
// in the middle is the one leaning over them), `at` and `until` are when its words are up, in
// seconds from waking, and `pitch` and `dur` are what its voice does meanwhile.
const REMARKS = [
  { alien: 1, at: 2.2, until: 4.9, pitch: 200, dur: 1.9 },
  { alien: 0, at: 5.2, until: 6.8, pitch: 330, dur: 0.55 },
  { alien: 2, at: 7.1, until: 8.8, pitch: 150, dur: 0.45 },
];
const SHIP_ENDS = 9; // seconds aboard before the period is called (every word has been up long enough to read)

/**
 * @typedef {object} Show
 * @property {number} t seconds since the button was pressed
 * @property {string[]} queue the students still to be taken, in order
 * @property {string | null} lifting who is in the beam now
 * @property {number} liftT seconds they have been in it
 * @property {'alarm' | 'roof' | 'arrive' | 'class' | 'teacher' | 'white' | 'ship' | 'over'} act
 * @property {number} actT seconds into this act
 * @property {THREE.Color} sky the sky's colour before
 * @property {{light: THREE.Light, intensity: number}[]} lights every light in the room, and how bright it was
 * @property {{part: THREE.Object3D, home: THREE.Vector3}[]} roof the ceiling and its lights, and where each sat
 */
/** @type {Show | null} */
let show = null;
/** @type {THREE.Group | null} */
let saucer = null;
/** @type {THREE.Mesh | null} */
let beam = null;
/** @type {THREE.Points | null} */
let stars = null;
/** @type {THREE.Group | null} */
let ship = null;
/** @type {THREE.PointLight | null} */
let alarmLight = null;
let hum = 0;
/** @type {THREE.Object3D[]} the three of the crew who stand over the teacher, from the teacher's left */
const crew = [];
/** What one of the crew is saying: its bubble, and where the bubble was last put. @typedef {{node: HTMLElement, text: HTMLElement, bw?: number, bh?: number, x?: number, y?: number, tail?: number, said: string}} Remark */
/** @type {Remark[]} one for each of REMARKS */
const remarks = [];

/** @param {number} colour @param {number} [roughness] @param {number} [metalness] */
const mat = (colour, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness });

function buildSaucer() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(2.6, 32, 12).scale(1, 0.22, 1), mat(0x8d949b, 0.25, 0.9));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x9ff5d0, transparent: true, opacity: 0.5, roughness: 0.1, emissive: 0x2fae7a, emissiveIntensity: 0.6 }));
  dome.position.y = 0.3;
  const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.6, 0.25, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 4, 2.2) }));
  belly.position.y = -0.5;
  g.add(hull, dome, belly);
  // a ring of lights round the rim
  const ring = new THREE.Group();
  ring.name = 'ring';
  for (let i = 0; i < 12; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? new THREE.Color(4, 3.4, 1) : new THREE.Color(1, 3.5, 4) }));
    const a = (i / 12) * Math.PI * 2;
    lamp.position.set(Math.cos(a) * 2.35, -0.12, Math.sin(a) * 2.35);
    ring.add(lamp);
  }
  g.add(ring);
  const glow = new THREE.PointLight(0x7dffc0, 0, 30, 1.2);
  glow.name = 'glow';
  glow.position.y = -1;
  g.add(glow);
  g.userData.noAO = true;
  g.traverse((o) => { o.raycast = () => {}; });
  return g;
}

function buildBeam() {
  // a cone of light from the saucer's belly to the floor, wider at the bottom
  const geo = new THREE.CylinderGeometry(0.7, 1.25, 1, 24, 1, true).translate(0, -0.5, 0);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.0, 0.55), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  mesh.userData.noAO = true;
  mesh.raycast = () => {};
  mesh.visible = false;
  return mesh;
}

function buildStars() {
  const positions = [];
  let seed = 9;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2, up = rnd();
    const r = 42; // inside the camera's reach
    positions.push(Math.cos(a) * Math.sqrt(1 - up * up) * r, up * r + 2, Math.sin(a) * Math.sqrt(1 - up * up) * r);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.2, sizeAttenuation: true, transparent: true, opacity: 0 }));
  points.raycast = () => {};
  points.frustumCulled = false;
  return points;
}

// One of the crew: grey-green, big-headed, all eyes.
function buildAlien() {
  const g = new THREE.Group();
  const skin = mat(0x8fbf9a, 0.45);
  /** @param {THREE.BufferGeometry} geo @param {THREE.Material} m @param {number} x @param {number} y @param {number} z */
  const add = (geo, m, x, y, z) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  add(new THREE.CapsuleGeometry(0.11, 0.34, 5, 12), skin, 0, 0.72, 0);
  add(new THREE.SphereGeometry(0.2, 22, 16).scale(1.05, 1.25, 1), skin, 0, 1.2, 0);
  for (const side of [-1, 1]) {
    const eye = add(new THREE.SphereGeometry(0.075, 14, 12).scale(0.8, 1.35, 0.5), mat(0x050608, 0.05, 0.4), side * 0.085, 1.2, 0.15);
    eye.rotation.z = side * 0.45;
    add(new THREE.CapsuleGeometry(0.028, 0.4, 4, 8), skin, side * 0.16, 0.7, 0).rotation.z = side * 0.18;
    add(new THREE.CapsuleGeometry(0.035, 0.42, 4, 8), skin, side * 0.06, 0.25, 0);
  }
  add(new THREE.BoxGeometry(0.05, 0.008, 0.01), mat(0x23302a), 0, 1.05, 0.19);
  return g;
}

// The deck of the starship: a round room of dark metal, a window full of stars and one small
// blue planet, the class in a row of glowing tubes, and three of the crew having a look at you.
function buildShip() {
  const g = new THREE.Group();
  const metal = mat(0x2a3140, 0.35, 0.8);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 40), mat(0x1c212c, 0.3, 0.7));
  floor.rotation.x = -Math.PI / 2;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 4.5, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.4, metalness: 0.7, side: THREE.BackSide }));
  wall.position.y = 2.25;
  const roof = new THREE.Mesh(new THREE.CircleGeometry(7, 40), metal);
  roof.rotation.x = Math.PI / 2;
  roof.position.y = 4.5;
  g.add(floor, wall, roof);
  // the window, straight ahead
  const space = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 2.6), new THREE.MeshBasicMaterial({ color: 0x03040a }));
  space.position.set(0, 2.4, -6.6);
  g.add(space);
  let seed = 4;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const dots = [];
  for (let i = 0; i < 160; i++) dots.push((rnd() - 0.5) * 6.3, 2.4 + (rnd() - 0.5) * 2.4, -6.58);
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
  g.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.045 })));
  const earth = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), new THREE.MeshBasicMaterial({ color: 0x3f8fe0 }));
  earth.position.set(1.7, 2.1, -6.5);
  const land = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10).scale(1.3, 0.8, 0.3), new THREE.MeshBasicMaterial({ color: 0x5fae5a }));
  land.position.set(1.6, 2.2, -6.02);
  g.add(earth, land);
  for (const [w, h, x, y] of [[6.9, 0.2, 0, 3.8], [6.9, 0.2, 0, 1.0], [0.2, 3, -3.35, 2.4], [0.2, 3, 3.35, 2.4]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), metal);
    bar.position.set(x, y, -6.5);
    g.add(bar);
  }
  // the tubes, in an arc on either side
  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 1.3), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  STUDENTS.forEach((s, i) => {
    const p = podPlace(i);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.3, 20, 1, true), glass);
    tube.position.set(p.x, 1.2, p.z);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.12, 20), metal);
    foot.position.set(p.x, 0.06, p.z);
    const cap = foot.clone();
    cap.position.y = 2.4;
    g.add(tube, foot, cap);
  });
  // the crew
  for (const [x, z, turn] of [[-0.75, 1.3, 0.35], [0, 1.0, 0], [0.8, 1.35, -0.4]]) {
    const alien = buildAlien();
    alien.position.set(x, 0, z);
    alien.scale.setScalar(1.25);
    alien.rotation.y = turn;
    alien.name = 'alien';
    g.add(alien);
    crew.push(alien);
  }
  for (const [x, y, z, colour, power] of [[0, 3.8, 0, 0x7dffe0, 30], [-4, 2, -3, 0x4f86ff, 16], [4, 2, -3, 0x9f6bff, 16], [0, 2, 3, 0xffffff, 8]]) {
    const light = new THREE.PointLight(colour, power, 16, 1.6);
    light.position.set(x, y, z);
    g.add(light);
  }
  g.position.y = SHIP_Y;
  g.traverse((o) => { o.raycast = () => {}; });
  g.visible = false;
  return g;
}

/** Where the i-th student's tube stands on the deck (relative to the ship). @param {number} i */
function podPlace(i) {
  const side = i % 2 ? 1 : -1, n = Math.floor(i / 2);
  const a = 0.38 + n * 0.24;
  return { x: side * Math.sin(a) * 5.4, z: -Math.cos(a) * 5.4, yaw: side * -a };
}

// A bubble for each thing the crew have to say (the students' one bubble would not do: these
// are three speakers, one after another, and none of them is a student).
function buildRemarks() {
  for (let i = 0; i < REMARKS.length; i++) {
    const node = document.createElement('div');
    node.className = 'speechBubble alien';
    node.hidden = true;
    const text = document.createElement('div');
    text.className = 'bubbleText';
    node.append(text);
    el.shoutBubble.after(node);
    remarks.push({ node, text, said: '' });
  }
}

function hushCrew() {
  for (const remark of remarks) {
    remark.node.hidden = true;
    remark.said = '';
    remark.bw = remark.bh = remark.x = remark.y = remark.tail = undefined;
  }
  for (const alien of crew) alien.rotation.x = 0;
}

const overHead = new THREE.Vector3();

/**
 * Where on the stage the top of one of the crew's heads is.
 * @param {number} which
 */
function headOnScreen(which) {
  // (the top of its head, wherever it has leaned to)
  crew[which].updateWorldMatrix(true, false);
  return project(crew[which].localToWorld(overHead.set(0, 1.52, 0)));
}

// The crew's remarks, for this frame of the teacher's time aboard: each starts when its moment
// comes (the words over its head, its voice, and a line in the log), and comes down again.
/** @param {Show} s @param {number} dt */
function crewTalk(s, dt) {
  REMARKS.forEach((say, i) => {
    const remark = remarks[i], alien = crew[say.alien];
    if (!remark || !alien) return;
    if (s.actT - dt < say.at && s.actT >= say.at) {
      remark.said = t('aliens.remark.' + ['first', 'second', 'third'][i]);
      setText(remark.text, remark.said);
      remark.bw = remark.bh = undefined;
      // (their voices are the saucer's hum, in short: nobody has heard one of them speak)
      play('alienVoice', { pitch: say.pitch, dur: say.dur });
      pushLog(t('log.alienSays', { line: remark.said }));
    }
    const talking = s.actT >= say.at && s.actT < say.until;
    // (whoever is talking leans in over the teacher to do it)
    // (a little: much further and its head is up under the clock, with no room over it for the words)
    if (talking) alien.rotation.x = 0.07 + Math.sin(s.t * 13) * 0.025;
    else if (s.actT >= say.until && s.actT - dt < say.until) alien.rotation.x = 0;
    if (!talking) {
      remark.node.hidden = true;
      return;
    }
    const pos = headOnScreen(say.alien);
    if (!pos.onScreen) {
      remark.node.hidden = true;
      return;
    }
    placeBubble(remark.node, remark, pos, freeArea());
  });
}

function roofParts() {
  return /** @type {THREE.Object3D[]} */ (['ceiling', 'ceilingLights'].map((n) => scene.getObjectByName(n)).filter(Boolean));
}

/** The button has been pressed. */
export function startAbduction() {
  if (show || !S.running) return;
  R.noteVisitor(S.game, 'aliens'); // (the breakdown at the end of the period counts them)
  if (!saucer) {
    saucer = buildSaucer();
    beam = buildBeam();
    stars = buildStars();
    ship = buildShip();
    alarmLight = new THREE.PointLight(0xff2a10, 0, 30, 1);
    alarmLight.position.set(0, ROOM.height - 0.4, 0);
    scene.add(saucer, beam, stars, ship, alarmLight);
    buildRemarks();
  }
  /** @type {{light: THREE.Light, intensity: number}[]} */
  const lights = [];
  scene.traverse((o) => {
    const light = /** @type {THREE.Light} */ (o);
    if (light.isLight && light !== alarmLight && !ship?.getObjectById(light.id) && !saucer?.getObjectById(light.id)) lights.push({ light, intensity: light.intensity });
  });
  show = {
    t: 0, act: 'alarm', actT: 0, lifting: null, liftT: 0,
    queue: STUDENTS.map((s) => s.id).filter((id) => !S.game.students[id].removed),
    sky: /** @type {THREE.Color} */ (scene.background).clone(),
    lights,
    roof: roofParts().map((part) => ({ part, home: part.position.clone() })),
  };
  saucer.visible = false;
  saucer.position.set(0, ARRIVES_FROM, 0);
  S.cutscene = 'aliens';
  S.lifted = new Map();
  el.stage.classList.add('cutscene');
  play('alarm');
  emit('rulesChanged');
}

/** @param {Show['act']} act */
function next(act) {
  if (!show) return;
  show.act = act;
  show.actT = 0;
}

/** @param {number} k */
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/**
 * Turns the teacher's head toward a point: nobody looks at the wall while this is going on.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} dt
 * @param {number} [rate]
 */
function lookToward(x, y, z, dt, rate = 2.2) {
  const dx = x - player.x, dz = z - player.z;
  const pitch = Math.max(-1.2, Math.min(1.2, Math.atan2(y - EYE_HEIGHT, Math.hypot(dx, dz))));
  const turn = Math.atan2(-dx, -dz) - player.yaw;
  const k = Math.min(1, dt * rate);
  player.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
  player.pitch += (pitch - player.pitch) * k;
}

/** @param {number} dt seconds of play since the last frame */
export function updateAliens(dt) {
  const s = show;
  if (!s || !saucer || !beam || !stars || !ship || !alarmLight || S.paused) return;
  s.t += dt;
  s.actT += dt;
  const outside = scene.getObjectByName('outside');
  const ring = saucer.getObjectByName('ring');
  if (ring) ring.rotation.y += dt * 2.4;
  saucer.rotation.y -= dt * 0.5;
  // the alarm: the room pulses red until the roof has gone
  alarmLight.intensity = s.t < 7 ? (Math.sin(s.t * 9) > 0 ? 40 : 4) : 0;

  // the dark comes down from the moment the roof starts to go
  const dark = ease((s.t - 2.5) / 4);
  /** @type {THREE.Color} */ (scene.background).copy(s.sky).lerp(new THREE.Color(0x04030c), dark);
  for (const { light, intensity } of s.lights) light.intensity = intensity * (1 - dark * 0.9);
  /** @type {THREE.PointsMaterial} */ (stars.material).opacity = dark;
  if (outside) /** @type {THREE.MeshBasicMaterial} */ (/** @type {THREE.Mesh} */ (outside).material).color.setScalar(1.25 * (1 - dark * 0.96));
  if (dark > 0.1) hideAtmosphere(true);
  setProtestLight(1 - dark * 0.93); // (the protest carries on in the dark; it would)
  const glow = /** @type {THREE.PointLight} */ (saucer.getObjectByName('glow'));
  glow.intensity = saucer.visible ? 42 + Math.sin(s.t * 6) * 10 : 0;
  // the saucer's hum
  hum -= dt;
  if (saucer.visible && hum <= 0 && s.act !== 'ship' && s.act !== 'over') {
    play('ufo');
    hum = 2.4;
  }

  if (s.act === 'alarm') {
    // round from the panel to the class, who have noticed
    lookToward(0, 1.3, 0, dt);
    if (s.actT > 2.2) {
      next('roof');
      play('rumble');
      pushLog(t('log.alienRoof'));
    }
  } else if (s.act === 'roof') {
    // up, tilting, and away over the back of the school
    const k = Math.min(1, s.actT / 3.6);
    for (const { part, home } of s.roof) {
      part.position.set(home.x + ease(k) * 6, home.y + k * k * 30, home.z + ease(k) * 16);
      part.rotation.z = ease(k) * 0.5;
      part.visible = k < 1;
    }
    lookToward(0, ROOM.height + 2 + k * 6, 0, dt);
    if (s.actT > 2.2 && !saucer.visible) {
      saucer.visible = true;
      pushLog(t('log.alienSky'));
    }
    if (saucer.visible) saucer.position.y = ARRIVES_FROM - ease((s.actT - 2.2) / 2.6) * (ARRIVES_FROM - HOVER);
    if (s.actT >= 4.8) next('arrive');
  } else if (s.act === 'arrive') {
    saucer.position.y = HOVER + Math.sin(s.t * 2) * 0.15;
    lookToward(saucer.position.x, saucer.position.y, saucer.position.z, dt);
    if (s.actT > 1.2) next('class');
  } else if (s.act === 'class') {
    saucer.position.y = HOVER + Math.sin(s.t * 2) * 0.15;
    if (!s.lifting) {
      const id = s.queue.shift();
      if (!id) {
        next('teacher');
        pushLog(t('log.alienYou'));
        return;
      }
      s.lifting = id;
      s.liftT = 0;
    }
    const g = world.students[s.lifting];
    s.liftT += dt;
    // over to them, beam on, and up they go, turning slowly
    const over = ease(s.liftT / 0.55);
    saucer.position.x += (g.position.x - saucer.position.x) * Math.min(1, dt * 5 + over * 0.2);
    saucer.position.z += (g.position.z - saucer.position.z) * Math.min(1, dt * 5 + over * 0.2);
    const rise = ease((s.liftT - 0.5) / 1.5);
    beam.visible = s.liftT > 0.4;
    beam.position.set(saucer.position.x, saucer.position.y - 0.5, saucer.position.z);
    beam.scale.set(1, saucer.position.y - 0.5, 1);
    if (s.liftT > 0.4 && s.liftT - dt <= 0.4) {
      play('beam');
      pushLog(t('log.alienTaken', { name: name(s.lifting) }));
    }
    S.lifted.set(s.lifting, { y: rise * (HOVER - 1.2), spin: s.liftT * 2.2, gone: rise >= 1, at: null });
    lookToward(g.position.x, 1.2 + rise * (HOVER - 1.2), g.position.z, dt, 3);
    if (rise >= 1) s.lifting = null;
  } else if (s.act === 'teacher') {
    // the saucer comes over, the beam comes down, and the floor drops away
    saucer.position.x += (player.x - saucer.position.x) * Math.min(1, dt * 3);
    saucer.position.z += (player.z - saucer.position.z) * Math.min(1, dt * 3);
    beam.visible = s.actT > 0.8;
    beam.position.set(saucer.position.x, saucer.position.y - 0.5, saucer.position.z);
    beam.scale.set(1, saucer.position.y - 0.5, 1);
    if (s.actT > 0.8 && s.actT - dt <= 0.8) play('beam');
    if (s.actT > 3.6) {
      next('white');
      el.flash.classList.add('whiteout');
    }
  } else if (s.act === 'white') {
    if (s.actT > 1.3) {
      // aboard: the classroom is a long way down
      next('ship');
      ship.visible = true;
      saucer.visible = false;
      beam.visible = false;
      setExposureScale(1);
      STUDENTS.forEach((st, i) => {
        if (S.game.students[st.id].removed) return;
        const p = podPlace(i);
        S.lifted.set(st.id, { y: 0, spin: 0, gone: false, at: { x: p.x, y: SHIP_Y + 0.25, z: p.z, yaw: p.yaw } });
      });
      el.flash.classList.remove('whiteout');
      el.flash.classList.add('wakeup');
    }
  } else if (s.act === 'ship') {
    // the crew lean in
    ship.traverse((o) => { if (o.name === 'alien') o.position.y = Math.sin(s.t * 2 + o.position.x) * 0.03; });
    // ...and say what they think of what they have found
    crewTalk(s, dt);
    if (s.actT > SHIP_ENDS) {
      hushCrew();
      next('over');
      R.endSpecial(S.game, 'abducted');
      emit('rulesChanged');
    }
  }
}

/**
 * Where the teacher's eye is during the show, when it isn't where their feet put it. Called
 * after the camera has been placed for the frame.
 */
export function aliensCamera() {
  const s = show;
  if (!s) return;
  if (s.act === 'teacher' || s.act === 'white') {
    // rising in the beam, looking down at the school getting smaller
    const k = ease(((s.act === 'white' ? 3.6 + s.actT : s.actT) - 1) / 3.2);
    camera.position.y = EYE_HEIGHT + k * (HOVER - 2.6);
    camera.rotation.x += (-1.25 - camera.rotation.x) * k;
    camera.rotation.z = Math.sin(s.t * 1.3) * 0.12 * k;
    camera.updateMatrixWorld(true);
  } else if (s.act === 'ship' || s.act === 'over') {
    // flat on a table, coming round: the view swims, and settles on the faces above
    const k = ease(s.actT / 2.5);
    camera.position.set(0, SHIP_Y + 1.0, 2.7);
    camera.rotation.set(0.3 - k * 0.1 + Math.sin(s.t * 0.9) * 0.02, Math.sin(s.t * 0.7) * 0.05 * (1.5 - k), Math.sin(s.t * 1.1) * 0.04 * (1.5 - k));
    camera.updateMatrixWorld(true);
  }
}

/** Puts the school back the way it was (a new period). */
export function clearAliens() {
  el.flash.classList.remove('whiteout', 'wakeup');
  el.stage.classList.remove('cutscene');
  S.lifted = new Map();
  if (S.cutscene === 'aliens') S.cutscene = null;
  hushCrew();
  const s = show;
  show = null;
  if (!s) return;
  /** @type {THREE.Color} */ (scene.background).copy(s.sky);
  for (const { light, intensity } of s.lights) light.intensity = intensity;
  for (const { part, home } of s.roof) {
    part.visible = true;
    part.position.copy(home);
    part.rotation.z = 0;
  }
  const outside = scene.getObjectByName('outside');
  if (outside) /** @type {THREE.MeshBasicMaterial} */ (/** @type {THREE.Mesh} */ (outside).material).color.setScalar(1.25);
  if (saucer) saucer.visible = false;
  if (beam) beam.visible = false;
  if (ship) ship.visible = false;
  if (stars) /** @type {THREE.PointsMaterial} */ (stars.material).opacity = 0;
  if (alarmLight) alarmLight.intensity = 0;
  hideAtmosphere(false);
  setProtestLight(1);
  camera.rotation.z = 0;
  setExposureScale(1);
}

/** Whether the teacher has left the floor: their hands are no longer theirs to wave about. */
export function teacherTaken() {
  return !!show && show.act !== 'alarm' && show.act !== 'roof' && show.act !== 'arrive' && show.act !== 'class';
}

/**
 * What act the show is in, and what the crew are saying (for the tests): for each bubble that is
 * up, which of the crew it is over (0 to 2, from the teacher's left), its words, where its tail
 * points on the stage, and where that one's head is.
 */
export function aliensNow() {
  if (!show) return null;
  /** @type {{alien: number, text: string, x: number, y: number, head: {x: number, y: number}}[]} */
  const saying = [];
  REMARKS.forEach((say, i) => {
    const remark = remarks[i];
    if (!remark || remark.node.hidden) return;
    const head = headOnScreen(say.alien);
    saying.push({ alien: say.alien, text: remark.text.textContent || '', x: (remark.x || 0) + (remark.tail || 0), y: remark.y || 0, head: { x: head.x, y: head.y } });
  });
  return { act: show.act, t: show.actT, taken: [...S.lifted.keys()], saying };
}

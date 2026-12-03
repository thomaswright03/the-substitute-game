// The principal's visit. He walks in, throws the student over his shoulder, carries them to the
// back corner by the windows, and there, with a great deal of arm-waving, casts a spell: a square
// of the floor drops open, and under it is a pit of lava. In goes the student. Another spell shuts
// the floor, he straightens his tie, and he walks out as calmly as he came. The class is held
// still for all of it, and the teacher's eyes are turned to follow him.
import * as THREE from 'three';
import { t } from './strings.js';
import { S, name } from './session.js';
import { PIT, ROOM } from './data.js';
import { floorPatch } from './scene.js';
import { characterData, partsOf, setWalking } from './characters.js';
import { ensurePrincipal, scene, world } from './world.js';
import { player } from './player.js';
import { heard, play, setLoop, stopLoop } from './audio.js';
import { voicePitch } from './voice.js';
import { canvasTexture } from './textures.js';
import { pushLog } from './log.js';
import { requestLook } from './pointer.js';

const PRINCIPAL_WAIT_MS = 8000; // longest the class waits for the principal's model to arrive

/** The middle of the pit; where he stands to work on it (at its edge, on the side toward the room); and a point between the desks and the back of the room that every walk goes by. */
const MID = { x: (PIT.x0 + PIT.x1) / 2, z: (PIT.z0 + PIT.z1) / 2 };
const CAST_AT = { x: PIT.x0 - 0.55, z: PIT.z0 - 0.3 };
const BEHIND_DESKS = ROOM.rowsZ[ROOM.rowsZ.length - 1] + 1.55;
const DOOR = { x: ROOM.doorX, z: ROOM.backZ - 0.3 };

const BRISK = 2.5; // metres a second: on his way to the student, and with them over his shoulder
const CALM = 1.5; // ...and leaving, with nothing on his conscience
const SECONDS = { grab: 0.45, hoist: 0.7, open: 2.6, toss: 0.95, sink: 0.8, close: 2.0, tidy: 0.6 };
const OFF_THE_TRAP = 1.4; // metres from the pit's middle nobody may stand within, once he is on his way to it
const TOO_CLOSE = 2.6; // ...and within this of it, while it is open, the teacher is rooted to the spot
const LAVA = 'lava'; // what is under the floor, heard for as long as the floor is open (a recording that goes round)
const LAVA_LEVEL = 1; // ...this loud right beside it, once the floor has begun to give
const HUM = 'pitHum'; // ...and the portal itself, humming over it (the owner's loop), as loud as it was made
const HUM_LEVEL = 1;
const SIZZLE_AT = 0.8; // how far into their sinking the student reaches the lava (of 1): where the sizzle comes
const GLANCE = 1.2; // seconds of his visit the teacher's eyes are turned to him
const TURN = 3.2; // how fast the teacher's eyes are turned to follow him, per second

/** @typedef {{x: number, z: number}} Point */

/* ---------------- what is under the floor ---------------- */

/** @type {{pit: THREE.Group, flaps: THREE.Object3D[], lava: THREE.Mesh, glow: THREE.PointLight, embers: THREE.Points, sparks: THREE.Points} | null} */
let props = null;

function lavaTexture() {
  const tex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#ff7a12';
    ctx.fillRect(0, 0, w, h);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // bright veins, and the dark crust drifting on them
    for (let i = 0; i < 40; i++) {
      const x = rnd() * w, y = rnd() * h, r = (0.05 + rnd() * 0.12) * w;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,240,150,0.9)');
      g.addColorStop(1, 'rgba(255,160,30,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.fillStyle = 'rgba(60,12,2,0.6)';
    for (let i = 0; i < 30; i++) {
      const s = (0.03 + rnd() * 0.08) * w;
      ctx.beginPath();
      ctx.ellipse(rnd() * w, rnd() * h, s, s * (0.4 + rnd() * 0.5), rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 256, 256);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// The pit's walls: rough rock, black at the floorboards and lit orange from below.
function rockTexture() {
  return canvasTexture((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0d0a09');
    g.addColorStop(0.45, '#3a1708');
    g.addColorStop(1, '#ff6a14');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.12 + rnd() * 0.25})`;
      ctx.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 30, 3 + rnd() * 12);
    }
  }, 256, 256);
}

/** @param {number} count @param {number} colour @param {number} size */
function points(count, colour, size) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const cloud = new THREE.Points(geo, new THREE.PointsMaterial({ color: colour, size, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  cloud.frustumCulled = false;
  cloud.raycast = () => {};
  cloud.visible = false;
  return cloud;
}

// Under a square of the floor in the back corner: a shaft of rock, and lava at the bottom of it.
// The square of floor is two flaps of the floor's own boards (scene.js cut the floor round them);
// shut, there is nothing to see.
function build() {
  const wide = PIT.x1 - PIT.x0, long = PIT.z1 - PIT.z0, midX = (PIT.x0 + PIT.x1) / 2, midZ = (PIT.z0 + PIT.z1) / 2;
  const pit = new THREE.Group();
  pit.name = 'lavaPit';
  const rock = new THREE.MeshBasicMaterial({ map: rockTexture(), side: THREE.BackSide });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(wide, PIT.depth, long), rock);
  shaft.position.set(midX, -PIT.depth / 2, midZ);
  shaft.raycast = () => {};
  shaft.userData.noAO = true;
  pit.add(shaft);
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(wide, long), new THREE.MeshBasicMaterial({ map: lavaTexture(), color: new THREE.Color(2.4, 1.7, 1.2) }));
  lava.rotation.x = -Math.PI / 2;
  lava.position.set(midX, -PIT.depth + 0.12, midZ);
  lava.raycast = () => {};
  lava.userData.noAO = true;
  pit.add(lava);
  // the thickness of the floor, round the edge of the hole
  const edge = new THREE.MeshStandardMaterial({ color: 0x5a3a1e, roughness: 0.8 });
  for (const [w, l, x, z] of [[wide, 0.03, midX, PIT.z0 + 0.015], [wide, 0.03, midX, PIT.z1 - 0.015], [0.03, long, PIT.x0 + 0.015, midZ], [0.03, long, PIT.x1 - 0.015, midZ]]) {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, l), edge);
    lip.position.set(x, -0.026, z);
    lip.raycast = () => {};
    pit.add(lip);
  }
  const glow = new THREE.PointLight(0xff6a1a, 0, 7, 1.5);
  glow.position.set(midX, -0.35, midZ);
  glow.userData.own = true;
  pit.add(glow);
  const embers = points(50, 0xffa030, 0.05);
  pit.add(embers);
  pit.visible = false;
  scene.add(pit);
  // the two flaps: each hangs from its outer edge and swings down against the wall of the shaft
  const flaps = [floorPatch(PIT.x0, midX, PIT.z0, PIT.z1, PIT.x0), floorPatch(midX, PIT.x1, PIT.z0, PIT.z1, PIT.x1)];
  for (const flap of flaps) scene.add(flap);
  const sparks = points(36, 0xfff0a0, 0.045);
  scene.add(sparks);
  return { pit, flaps, lava, glow, embers, sparks };
}

/**
 * How far open the floor stands.
 * @param {number} open 0 to 1
 * @param {number} clock seconds, for everything that flows and flickers
 */
function showPit(open, clock) {
  // what is down there is heard for as long as the floor stands open: bubbling, the nearer the
  // teacher is to it the louder. It is at its full strength almost as soon as the floor begins
  // to give (not creeping up with the flaps, which left it under the spell until the scream),
  // and goes as the floor shuts on it
  if (open > 0.02 && S.running) {
    const h = heard(MID, null);
    const there = h.gain * Math.min(1, Math.sqrt(open) * 2.5);
    setLoop(LAVA, { gain: Math.min(1, there * LAVA_LEVEL), pan: h.pan, cutoff: 20000 });
    // (the two together: the lava bubbles, the portal hums under and through it)
    setLoop(HUM, { gain: Math.min(1, there * HUM_LEVEL), pan: h.pan, cutoff: 20000 });
  } else {
    stopLoop(LAVA);
    stopLoop(HUM);
  }
  if (!props) return;
  const { pit, flaps, lava, glow, embers } = props;
  pit.visible = open > 0.001;
  // (the flaps drop away: the first one a moment ahead of the second)
  flaps[0].rotation.z = -Math.min(1, open * 1.15) * Math.PI / 2;
  flaps[1].rotation.z = Math.max(0, Math.min(1, open * 1.15 - 0.15)) * Math.PI / 2;
  const map = /** @type {THREE.MeshBasicMaterial} */ (lava.material).map;
  if (map) map.offset.set(clock * 0.03, Math.sin(clock * 0.4) * 0.05);
  glow.intensity = open * (9 + Math.sin(clock * 13) * 1.4 + Math.sin(clock * 7.3) * 0.9);
  embers.visible = open > 0.5;
  if (embers.visible) {
    const wide = PIT.x1 - PIT.x0, long = PIT.z1 - PIT.z0;
    const at = /** @type {THREE.BufferAttribute} */ (embers.geometry.getAttribute('position'));
    for (let i = 0; i < at.count; i++) {
      const phase = (clock * (0.3 + (i % 7) * 0.05) + i * 0.137) % 1;
      at.setXYZ(i, PIT.x0 + 0.1 + ((i * 0.618) % 1) * (wide - 0.2) + Math.sin(clock * 2 + i) * 0.04, -PIT.depth + phase * (PIT.depth + 1.1), PIT.z0 + 0.1 + ((i * 0.381) % 1) * (long - 0.2));
    }
    at.needsUpdate = true;
  }
}

const tmp = new THREE.Vector3();

// Sparks from the hand that is doing the casting: a little cloud that whirls round it.
/** @param {THREE.Object3D | null} hand @param {number} clock */
function showSparks(hand, clock) {
  if (!props) return;
  props.sparks.visible = !!hand;
  if (!hand) return;
  hand.getWorldPosition(tmp);
  const at = /** @type {THREE.BufferAttribute} */ (props.sparks.geometry.getAttribute('position'));
  for (let i = 0; i < at.count; i++) {
    const a = clock * 7 + i * 1.7, r = 0.08 + ((i * 0.37 + clock * 0.9) % 1) * 0.3;
    at.setXYZ(i, tmp.x + Math.cos(a) * r, tmp.y + Math.sin(a * 1.3) * r * 0.8 + 0.05, tmp.z + Math.sin(a) * r);
  }
  at.needsUpdate = true;
}

/* ---------------- the visit ---------------- */

/** @param {string} id the student he collects */
export function startPrincipal(id) {
  pushLog(t('log.principal', { name: name(id) }));
  const g = world.students[id];
  S.principalSeq = { id, phase: 'waiting', t: 0, clock: 0, startX: g.position.x, startZ: g.position.z, path: [], from: { x: 0, y: 0, z: 0 } };
  if (world.principal) {
    beginPrincipalWalk();
    return;
  }
  pushLog(t('log.principalDelayed'));
  const seq = S.principalSeq;
  // A download that stalls must never freeze the class: after PRINCIPAL_WAIT_MS the student
  // goes to the office on their own, exactly as when the download fails outright.
  let settled = false;
  /** @param {unknown} err */
  const giveUp = (err) => {
    if (settled || S.principalSeq !== seq) return;
    settled = true;
    console.warn('Principal model unavailable:', err);
    finishPrincipal('log.principalNoShow');
  };
  const timer = setTimeout(() => giveUp(new Error('timed out after ' + PRINCIPAL_WAIT_MS + ' ms')), PRINCIPAL_WAIT_MS);
  ensurePrincipal().then(() => {
    clearTimeout(timer);
    if (settled || S.principalSeq !== seq) return;
    settled = true;
    beginPrincipalWalk();
  }, (err) => {
    clearTimeout(timer);
    giveUp(err);
  });
}

// Beside the student's chair, in the aisle on the side nearer the middle of the room.
/** @param {{startX: number, startZ: number}} seq */
function besideChair(seq) {
  return { x: seq.startX + (seq.startX > 0 ? -0.8 : 0.8), z: seq.startZ + 0.1 };
}

function beginPrincipalWalk() {
  const seq = S.principalSeq;
  if (!seq) return;
  const p = world.principal;
  if (!p) {
    finishPrincipal('log.principalNoShow');
    return;
  }
  if (!props) props = build();
  p.visible = true;
  p.position.set(DOOR.x, 0, DOOR.z);
  p.rotation.set(0, Math.PI, 0);
  setWalking(p, true);
  const beside = besideChair(seq);
  seq.phase = 'walkIn';
  seq.t = 0;
  // in at the door, along the back of the room, and up the aisle to the student
  seq.path = [{ x: beside.x, z: BEHIND_DESKS }, beside];
}

function finishPrincipal(logKey = 'log.principalDone') {
  const seq = S.principalSeq;
  if (!seq) return;
  const g = world.students[seq.id];
  g.visible = false;
  g.rotation.set(0, 0, 0);
  g.scale.setScalar(1);
  if (world.principal) {
    world.principal.visible = false;
    setWalking(world.principal, false);
  }
  showPit(0, 0);
  showSparks(null, 0);
  pushLog(t(logKey, { name: name(seq.id) }));
  S.principalSeq = null;
  S.pitHeld = false;
  if (S.running) requestLook();
}

/** Puts everything the visit brings with it away (a new period). */
export function resetPrincipal() {
  S.pitHeld = false;
  showPit(0, 0);
  showSparks(null, 0);
  if (world.principal) world.principal.visible = false;
  // (a student he was halfway through with is their own size and the right way up again)
  for (const g of Object.values(world.students)) g.scale.setScalar(1);
}

// Walks him along his path at `speed`; true once he has got to the end of it.
/** @param {THREE.Object3D} p @param {Point[]} path @param {number} speed @param {number} dt */
export function walkAlong(p, path, speed, dt) {
  let left = speed * dt;
  while (left > 0 && path.length) {
    const next = path[0];
    const dx = next.x - p.position.x, dz = next.z - p.position.z, dist = Math.hypot(dx, dz);
    if (dist <= left) {
      p.position.x = next.x;
      p.position.z = next.z;
      path.shift();
      left -= dist;
    } else {
      p.position.x += (dx / dist) * left;
      p.position.z += (dz / dist) * left;
      p.rotation.y = Math.atan2(dx, dz);
      left = 0;
    }
  }
  return !path.length;
}

/** @param {THREE.Object3D} p @param {number} x @param {number} z */
function face(p, x, z) {
  p.rotation.y = Math.atan2(x - p.position.x, z - p.position.z);
}

const shoulder = new THREE.Vector3(), hips = new THREE.Vector3();
const yawQ = new THREE.Quaternion(), tipQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), ACROSS = new THREE.Vector3(1, 0, 0);

// The student, slung over his left shoulder: face down, head behind him, legs kicking in front.
/** @param {THREE.Object3D} p @param {THREE.Object3D} g @param {number} k how far up they have been hoisted, 0 to 1 @param {number} clock @param {{x: number, y: number, z: number}} from where they sat */
function carry(p, g, k, clock, from) {
  const J = partsOf(p).joints;
  J.UpperArmL.getWorldPosition(shoulder);
  shoulder.y += 0.1;
  // lying across the shoulder: turned to face the way he came from, and tipped right over
  yawQ.setFromAxisAngle(UP, p.rotation.y + Math.PI);
  tipQ.setFromAxisAngle(ACROSS, 1.45 * k);
  g.quaternion.copy(yawQ).multiply(tipQ);
  // put their hips on the shoulder (wherever tipping them over has swung their hips to)
  g.position.set(0, 0, 0);
  g.updateMatrixWorld(true);
  partsOf(g).joints.Hips.getWorldPosition(hips);
  const e = k * k * (3 - 2 * k);
  g.position.set(from.x + (shoulder.x - hips.x - from.x) * e, from.y + (shoulder.y - hips.y - from.y) * e, from.z + (shoulder.z - hips.z - from.z) * e);
  kick(g, clock);
  // his arm round their legs
  J.UpperArmL.rotation.set(-2.5, 0, 0.35);
  J.LowerArmL.rotation.set(-1.0, 0, 0);
}

// A student who is not going quietly: legs kicking, arms flailing.
/** @param {THREE.Object3D} g @param {number} clock */
function kick(g, clock) {
  const J = partsOf(g).joints;
  for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
    J['UpperLeg' + side].rotation.x = -0.5 + Math.sin(clock * 11) * way * 0.7;
    J['LowerLeg' + side].rotation.x = 0.5 + Math.sin(clock * 11 + 1) * way * 0.4;
    J['UpperArm' + side].rotation.set(-2.6 + Math.sin(clock * 9 + way) * 0.5, 0, way * -0.4);
  }
}

// Wizardry. `both`: with both hands (the student is no longer in one of them). The right hand
// draws big circles in the air, he rises on his toes and comes down, and leans into it.
/** @param {THREE.Object3D} p @param {number} clock @param {boolean} both */
function conjure(p, clock, both) {
  const J = partsOf(p).joints;
  const a = clock * 5.5;
  J.UpperArmR.rotation.set(-2.3 + Math.sin(a) * 0.55, 0, -0.5 + Math.cos(a) * 0.5);
  J.LowerArmR.rotation.set(-0.5 - Math.sin(a * 2) * 0.3, 0, 0);
  if (both) {
    J.UpperArmL.rotation.set(-2.3 + Math.sin(a + Math.PI) * 0.55, 0, 0.5 - Math.cos(a + Math.PI) * 0.5);
    J.LowerArmL.rotation.set(-0.5 - Math.sin(a * 2 + 1) * 0.3, 0, 0);
  }
  J.Spine.rotation.x = -0.12 + Math.sin(a * 0.5) * 0.1;
  p.position.y = Math.abs(Math.sin(clock * 4)) * 0.07;
}

// The teacher is free to walk about and look where they like while he works: only as he comes
// in are their eyes brought round to him. Nobody stands on the trap itself (they are stepped off
// it as he carries the student over). And anyone near the pit while it is open stays exactly
// where they are, watching it, until the floor has closed again.
/** @param {import('./session.js').PrincipalVisit} seq @param {{x: number, z: number}} at @param {number} dt */
function watch(seq, at, dt) {
  const open = seq.phase === 'open' || seq.phase === 'toss' || seq.phase === 'sink' || seq.phase === 'close';
  const px = player.x - MID.x, pz = player.z - MID.z, away = Math.hypot(px, pz);
  if ((open || seq.phase === 'carry') && away < OFF_THE_TRAP && !player.seated) {
    // (straight out from the pit; from dead centre, toward the middle of the room)
    const ux = away > 0.01 ? px / away : -0.7, uz = away > 0.01 ? pz / away : -0.7;
    const step = Math.min(OFF_THE_TRAP - away, 2.5 * dt);
    player.x = Math.max(-ROOM.halfWidth + 0.5, Math.min(ROOM.halfWidth - 0.5, player.x + ux * step));
    player.z = Math.max(ROOM.frontZ + 0.7, Math.min(ROOM.backZ - 0.7, player.z + uz * step));
  }
  if (!open) S.pitHeld = false;
  else if (!S.pitHeld && away < TOO_CLOSE && !player.seated) {
    S.pitHeld = true;
    pushLog(t('log.pitHeld'));
  }
  const to = S.pitHeld ? MID : at;
  if (!S.pitHeld && seq.clock > GLANCE) return;
  const dx = to.x - player.x, dz = to.z - player.z;
  if (Math.hypot(dx, dz) > 0.5) {
    const want = Math.atan2(-dx, -dz);
    let turn = want - player.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    player.yaw += turn * Math.min(1, TURN * dt);
    player.pitch += ((S.pitHeld ? -0.3 : -0.12) - player.pitch) * Math.min(1, TURN * dt);
  }
}

/** @param {number} dt */
export function updatePrincipal(dt) {
  const seq = S.principalSeq;
  const p = world.principal;
  // he only walks once his model is here (the visit waits for it, or goes on without him)
  if (!seq || !p || seq.phase === 'waiting' || S.paused) return;
  const g = world.students[seq.id];
  seq.t += dt;
  seq.clock += dt;
  partsOf(p).mixer.update(dt);
  // (the walk sets how far his arms swing; everything else about them is put back to rest here)
  p.position.y = 0;
  for (const side of ['L', 'R']) {
    partsOf(p).joints['UpperArm' + side].rotation.y = 0;
    partsOf(p).joints['UpperArm' + side].rotation.z = 0;
  }
  partsOf(p).joints.Spine.rotation.x = characterData(p).walking ? 0.06 : 0;
  const pitAt = MID;
  watch(seq, p.position, dt);
  const next = (/** @type {import('./session.js').PrincipalVisit['phase']} */ phase) => { seq.phase = phase; seq.t = 0; };

  if (seq.phase === 'walkIn') {
    if (walkAlong(p, seq.path, BRISK, dt)) {
      setWalking(p, false);
      next('grab');
    }
  } else if (seq.phase === 'grab') {
    face(p, g.position.x, g.position.z);
    if (seq.t > SECONDS.grab) {
      seq.from = { x: g.position.x, y: g.position.y, z: g.position.z };
      // (picked up without a sound of its own: the made-up yelp that used to go with it is gone.
      // What they had to say about it they said when he was called, in their own voice)
      next('hoist');
    }
  } else if (seq.phase === 'hoist') {
    carry(p, g, Math.min(1, seq.t / SECONDS.hoist), seq.clock, seq.from);
    if (seq.t > SECONDS.hoist) {
      setWalking(p, true);
      // back down the aisle, along the back of the room, to the corner
      seq.path = [{ x: p.position.x, z: BEHIND_DESKS }, { ...CAST_AT }];
      next('carry');
    }
  } else if (seq.phase === 'carry') {
    const there = walkAlong(p, seq.path, BRISK, dt);
    carry(p, g, 1, seq.clock, seq.from);
    if (there) {
      setWalking(p, false);
      face(p, MID.x, MID.z);
      // (his magic: the portal opening, the owner's own sound for it, which builds for two
      // seconds and breaks as the floor stands open, 2.2 s in, and rings on under what follows.
      // Then what is under the floor: the lava and the portal's hum, from the moment it gives)
      play('pitOpen', { from: pitAt });
      next('open');
    }
  } else if (seq.phase === 'open') {
    const k = seq.t / SECONDS.open;
    face(p, MID.x, MID.z);
    conjure(p, seq.clock, false);
    carry(p, g, 1, seq.clock, seq.from);
    showSparks(partsOf(p).hand, seq.clock);
    // the floor holds for the first of it, then gives
    const open = Math.max(0, Math.min(1, (k - 0.35) / 0.5));
    showPit(open * open, seq.clock);
    if (k >= 1) {
      seq.from = { x: g.position.x, y: g.position.y, z: g.position.z };
      // (all the way down: a little higher or lower for whose voice it is)
      play('pitScream', { from: pitAt, who: seq.id, pitch: voicePitch(seq.id), rate: Math.max(0.9, Math.min(1.15, voicePitch(seq.id) / 150)) });
      next('toss');
    }
  } else if (seq.phase === 'toss') {
    // off the shoulder, up, over and down into the middle of it
    const k = Math.min(1, seq.t / SECONDS.toss);
    showSparks(null, 0);
    showPit(1, seq.clock);
    const J = partsOf(p).joints;
    J.UpperArmL.rotation.set(-1.4 + k * 0.6, 0, 0.2);
    J.UpperArmR.rotation.set(-1.4 + k * 0.6, 0, -0.2);
    g.position.set(seq.from.x + (MID.x - seq.from.x) * k, seq.from.y + (0.2 - seq.from.y) * k + Math.sin(k * Math.PI) * 0.9, seq.from.z + (MID.z - seq.from.z) * k);
    g.rotateX(dt * 9);
    kick(g, seq.clock);
    if (k >= 1) next('sink');
  } else if (seq.phase === 'sink') {
    // down the shaft, and under
    const k = Math.min(1, seq.t / SECONDS.sink);
    showPit(1, seq.clock);
    // (into the lava: it sizzles as they go in. The scream is over by now)
    if (k >= SIZZLE_AT && !seq.sizzled) {
      seq.sizzled = true;
      play('sizzle', { from: pitAt });
    }
    g.position.y = 0.2 - k * k * (PIT.depth + 0.9);
    g.rotateX(dt * 6);
    kick(g, seq.clock);
    if (k >= 1) {
      g.visible = false;
      // (under, and still sizzling, with the lava bubbling over them. Then the floor is shut:
      // the portal closing, whose own slam comes 1.75 s in, as the flaps meet at 1.7)
      play('pitShut', { from: pitAt });
      next('close');
    }
  } else if (seq.phase === 'close') {
    const k = seq.t / SECONDS.close;
    conjure(p, seq.clock, true);
    showSparks(partsOf(p).hand, seq.clock);
    const shut = Math.max(0, Math.min(1, (k - 0.25) / 0.6));
    showPit(1 - shut * shut * (3 - 2 * shut), seq.clock);
    if (k >= 1) {
      showPit(0, 0);
      showSparks(null, 0);
      next('tidy');
    }
  } else if (seq.phase === 'tidy') {
    // a moment to straighten his tie
    const J = partsOf(p).joints;
    J.UpperArmR.rotation.set(-1.1, 0, 0.5);
    J.LowerArmR.rotation.set(-1.9, 0, 0);
    if (seq.t > SECONDS.tidy) {
      setWalking(p, true);
      seq.path = [{ x: DOOR.x + 1.2, z: BEHIND_DESKS + 1.4 }, { ...DOOR }];
      next('walkOut');
    }
  } else if (seq.phase === 'walkOut') {
    if (walkAlong(p, seq.path, CALM, dt)) finishPrincipal();
  }
}

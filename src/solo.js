// Steve's flute solo. It is on the regular teacher's sheet, so once attendance is done the game
// asks for it: "Steve, come on up." He walks to the front, the teacher sits down at their desk
// (and is not getting up again until it is over), and he plays. Then: silence. Then the class
// laughs at him. Then the principal comes in with a bag of rotten tomatoes for every student, and
// they all let him have it, the principal too, every tomato knocking Steve about according to
// where it lands. The principal gathers the bags, stops at the door, tells Steve what he is, and
// leaves. Steve goes back to his seat covered in sauce, and stays that way.
import * as THREE from 'three';
import * as R from './rules.js';
import { ROOM, STAGE, STUDENTS } from './data.js';
import { S } from './session.js';
import { ensurePrincipal, scene, world } from './world.js';
import { deskPosition } from './scene.js';
import { partsOf, setWalking } from './characters.js';
import { reachedStage } from './roam.js';
import { walkAlong } from './principal.js';
import { player } from './player.js';
import { callsByVoice, onCallKey, onPhrase } from './call.js';
import { play } from './audio.js';
import { speak } from './voice.js';
import { PRINCIPAL_VOICE } from './clips.js';
import { canvasTexture } from './textures.js';
import { el, setText } from './dom.js';
import { keyLabel } from './keys.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { emit } from './bus.js';

const WHO = 'steve';
/** Seconds each part of it lasts (the walks take as long as they take). */
const SECONDS = { play: 8, hush: 5, laugh: 6, pelt: 18, verdict: 3.6 };
const BETWEEN_ROWS = (ROOM.rowsZ[0] + 0.65 + ROOM.rowsZ[1] - 0.36) / 2;
const DOOR = { x: ROOM.doorX, z: ROOM.backZ - 0.3 };
const DESKS = { x: 0, z: (ROOM.rowsZ[0] + ROOM.rowsZ[1]) / 2 };
const THROW_FROM = { x: 3.3, z: STAGE.z + 1.5 }; // where the principal plants himself to throw
const VERDICT_AT = { x: DOOR.x + 0.2, z: ROOM.backZ - 1.6 };
// about how long the principal takes to get the bags round (he walks it at 3.2 m/s)
const BAGS_TAKE = (Math.hypot(DOOR.x + ROOM.halfWidth - 0.7, DOOR.z - BETWEEN_ROWS) + (ROOM.halfWidth - 0.7) * 2 + Math.hypot(ROOM.halfWidth - 0.7 - THROW_FROM.x, BETWEEN_ROWS - THROW_FROM.z)) / 3.2;
const TOMATOES = 30; // in the air at once, at most
const BLOBS = 60; // splats that stay on him
const SAUCE = new THREE.Color(0xb3160e);

/** @typedef {'off' | 'offer' | 'coming' | 'play' | 'hush' | 'laugh' | 'bags' | 'pelt' | 'collect' | 'verdict' | 'leave' | 'done'} Stage */
/** A tomato in the air. @typedef {{mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, t: number, dur: number, zone: Zone | null}} Flying */
/** Where on him a tomato lands. @typedef {'head' | 'chest' | 'legs' | 'left' | 'right'} Zone */

const show = {
  /** @type {Stage} */
  stage: 'off',
  t: 0, // seconds into this stage
  clock: 0, // seconds into the show
  /** @type {{x: number, z: number}[]} the principal's path */
  path: [],
  /** @type {Map<string, number>} when each thrower throws next (seconds into the pelting), by id ('principal' for him) */
  next: new Map(),
  /** @type {Map<string, number>} each thrower's arm: seconds since they let go */
  arms: new Map(),
  /** @type {Flying[]} */
  flying: [],
  thrown: 0,
  hits: 0,
  // Steve, on his feet under fire: how far he leans (forward +, sideways +), how fast that is
  // changing, how far he has been driven back, and how long he has been down
  lean: { x: 0, z: 0, vx: 0, vz: 0, back: 0, down: 0, fell: 0, side: 0 },
};

/* ---------------- the props ---------------- */

/** @type {{flute: THREE.Object3D, tomatoes: THREE.Mesh[], bags: Map<string, THREE.Object3D>, blobs: THREE.Mesh[], blobMat: THREE.Material, tinted: Map<THREE.Mesh, {was: THREE.Material | THREE.Material[], own: THREE.MeshStandardMaterial, colour: THREE.Color}>} | null} */
let props = null;

function bagLabel() {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#b98a55';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f6efdc';
    ctx.fillRect(w * 0.08, h * 0.3, w * 0.84, h * 0.46);
    ctx.fillStyle = '#b3160e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const words = t('solo.bag').split(' ');
    const half = Math.ceil(words.length / 2);
    ctx.font = `700 ${Math.floor(h * 0.15)}px Fredoka, sans-serif`;
    ctx.fillText(words.slice(0, half).join(' '), w / 2, h * 0.44, w * 0.8);
    ctx.fillText(words.slice(half).join(' '), w / 2, h * 0.62, w * 0.8);
  }, 256, 256);
}

function build() {
  // the flute: silver, as long as his arm, with its keys and its mouthpiece. It lies along x,
  // the end he blows across at the origin, so it can be held at his lips and out to his right
  const silver = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.22, metalness: 0.85 });
  const flute = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.62, 12), silver);
  tube.rotation.z = Math.PI / 2;
  tube.position.x = -0.23;
  flute.add(tube);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 12), silver);
  lip.rotation.z = Math.PI / 2;
  lip.position.x = 0.02;
  flute.add(lip);
  const gold = new THREE.MeshStandardMaterial({ color: 0xe9c25a, roughness: 0.3, metalness: 0.8 });
  for (let i = 0; i < 7; i++) {
    const key = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10), gold);
    key.position.set(-0.12 - i * 0.055, 0.02, 0);
    flute.add(key);
  }
  flute.traverse((o) => { o.raycast = () => {}; });
  flute.visible = false;
  const red = new THREE.MeshStandardMaterial({ color: 0xc81e12, roughness: 0.45 });
  const tomatoGeo = new THREE.SphereGeometry(0.065, 12, 10);
  const tomatoes = Array.from({ length: TOMATOES }, () => {
    const mesh = new THREE.Mesh(tomatoGeo, red);
    mesh.visible = false;
    mesh.raycast = () => {};
    scene.add(mesh);
    return mesh;
  });
  const blobMat = new THREE.MeshStandardMaterial({ color: SAUCE, roughness: 0.3 });
  return { flute, tomatoes, bags: new Map(), blobs: [], blobMat, tinted: new Map() };
}

/** A paper bag of them, on a student's desk. @param {string} id */
function giveBag(id) {
  if (!props || props.bags.has(id)) return;
  const paper = new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.95 });
  const label = new THREE.MeshStandardMaterial({ map: bagLabel(), roughness: 0.95 });
  // (the label on the sides that face the front and the back of the room)
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.14), [paper, paper, paper, paper, label, label]);
  const desk = deskPosition(S.game.seats[id]);
  bag.position.set(desk.x + 0.3, 0.745 + 0.14, desk.z - 0.08);
  bag.rotation.y = (id.length % 3 - 1) * 0.2;
  bag.castShadow = true;
  bag.raycast = () => {};
  scene.add(bag);
  props.bags.set(id, bag);
}

/** @param {string} id */
function takeBag(id) {
  const bag = props && props.bags.get(id);
  if (!props || !bag) return;
  scene.remove(bag);
  props.bags.delete(id);
}

// Sauce on him: a splat stuck where the tomato landed, and everything he has on a shade redder.
/** @param {Zone} zone */
function splatOn(zone) {
  if (!props) return;
  const g = world.students[WHO];
  const parts = partsOf(g);
  if (props.blobs.length < BLOBS) {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.035 + Math.random() * 0.03, 8, 6), props.blobMat);
    const J = parts.joints;
    const side = Math.random() < 0.5 ? 'L' : 'R';
    const r = () => Math.random() - 0.5;
    if (zone === 'head') {
      const ball = parts.headBall;
      const a = r() * 2.2, up = r() * 1.2;
      blob.position.set(Math.sin(a) * ball.radius * 0.95, ball.centreY + up * ball.radius * 0.8, Math.cos(a) * ball.radius * 0.95);
      J.Head.add(blob);
    } else if (zone === 'legs') {
      blob.position.set(r() * 0.04, -0.08 - Math.random() * 0.25, 0.06);
      J['UpperLeg' + side].add(blob);
    } else {
      const x = zone === 'left' ? 0.1 : zone === 'right' ? -0.1 : r() * 0.2;
      blob.position.set(x, 0.08 + Math.random() * 0.24, 0.12);
      J.Spine.add(blob);
    }
    blob.scale.set(1, 1, 0.45);
    blob.raycast = () => {};
    props.blobs.push(blob);
  }
  // everything he has on goes redder. The class shares its materials (everybody's eyes are one
  // white), so he is given copies of his own to stain; and his eyes are left alone
  const share = Math.min(1, show.hits / 45);
  const eyes = new Set();
  for (const eye of parts.face.eyes) eye.group.traverse((o) => eyes.add(o));
  const stained = props.tinted;
  g.traverse((o) => {
    const mesh = /** @type {THREE.Mesh} */ (o);
    const material = /** @type {THREE.MeshStandardMaterial} */ (mesh.material);
    if (!mesh.isMesh || eyes.has(mesh) || !material || !material.isMeshStandardMaterial || material === props?.blobMat) return;
    let mine = stained.get(mesh);
    if (!mine) {
      mine = { was: mesh.material, own: material.clone(), colour: material.color.clone() };
      mesh.material = mine.own;
      stained.set(mesh, mine);
    }
    mine.own.color.copy(mine.colour).lerp(SAUCE, share * 0.6);
  });
}

function cleanUp() {
  if (!props) return;
  for (const [mesh, mine] of props.tinted) {
    mesh.material = mine.was;
    mine.own.dispose();
  }
  props.tinted.clear();
  for (const blob of props.blobs) blob.removeFromParent();
  props.blobs.length = 0;
  for (const id of [...props.bags.keys()]) takeBag(id);
  for (const mesh of props.tomatoes) mesh.visible = false;
  props.flute.removeFromParent();
  props.flute.visible = false;
}

/* ---------------- who throws ---------------- */

function throwers() {
  return STUDENTS.filter((s) => s.id !== WHO && !S.game.students[s.id].removed).map((s) => s.id);
}

/** @param {THREE.Object3D} hand @param {Zone | null} zone null: wide of him */
function launch(hand, zone) {
  if (!props) return;
  const mesh = props.tomatoes.find((m) => !m.visible);
  if (!mesh) return;
  const g = world.students[WHO];
  const from = hand.getWorldPosition(new THREE.Vector3());
  const down = show.lean.down > 0;
  // (when he is down, he is aimed at where he lies)
  const height = down ? 0.25 : zone === 'head' ? 1.2 : zone === 'legs' ? 0.4 : 0.85;
  const to = new THREE.Vector3(g.position.x + (zone === 'left' ? 0.16 : zone === 'right' ? -0.16 : 0), height, g.position.z);
  if (!zone) to.set(g.position.x + (Math.random() - 0.5) * 2.4, 0.03 + Math.random() * 1.6, STAGE.z - 1.3);
  mesh.visible = true;
  mesh.position.copy(from);
  show.flying.push({ mesh, from, to, t: 0, dur: 0.5 + from.distanceTo(to) * 0.07, zone });
  show.thrown++;
}

// A tomato lands on him: it knocks him the way it was going, by where it lands.
/** @param {Zone} zone */
function struck(zone) {
  const L = show.lean;
  show.hits++;
  splatOn(zone);
  if (L.down > 0) return;
  // (he faces the class, and the tomatoes come from there: backward is negative)
  if (zone === 'head') L.vx -= 4.3; // snapped back: over he goes, onto his back
  else if (zone === 'legs') L.vx += 4.6; // his feet go from under him: forward onto his face
  else if (zone === 'chest') { L.vx -= 2.0; L.back = Math.min(1.1, L.back + 0.16); } else L.vz += zone === 'left' ? 4.2 : -4.2; // spun, and down on his side
}

/** @param {number} dt */
function flyTomatoes(dt) {
  for (let i = show.flying.length - 1; i >= 0; i--) {
    const f = show.flying[i];
    f.t += dt;
    const k = Math.min(1, f.t / f.dur);
    f.mesh.position.lerpVectors(f.from, f.to, k);
    f.mesh.position.y += Math.sin(k * Math.PI) * 0.55;
    if (k < 1) continue;
    f.mesh.visible = false;
    show.flying.splice(i, 1);
    play('splat', { from: f.to });
    if (f.zone) struck(f.zone);
  }
}

// Steve, standing there taking it: a body on a spring. Each hit shoves it; past a point it goes
// over, lies there a while, and gets up for more.
/** @param {number} dt */
function stagger(dt) {
  // (in short steps, so he falls the same way however long a frame takes)
  for (let left = dt; left > 1e-6; left -= 1 / 90) sway(Math.min(1 / 90, left));
}

/** @param {number} dt */
function sway(dt) {
  const L = show.lean;
  if (L.down > 0) {
    L.down -= dt;
    // down flat (on his back, his face or his side), then up again over the last half second
    const up = L.down < 0.5 ? 1 - Math.max(0, L.down) / 0.5 : 0;
    const flat = 1.48 * (1 - up);
    L.x += (L.fell * flat - L.x) * Math.min(1, dt * 14);
    L.z += (L.side * flat - L.z) * Math.min(1, dt * 14);
    L.vx = L.vz = 0;
    return;
  }
  L.vx += (-24 * L.x - 4.2 * L.vx) * dt;
  L.vz += (-24 * L.z - 4.2 * L.vz) * dt;
  L.x += L.vx * dt;
  L.z += L.vz * dt;
  L.back = Math.max(0, L.back - dt * 0.25);
  // past the point of no return, whichever way he was going
  const over = Math.abs(L.x) > 0.55 ? 'x' : Math.abs(L.z) > 0.55 ? 'z' : null;
  if (over) {
    L.fell = over === 'x' ? Math.sign(L.x) : 0;
    L.side = over === 'z' ? Math.sign(L.z) : 0;
    L.down = 1.7;
    play('bonk', { from: world.students[WHO].position });
  }
}

/* ---------------- the show ---------------- */

/** @param {Stage} stage */
function go(stage) {
  show.stage = stage;
  show.t = 0;
  emit('rulesChanged');
}

function steveAround() {
  const st = S.game.students[WHO];
  return !!st && !st.removed && !st.detained;
}

/** Attendance is done: next on the sheet is the solo. */
export function offerSolo() {
  if (show.stage !== 'off' || !steveAround() || !S.running) return;
  go('offer');
}

// "Steve, come on up": he leaves whatever he was doing and comes to the front.
function callSteve() {
  const game = S.game;
  if (show.stage !== 'offer' || !steveAround() || S.cutscene) return false;
  const busy = R.atTheDesk(game);
  if (busy) R.dismiss(game, busy);
  if (!R.summon(game, WHO)) return false;
  S.onStage = WHO;
  pushLog(t('log.soloCalled'));
  go('coming');
  return true;
}

/** Whether this student going back to their seat is Steve, leaving the stage after his solo. @param {string} id */
export function soloLeaving(id) {
  return id === WHO && show.stage === 'done';
}

/** Whether calling this student up is calling Steve up for his solo (and if so, does). @param {string} id */
export function soloCall(id) {
  return id === WHO && callSteve();
}

/** @param {string} heard */
function askedUp(heard) {
  const said = heard.toLowerCase();
  return /\bste(ve|ven|phen|eve|v)\b/.test(said) && /\b(come|up|solo|flute|play|stage|front)\b/.test(said);
}

function begin() {
  if (!props) props = build();
  S.show = true;
  S.chairLocked = true;
  show.clock = 0;
  show.thrown = show.hits = 0;
  Object.assign(show.lean, { x: 0, z: 0, vx: 0, vz: 0, back: 0, down: 0, fell: 0, side: 0 });
  const g = world.students[WHO];
  // at his lips: it hangs off his head, just under his mouth, and runs out to his right and a
  // little forward and down, the way a flute is held
  const parts = partsOf(g);
  parts.head.add(props.flute);
  props.flute.visible = true;
  props.flute.position.set(0.03, parts.headBall.centreY - parts.headBall.radius * 0.42, parts.headBall.radius * 0.98);
  props.flute.rotation.set(0, -0.3, 0.12);
  play('flute', { from: g.position, who: WHO, loop: true, dur: SECONDS.play, fadeIn: 1.2, fadeOut: 1.6 });
  go('play');
}

function finish() {
  S.show = false;
  S.chairLocked = false;
  if (world.principal) {
    world.principal.visible = false;
    setWalking(world.principal, false);
  }
  if (props) for (const id of [...props.bags.keys()]) takeBag(id);
  if (props) props.flute.visible = false;
  go('done');
  // (the log says he has gone back to his seat when the rules send him: see soloLeaving)
  if (S.onStage === WHO) {
    R.dismiss(S.game, WHO);
    S.onStage = null;
  }
}

// The teacher's eyes are brought round to where it is happening, for the first moments of each part.
/** @param {{x: number, z: number}} at @param {number} dt */
function lookTo(at, dt) {
  if (show.t > 1.1) return;
  const want = Math.atan2(-(at.x - player.x), -(at.z - player.z));
  const turn = Math.atan2(Math.sin(want - player.yaw), Math.cos(want - player.yaw));
  player.yaw += turn * Math.min(1, 4 * dt);
  player.pitch += (-0.06 - player.pitch) * Math.min(1, 4 * dt);
}

/** @param {THREE.Object3D} p @param {{x: number, z: number}} at */
function face(p, at) {
  p.rotation.y = Math.atan2(at.x - p.position.x, at.z - p.position.z);
}

// Every frame, after the students have been posed (this poses some of them again).
/** @param {number} dt */
export function updateSolo(dt) {
  showPill();
  const stage = show.stage;
  if (stage === 'off' || stage === 'done') {
    if (stage === 'done') poseSauced();
    return;
  }
  if (!S.running || S.game.phase === 'over') return;
  // he is gone, or something has taken the period over: there will be no solo
  if ((stage === 'offer' || stage === 'coming') && (!steveAround() || S.cutscene)) {
    if (S.onStage === WHO) {
      R.dismiss(S.game, WHO);
      S.onStage = null;
    }
    go('off');
    return;
  }
  if (stage === 'offer') return;
  if (stage === 'coming') {
    if (reachedStage(WHO) && player.seated) begin();
    return;
  }
  if (S.paused) return;
  show.t += dt;
  show.clock += dt;
  const g = world.students[WHO];
  const p = world.principal;

  if (stage === 'play') {
    lookTo(g.position, dt);
    posePlaying(g, 1);
    if (show.t >= SECONDS.play) go('hush');
  } else if (stage === 'hush') {
    // he lowers the flute, takes his bow, and waits for the applause
    posePlaying(g, Math.max(0, 1 - show.t / 0.5));
    const bow = Math.max(0, Math.sin(Math.min(1, Math.max(0, (show.t - 0.8) / 1.6)) * Math.PI));
    g.rotation.x = bow * 0.7;
    if (show.t >= SECONDS.hush) {
      // (it goes on, round and round, while the principal comes in and the bags go out)
      play('laughBig', { from: DESKS, loop: true, dur: SECONDS.laugh + BAGS_TAKE, fadeOut: 1.4 });
      go('laugh');
    }
  } else if (stage === 'laugh') {
    lookTo(DESKS, dt);
    laughAtHim();
    droop(g, Math.min(1, show.t / 1.5));
    if (props) props.flute.visible = show.t < 2;
    if (show.t >= SECONDS.laugh) {
      ensurePrincipal();
      const pr = world.principal;
      if (pr) {
        pr.visible = true;
        pr.position.set(DOOR.x, 0, DOOR.z);
        setWalking(pr, true);
      }
      play('knock');
      // in at the door, across the room between the rows (a bag for every desk he passes), and to the front
      show.path = [{ x: -ROOM.halfWidth + 0.7, z: BETWEEN_ROWS }, { x: ROOM.halfWidth - 0.7, z: BETWEEN_ROWS }, { ...THROW_FROM }];
      pushLog(t('log.soloBags'));
      go('bags');
    }
  } else if (stage === 'bags' && p) {
    lookTo(p.position, dt);
    droop(g, 1);
    laughAtHim();
    partsOf(p).mixer.update(dt);
    const there = walkAlong(p, show.path, 3.2, dt);
    for (const id of throwers()) if (Math.abs(deskPosition(S.game.seats[id]).x - p.position.x) < 0.6 && Math.abs(p.position.z - BETWEEN_ROWS) < 0.3) giveBag(id);
    if (there) {
      for (const id of throwers()) giveBag(id);
      setWalking(p, false);
      face(p, g.position);
      show.next.clear();
      for (const id of [...throwers(), 'principal']) show.next.set(id, 0.2 + Math.random() * 1.4);
      go('pelt');
    }
  } else if (stage === 'pelt' && p) {
    lookTo(g.position, dt);
    face(p, g.position);
    pelt(dt, p);
    if (show.t >= SECONDS.pelt && !show.flying.length) {
      setWalking(p, true);
      // back the way he came, sweeping the bags up as he goes
      show.path = [{ x: ROOM.halfWidth - 0.7, z: BETWEEN_ROWS }, { x: -ROOM.halfWidth + 0.7, z: BETWEEN_ROWS }, { ...VERDICT_AT }];
      go('collect');
    }
  } else if (stage === 'collect' && p) {
    lookTo(p.position, dt);
    hold(g, dt);
    partsOf(p).mixer.update(dt);
    const there = walkAlong(p, show.path, 4.2, dt);
    if (props) for (const id of [...props.bags.keys()]) if (Math.abs(deskPosition(S.game.seats[id]).x - p.position.x) < 0.6) takeBag(id);
    if (there) {
      if (props) for (const id of [...props.bags.keys()]) takeBag(id);
      setWalking(p, false);
      go('verdict');
    }
  } else if (stage === 'verdict' && p) {
    // at the door he stops, and turns round
    lookTo(p.position, dt);
    hold(g, dt);
    const turned = Math.min(1, show.t / 0.7);
    const toSteve = Math.atan2(g.position.x - p.position.x, g.position.z - p.position.z);
    p.rotation.y += Math.atan2(Math.sin(toSteve - p.rotation.y), Math.cos(toSteve - p.rotation.y)) * turned;
    if (!show.next.has('said') && show.t > 0.9) {
      show.next.set('said', 1);
      pushLog(t('log.soloVerdict'));
      speak(PRINCIPAL_VOICE, t('solo.verdict'), { priority: 3, slot: 'verdict', from: p.position });
    }
    if (show.t >= SECONDS.verdict) {
      setWalking(p, true);
      show.path = [{ ...DOOR }, { x: DOOR.x, z: ROOM.backZ + 0.8 }];
      go('leave');
    }
  } else if (stage === 'leave' && p) {
    hold(g, dt);
    partsOf(p).mixer.update(dt);
    if (walkAlong(p, show.path, 1.6, dt)) finish();
  } else if (!p) finish();
}

// The eighteen seconds: everybody throws, as fast as they can get them out of the bag.
/** @param {number} dt @param {THREE.Object3D} p the principal */
function pelt(dt, p) {
  const g = world.students[WHO];
  const zones = /** @type {Zone[]} */ (['head', 'chest', 'chest', 'legs', 'left', 'right']);
  if (show.t < SECONDS.pelt) {
    for (const [id, at] of show.next) {
      if (show.t < at) continue;
      show.next.set(id, show.t + 0.9 + Math.random() * 1.6);
      const thrower = id === 'principal' ? p : world.students[id];
      if (!thrower || (id !== 'principal' && S.game.students[id].removed)) continue;
      show.arms.set(id, 0);
      launch(partsOf(thrower).hand, Math.random() < 0.14 ? null : zones[Math.floor(Math.random() * zones.length)]);
    }
  }
  // each thrower's arm: up and over as it goes, then back down
  for (const [id, since] of show.arms) {
    const thrower = id === 'principal' ? p : world.students[id];
    const k = since / 0.45;
    if (thrower && k < 1) {
      const parts = partsOf(thrower);
      parts.arm.rotation.set(-2.7 + k * 2.0, 0, -0.3);
      parts.armBones[1].rotation.set(-1.2 * (1 - k), 0, 0);
    }
    show.arms.set(id, since + dt);
  }
  flyTomatoes(dt);
  stagger(dt);
  hold(g, 0);
}

// Steve as the tomatoes have left him: leaning, driven back, or flat on the floor.
/** @param {THREE.Object3D} g @param {number} dt */
function hold(g, dt) {
  if (dt > 0) {
    flyTomatoes(dt);
    stagger(dt);
  }
  const L = show.lean;
  g.rotation.x = L.x;
  g.rotation.z = L.z;
  g.position.z = STAGE.z - L.back;
  g.position.y = L.down > 0 ? Math.min(0.14, Math.max(Math.abs(L.x), Math.abs(L.z)) * 0.1) : 0;
  const J = partsOf(g).joints;
  // arms up in front of his face, for all the good it does
  for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
    J['UpperArm' + side].rotation.set(L.down > 0 ? -0.4 : -1.9 + Math.sin(show.clock * 12 + way) * 0.15, 0, way * -0.5);
    J['LowerArm' + side].rotation.set(L.down > 0 ? -0.2 : -1.5, 0, 0);
  }
}

// Playing: the flute up at his mouth, held out to one side, and swaying with it. `k` 1 is
// playing; 0 has lowered it again.
/** @param {THREE.Object3D} g @param {number} k */
function posePlaying(g, k) {
  const parts = partsOf(g);
  const J = parts.joints;
  const sway = Math.sin(show.clock * 2.6) * 0.06 * k;
  g.rotation.z = sway;
  // turned a little to his left, so the flute (out to his right) shows to the whole room
  g.rotation.y = 0.45 * k;
  // right arm out to the side with the hand up on the far keys; left arm across his chest with
  // the hand up by his mouth
  J.UpperArmR.rotation.set(-1.25 * k, 0, -1.0 * k);
  J.LowerArmR.rotation.set(-2.0 * k, 0, 0);
  J.UpperArmL.rotation.set(-1.7 * k, 0, -0.75 * k);
  J.LowerArmL.rotation.set(-1.9 * k, 0, 0);
  parts.head.rotation.z = parts.headRest.z - 0.1 * k + sway * 0.5;
  if (props) {
    props.flute.visible = true;
    // lowered again: off his lips and down to his chest
    props.flute.position.y = parts.headBall.centreY - parts.headBall.radius * (0.42 + (1 - k) * 1.6);
  }
}

// After the laughing starts: shoulders down, head down, the flute at his side.
/** @param {THREE.Object3D} g @param {number} k */
function droop(g, k) {
  const parts = partsOf(g);
  parts.head.rotation.x = parts.headRest.x + 0.45 * k;
  parts.joints.Spine.rotation.x = 0.16 * k;
}

// The class, laughing at him: heads back, shoulders going.
function laughAtHim() {
  for (const id of throwers()) {
    const g = world.students[id];
    const parts = partsOf(g);
    const beat = Math.sin(show.clock * 17 + id.length * 1.3);
    parts.head.rotation.x = parts.headRest.x - 0.3 + beat * 0.08;
    parts.joints.Spine.rotation.x = -0.1 + beat * 0.05;
    g.position.y += Math.max(0, beat) * 0.012;
  }
}

// For the rest of the period: he sits there, sauce and all, with his head down.
function poseSauced() {
  if (!props || !props.blobs.length || !S.running) return;
  const g = world.students[WHO];
  if (!g.visible) return;
  const parts = partsOf(g);
  parts.head.rotation.x = parts.headRest.x + 0.3;
}

/* ---------------- what the teacher is told ---------------- */

/** @type {string | null} what the plan wants once the solo has nothing to say (hangman.js) */
let planLine = null;

/** Puts a line in the pill for whenever the solo has none of its own; null takes it out again. @param {string | null} text */
export function setPlanLine(text) {
  planLine = text;
}

function showPill() {
  const stage = show.stage;
  /** @type {string | null} */
  let text = null;
  if (S.running && !S.paused && !S.cutscene && S.game.phase !== 'over') {
    if (stage === 'offer') text = t(callsByVoice() ? 'solo.offerVoice' : 'solo.offerKey', { rollCallKey: keyLabel('rollCall') });
    else if (stage === 'coming' && !player.seated) text = t('solo.sit', { helpKey: keyLabel('help') });
    else if (stage === 'verdict' && show.next.has('said')) text = '“' + t('solo.verdict') + '”';
    else if (stage === 'off' || stage === 'done') text = planLine;
  }
  if (el.showPill.hidden === !!text) el.showPill.hidden = !text;
  if (text) setText(el.showPill, text);
}

/** For tests and diagnostics. */
export function soloNow() {
  return {
    stage: show.stage,
    t: show.t,
    thrown: show.thrown,
    hits: show.hits,
    down: show.lean.down > 0,
    bags: props ? props.bags.size : 0,
    blobs: props ? props.blobs.length : 0,
    locked: !!S.chairLocked,
  };
}

/** A new period: he is clean, and the solo is still to come. */
export function resetSolo() {
  cleanUp();
  show.stage = 'off';
  show.t = show.clock = 0;
  show.path = [];
  show.next.clear();
  show.arms.clear();
  show.flying.length = 0;
  show.thrown = show.hits = 0;
  Object.assign(show.lean, { x: 0, z: 0, vx: 0, vz: 0, back: 0, down: 0, fell: 0, side: 0 });
  S.show = false;
  S.chairLocked = false;
  S.onStage = null;
  showPill();
}

export function setupSolo() {
  // (before the desk's own listeners: "Steve, come on up" is for the solo, not a word at the desk)
  onPhrase((heard) => show.stage === 'offer' && askedUp(heard) && callSteve());
  // without a microphone: the call key, looking at Steve
  onCallKey(() => show.stage === 'offer' && S.aim.studentId === WHO && callSteve());
}

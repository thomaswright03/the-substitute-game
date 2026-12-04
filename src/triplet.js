// An easter egg. Say "Triple T is in the house" out loud and he is. First the lights: they
// stutter and die, and the room is left with its own heartbeat. Then a drum in the corridor,
// three beats, nearer each time, and the door shaking with it; a bat dragged up to the door;
// a long quiet, one frightened voice, and a longer quiet. Then no door. A wooden fellow
// with a bat and eyes like coals comes through where it was, the class scatters in the dark,
// and he lays everyone out one by one, the teacher last. There is no winning this period.
// There is no stopping it either: from the moment his name is said the game cannot be paused or
// started again, and the period's clock goes on running under him. It ends with the teacher on
// the floor, or with the bell, whichever comes first (and a period that gets to its bell is a
// period that got to its bell). On a day of the school week when he comes unasked he is only
// passing through, and none of that holds: unless he is named while he is there, or shot at.
// He is made here, in code, like everyone else.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S, frozen, name, teacherFree } from './session.js';
import { camera, flashPose, scene, world } from './world.js';
import { EYE_HEIGHT, player } from './player.js';
import { doorObject } from './decor.js';
import { setBoardScrawl } from './scene.js';
import { darken } from './dark.js';
import { hauntProtest } from './protest.js';
import { onPhrase } from './call.js';
import { saidTripleT } from './hearing.js';
import { gentleFlashes } from './flashes.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { play, setLoop, stopLoop } from './audio.js';
import { silenceVoices, voiceBusy, voicePitch } from './voice.js';
import { studentReacts } from './shout.js';
import { emit } from './bus.js';
import { el, restartAnimation } from './dom.js';
import { callOff, charging, newHunt, stepHunt } from './hunt.js';
import { DOORWAY, barDoor, bolting, boltForDoor, isDashing, turnBack } from './roam.js';

// (How he goes about the class, who he is after and when the bat comes down, is hunt.js.)
// the end, in seconds from the last student going down
const STARES = 12; // he stands where he is and looks at you, eyes lit
// ...then fifteen seconds of dark, counted from the moment his eyes begin to fail:
const WINDS_DOWN = 3; // the eyes run down like a generator with its fuel cut
const FOOTSTEPS = [3, 4, 5, 6, 7]; // somebody walking, unhurried, and not away
const BREATHING = 7; // somebody breathing, nearer than the footsteps were: five seconds of it
const BREATH_LEVEL = 0.5; // ...at half the loudness of the recording, which was too much of it
const DARK = 15; // (the last three seconds of it are silence)
const EYES_BACK = STARES + DARK; // and then two eyes, a hand's breadth from yours
const EYES = 1; // how brightly they burn. No brighter: past this the screen turns a hot red to orange, and they are red
const BAT_LANDS = EYES_BACK + 0.95;
const FACE_TO_FACE = 0.85; // metres
// the build-up, in seconds from the words being said
const LIGHTS_OUT = 1.7; // the lights stop stuttering and stay off
const BLINKS = [0.0, 0.14, 0.5, 0.62, 1.0, 1.1, 1.45, 1.55]; // off, on, off, on... (slow enough to be safe to watch)
const TURNS = [0.5, 1.0, 1.45]; // each time the lights drop, more of the crowd outside has become him
const DRUMS = [[3.6, 0.2], [4.8, 0.55], [6.0, 1]]; // when his drum is heard, and how near it sounds
const BAT_DRAGS = 6.7; // after the last drum: a bat, dragged along the corridor floor to the door (two seconds of it)
const ASKS = 11.2; // ...and when it stops, nothing, for long enough to hope. Then somebody in the class finds their voice
const SAYS = [1.2, 3.5]; // seconds it takes them to get it out: at the least, and at the most
const FLINCH = 0.55; // seconds he takes to rock back from something that has hit him, and come upright again
const GLANCE = 1.1; // seconds he takes to turn and look at whoever threw something at him, and turn back
const HEART = 1.6; // how loud the heartbeat is played, as a share of its recording (the owner: it wants turning up)
const TURNS_TO_LOOK = 7; // how briskly he turns to keep his eyes on the teacher (the share of the way he closes each second, compounded): quick, and never a snap
const TILT_MOST = 0.42; // radians: the most he leans back, or forward, to look the teacher in the eye
const EYE_LINE = 1.27; // metres: how high his own eyes are
// The music under it, for as long as he is laying the class out (a recording that goes round:
// assets/sfx/tripleTMusic.mp3, the owner's choice). It comes up over two seconds once the door
// has gone, sits at six tenths of its recording (under the heartbeat, the voices and the bat),
// and goes over two and a half when the last of them is down, or he is shot, or he leaves:
// what comes after that is his eyes on the teacher, and is better with nothing under it.
const MUSIC = 'tripleTMusic';
const MUSIC_LEVEL = 0.6, MUSIC_IN = 2, MUSIC_OUT = 2.5;
// His eyes coming back, a hand's breadth from the teacher's: the jumpscare (a recording, the
// owner's choice: assets/sfx/jumpscare.mp3). It is played over everything, as the yell is: at 1.8
// times its recording, with every other sound of the period turned down to a tenth under it.
const SCARE_LEVEL = 1.8, SCARE_DUCKS = 0.1;
// The doorway, once the door has gone. Now and then one of the class makes a run for it, to get
// out; and as they get near it he is standing in it, facing in, though he was across the room a
// moment before. Nobody sees him go there: he moves only when the teacher has in view neither
// where he is nor the doorway. While they are watching, whoever ran for it stands short of it and
// waits for their chance, and in the end gives it up. When he is there they stop dead, and run
// back into the room. Nobody is laid out for it (he is not near enough: they stop short); he
// stands there a while, and carries on from there.
const DOOR_SPOT = { x: ROOM.doorX, z: ROOM.backZ - 0.35 };
const RUNS = [5, 12]; // seconds from the door going to the first run for it (and from one to the next: at random, between the two)
const RUNS_MOST = 2; // no more than this many in a visit
const GETS_NEAR = 1.6; // metres short of as near as they will go (DOORWAY, 1.5 m inside the door): as near as they get before he is in it
const DARES = 5; // seconds they wait short of it for their chance, if the teacher is watching the whole time
const KEEPS = 3; // seconds he stands in the doorway, facing in, before he carries on
const SKIDS = 0.4; // seconds whoever ran for it stops dead, when he is in it
const FIGURE = 1.15; // metres: how far round the middle of him (or of where he would be) counts as him, for whether he is in view
const HUSH = 4; // ...and after their last word, nothing at all for this long: not even a heartbeat. Then the door goes

/**
 * @typedef {object} Visit
 * @property {'knock' | 'hunting' | 'teacher' | 'done' | 'leaving'} act ('leaving': on a day of the school week he goes again by himself, the way he came)
 * @property {boolean} named his name was said (or he has been shot at): he is here for the teacher, he is not leaving, the clock runs and nothing pauses it
 * @property {boolean} refused a pause has been asked for, and the teacher told there is none
 * @property {number} hunted seconds he has been going round the class
 * @property {Record<string, number>} near seconds he has spent near each student still on their feet
 * @property {number} t seconds into this act
 * @property {number} was `t` a frame ago
 * @property {number} beat seconds until the next heartbeat
 * @property {number} lit seconds of light left: a lamp gasping, or the flash of a blow landing
 * @property {number} gasp seconds until a lamp next tries to come back on
 * @property {number} pulse how brightly the corridor glows behind the door, fading
 * @property {number} kick when the door goes, in seconds from the words: not known until whoever speaks up has finished
 * @property {import('./hunt.js').Hunt | null} hunt his way round the class, once he is in the room
 * @property {THREE.MeshStandardMaterial} eyes
 * @property {THREE.PointLight} glow the light he brings with him
 * @property {THREE.PointLight} torch the light under his chin, for the last look you get at him
 * @property {THREE.Group} body
 * @property {THREE.Object3D} batArm
 * @property {THREE.Object3D[]} legs
 * @property {number} swing seconds left of a swing of the bat
 * @property {number} flinch seconds left of rocking back from a hit
 * @property {number} glance seconds left of turning to look at the teacher, who has thrown something at him
 * @property {{id: string, waited: number} | null} run whoever is making a run for the doorway, and how long they have stood short of it
 * @property {number} runIn seconds until somebody next makes a run for it
 * @property {number} runs how many have this visit
 * @property {number} inDoor how many times he has been in the doorway for one
 * @property {number} tilt how far he is leaning to look the teacher in the eye (radians: back is negative)
 * @property {number} drum seconds until the next "tung tung tung"
 * @property {{v: THREE.Vector3, spin: number} | null} door the door's flight across the room
 * @property {number} music how far up the music under the hunt is, 0 to 1
 */
/** @type {Visit | null} */
let visit = null;
// his name has been said, and he hasn't come yet
let owed = false;

/** @param {number} colour @param {number} [roughness] */
const mat = (colour, roughness = 0.7) => new THREE.MeshStandardMaterial({ color: colour, roughness });

// A log on legs: bark-brown body with a paler face cut into it, a deadpan stare, thin limbs,
// and a bat that has seen use.
function build() {
  const g = new THREE.Group();
  g.name = 'tripleT';
  g.rotation.order = 'YXZ';
  const wood = mat(0x9a6a3c), pale = mat(0xd9b07a, 0.6), dark = mat(0x4a2f1d);
  /** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} m @param {number} x @param {number} y @param {number} z */
  const add = (parent, geo, m, x, y, z) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(g, new THREE.CylinderGeometry(0.2, 0.23, 0.95, 20), wood, 0, 1.0, 0);
  add(g, new THREE.SphereGeometry(0.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), wood, 0, 1.475, 0);
  // the face: a pale oval, two wide eyes that never blink, and a flat little mouth
  add(g, new THREE.SphereGeometry(0.17, 20, 14), pale, 0, 1.2, 0.09).scale.set(1, 1.25, 0.6);
  // (red, always: lit from inside, so they show when nothing else in the room does)
  const eyes = new THREE.MeshStandardMaterial({ color: 0x3a0000, roughness: 0.3, emissive: new THREE.Color(1, 0, 0), emissiveIntensity: EYES });
  for (const side of [-1, 1]) {
    add(g, new THREE.SphereGeometry(0.052, 14, 12), eyes, side * 0.07, 1.27, 0.19);
    add(g, new THREE.SphereGeometry(0.024, 10, 8), mat(0x0b0b0b, 0.2), side * 0.07, 1.27, 0.235);
  }
  add(g, new THREE.BoxGeometry(0.07, 0.014, 0.02), dark, 0, 1.12, 0.2);
  // legs
  const legs = [-1, 1].map((side) => {
    const hip = new THREE.Object3D();
    hip.position.set(side * 0.09, 0.55, 0);
    add(hip, new THREE.CapsuleGeometry(0.03, 0.46, 4, 8), dark, 0, -0.25, 0);
    add(hip, new THREE.CapsuleGeometry(0.045, 0.1, 4, 8).rotateX(Math.PI / 2), mat(0x25262b), 0, -0.52, 0.04);
    g.add(hip);
    return hip;
  });
  // arms: one swinging free, one with the bat
  const idle = new THREE.Object3D();
  idle.position.set(-0.22, 1.2, 0);
  add(idle, new THREE.CapsuleGeometry(0.026, 0.42, 4, 8), dark, 0, -0.22, 0);
  idle.rotation.z = -0.25;
  const batArm = new THREE.Object3D();
  batArm.position.set(0.22, 1.2, 0);
  add(batArm, new THREE.CapsuleGeometry(0.026, 0.42, 4, 8), dark, 0, -0.22, 0);
  add(batArm, new THREE.CylinderGeometry(0.055, 0.022, 0.8, 12), mat(0xe2c08a, 0.5), 0, -0.46, 0.36).rotation.x = Math.PI / 2 - 0.25;
  batArm.rotation.z = 0.2;
  g.add(idle, batArm);
  // the only light he needs: the colour of a brake light, at his back, so that what comes at
  // you is a shape with two eyes in it
  const glow = new THREE.PointLight(0xff2a14, 0, 9, 1.4);
  glow.position.set(0, 1.9, -0.7);
  glow.userData.own = true; // (it stays lit when the room's lights go: dark.js)
  g.add(glow);
  // ...and one for the very end, held under his chin like a torch at a campfire: when the eyes
  // come back on, the face comes with them
  const torch = new THREE.PointLight(0xff4a2a, 0, 3.2, 1.5);
  torch.position.set(0, 0.8, 0.5);
  torch.userData.own = true;
  g.add(torch);
  return { body: g, batArm, legs, eyes, glow, torch };
}

/**
 * He is on his way: the words were said (or, with no microphone, his name was drummed out on the
 * keys); or, `uninvited`, it is the day of the school week when he comes whether they are or not.
 * Said while he is already here unasked, they change his mind about leaving.
 * @param {boolean} [uninvited]
 */
export function summonTripleT(uninvited = false) {
  owed = false;
  if (visit) {
    if (!uninvited && !visit.named && S.cutscene === 'tripleT' && S.running) {
      visit.named = true;
      // (on his way out: he turns round)
      if (visit.act === 'leaving') {
        visit.act = 'hunting';
        visit.t = 0;
      }
      pushLog(t('log.tripleTNamed'));
    }
    return;
  }
  // (on the days of the school week before he is heard of, his name is only a name)
  if (!S.running || S.cutscene || !R.has(S.game, 'tripleT')) return;
  const made = build();
  made.body.position.set(ROOM.doorX, 0, ROOM.backZ + 1.2);
  made.body.rotation.y = Math.PI;
  scene.add(made.body);
  visit = { act: 'knock', named: !uninvited, refused: false, t: 0, was: -1, beat: 0, lit: 0, gasp: 2, pulse: 0, kick: Infinity, hunt: null, ...made, swing: 0, tilt: 0, flinch: 0, glance: 0, drum: 0, door: null, hunted: 0, near: {}, music: 0, run: null, runIn: RUNS[0], runs: 0, inDoor: 0 };
  S.cutscene = 'tripleT';
  // (from here until he has gone, nobody goes out of the door: it is his)
  barDoor(true);
  R.noteVisitor(S.game, 'tripleT'); // (the breakdown at the end of the period counts him)
  S.dreading = true; // nobody moves
  S.floored = new Set();
  pushLog(t('log.tripleTHeard'));
  emit('rulesChanged');
}

/** Everybody who is still on their feet, and where. */
function standing() {
  const up = [];
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    if (S.floored.has(s.id) || S.game.students[s.id].removed || !g.visible) continue;
    up.push({ id: s.id, x: g.position.x, z: g.position.z });
  }
  return up;
}

// The build-up: the lights fail, the dark settles, and something comes down the corridor.
/** @param {Visit} v @param {number} dt */
function omen(v, dt) {
  /** @param {number} time */
  const reached = (time) => v.was < time && v.t >= time;
  const leaf = doorObject();
  // the lights stutter (a slow fade for anyone who has switched flashing lights off, or asked their device for less motion)...
  if (v.t < LIGHTS_OUT) {
    if (gentleFlashes()) darken(0.9 * (v.t / LIGHTS_OUT));
    else {
      darken(BLINKS.filter((at) => at <= v.t).length % 2 ? 0.88 : 0.25 * (v.t / LIGHTS_OUT));
      if (BLINKS.some(reached)) play('flicker');
    }
  } else darken(0.95);
  // ...and go out
  if (reached(LIGHTS_OUT)) {
    play('powerDown');
    pushLog(t('log.tripleTDark'));
    el.hitVignette.classList.add('dread');
    el.stage.classList.add('cutscene'); // (nothing on the sheet matters now)
    setBoardScrawl(true);
  }
  if (reached(LIGHTS_OUT + 0.7)) play('drone');
  // a heart, somebody's, getting faster (and stopping dead for the last of it)
  v.beat -= dt;
  if (v.t > LIGHTS_OUT + 0.5 && v.beat <= 0 && v.kick === Infinity) {
    play('heartbeat', { level: HEART });
    v.beat = Math.max(0.5, 1.1 - (v.t - LIGHTS_OUT) * 0.11);
  }
  // his drum in the corridor, nearer every time; the door shakes and red shows round its edges
  for (const [at, near] of DRUMS) {
    if (!reached(at)) continue;
    play('tungFar', { loud: near });
    v.pulse = 0.4 + near * 0.6;
    if (near >= 1) restartAnimation(el.stage, 'hit');
  }
  v.pulse = Math.max(0, v.pulse - dt * 1.1);
  v.glow.intensity = v.pulse * 26;
  if (leaf && !leaf.userData.broken) leaf.rotation.y = Math.sin(v.t * 75) * 0.035 * v.pulse;
  if (reached(BAT_DRAGS)) play('batDrag');
  // the scraping stops at the door, and nothing happens. Then one of them says it: whoever is
  // still in the room (not one who has left it, or been shot)
  if (reached(ASKS)) {
    const here = STUDENTS.filter((s) => !S.game.students[s.id].removed && world.students[s.id].visible);
    if (here.length) studentReacts(here[Math.floor(Math.random() * here.length)].id, 'tripleT');
  }
  // and from their last word, four seconds of nothing at all, before the door goes
  if (v.kick === Infinity && (v.t >= ASKS + SAYS[1] || (v.t >= ASKS + SAYS[0] && !voiceBusy()))) v.kick = v.t + HUSH;
  if (v.t < v.kick) return;
  v.act = 'hunting';
  v.t = 0;
  v.lit = 0.45;
  v.hunt = newHunt(v.body.position.x, v.body.position.z); // (with a moment in the doorway first, to be looked at)
  // (on a day of the school week he is in the room for a quarter of a minute, and gets to two or
  // three of them: the rest do not stand and watch him do it. They run for as long as he is there)
  v.hunt.threat.restless = S.game.tuning.tripleTStays > 0;
  S.dreading = false;
  if (leaf) {
    leaf.rotation.y = 0;
    leaf.userData.broken = true;
    v.door = { v: new THREE.Vector3(0.6, 2.2, -5.5), spin: 5 };
  }
  // (one sound for the door: the explosion. The sting that used to go with it is kept for the
  // two moments that have nothing else: a round finding him, and his eyes coming back)
  play('doorBlast');
  restartAnimation(el.stage, 'hit');
  pushLog(t('log.tripleTEnters'));
}

// His eyes are on the teacher, and stay on them: he turns to face wherever they are, and leans
// to look them in the eye (up at one who is standing, level at one sitting down, down at one who
// has come right up to him). He comes round to it quickly and smoothly, never at a snap, and
// follows as they walk about.
/** @param {Visit} v @param {number} dt */
function stare(v, dt) {
  const dx = player.x - v.body.position.x, dz = player.z - v.body.position.z;
  const closes = 1 - Math.exp(-TURNS_TO_LOOK * dt);
  // (the short way round)
  const off = Math.atan2(dx, dz) - v.body.rotation.y;
  v.body.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * closes;
  const up = Math.atan2(player.eye - EYE_LINE * v.body.scale.y, Math.max(0.3, Math.hypot(dx, dz)));
  v.tilt += (Math.max(-TILT_MOST, Math.min(TILT_MOST, -up)) - v.tilt) * closes;
}

// The teacher's turn. He doesn't come for you: he stands where he is and looks at you, for a
// long time. Then his eyes run down and go out, and the room with them, and there is nothing to
// see or hear at all. And then the eyes are back, and they are right in front of yours. From the
// moment he turns to the teacher until the last of the light has gone out of his eyes, they do
// not leave the teacher.
/** @param {Visit} v @param {number} dt */
function lastOne(v, dt) {
  /** @param {number} time */
  const reached = (time) => v.was < time && v.t >= time;
  if (v.t < STARES) {
    // wherever you go, he is looking at you
    stare(v, dt);
    v.eyes.emissiveIntensity = EYES;
    v.glow.intensity = 9;
    darken(0.94);
    return;
  }
  if (v.t < EYES_BACK) {
    if (reached(STARES)) {
      el.stage.classList.add('blackout');
      play('generator');
      silenceVoices();
      pushLog(t('log.tripleTEyes'));
    }
    // they stutter on the way down, as the note of the generator drops
    const dark = v.t - STARES;
    const left = Math.max(0, 1 - dark / WINDS_DOWN);
    v.eyes.emissiveIntensity = EYES * left * (left > 0 && Math.sin(v.t * 31) > 0.72 ? 0.25 : 1);
    v.glow.intensity = 9 * left * left;
    darken(left > 0 ? 0.94 + (1 - left) * 0.06 : 1);
    // (two failing eyes, and still they follow: until there is nothing left in them to see by)
    if (left > 0) stare(v, dt);
    if (left <= 0) v.body.visible = false;
    // and in the dark: footsteps, about a second apart; then breathing; then nothing at all
    FOOTSTEPS.forEach((at, i) => { if (reached(STARES + at)) play('footstep', { loud: (i + 1) / FOOTSTEPS.length }); });
    if (reached(STARES + BREATHING)) play('breathing', { level: BREATH_LEVEL });
    return;
  }
  if (reached(EYES_BACK)) {
    // face to face, his eyes level with yours, and nowhere to go
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    player.pitch = 0;
    S.pinned = true;
    v.body.scale.setScalar(EYE_HEIGHT / 1.27);
    v.body.position.set(player.x + fx * FACE_TO_FACE, 0, player.z + fz * FACE_TO_FACE);
    v.body.rotation.set(0, Math.atan2(-fx, -fz), 0);
    v.body.visible = true;
    v.eyes.emissiveIntensity = EYES;
    v.glow.intensity = 0;
    v.torch.intensity = 2.4;
    // (the one sound of it: the sting that used to be here is not played with it)
    play('jumpscare', { level: SCARE_LEVEL, duck: SCARE_DUCKS });
    restartAnimation(el.stage, 'hit');
  }
  if (reached(BAT_LANDS - 0.2)) v.swing = 0.3;
  if (v.t < BAT_LANDS) return;
  v.act = 'done';
  v.t = 0;
  // (the bat, and nothing under it: the recording is the blow)
  play('batHit');
  restartAnimation(el.hitVignette, 'show');
  restartAnimation(el.stage, 'hit');
}

/**
 * Where the teacher's eye is once the bat has landed: on its way to the floor. Called after the
 * camera has been placed for the frame.
 */
export function tripleTCamera() {
  const v = visit;
  if (!v || v.act !== 'done') return;
  const k = Math.min(1, v.t / 0.75);
  const fall = k * k;
  camera.position.y = EYE_HEIGHT - fall * 1.38;
  camera.rotation.x = player.pitch + fall * 0.5;
  camera.rotation.z = fall * 1.3;
  camera.updateMatrixWorld(true);
}

/** @param {number} dt seconds of play since the last frame */
export function updateTripleT(dt) {
  // (his name was said while something else had the room: he comes the moment it is over)
  if (owed && !visit && S.running && !frozen()) {
    owed = false;
    summonTripleT();
  }
  const v = visit;
  if (!v || S.paused) return;
  v.was = v.t;
  v.t += dt;
  // he is outside as well: the protest at the windows is all him now, bats up, watching the
  // teacher, and their eyes go out and come back when his do
  hauntProtest(v.act === 'knock' ? TURNS.filter((at) => at <= v.t).length / TURNS.length : 1, v.eyes.emissiveIntensity / EYES, player.x, player.z);
  if (v.act === 'knock') {
    omen(v, dt);
    return;
  }
  const h = v.act === 'hunting' ? v.hunt : null;
  // what the class is running from (and, if he has turned on the teacher with some of them still
  // on their feet, what they go on keeping well away from)
  S.threat = v.hunt && (h || v.act === 'teacher') ? v.hunt.threat : null;
  // with a pistol in the teacher's hand there is something to aim (the crosshairs come back)
  el.stage.classList.toggle('fightBack', tripleTAbout() && S.game.gun.held);
  // (hit, he rocks back on his heels and comes upright again)
  v.flinch = Math.max(0, v.flinch - dt);
  // (...and, while his eyes are on the teacher, leans to look them in the eye; with his mind on the class he straightens up)
  if (v.act !== 'teacher') v.tilt += (0 - v.tilt) * (1 - Math.exp(-TURNS_TO_LOOK * dt));
  if (v.act !== 'done' && !S.pinned) v.body.rotation.x = v.tilt - 0.5 * Math.sin(Math.PI * Math.sqrt(1 - v.flinch / FLINCH));
  // the waddle, the swinging legs, and the bat coming down
  const walking = (!!h && h.rest <= 0) || v.act === 'leaving';
  const pace = h && charging(h) ? 14 : 7;
  const stride = walking ? Math.sin(v.t * pace) : 0;
  v.body.rotation.z = stride * 0.07;
  v.body.position.y = walking ? Math.abs(Math.cos(v.t * pace)) * 0.04 : 0;
  v.legs[0].rotation.x = stride * 0.7;
  v.legs[1].rotation.x = -stride * 0.7;
  v.swing = Math.max(0, v.swing - dt);
  // (at the very end the bat is already up when the eyes come back)
  const raised = v.act === 'teacher' && v.t >= EYES_BACK;
  v.batArm.rotation.x = v.swing > 0 ? -2.6 + (1 - v.swing / 0.3) * 3.4 : raised ? -2.6 : -0.5 + stride * 0.2;
  // his theme, on a hollow log, and the heart that goes with it
  // (the drum stops when there is nobody left to run; the heart stops when his eyes do, or he has gone)
  v.drum -= dt;
  if (v.drum <= 0 && v.act === 'hunting') {
    play('tung');
    v.drum = 0.95;
  }
  v.beat -= dt;
  const staring = v.act === 'teacher' && v.t < STARES;
  // (from the moment he comes in for as long as he is in the room: on his way out, too)
  if (v.beat <= 0 && (v.act === 'hunting' || v.act === 'leaving' || staring)) {
    play('heartbeat', { level: HEART });
    v.beat = staring ? Math.max(0.5, 1.1 - v.t * 0.05) : 0.6;
  }
  // the music under the hunt: up while he is at it, and away when he is not
  const playing = v.act === 'hunting' ? 1 : 0;
  v.music += Math.max(-dt / MUSIC_OUT, Math.min(dt / MUSIC_IN, playing - v.music));
  if (v.music > 0) setLoop(MUSIC, { gain: v.music * MUSIC_LEVEL, pan: 0, cutoff: 20000 });
  else stopLoop(MUSIC);
  // the dark: his own red light and his eyes, a lamp gasping now and then, a flash when a blow lands
  v.lit = Math.max(0, v.lit - dt);
  v.gasp -= dt;
  if (v.gasp <= 0 && v.act === 'hunting') {
    v.gasp = 1.2 + Math.random() * 1.8;
    v.lit = Math.max(v.lit, 0.09);
    play('flicker');
  }
  if (v.act === 'hunting') {
    darken(v.lit > 0 ? 0.45 : 0.9);
    v.glow.intensity = 20 + Math.sin(v.t * 9) * 5;
  }
  // the door, if it is still on its way across the room
  const leaf = doorObject();
  if (v.door && leaf) {
    leaf.position.addScaledVector(v.door.v, dt);
    v.door.v.y -= 9.8 * dt;
    leaf.rotation.x -= v.door.spin * dt;
    if (leaf.position.y <= 0.03) {
      leaf.position.y = 0.03;
      leaf.rotation.set(-Math.PI / 2, 0, 0.3);
      v.door = null;
    }
  }

  // (only while he is going round the class: then nobody is making a run for it)
  if (v.act !== 'hunting' && v.run) endRun(v);
  if (v.act === 'leaving') {
    leaves(v, dt);
    return;
  }
  if (h) {
    // (on a day of the school week he does not stay for all of them: a while of it, and he goes)
    // (...unless his name has been said: then he stays for all of them, and for the teacher)
    const stays = v.named ? 0 : S.game.tuning.tripleTStays;
    if (stays > 0) {
      v.hunted += dt;
      for (const up of standing()) if (Math.hypot(up.x - h.x, up.z - h.z) < NEAR) v.near[up.id] = (v.near[up.id] || 0) + dt;
      if (v.hunted >= stays && h.rest <= 0) {
        callOff(h);
        v.act = 'leaving';
        v.t = 0;
        S.threat = null;
        pushLog(t('log.tripleTLeaving'));
        return;
      }
    }
    // one of them makes for the doorway (and finds him standing in it)
    doorway(v, h, dt);
    // round the class, one at a time (hunt.js), until there is nobody left to go round
    const found = stepHunt(h, standing(), dt);
    v.body.position.x = h.x;
    v.body.position.z = h.z;
    v.body.rotation.y = h.yaw + glance(v, h.yaw, dt);
    if (found.nobody) {
      v.act = 'teacher';
      v.t = 0;
      v.was = -1;
      // (with nobody to come in after, he still comes in: he is not going to stare through a wall)
      v.body.position.z = Math.min(v.body.position.z, ROOM.backZ - 1);
      pushLog(t('log.tripleTYou'));
      return;
    }
    const id = found.down || found.missed;
    if (id) v.swing = 0.3;
    if (found.down) {
      v.lit = 0.16; // (the blow is seen)
      S.floored.add(found.down);
      R.noteLaidOut(S.game);
      flashPose(found.down, 'smacked', 1.2);
      // (they scream as it lands: the scream of the principal's pit, the whole 1.2 s of it, from
      // where they are, a little higher or lower for whose voice it is)
      const pitch = voicePitch(found.down);
      play('pitScream', { from: world.students[found.down].position, who: found.down, pitch, rate: Math.max(0.9, Math.min(1.15, pitch / 150)) });
      play('batHit');
      restartAnimation(el.stage, 'hit');
      pushLog(t('log.tripleTBonk', { name: name(found.down) }));
    } else if (found.missed) pushLog(t('log.tripleTMiss', { name: name(found.missed) })); // (one who made a dash for it, and made it)
    return;
  }
  if (v.act === 'teacher') {
    lastOne(v, dt);
    return;
  }
  // the floor comes up, and that is the period
  if (v.t > 1.5 && S.game.phase !== 'over') {
    R.endSpecial(S.game, 'tripleT');
    emit('rulesChanged');
  }
}

const NEAR = 2.6; // metres: as near as he has to come to somebody for it to stay with them
const OUT = { x: ROOM.doorX, z: ROOM.backZ + 1.2 }; // where he goes when he goes: out of the doorway he came in by
const STRIDE = 3.4; // metres a second, leaving

// On a day of the school week: he has had enough of this class, and walks out. The lights come
// back, whoever he laid out gets up, and whoever he was near is the worse for it (rules.js: rattle).
/** @param {Visit} v @param {number} dt */
function leaves(v, dt) {
  const at = v.body.position;
  const dx = OUT.x - at.x, dz = OUT.z - at.z, far = Math.hypot(dx, dz);
  if (far > 0.25 && v.t < 8) {
    const step = Math.min(far, STRIDE * dt);
    at.x += (dx / far) * step;
    at.z += (dz / far) * step;
    v.body.rotation.y = Math.atan2(dx, dz);
    return;
  }
  const near = v.near;
  clearTripleT();
  R.rattle(S.game, near);
  pushLog(t('log.tripleTGone'));
  emit('rulesChanged');
}

const viewed = new THREE.Frustum(), viewing = new THREE.Matrix4(), someone = new THREE.Sphere();

/**
 * Whether the teacher has a spot in view: anything of somebody his size standing on it. (What
 * stands between, a desk or the dark, is not counted: in view is seen.)
 * @param {{x: number, z: number}} at
 */
function inView(at) {
  camera.updateMatrixWorld();
  viewing.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  viewed.setFromProjectionMatrix(viewing);
  someone.center.set(at.x, 1.0, at.z);
  someone.radius = FIGURE;
  return viewed.intersectsSphere(someone);
}

/** @param {{x: number, z: number}} a @param {{x: number, z: number}} b */
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whoever was making for the doorway gives it up. @param {Visit} v */
function endRun(v) {
  if (v.run) turnBack(v.run.id, 0);
  v.run = null;
}

/**
 * Somebody makes a run for the doorway: one who is on their feet and running from him, not the
 * one he is after, well clear of him and of the doorway; of those, the nearest to it.
 * @param {Visit} v @param {import('./hunt.js').Hunt} h @param {string | null} [who] this one (for the tests)
 */
function startRun(v, h, who = null) {
  const doorAt = apart(h, DOOR_SPOT);
  if (doorAt < 3) return false;
  const can = standing().filter((s) => (who ? s.id === who : s.id !== h.target && apart(s, h) > 3 && apart(s, DOORWAY) > GETS_NEAR + 1.5))
    .sort((a, b) => apart(a, DOORWAY) - apart(b, DOORWAY));
  for (const s of can) {
    if (!boltForDoor(s.id)) continue;
    v.run = { id: s.id, waited: 0 };
    v.runs++;
    pushLog(t('log.tripleTDoorRun', { name: name(s.id) }));
    return true;
  }
  return false;
}

/** The doorway, a frame at a time: who is running for it, and whether he is in it yet. @param {Visit} v @param {import('./hunt.js').Hunt} h @param {number} dt */
function doorway(v, h, dt) {
  const run = v.run;
  if (!run) {
    if (v.runs >= RUNS_MOST || h.rest > 0 || (v.runIn -= dt) > 0) return;
    v.runIn = RUNS[0] + Math.random() * (RUNS[1] - RUNS[0]);
    startRun(v, h);
    return;
  }
  const s = standing().find((up) => up.id === run.id), how = bolting(run.id);
  // (laid out on the way, or off after something else)
  if (!s || !how) {
    endRun(v);
    return;
  }
  if (how === 'running' && apart(s, DOORWAY) > GETS_NEAR) return;
  if (apart(h, DOOR_SPOT) > 1) {
    // he can only be there if nobody sees him go: where he is, and the doorway, both out of view
    if (inView(h) || inView(DOOR_SPOT)) {
      if (how === 'waiting' && (run.waited += dt) > DARES) endRun(v);
      return;
    }
    h.x = DOOR_SPOT.x;
    h.z = DOOR_SPOT.z;
    h.yaw = Math.PI;
    h.lunge = null;
    h.near.clear();
    v.glance = 0;
    v.body.position.x = h.x;
    v.body.position.z = h.z;
    v.inDoor++;
  }
  // ...and there he is: he stands there a while, facing in. They stop dead (their feet are heard
  // going from under them), and run back into the room
  h.rest = Math.max(h.rest, KEEPS);
  turnBack(run.id, SKIDS);
  play('footstep', { from: s, loud: 1, rate: 1.5 });
  pushLog(t('log.tripleTInDoor', { name: name(run.id) }));
  v.run = null;
}

/** Somebody makes a run for the doorway now (for the tests): whoever is asked for, if they can. @param {string} id */
export function tripleTDoorRun(id) {
  const v = visit;
  if (!v || v.act !== 'hunting' || !v.hunt || v.run) return false;
  return startRun(v, v.hunt, id);
}

/**
 * Whether he is in the room, to be seen and to be hit, with the teacher's hands still their own:
 * from the door going until his eyes go out.
 */
export function tripleTAbout() {
  const v = visit;
  return !!v && S.cutscene === 'tripleT' && teacherFree() && v.body.visible && (v.act === 'hunting' || (v.act === 'teacher' && v.t < STARES));
}

/** @type {THREE.Intersection[]} */
const met = [];

/**
 * How far along a line of sight his body is: the wood of him, his arms and legs, and the bat.
 * Infinity when the line goes by him, or he is not there to be hit.
 * @param {THREE.Raycaster} sight
 */
export function tripleTOnLine(sight) {
  if (!visit || !tripleTAbout()) return Infinity;
  met.length = 0;
  sight.intersectObject(visit.body, true, met);
  return met.length ? met[0].distance : Infinity;
}

/**
 * A round has found him. It does not put him down. He rocks back, and whoever he was after is
 * forgotten: it is the teacher he wants now, and the rest of the class is left standing.
 * @returns {boolean} whether this is the shot that turned him (false: he had turned already)
 */
export function shootTripleT() {
  const v = visit;
  if (!v || !tripleTAbout()) return false;
  v.flinch = FLINCH;
  v.lit = Math.max(v.lit, 0.2); // (the hit is seen)
  restartAnimation(el.stage, 'hit');
  // (whatever he came for, he is here for the teacher now)
  v.named = true;
  if (v.act !== 'hunting') return false;
  if (v.hunt) callOff(v.hunt);
  v.act = 'teacher';
  v.t = 0;
  v.was = -1;
  // (hit while he was still in the doorway, he comes in all the same: he is not going to stare through a wall)
  v.body.position.z = Math.min(v.body.position.z, ROOM.backZ - 1);
  if (v.hunt) v.hunt.threat.z = v.hunt.z = v.body.position.z;
  play('stinger');
  return true;
}

/**
 * Whether this is his period now: his name has been said (or he has been shot at), and until he
 * has finished with the teacher, or the bell goes, the clock runs and there is no pausing the
 * game and no starting it again (main.js, round.js).
 */
export function tripleTHolds() {
  return !!visit && visit.named && S.cutscene === 'tripleT' && S.running && S.game.phase !== 'over';
}

/** A pause was asked for and not given: the teacher is told why, once. */
export function pauseRefused() {
  if (!visit || visit.refused) return;
  visit.refused = true;
  pushLog(t('log.tripleTNoPause'));
}

/** Where he is, while he is in the room to be hit by something thrown (effects.js): null otherwise. */
export function tripleTAt() {
  return visit && tripleTAbout() ? visit.body.position : null;
}

/**
 * Something the teacher threw has bounced off him. He rocks back, and turns to look at who threw
 * it. That is all: unlike a bullet, it changes nothing about who he is after, or when.
 */
export function peltTripleT() {
  const v = visit;
  if (!v || !tripleTAbout()) return;
  v.flinch = FLINCH;
  v.glance = GLANCE;
}

/**
 * How far round he has turned, from the way he is going, to look at the teacher who threw
 * something at him: round to them, and back again.
 * @param {Visit} v
 * @param {number} yaw the way he is going
 * @param {number} dt
 */
function glance(v, yaw, dt) {
  if (v.glance <= 0) return 0;
  v.glance = Math.max(0, v.glance - dt);
  let turn = Math.atan2(player.x - v.body.position.x, player.z - v.body.position.z) - yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  // (quickly round, a moment's look, and back)
  return turn * Math.min(1, 2.5 * Math.sin(Math.PI * (1 - v.glance / GLANCE)));
}

/** Sends him home and hangs the door back up (a new period). */
export function clearTripleT() {
  owed = false;
  stopLoop(MUSIC);
  if (visit) endRun(visit);
  barDoor(false);
  if (visit) scene.remove(visit.body);
  visit = null;
  S.cutscene = S.cutscene === 'tripleT' ? null : S.cutscene;
  S.dreading = false;
  S.pinned = false;
  S.threat = null;
  S.floored = new Set();
  camera.rotation.z = 0;
  hauntProtest(0, 1, 0, 0);
  darken(0);
  setBoardScrawl(false);
  el.hitVignette.classList.remove('dread');
  el.stage.classList.remove('cutscene', 'blackout', 'fightBack');
  const leaf = doorObject();
  if (leaf && leaf.userData.broken) {
    leaf.userData.broken = false;
    const home = leaf.userData.hung;
    if (home) {
      leaf.position.copy(home.position);
      leaf.rotation.set(0, 0, 0);
    }
  }
}

export function setupTripleT() {
  // remember where the door hangs, for putting it back
  const leaf = doorObject();
  if (leaf) leaf.userData.hung = { position: leaf.position.clone() };
  // his name, whenever it is said: the class hears everything, and so does he. Said with the
  // checklist held up to read (it has his name on it), the paper is put away and he is at the door.
  // While something else has the room (a menu, the principal, a show) he waits for it to be over.
  onPhrase((heard) => {
    if (!saidTripleT(heard) || !S.running) return false;
    // (said while he is here unasked: he is not leaving now)
    if (visit) {
      summonTripleT();
      return true;
    }
    S.checklistUp = false;
    if (frozen()) owed = true;
    else summonTripleT();
    return true;
  }, { always: true });
}

/** Whether he is in the building: where, who he is after, who is making a dash past him, and what has become of the door (for the tests). */
export function tripleTNow() {
  if (!visit) return null;
  const at = visit.body.position, leaf = doorObject();
  const door = visit.door ? 'flying' : leaf && leaf.userData.broken ? 'down' : 'hung';
  // (`facing`: the way he is turned, as a yaw; `tilt`: how far he leans to look up or down; `eyes`: how brightly they burn, 0 to 1; `seen`: he is there to be seen)
  return { facing: visit.body.rotation.y, tilt: visit.tilt, eyes: visit.eyes.emissiveIntensity / EYES, seen: visit.body.visible, act: visit.act, named: visit.named, holds: tripleTHolds(), floored: [...S.floored], at: { x: at.x, z: at.z }, after: visit.hunt ? visit.hunt.target : null, doorway: { running: visit.run ? visit.run.id : null, waiting: !!visit.run && bolting(visit.run.id) === 'waiting', waited: visit.run ? visit.run.waited : 0, runs: visit.runs, inDoor: visit.inDoor, spot: { ...DOOR_SPOT } }, rest: visit.hunt ? visit.hunt.rest : 0, dashing: STUDENTS.filter((s) => isDashing(s.id)).map((s) => s.id), door };
}

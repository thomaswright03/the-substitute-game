// The pistol. One of the men at the protest has one, held up in his fist where the others have a
// sign: the same man every period, in front of the third window. Open that window and ask him for
// it ("Can I have that?", "Give me that") and he hands it in. After that it is in the teacher's right hand, with
// six rounds in it, and the fire key fires it at whoever is in the crosshairs: the line from the
// teacher's eye through the middle of the screen has to meet a student's body, with no desk in
// the way. Anything else is a miss.
// The men outside can be shot as well, through an open window (the gap under a raised sash, or a
// window with no glass left in it): the one the line meets first drops, and stays down. Glass
// stops a bullet, once: the round is spent on it and the pane shatters (getaway.js), and the next
// one goes through where it was.
// When it is running low he will load it again: at his window, ask for more bullets ("More
// bullets", "Reload", "I'm out"; without a microphone, the call key there) and the teacher hands
// it out, he puts the rounds in one by one, and hands it back full. As often as he is asked.
// Until then he does not just hold it: every so often he fires it into the air, a few shots at a
// time (volley.js is when), which is heard in the room, and better with a window open.
// It is a cartoon: there is a bang and a flash, and a student who is hit goes over backwards and
// lies there with their eyes going round for the rest of the period (yell.js lays them out). No
// more than that. The rules of it (the rounds, who is out, what the report says) are in rules.js.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S, frozen, name } from './session.js';
import { camera, scene, world } from './world.js';
import { armedProtester, chanting, dropProtester, frontRow, protesterDown, protesterOnLine, resetProtesters } from './protest.js';
import { lettingIn, wallAt, windowNear } from './crowd.js';
import { handAction, holdInRightHand } from './hands.js';
import { layOut } from './yell.js';
import { breakWindow } from './getaway.js';
import { currentContext } from './aim.js';
import { onCallKey, onPhrase } from './call.js';
import { heckle } from './voice.js';
import { GUNMAN_VOICE, gunmanLines } from './clips.js';
import { characterData } from './characters.js';
import { play } from './audio.js';
import { $ } from './dom.js';
import { canvasTexture } from './textures.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
import { emit } from './bus.js';
import { asksForBullets, asksForIt, bulletsAnswer } from './asking.js';
import { newVolleys, stepVolleys } from './volley.js';
import { crossesWall, leavesBy } from './sightline.js';
import { shootTripleT, tripleTAbout, tripleTOnLine } from './triplet.js';
import { petOnLine, shootPet } from './monster.js';

const HIS_SIZE = 1.25; // held up outside, it is drawn a little over life size: smaller than his head, and still to be seen from the room
const ANSWER = 1.1; // seconds from the asking to his handing it over
const PASS = 0.75; // ...and for it to come in through the window to the teacher's hand
const HAND_OUT = 0.55; // seconds for the teacher's to go out of the window to him, to be reloaded
const LOAD_FIRST = 0.3; // ...then this long before the first round goes in
const LOAD_ALL = 1.3; // ...and no longer than this for all of them (each a click, evenly spaced)
const LOAD_EACH = 0.22; // (a round, when there are few enough to take their time over)
const LOAD_LAST = 0.25; // ...and a moment more before he hands it back
const AT_WINDOW = 2.6; // metres from his window: as far off as the teacher can be and still hand it out to him
const HIS_VOICE = 1.4; // how much louder than talking he says things, through the window
const SAID_FULL = 4; // seconds before he will say again that it is full
const FLASH = 0.07; // seconds the muzzle flash shows
const HIS_FLASH = 0.11; // ...and his, which has to be seen from across a room and through a window
const HIS_AIM = -1.2; // radians: how he holds it, the barrel up in the air
const KICK = 0.3; // seconds his hand takes to come back from a shot
const THROUGH_GLASS = 0; // how loud his shots are with every window shut (0 to 1: audio.js makes a quarter of full of 0)
const THROUGH_OPEN = 0.9; // ...and with one wide open
const WALL_DEEP = 0.28; // metres through the window wall: a shot has to clear the opening on both faces of it

/**
 * @typedef {'outside' | 'asked' | 'passing' | 'held' | 'thrown' | 'handing' | 'loading' | 'returning'} Where
 * (`thrown`: the teacher threw it, and it is in the air or lying about the room; `handing`,
 * `loading`, `returning`: out of the window to him, in his hand being reloaded, and back)
 */
const gun = {
  /** @type {Where} */
  where: 'outside',
  t: 0, // seconds since it was asked for, or since he let go of it
  flash: 0, // seconds of muzzle flash left
  hisFlash: 0, // ...and of his, outside
  kick: 0, // seconds left of his hand's jump at a shot
  outside: 0, // shots he has fired into the air this period
  loud: 0, // how loud the last of them was made (0 to 1)
  /** @type {number} which window it comes in by */
  by: 0,
  shown: -1, // the rounds the pips were last drawn for
  /** @type {string | null} the student the pistol is pointing at this frame, while the teacher has it */
  target: null,
  /** @type {'protester' | 'glass' | 'tripleT' | 'pet' | null} what the last shot that hit no student hit instead, until the log has said so */
  struck: null,
  dropped: 0, // protesters shot this period
  loads: 0, // rounds he is putting in it, this reload
  loaded: 0, // ...and how many of them have gone in so far
  reloads: 0, // times he has reloaded it this period
  hush: 0, // seconds until he will say again that it is full
};
/** @type {{his: THREE.Group, mine: THREE.Group, flash: THREE.Object3D, hisFlash: THREE.Object3D, from: THREE.Vector3} | null} the one he holds, the one the teacher does, the flash at the muzzle of each, and where the pass set off from */
let made = null;
/** When he next fires into the air (volley.js). */
let volleys = newVolleys();
const tmp = new THREE.Vector3(), sill = new THREE.Vector3();

/* ---------------- what is written on it ---------------- */

// NOT A GUN, stencilled along the slide in pale paint: on both sides, each the right way round
// for whoever is looking at that side, and along the top, where the teacher holding it looks
// down on it. One small drawing, shared by every pistol there is (his, the teacher's, and the
// one that is thrown). It is lettering on the thing itself, like a maker's mark, and so it is
// the same words in every language.
const WORDS = 'NOT A GUN';
const LABEL = 'gunLabel';
const PAINT = '#ece5cf';
/** @type {THREE.MeshStandardMaterial | null} */
let lettering = null;

/** The paint, drawn once. */
function letteringPaint() {
  if (lettering) return lettering;
  const map = canvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = PAINT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    // (as big as fits: the words fill the slide from end to end)
    let size = Math.round(h * 0.92);
    const font = () => `900 ${size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
    ctx.font = font();
    const margin = w * 0.03;
    while (size > 8 && ctx.measureText(WORDS).width > w - margin * 2) {
      size -= 2;
      ctx.font = font();
    }
    let x = (w - ctx.measureText(WORDS).width) / 2;
    const y = h * 0.54;
    /** @type {{letter: string, x: number, wide: number, top: number, tall: number}[]} where each letter is, for the stencil's bridges */
    const drawn = [];
    for (const letter of WORDS) {
      const box = ctx.measureText(letter);
      ctx.fillText(letter, x, y);
      if (letter !== ' ') drawn.push({ letter, x, wide: box.width, top: y - box.actualBoundingBoxAscent, tall: box.actualBoundingBoxAscent + box.actualBoundingBoxDescent });
      x += box.width;
    }
    // a stencil holds its letters together with bridges: a thin gap down the middle of each
    // (a T's is across its stem, under the bar: down the middle there would be no stem left)
    ctx.globalCompositeOperation = 'destination-out';
    for (const d of drawn) {
      if (d.letter === 'T') ctx.fillRect(d.x, d.top + d.tall * 0.24, d.wide, d.tall * 0.08);
      else ctx.fillRect(d.x + d.wide / 2 - size * 0.03, 0, size * 0.06, h);
    }
    ctx.globalCompositeOperation = 'source-over';
  }, 512, 96);
  map.userData.words = WORDS;
  lettering = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return lettering;
}

/**
 * Letters a pistol's slide (a box `wide` by `high` by `long`, its middle at y, z).
 * @param {THREE.Group} g the pistol
 * @param {number} wide @param {number} high @param {number} long @param {number} y @param {number} z
 */
function letter(g, wide, high, long, y, z) {
  const paint = letteringPaint();
  const clear = 0.0006; // metres off the steel
  /** @param {number} tall @param {number} px @param {number} py @param {number} turn @param {number} tip */
  const face = (tall, px, py, turn, tip) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(long * 0.94, tall), paint);
    m.name = LABEL;
    m.rotation.order = 'YXZ';
    m.rotation.set(tip, turn, 0);
    m.position.set(px, py, z);
    g.add(m);
  };
  // the side on the left of whoever holds it: read from in front of that side, muzzle on the left
  face(high * 0.8, -wide / 2 - clear, y, -Math.PI / 2, 0);
  // the other side: turned to face the other way, so it reads left to right from there too
  face(high * 0.8, wide / 2 + clear, y, Math.PI / 2, 0);
  // the top, read from the left: where the eyes of whoever holds it in their right hand are
  face(wide * 0.86, 0, y + high / 2 + clear, -Math.PI / 2, -Math.PI / 2);
}

// ...and its muzzle is blaze orange, the way a toy's is marked: a matte orange plug over the end
// of the slide and standing a little out of it, end face and all, with the bore a dark hole in
// the middle. The same on every pistol, like the lettering (which it stops just short of).
const TIP = 'gunTip';
const TIP_FROM = 0.149; // metres ahead of the grip: where the orange starts (the slide ends at 0.155)
const TIP_TO = 0.183; // ...and where its end face is: long enough to be seen for what it is at arm's length
const BLAZE = 0xff5f00;
/** @type {THREE.MeshStandardMaterial | null} */
let blaze = null;

/** A pistol, life size: its grip at the origin going down, its barrel pointing down -z. */
function pistol() {
  const steel = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.35, metalness: 0.75 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 });
  const g = new THREE.Group();
  /** @param {number} w @param {number} h @param {number} d @param {THREE.Material} mat @param {number} x @param {number} y @param {number} z */
  const part = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  part(0.03, 0.042, 0.2, steel, 0, 0.045, -0.055); // the slide
  letter(g, 0.03, 0.042, 0.2, 0.045, -0.055);
  part(0.026, 0.02, 0.15, steel, 0, 0.015, -0.07); // the frame under it
  part(0.03, 0.115, 0.045, grip, 0, -0.045, 0.02).rotation.x = -0.22; // the grip
  part(0.008, 0.035, 0.05, steel, 0, -0.012, -0.03); // the trigger guard
  // the orange tip: a hair proud of the slide all round, so it is seen from behind and above too
  blaze = blaze || new THREE.MeshStandardMaterial({ color: BLAZE, roughness: 0.95, metalness: 0 });
  part(0.032, 0.044, TIP_TO - TIP_FROM, blaze, 0, 0.045, -(TIP_FROM + TIP_TO) / 2).name = TIP;
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  bore.rotation.x = Math.PI / 2;
  // (showing in the tip's end face)
  bore.position.set(0, 0.048, -(TIP_TO - 0.005));
  g.add(bore);
  return g;
}

/**
 * The flash at the muzzle: a burst of light, there and gone.
 * @param {boolean} lit whether it lights what is round it (in the room it does; outside, in daylight, there is no need)
 * @param {number} [size] how big it is drawn, 1 for the teacher's
 */
function muzzleFlash(lit, size = 1) {
  const g = new THREE.Group();
  const fire = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 1.1), transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.16 * size, 0.05 * size), fire);
    blade.rotation.z = (i / 3) * Math.PI;
    g.add(blade);
  }
  // (seen from the side, as his is, the flash is a tongue of it out of the barrel)
  if (!lit) {
    const tongue = new THREE.Mesh(new THREE.PlaneGeometry(0.07 * size, 0.2 * size), fire);
    tongue.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    tongue.position.z = -0.08 * size;
    g.add(tongue);
  }
  if (lit) g.add(new THREE.PointLight(0xffd58a, 2.5, 6, 2));
  g.position.set(0, 0.048, -0.2);
  g.visible = false;
  g.traverse((o) => { o.frustumCulled = false; o.userData.noAO = true; });
  return g;
}

/** Puts his pistol back in his raised fist. */
function backOutside() {
  const hand = armedProtester();
  if (!made || !hand) return;
  hand.parent.add(made.his);
  made.his.position.copy(hand.at);
  // seen side-on from the classroom, the barrel up in the air
  made.his.rotation.set(HIS_AIM, Math.PI, 0);
  made.his.scale.setScalar(HIS_SIZE);
  made.his.visible = true;
}

/** Builds the two pistols: his, up in his fist outside, and the one for the teacher's hand. */
export function buildGun() {
  const his = pistol(), mine = pistol();
  const flash = muzzleFlash(true), hisFlash = muzzleFlash(false, 2.2);
  mine.add(flash);
  his.add(hisFlash);
  for (const model of [his, mine]) model.traverse((o) => { o.raycast = () => {}; o.userData.noAO = true; });
  made = { his, mine, flash, hisFlash, from: new THREE.Vector3() };
  backOutside();
}

/* ---------------- asking for it ---------------- */

/**
 * Whether asking would get it: he still has it, he is still a protester, and the window he is
 * standing at (the third from the board) is open for it to be passed through, or has no glass
 * left in it. No other window will do: he is not at them.
 * @param {number} [at] the window the teacher is at, when the asking is done by looking at one
 */
export function canAskForGun(at) {
  const hand = armedProtester();
  if (gun.where !== 'outside' || !made || !hand || protesterDown(hand.index) || !S.running || frozen() || S.game.phase === 'over' || chanting() < 1 || !R.has(S.game, 'gun')) return false;
  const his = windowNear(hand.at.z);
  return his.open && (at === undefined || at === his.index);
}

/** "Can I have that?" Returns whether it is on its way. */
function askForGun() {
  const hand = armedProtester();
  if (!canAskForGun() || !hand) return false;
  gun.where = 'asked';
  gun.t = 0;
  gun.by = windowNear(hand.at.z).z;
  pushLog(t('log.gunAsked', { line: heSays('sure') }));
  emit('rulesChanged');
  return true;
}

/* ---------------- asking for more bullets ---------------- */

/** His window: which it is, where along the wall, and whether anything can be passed through it. Null before there is a man. */
function hisWindow() {
  const hand = armedProtester();
  return hand ? windowNear(hand.at.z) : null;
}

/**
 * What asking him for more bullets would come to now (asking.js): 'reload', 'full', or null.
 * He has to be out there, on his feet and himself, with his window open (or gone); the pistol
 * has to be in the teacher's hand, and the teacher at that window.
 * @param {number} [at] the window the teacher is looking at, when the asking is done that way
 */
function bulletsNow(at) {
  const hand = armedProtester(), his = hisWindow();
  if (!made || !hand || !his || !S.running || frozen() || S.game.phase === 'over') return null;
  if (at !== undefined && at !== his.index) return null;
  return bulletsAnswer({
    held: gun.where === 'held' && S.game.gun.held && !S.game.gunAway,
    rounds: S.game.gun.rounds,
    full: S.game.tuning.gunRounds,
    there: hand.parent.visible && chanting() >= 1 && !protesterDown(hand.index),
    open: his.open,
    near: Math.hypot(camera.position.x - ROOM.halfWidth, camera.position.z - his.z) <= AT_WINDOW,
  });
}

/**
 * Whether asking for more bullets would get the pistol reloaded (for the prompt: hud.js).
 * @param {number} [at] the window the teacher is looking at
 */
export function canAskForBullets(at) {
  return bulletsNow(at) === 'reload' && R.has(S.game, 'reload');
}

/**
 * What he says, and where it is said from: in his own recorded voice where he has recorded the
 * line (clips.js), or else in the placeholder one.
 * @param {'sure' | 'reload' | 'full'} kind which of his lines
 */
function heSays(kind) {
  const hand = armedProtester();
  const says = gunmanLines().filter((line) => line.slot.startsWith(kind + '.'));
  const line = says[Math.floor(Math.random() * says.length)];
  if (!line) return '';
  if (hand) heckle(GUNMAN_VOICE, line.text, { slot: line.slot, from: { x: ROOM.halfWidth + 0.9, z: hand.at.z }, loud: HIS_VOICE });
  return line.text;
}

/**
 * "More bullets." Out of the window it goes to him, if there is room in it for any; a full one
 * gets a word from him and nothing else (and only when it is said aloud: the key is not offered).
 * @param {number} [at] the window the teacher is looking at, when it is asked with the call key
 * @returns {boolean} whether he heard it as that
 */
function askForBullets(at) {
  const answer = bulletsNow(at), his = hisWindow();
  if (!answer || !made || !his) return false;
  // (on a day of the school week he does not reload it: asked aloud, he says so, and the key is not offered)
  if (!R.has(S.game, 'reload')) {
    if (at !== undefined) return false;
    if (gun.hush <= 0) pushLog(t('log.gunNoReload'));
    gun.hush = SAID_FULL;
    return true;
  }
  if (answer === 'full') {
    if (at !== undefined) return false;
    // (the microphone hands a sentence over more than once as it is said: he answers it once)
    if (gun.hush <= 0) pushLog(t('log.gunFull', { line: heSays('full') }));
    gun.hush = SAID_FULL;
    return true;
  }
  if (!R.handOutGun(S.game)) return false;
  gun.loads = S.game.tuning.gunRounds - S.game.gun.rounds;
  gun.loaded = 0;
  gun.where = 'handing';
  gun.t = 0;
  gun.by = his.z;
  gun.target = null;
  gun.flash = 0;
  // out of the teacher's hand: what goes through the window is the other one, life size, from where the hand was
  holdInRightHand(null);
  made.from.copy(camera.position).setY(camera.position.y - 0.25);
  scene.attach(made.his);
  made.his.position.copy(made.from);
  made.his.rotation.set(0, Math.PI / 2, 0);
  made.his.scale.setScalar(1);
  made.his.visible = true;
  pushLog(t('log.gunHandedOut', { line: heSays('reload') }));
  emit('rulesChanged');
  return true;
}

/* ---------------- what he does with it ---------------- */

/** Whether he is out there with it in his hand, able to fire it: not while he is handing it over, or once he has, or once he is somebody else. */
function hisToFire() {
  const hand = armedProtester();
  return gun.where === 'outside' && !!made && !!hand && hand.parent.visible && chanting() > 0 && !protesterDown(hand.index) && S.game.phase !== 'over';
}

/** One shot into the air. @param {boolean} first whether it is the first of a burst */
function fireInTheAir(first) {
  const hand = armedProtester();
  if (!hand) return;
  gun.outside++;
  gun.hisFlash = HIS_FLASH;
  gun.kick = KICK;
  if (made) made.hisFlash.visible = true;
  // heard from where he stands: through the glass it is a pop, with a window open it is a gunshot
  gun.loud = THROUGH_GLASS + (THROUGH_OPEN - THROUGH_GLASS) * lettingIn();
  play('gunshot', { from: { x: hand.at.x, z: hand.at.z }, loud: gun.loud });
  if (first) pushLog(t('log.gunOutside'));
  // (a burst of it jolts the class, on a day when the class can be jolted)
  if (first) R.jolt(S.game);
}

/* ---------------- using it ---------------- */

const sight = new THREE.Raycaster();
sight.camera = camera;
/** @type {THREE.Intersection[]} */
const met = [];
/** @type {THREE.Object3D | null | undefined} the students' desks and chairs (scene.js welds them into one object) */
let desks;

/**
 * Whether part of a student is one a bullet can hit: it can be seen, and it is them, not the
 * things on their desk or a line drawn round them.
 * @param {THREE.Object3D} part
 * @param {THREE.Object3D} student
 */
function ofTheBody(part, student) {
  const mesh = /** @type {THREE.Mesh} */ (part);
  if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.side === THREE.BackSide) return false;
  const skip = characterData(student).parts.deskItems;
  /** @type {THREE.Object3D | null} */
  let o = part;
  while (o && o !== student) {
    if (!o.visible || o === skip) return false;
    o = o.parent;
  }
  return !!o && o.visible;
}

/** Points the line of fire where the teacher is looking: from their eye, through the crosshairs. */
function takeAim() {
  camera.getWorldDirection(sight.ray.direction);
  sight.ray.origin.copy(camera.position);
}

/**
 * The student whose body the line of fire meets first, at any distance, and how far off that is.
 * @returns {{id: string, far: number} | null}
 */
function studentOnLine() {
  let who = null, far = Infinity;
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    if (!g || !g.visible) continue;
    met.length = 0;
    sight.intersectObject(g, true, met);
    const hit = met.find((m) => ofTheBody(m.object, g));
    if (hit && hit.distance < far) {
      far = hit.distance;
      who = s.id;
    }
  }
  return who ? { id: who, far } : null;
}

/** How far along the line of fire the first desk or chair is (Infinity: none). */
function deskOnLine() {
  if (desks === undefined) desks = scene.getObjectByName('desks') || null;
  if (!desks) return Infinity;
  met.length = 0;
  sight.intersectObject(desks, true, met);
  return met.length ? met[0].distance : Infinity;
}

/**
 * Who the pistol is pointing at: the student whose body the line from the teacher's eye through
 * the crosshairs meets first. Null when it meets nobody, or a desk first.
 * @returns {string | null}
 */
function inTheSights() {
  takeAim();
  const student = studentOnLine();
  // (a desk or a chair between the two of them takes it instead; and so does a visitor with a bat)
  return student && deskOnLine() > student.far && tripleTOnLine(sight) > student.far && petOnLine(sight) > student.far ? student.id : null;
}

/** @typedef {{kind: 'student', id: string} | {kind: 'protester', man: number} | {kind: 'glass', window: number} | {kind: 'tripleT'} | {kind: 'pet'} | {kind: 'nothing'}} Struck */
/** @type {Struck} */
const NOTHING = { kind: 'nothing' };

/**
 * What a shot fired now would hit: a student; or Triple T, if he is in the room and nearer; or, if the line leaves the room by an open window
 * with nothing in its way, one of the men outside; or the glass of a window (which stops it, and
 * is broken by it); or nothing that matters (a desk, a wall, the ceiling).
 * @returns {Struck}
 */
function lineOfFire() {
  takeAim();
  const student = studentOnLine(), desk = deskOnLine(), him = tripleTOnLine(sight);
  if (him < desk && (!student || him < student.far)) return { kind: 'tripleT' };
  // (or the class pet, in its tank or out of it)
  const pet = petOnLine(sight);
  if (pet < desk && (!student || pet < student.far)) return { kind: 'pet' };
  if (student && student.far < desk) return { kind: 'student', id: student.id };
  // out of the room, by the window wall?
  const o = sight.ray.origin, d = sight.ray.direction;
  const inner = crossesWall(o.x, o.y, o.z, d.x, d.y, d.z, ROOM.halfWidth);
  if (!inner || desk < inner.far) return NOTHING;
  // (through a gap on the room's side, it has still to clear the far side of the opening)
  const way = leavesBy(o.x, o.y, o.z, d.x, d.y, d.z, ROOM.halfWidth, WALL_DEEP, wallAt);
  if (way.kind === 'glass') return way;
  if (way.kind === 'wall') return NOTHING;
  const man = protesterOnLine(o.x, o.y, o.z, d.x, d.y, d.z);
  return man >= 0 ? { kind: 'protester', man } : NOTHING;
}

/** The student in the pistol's sights who is still there to be shot, or null (for the prompt: hud.js). */
export function gunTarget() {
  return gun.target;
}

/**
 * Whether the pistol is in the teacher's hand and can be fired: whenever the class is not held
 * still, and also while Triple T has the run of the room (it is the one thing left to do).
 */
export function gunReady() {
  return S.running && S.game.gun.held && !S.game.gunAway && (!frozen() || tripleTAbout());
}

/** The fire key: at whoever the crosshairs are on (from any distance), or at nothing. */
export function fireAction() {
  if (!gunReady() || S.seatChartOpen) return;
  const aim = lineOfFire();
  const came = R.fire(S.game, aim.kind === 'student' ? aim.id : null);
  // a round that went out of an open window: the man it met drops (the log says so when it says BANG).
  // One that met a pane is spent on it, and the pane goes
  if (came === 'missed') {
    if (aim.kind === 'protester' && dropProtester(aim.man)) {
      gun.struck = 'protester';
      gun.dropped++;
    } else if (aim.kind === 'glass') gun.struck = breakWindow(aim.window) ? 'glass' : null;
    else gun.struck = aim.kind === 'tripleT' || aim.kind === 'pet' ? aim.kind : null;
  }
  emit('rulesChanged');
}

function bang() {
  play('gunshot');
  handAction('fire');
  gun.flash = FLASH;
}

// The class heard that: a gasp from here and there.
/** @param {number} howMany @param {string} [not] */
function gasps(howMany, not) {
  const here = STUDENTS.filter((s) => s.id !== not && !S.game.students[s.id].removed).map((s) => s.id);
  for (let i = 0; i < howMany && here.length; i++) {
    const id = here.splice(Math.floor(Math.random() * here.length), 1)[0];
    play('gasp', { from: world.students[id].position, who: id, delay: 0.12 + i * 0.09 });
  }
}

/** A student has been hit (the rules say so): the bang, and down they go. @param {string} id */
export function gunHit(id) {
  bang();
  layOut(id, camera.position.x, camera.position.z);
  pushLog(t('log.gunHit', { name: name(id) }));
  gasps(3, id);
}

/** It went off, and no student was hit: a miss, a window shot out, or one of the men outside. */
export function gunMissed() {
  bang();
  // (a round in Triple T is not a miss, and not much use either: the first one brings him for the teacher)
  if (gun.struck === 'tripleT') pushLog(t(shootTripleT() ? 'log.gunTripleT' : 'log.gunTripleTAgain'));
  // (nor is one in the class pet, and it is less use still)
  else if (gun.struck === 'pet') {
    shootPet();
    pushLog(t('log.gunPet'));
  } else pushLog(t(gun.struck === 'protester' ? 'log.gunProtester' : gun.struck === 'glass' ? 'log.gunGlass' : 'log.gunMissed'));
  gun.struck = null;
  gasps(2);
}

/** Nothing left in it. */
export function gunEmpty() {
  play('gunClick');
  handAction('fire');
  pushLog(t('log.gunEmpty'));
}

/* ---------------- throwing it ---------------- */

/**
 * The teacher throws the pistol (the throw key, with nothing else in their hands: rules.js). It
 * leaves the hand; what flies, and lies where it lands, is a copy of it on its side (effects.js
 * has the flight). The rounds stay in it.
 * @returns {THREE.Object3D} the pistol to fly: lying on y = 0, centred on the origin
 */
export function gunThrown() {
  gun.where = 'thrown';
  gun.target = null;
  gun.flash = 0;
  holdInRightHand(null);
  const loose = pistol();
  // (on its side, the way it would lie on a floor)
  loose.rotation.z = Math.PI / 2;
  loose.position.set(0.02, 0.016, 0.05);
  const g = new THREE.Group();
  g.add(loose);
  g.traverse((o) => { o.raycast = () => {}; });
  return g;
}

/** Picked up again from where it landed: back in the right hand, with what was in it. @param {number} rounds */
export function gunBack(rounds) {
  if (!made) return;
  gun.where = 'held';
  gun.shown = -1;
  holdInRightHand(made.mine);
  play('caught');
  pushLog(t('log.gunBack', { count: rounds }));
}

/* ---------------- every frame ---------------- */

/** The rounds left, as a number ("5/6") and as pips: drawn again only when the number changes. */
function showRounds() {
  const pill = $('ammoPill');
  const game = S.game;
  const on = S.running && game.gun.held;
  if (pill.hidden === on) pill.hidden = !on;
  if (!on || gun.shown === game.gun.rounds) return;
  gun.shown = game.gun.rounds;
  pill.textContent = '';
  const count = document.createElement('b');
  count.textContent = game.gun.rounds + '/' + game.tuning.gunRounds;
  pill.append(count);
  for (let i = 0; i < game.tuning.gunRounds; i++) {
    const pip = document.createElement('i');
    if (i >= game.gun.rounds) pip.className = 'spent';
    pill.append(pip);
  }
  pill.setAttribute('aria-label', t('hud.rounds', { count: game.gun.rounds }));
}

/** @param {number} dt seconds since the last frame */
export function updateGun(dt) {
  showRounds();
  // who it is pointing at, for the prompt (somebody already on the floor is nobody to shoot)
  const aimed = gunReady() ? inTheSights() : null;
  gun.target = aimed && !S.game.students[aimed].removed ? aimed : null;
  if (!made) return;
  if (gun.flash > 0) gun.flash -= dt;
  made.flash.visible = gun.flash > 0;
  if (gun.flash > 0) made.flash.rotation.z += dt * 40;
  if (gun.hisFlash > 0) gun.hisFlash -= dt;
  if (gun.hisFlash <= 0 || gun.where !== 'outside') made.hisFlash.visible = false;
  // (should he be shot with it still in his hand, it goes down with him, and that is the last of it)
  const his = armedProtester();
  if (gun.where === 'outside' && his && protesterDown(his.index)) made.his.visible = false;
  if (!S.running || S.paused) return;
  if (gun.hush > 0) gun.hush -= dt;
  // every so often he fires it into the air (by the game's clock, which stops when the game does)
  if (gun.where === 'outside') {
    const first = volleys.left <= 0;
    if (stepVolleys(volleys, S.game.elapsed, Math.random, hisToFire())) fireInTheAir(first);
    // (his hand jumps with each shot, and comes back)
    if (gun.kick > 0) gun.kick = Math.max(0, gun.kick - dt);
    const k = gun.kick / KICK;
    made.his.rotation.x = HIS_AIM + k * k * 0.5;
    const hand = armedProtester();
    if (hand) made.his.position.y = hand.at.y + k * k * 0.05;
  }
  if (gun.where === 'asked') {
    gun.t += dt;
    if (gun.t >= ANSWER) {
      // he lets go of it: from his hand, in over the sill of the open window, to the teacher
      made.his.getWorldPosition(made.from);
      scene.attach(made.his);
      gun.where = 'passing';
      gun.t = 0;
    }
  } else if (gun.where === 'passing') {
    if (comesIn(dt)) {
      gun.where = 'held';
      if (R.takeGun(S.game)) {
        holdInRightHand(made.mine);
        play('caught');
        pushLog(t('log.gunTaken', { count: S.game.gun.rounds }));
      }
      emit('rulesChanged');
    }
  } else if (gun.where === 'handing') {
    // out of the teacher's hand, over the sill, up to his
    gun.t += dt;
    const k = Math.min(1, gun.t / HAND_OUT), hand = armedProtester();
    sill.set(ROOM.halfWidth, 1.45, gun.by);
    if (hand) hand.parent.localToWorld(tmp.copy(hand.at));
    else tmp.copy(sill);
    if (k < 0.5) made.his.position.lerpVectors(made.from, sill, k / 0.5);
    else made.his.position.lerpVectors(sill, tmp, (k - 0.5) / 0.5);
    made.his.scale.setScalar(1 + (HIS_SIZE - 1) * k);
    if (k >= 1) {
      // he has it: in his fist, where it was, while he sees to it
      backOutside();
      gun.where = 'loading';
      gun.t = 0;
    }
  } else if (gun.where === 'loading') {
    gun.t += dt;
    // the rounds go in one at a time, each with a click, and the pistol jumps a little in his hand with each
    const each = Math.min(LOAD_EACH, LOAD_ALL / Math.max(1, gun.loads)), hand = armedProtester();
    while (gun.loaded < gun.loads && gun.t >= LOAD_FIRST + gun.loaded * each) {
      gun.loaded++;
      gun.kick = KICK / 2;
      if (hand) play('gunClick', { from: { x: hand.at.x, z: hand.at.z }, loud: THROUGH_OPEN });
    }
    if (gun.kick > 0) gun.kick = Math.max(0, gun.kick - dt);
    // (held level while he loads it, not up in the air)
    made.his.rotation.x = HIS_AIM * 0.35 + (gun.kick / KICK) * 0.6;
    if (gun.t >= LOAD_FIRST + gun.loads * each + LOAD_LAST) {
      made.his.getWorldPosition(made.from);
      scene.attach(made.his);
      made.his.visible = true;
      gun.where = 'returning';
      gun.t = gun.kick = 0;
    }
  } else if (gun.where === 'returning') {
    if (comesIn(dt)) {
      gun.where = 'held';
      gun.shown = -1;
      gun.reloads++;
      holdInRightHand(made.mine);
      play('caught');
      if (R.reloadGun(S.game)) pushLog(t('log.gunReloaded', { count: S.game.gun.rounds }));
      emit('rulesChanged');
    }
  }
}

/**
 * The pistol on its way in from him: from where he let go of it, over the sill of his window,
 * across to the teacher's hand (wherever the teacher has got to). Returns true when it is there.
 * @param {number} dt
 */
function comesIn(dt) {
  if (!made) return false;
  gun.t += dt;
  const k = Math.min(1, gun.t / PASS);
  sill.set(ROOM.halfWidth, 1.45, gun.by);
  tmp.copy(camera.position).setY(camera.position.y - 0.25);
  // (two legs of it: to the window, then across the room)
  if (k < 0.45) made.his.position.lerpVectors(made.from, sill, k / 0.45);
  else made.his.position.lerpVectors(sill, tmp, (k - 0.45) / 0.55);
  made.his.position.y += Math.sin(k * Math.PI) * 0.25;
  made.his.scale.setScalar(HIS_SIZE + (1 - HIS_SIZE) * k);
  made.his.rotation.x += dt * 9;
  if (k < 1) return false;
  made.his.visible = false;
  return true;
}

/** A new period: it is back in his fist outside, and the teacher's hand is empty. */
export function resetGun() {
  gun.where = 'outside';
  gun.t = gun.flash = gun.hisFlash = gun.kick = gun.outside = gun.loud = 0;
  gun.shown = -1;
  gun.struck = null;
  gun.dropped = 0;
  gun.loads = gun.loaded = gun.reloads = gun.hush = 0;
  volleys = newVolleys();
  resetProtesters();
  holdInRightHand(null);
  backOutside();
  $('ammoPill').hidden = true;
}

/** Where the pistol is, as a few characters that change whenever what the prompts say about it should. */
export function gunKey() {
  return gun.where + S.game.gun.rounds + (canAskForGun() ? '?' : '') + (canAskForBullets() ? '+' : '') + (gunReady() ? '!' : '') + (gun.target || '');
}

/** Where the pistol is and what is left in it (for the tests). */
export function gunNow() {
  const hand = armedProtester();
  return {
    where: gun.where,
    held: S.game.gun.held,
    rounds: S.game.gun.rounds,
    canAsk: canAskForGun(),
    // more bullets: whether asking would get it reloaded now, the reloads so far, and the rounds that have gone in during this one
    canReload: canAskForBullets(),
    reloads: gun.reloads,
    loading: { rounds: gun.loads, in: gun.loaded },
    // his: whether it can be seen in his fist, and where that is
    outside: !!made && made.his.visible && !!hand && made.his.parent === hand.parent,
    at: made ? made.his.getWorldPosition(new THREE.Vector3()).toArray() : null,
    long: made ? (TIP_TO + 0.045) * made.his.scale.x : 0, // metres, the end of the orange tip to the back of the slide
    inHand: !!made && !!made.mine.parent,
    flash: gun.flash > 0,
    target: gun.target,
    // the men outside: how many have been shot this period, and the front row of them (where each stands, and whether he is down)
    dropped: gun.dropped,
    men: frontRow(),
    // his shots into the air: how many this period, whether the flash of one is showing, and when the next is due
    outsideShots: gun.outside,
    outsideLoud: gun.loud,
    hisFlash: !!made && made.hisFlash.visible,
    volley: { ...volleys },
  };
}

export function setupGun() {
  // the words, with his window open and the pistol still his (the microphone hears them whenever they are said)
  onPhrase((heard) => canAskForGun() && asksForIt(heard) && askForGun());
  // ...and once the teacher has it, at that window: more bullets
  onPhrase((heard) => asksForBullets(heard) && askForBullets());
  // without a microphone: the call key, looking at his window from close by, with it open
  onCallKey(() => {
    const ctx = currentContext();
    if (!ctx || ctx.kind !== 'window') return false;
    return (canAskForGun(Number(ctx.id)) && askForGun()) || askForBullets(Number(ctx.id));
  });
}

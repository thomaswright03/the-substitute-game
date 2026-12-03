// A word at the teacher's desk. The teacher sits down in the chair behind their desk; from
// there, a student's name (said aloud, or the call key with the student in view) calls that
// student up to the front. While they stand at the desk they are no trouble to anybody. "Go
// sit down", or getting up, sends them back.
import * as THREE from 'three';
import * as R from './rules.js';
import { DESK_ITEMS, STUDENTS, TEACHER_CHAIR, TEACHER_DESK } from './data.js';
import { S, frozen } from './session.js';
import { scene, world } from './world.js';
import { camForward, player, wantsToWalk } from './player.js';
import { reachedDesk } from './roam.js';
import { onCallKey, onName, onPhrase, onSpoken } from './call.js';
import { characterData } from './characters.js';
import { studentSays } from './shout.js';
import { saidAnyOf } from './hearing.js';
import { pushLog } from './log.js';
import { lookup, onLanguageChange, t } from './strings.js';
import { emit } from './bus.js';
import { buildItem } from './items.js';
import { registerHeldUp, registerTexture } from './register.js';
import { canvasTexture, redrawTexture } from './textures.js';
import { soloCall } from './solo.js';

const IN_VIEW = 0.9; // how squarely a student must be looked at to be called up by key
const STAND_ASIDE = 0.8; // metres to the side of the chair the teacher gets up to

/**
 * The student who has been called up.
 * @typedef {object} Visit
 * @property {string} id
 * @property {boolean} here standing at the desk (until then, on their way)
 */
/** @type {Visit | null} */
let visit = null;

const CHAIR_AT = new THREE.Vector3(TEACHER_CHAIR.x, 0.8, TEACHER_CHAIR.z);
/** Something the teacher can look at and use. @typedef {{id: string, position: THREE.Vector3}} Thing */
/** @type {Thing} */
const CHAIR = { id: 'chair', position: CHAIR_AT };

// What is on the desk for the taking, place by place (in the order of DESK_ITEMS): where it sits
// from the middle of the desk top, how much bigger than life it is, and how it is turned.
const DESK_TOP = 0.76;
// (the stack of books is at the wall end of the desk, beside the computer)
const BOOKS = /** @type {const} */ ({ x: -0.6, z: -0.02, thick: 0.047, colours: [0x2f6a93, 0xc8341f, 0x3f8f44] });
/** @type {{x: number, y: number, z: number, scale: number, turn: number}[]} */
const PLACES = DESK_ITEMS.map((item, i) => (item === 'book'
  ? { x: BOOKS.x, y: i * BOOKS.thick, z: BOOKS.z, scale: 1.3, turn: (i - 1) * 0.12 }
  : item === 'mug' ? { x: 0.62, y: 0, z: -0.2, scale: 1.25, turn: 0.6 } : { x: 0.65, y: 0, z: 0.2, scale: 1.25, turn: 0 }));
/** @type {(THREE.Object3D | null)[]} the models, place by place */
const onDesk = DESK_ITEMS.map(() => null);
/** @type {Thing[]} */
const TAKE = DESK_ITEMS.map((item, i) => ({
  id: 'take' + i,
  position: new THREE.Vector3(TEACHER_DESK.x + PLACES[i].x, DESK_TOP + PLACES[i].y + 0.04, TEACHER_DESK.z + PLACES[i].z),
}));

// The attendance sheet, on its clipboard. The teacher walks in with it in their hand; once every
// name has been called it is put down on the desk, and lies there (unless it is out again, to
// cross somebody off).
const SHEET_AT = { x: TEACHER_DESK.x + 0.36, z: TEACHER_DESK.z + 0.15 };
/** @type {THREE.Object3D | null} */
let clipboard = null;

function buildClipboard() {
  const g = new THREE.Group();
  g.name = 'attendanceSheet';
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.012, 0.34), new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.8 }));
  // (the page is the real one, names, ticks and all: register.js draws it)
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.225, 0.31), new THREE.MeshStandardMaterial({ map: registerTexture(), roughness: 0.9 }));
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(0, 0.0075, 0.008);
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.8 }));
  clip.position.set(0, 0.014, -0.16);
  for (const m of [board, paper, clip]) { m.receiveShadow = true; m.raycast = () => {}; g.add(m); }
  board.castShadow = true;
  // the right way up for whoever sits in the teacher's chair, and not quite square to the desk
  g.position.set(SHEET_AT.x, DESK_TOP + 0.006, SHEET_AT.z);
  g.rotation.y = Math.PI - 0.16;
  scene.add(g);
  return g;
}

/* ---------------- the computer ---------------- */

// A desktop computer, at the wall end of the desk: a monitor on its stand, turned to face the
// chair, with the keyboard in front of it and the mouse beside that. Looked at from close by, it
// can be used (computer/computer.js). It stands clear of the attendance sheet, to the side of everything the
// teacher looks at from the chair (the class is the other way), and its top is below a seated
// teacher's eyes.
const COMPUTER = /** @type {const} */ ({
  monitor: { x: -0.42, z: 0.25 },
  keyboard: { x: -0.32, z: -0.28, turn: 0.12 },
  mouse: { x: -0.05, z: -0.27 },
});

/** The screen, to look at and use (computer/computer.js): the middle of it. @type {Thing} */
const SCREEN = { id: 'computer', position: new THREE.Vector3(TEACHER_DESK.x + COMPUTER.monitor.x, DESK_TOP + 0.262, TEACHER_DESK.z + COMPUTER.monitor.z) };

/** What is on the screen: a desktop, a window left open, a taskbar. No words. @type {import('./textures.js').Draw} */
function drawScreen(ctx, w, h) {
  const sky = ctx.createLinearGradient(0, 0, w, h);
  sky.addColorStop(0, '#2f6a93');
  sky.addColorStop(1, '#1c3f63');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // icons down the left
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ['#f2b93b', '#e9e6dc', '#3f8f44', '#c8341f'][i];
    ctx.fillRect(w * 0.04, h * (0.07 + i * 0.19), w * 0.07, h * 0.1);
  }
  // a window: title bar, and rows of a spreadsheet
  ctx.fillStyle = '#f4f1e8';
  ctx.fillRect(w * 0.26, h * 0.12, w * 0.64, h * 0.62);
  ctx.fillStyle = '#1d2a3a';
  ctx.fillRect(w * 0.26, h * 0.12, w * 0.64, h * 0.08);
  ctx.fillStyle = '#c8341f';
  ctx.fillRect(w * 0.86, h * 0.135, w * 0.03, h * 0.05);
  ctx.fillStyle = '#9fb4c8';
  for (let i = 0; i < 6; i++) ctx.fillRect(w * 0.29, h * (0.25 + i * 0.075), w * (0.3 + ((i * 37) % 26) / 100), h * 0.03);
  ctx.fillStyle = '#111a24';
  ctx.fillRect(0, h * 0.9, w, h * 0.1);
  ctx.fillStyle = '#3f8f44';
  ctx.fillRect(w * 0.02, h * 0.92, w * 0.06, h * 0.06);
}

/** The top of the keyboard: rows of keys, and a space bar. @type {import('./textures.js').Draw} */
function drawKeys(ctx, w, h) {
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d9d6cc';
  const rows = 5, cols = 14, gap = 3;
  const kw = (w - gap * (cols + 1)) / cols, kh = (h - gap * (rows + 1)) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // (the bottom row is mostly space bar)
      if (r === rows - 1 && c > 3 && c < 10) continue;
      ctx.fillRect(gap + c * (kw + gap), gap + r * (kh + gap), kw, kh);
    }
  }
  ctx.fillRect(gap + 4 * (kw + gap), gap + (rows - 1) * (kh + gap), 6 * kw + 5 * gap, kh);
}

/**
 * The sticky note on the monitor: the user and the password that get on to the computer
 * (computer/login.js), in felt pen. The words are the game's own, so it is drawn again when the
 * language changes.
 * @type {import('./textures.js').Draw}
 */
function drawNote(ctx, w, h) {
  const paper = ctx.createLinearGradient(0, 0, 0, h);
  paper.addColorStop(0, '#f7e36d');
  paper.addColorStop(1, '#e8cf45');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#2a2a3a';
  ctx.textBaseline = 'top';
  const pad = w * 0.07;
  let y = h * 0.08;
  /** @param {string} text @param {number} size @param {boolean} bold */
  const line = (text, size, bold) => {
    ctx.font = `${bold ? '700' : '400'} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    // (an address is long: it goes on as many lines as it needs, broken where it can be)
    let rest = text;
    while (rest) {
      let take = rest.length;
      while (take > 1 && ctx.measureText(rest.slice(0, take)).width > w - pad * 2) take--;
      if (take < rest.length) {
        const at = Math.max(rest.lastIndexOf('@', take - 1), rest.lastIndexOf('-', take - 1), rest.lastIndexOf('.', take - 1));
        if (at > 0) take = at + 1;
      }
      ctx.fillText(rest.slice(0, take), pad, y);
      rest = rest.slice(take);
      y += size * 1.12;
    }
  };
  line(t('computer.login.noteUser'), h * 0.085, false);
  line(t('computer.login.account'), h * 0.105, true);
  y += h * 0.05;
  line(t('computer.login.notePassword'), h * 0.085, false);
  line(t('computer.login.secret'), h * 0.105, true);
}

function buildComputer() {
  const plastic = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.55 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.6 });
  const g = new THREE.Group();
  g.name = 'teacherComputer';
  /** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geometry @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
  const part = (parent, geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    parent.add(mesh);
    return mesh;
  };
  // the monitor: built facing +z, then turned to face whoever sits in the chair
  const monitor = new THREE.Group();
  part(monitor, new THREE.BoxGeometry(0.2, 0.014, 0.14), plastic, 0, 0.007, 0);
  part(monitor, new THREE.BoxGeometry(0.045, 0.13, 0.025), plastic, 0, 0.075, -0.02);
  part(monitor, new THREE.BoxGeometry(0.44, 0.285, 0.028), plastic, 0, 0.26, 0);
  // (lit from within: it shows in a dark room too)
  const screen = canvasTexture(drawScreen, 256, 160);
  const glass = part(monitor, new THREE.PlaneGeometry(0.405, 0.25), new THREE.MeshStandardMaterial({ map: screen, emissiveMap: screen, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.35 }), 0, 0.262, 0.0145);
  glass.castShadow = false;
  // a sticky note on the frame's bottom corner, hanging off the side of it, not quite straight
  const words = canvasTexture(drawNote, 512, 512);
  const note = part(monitor, new THREE.PlaneGeometry(0.15, 0.15), new THREE.MeshStandardMaterial({ map: words, emissiveMap: words, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.9, side: THREE.DoubleSide }), 0.205, 0.2, 0.0152);
  note.name = 'computerNote';
  note.rotation.z = -0.07;
  note.castShadow = false;
  onLanguageChange(() => redrawTexture(words));
  monitor.position.set(COMPUTER.monitor.x, 0, COMPUTER.monitor.z);
  monitor.rotation.y = Math.atan2(-COMPUTER.monitor.x, TEACHER_CHAIR.z - TEACHER_DESK.z - COMPUTER.monitor.z);
  g.add(monitor);
  // the keyboard along the teacher's edge of the desk, not quite square to it, and the mouse on the room side of it
  const keyboard = new THREE.Group();
  part(keyboard, new THREE.BoxGeometry(0.34, 0.018, 0.12), plastic, 0, 0.009, 0);
  const keys = part(keyboard, new THREE.PlaneGeometry(0.325, 0.105), new THREE.MeshStandardMaterial({ map: canvasTexture(drawKeys, 256, 84), roughness: 0.7 }), 0, 0.0185, 0);
  keys.rotation.x = -Math.PI / 2;
  keys.castShadow = false;
  keyboard.position.set(COMPUTER.keyboard.x, 0, COMPUTER.keyboard.z);
  keyboard.rotation.y = Math.PI - COMPUTER.keyboard.turn;
  g.add(keyboard);
  const mouse = part(g, new THREE.SphereGeometry(0.03, 14, 10), pale, COMPUTER.mouse.x, 0.012, COMPUTER.mouse.z);
  mouse.scale.set(0.95, 0.55, 1.5);
  mouse.rotation.y = Math.PI - COMPUTER.keyboard.turn;
  g.position.set(TEACHER_DESK.x, DESK_TOP, TEACHER_DESK.z);
  scene.add(g);
  return g;
}

/* ---------------- the chair ---------------- */

export function buildChair() {
  const cloth = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.85 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.4, metalness: 0.7 });
  const g = new THREE.Group();
  g.name = 'teacherChair';
  /** @param {THREE.BufferGeometry} geometry @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
  const part = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  part(new THREE.BoxGeometry(0.48, 0.07, 0.46), cloth, 0, 0.47, 0);
  // the back is on the board side: whoever sits here faces the class
  part(new THREE.BoxGeometry(0.46, 0.52, 0.06), cloth, 0, 0.82, -0.22).rotation.x = -0.08;
  part(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10), metal, 0, 0.25, 0);
  for (let i = 0; i < 5; i++) {
    const leg = part(new THREE.BoxGeometry(0.3, 0.03, 0.045), metal, 0, 0.06, 0);
    leg.rotation.y = (i / 5) * Math.PI * 2;
    leg.position.set(Math.cos(leg.rotation.y) * 0.15, 0.06, -Math.sin(leg.rotation.y) * 0.15);
  }
  g.position.set(TEACHER_CHAIR.x, 0, TEACHER_CHAIR.z);
  scene.add(g);
}

// The books, the mug and the apple, standing on the desk, the attendance sheet lying on it, and the computer.
export function buildDeskItems() {
  clipboard = buildClipboard();
  buildComputer();
  DESK_ITEMS.forEach((item, i) => {
    const model = buildItem(item);
    const at = PLACES[i];
    model.scale.setScalar(at.scale);
    model.position.set(TEACHER_DESK.x + at.x, DESK_TOP + at.y + model.position.y * at.scale, TEACHER_DESK.z + at.z);
    model.rotation.y += at.turn;
    if (item === 'book') {
      // (each book of the stack its own colour: the cover is the model's first part)
      const cover = /** @type {THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>} */ (model.children[0]);
      cover.material.color.setHex(BOOKS.colours[i % BOOKS.colours.length]);
    }
    model.traverse((o) => { o.raycast = () => {}; });
    scene.add(model);
    onDesk[i] = model;
  });
}

// Whether what is at this place can be picked up now: it is still there, and (a book) nothing is on top of it.
/** @param {number} place */
function takeable(place) {
  const desk = S.game.desk;
  if (!desk[place]) return false;
  return DESK_ITEMS[place] !== 'book' || !DESK_ITEMS.some((item, i) => i > place && item === 'book' && desk[i]);
}

/** What the teacher can look at and use here: the chair (while nobody is in it), the computer, and whatever is on the desk for the taking. */
export function deskThings() {
  const things = [SCREEN, ...TAKE.filter((_, i) => takeable(i))];
  return player.seated ? things : [CHAIR, ...things];
}

/** Into the chair behind the desk, facing the class (if the teacher can sit down now, and is not sitting already). */
export function sitDown() {
  if (!S.running || frozen() || player.seated || S.game.phase === 'over') return;
  player.seated = true;
  player.x = TEACHER_CHAIR.x;
  player.z = TEACHER_CHAIR.z;
  // facing the class
  player.yaw = Math.PI;
  player.pitch = -0.05;
  emit('rulesChanged');
}

function standUp() {
  if (!player.seated || S.chairLocked) return;
  player.seated = false;
  // out of the chair on the side away from the wall
  player.x = TEACHER_CHAIR.x + STAND_ASIDE;
  sendBack();
  emit('rulesChanged');
}

/* ---------------- calling a student up ---------------- */

// The student most squarely in the teacher's view, however far off: the one the call key means
// when there is no microphone.
function studentInView() {
  let best = null, bestDot = IN_VIEW;
  for (const s of STUDENTS) {
    const head = characterData(world.students[s.id]).headWorld;
    if (!head || S.game.students[s.id].removed) continue;
    const dx = head.x - player.x, dy = head.y - player.eye, dz = head.z - player.z;
    const dot = (dx * camForward.x + dy * camForward.y + dz * camForward.z) / (Math.hypot(dx, dy, dz) || 1);
    if (dot > bestDot) { bestDot = dot; best = s.id; }
  }
  return best;
}

/** @param {string} id @returns {Visit} */
function visitBy(id) {
  return { id, here: false };
}

/** @param {string} id */
function callUp(id) {
  const game = S.game;
  // someone whose name is still on the attendance sheet answers to it first (if they can hear
  // it), and then comes
  if (game.phase === 'attendance' && game.attendance.remaining.includes(id) && R.canCall(game)) {
    const g = world.students[id];
    R.callName(game, id, Math.hypot(g.position.x - player.x, g.position.z - player.z));
  }
  // (Steve, when his solo is due, is called to the front instead)
  if (soloCall(id)) return true;
  // (on a day of the school week before anybody is called up to the desk, nobody is)
  if (!R.has(game, 'desk') || !R.summon(game, id)) return false;
  visit = visitBy(id);
  return true;
}

function sendBack() {
  const v = visit;
  visit = null;
  if (!v) return;
  if (R.dismiss(S.game, v.id) && v.here) studentSays(v.id, 'desk.leave', Math.floor(Math.random() * lines('desk.leave').length), { priority: 2 });
  emit('rulesChanged');
}

/** @param {string} key */
function lines(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

/**
 * The teacher says something with a student standing at their desk: any way of saying "go sit
 * down" sends them back.
 * @param {string} said
 */
export function tellVisitor(said) {
  const v = visit;
  if (!v || !v.here || !S.running || frozen()) return false;
  if (!saidAnyOf(said, lines('desk.dismissals'))) return false;
  sendBack();
  return true;
}

/* ---------------- the game's hooks ---------------- */

/**
 * What E does now, as far as the desk goes, or null when the desk has no say in it.
 * @returns {{kind: 'seated' | 'coming' | 'visitor' | 'show', id: string} | null}
 */
export function deskContext() {
  if (!player.seated) return null;
  if (S.show) return { kind: 'show', id: '' };
  if (!visit) return { kind: 'seated', id: '' };
  return { kind: visit.here ? 'visitor' : 'coming', id: visit.id };
}

/**
 * The main action, looked at the chair or something on the desk, or sitting down.
 * @param {'chair' | 'seated' | 'coming' | 'visitor' | 'take' | 'show'} kind
 * @param {string} id for 'take': the place on the desk
 */
export function deskAction(kind, id) {
  if (kind === 'take') {
    const item = S.game.desk[Number(id)];
    if (item && R.takeFromDesk(S.game, Number(id))) pushLog(t('log.pickedUp', { item: t('items.' + item) }));
    else if (item && R.freeHands(S.game) < 1) pushLog(t('log.handsFull'));
  } else if (kind === 'chair') sitDown();
  else if (kind === 'show') return;
  // (with a student on their way, the key sends them back; otherwise the teacher gets up, and
  // anybody standing at the desk goes back to their seat)
  else if (visit && !visit.here) sendBack();
  else standUp();
}

/** For tests and diagnostics. */
export function deskNow() {
  return {
    seated: player.seated,
    visitor: visit ? visit.id : null,
    here: !!visit && visit.here,
  };
}

export function resetDeskside() {
  visit = null;
}

// Every frame.
export function updateDeskside() {
  // what has been taken off the desk is no longer on it
  onDesk.forEach((model, i) => { if (model) model.visible = !!S.game.desk[i]; });
  // the sheet is in the teacher's hand while attendance lasts, and on the desk once it is done
  // (unless the teacher has it out again, to cross somebody off)
  if (clipboard) clipboard.visible = S.game.phase !== 'attendance' && !registerHeldUp();
  if (!S.running) return;
  const game = S.game;
  // whatever takes the period over takes the teacher out of their chair too
  if (player.seated && (S.cutscene !== null || game.phase === 'over')) {
    player.seated = false;
    sendBack();
  }
  if (player.seated && !S.chairLocked && !frozen() && wantsToWalk()) standUp();
  // (the rules may have sent them off without asking: the period ending, say)
  // (whoever has been called to the front of the class is not here for a word at the desk)
  const up = R.atTheDesk(game);
  const called = up && up !== S.onStage ? up : null;
  if (visit && called !== visit.id) visit = null;
  if (!visit && called) visit = visitBy(called);
  if (visit && !visit.here && reachedDesk(visit.id)) {
    visit.here = true;
    studentSays(visit.id, 'desk.arrive', Math.floor(Math.random() * lines('desk.arrive').length), { priority: 2 });
    emit('rulesChanged');
  }
}

export function setupDeskside() {
  // a name, said from the chair, calls that student up (when nobody is up already)
  onName((id) => {
    if (!player.seated) return false;
    // (from the chair a name is always the desk's business: it is never a shout across the room)
    if (!visit) callUp(id);
    return true;
  });
  // while someone is at the desk, what the teacher says is said to them: nobody's name in it is
  // a shout, and "go sit down" sends them back
  onPhrase(() => !!visit && visit.here);
  onSpoken((heard) => {
    if (!visit || !visit.here) return false;
    tellVisitor(heard);
    return true;
  });
  // without a microphone: the call key calls up whoever the teacher is looking at
  onCallKey(() => {
    if (!player.seated) return false;
    // (with somebody up already, the key sends them back)
    if (visit) {
      sendBack();
      return true;
    }
    const id = studentInView();
    if (id) callUp(id);
    emit('rulesChanged');
    return true;
  });
}

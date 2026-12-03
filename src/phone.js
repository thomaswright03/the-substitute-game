// The phone on the teacher's desk. It has six lines, each with a label; looking at it and
// pressing the help key brings them up, and a number (or a click) calls one. The call rings, and
// a few seconds later whoever answers that line is in the room (visits.js has the list: each
// visit is a module of its own). A line is good for one call a period, one call at a time, and
// nobody comes out while something bigger has the room.
import { skipPetScene } from './monster.js';
import * as THREE from 'three';
import * as R from './rules.js';
import { TEACHER_DESK } from './data.js';
import { S, frozen } from './session.js';
import { scene } from './world.js';
import { canvasTexture, redrawTexture } from './textures.js';
import { $, el } from './dom.js';
import { closeDialog, openDialog } from './dialogs.js';
import { releaseLook, requestLook, stopHoverLook } from './pointer.js';
import { pushLog } from './log.js';
import { currentLanguage, t } from './strings.js';
import { keyLabel } from './keys.js';
import { play } from './audio.js';
import { emit } from './bus.js';
import { VISITS } from './visits.js';

const DESK_TOP = 0.76;
// Where it stands, from the middle of the desk top: at the teacher's edge, between the mouse and
// the mug, clear of the instructions and the attendance sheet.
const AT = { x: 0.33, z: -0.225 };
const TURN = Math.PI + 0.22; // facing whoever sits in the chair, and not quite square to the desk
const SEEN_KEY = 'substitute.visitsSeen';

/** Something the teacher can look at and use. @type {{id: 'phone', position: THREE.Vector3}[]} */
/** @type {typeof THINGS} */
const NOTHING = [];
const THINGS = [{ id: 'phone', position: new THREE.Vector3(TEACHER_DESK.x + AT.x, DESK_TOP + 0.06, TEACHER_DESK.z + AT.z) }];

/** @type {{face: THREE.Texture, lamp: THREE.MeshStandardMaterial, handset: THREE.Object3D, all: THREE.Object3D} | null} */
let model = null;
let drawn = '';
let clock = 0;
/** Whether the visit that is on can be sent on its way (it has been seen before). */
let skippable = false;
/** @type {number | null} the line of whoever is booked for today and is being kept at the door */
let waiting = null;
/** @type {Record<string, number>} how many times each visit has been seen, on this browser */
let seen = {};

/** The phone, for the teacher's aim (aim.js). */
export function phoneThings() {
  return R.has(S.game, 'phone') ? THINGS : NOTHING;
}

/* ---------------- what is going on ---------------- */

// Nobody comes out to a room that something else has hold of: Triple T (or whatever else the
// class is running from), the saucer, the principal at his work, or a performance at the front.
function roomTaken() {
  return S.cutscene !== null || S.principalSeq !== null || S.show || S.onStage !== null || S.threat !== null || S.dreading;
}

/**
 * How a line stands: what is written beside it, what is said under that, and whether it can be called.
 * @param {number} line 1 to 6
 * @returns {{label: string, note: string, can: boolean}}
 */
function lineNow(line) {
  const visit = VISITS[line - 1];
  if (!visit) return { label: t('phone.outOfOrder'), note: '', can: false };
  const rule = R.phoneLine(S.game, line);
  // (a line that is not connected on this day of the school week says so, and has no name on it yet)
  if (rule.ok === false && rule.reason === 'noLine') return { label: t('phone.notConnected'), note: '', can: false };
  const label = t(visit.label);
  if (rule.ok === false) return { label, note: t(rule.reason === 'used' ? 'phone.used' : rule.reason === 'booked' ? 'phone.booked' : 'phone.engaged'), can: false };
  if (roomTaken()) return { label, note: t('phone.notNow'), can: false };
  return { label, note: t('phone.ready'), can: true };
}

function lines() {
  return VISITS.map((_, i) => lineNow(i + 1));
}

/* ---------------- the phone itself ---------------- */

// Its face: the six line buttons, each with a lamp and a strip of card with the line's name on it.
/** @type {import('./textures.js').Draw} */
function drawFace(ctx, w, h) {
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(0, 0, w, h);
  const all = lines();
  const rowH = h / 6.2;
  all.forEach((line, i) => {
    const y = h * 0.02 + i * rowH;
    // the lamp: green for a line that can be called, red for one that can't, dark for one that is out of order
    ctx.fillStyle = line.can ? '#58d06a' : VISITS[i] ? '#c8341f' : '#3a3f47';
    ctx.beginPath();
    ctx.arc(w * 0.09, y + rowH * 0.45, rowH * 0.2, 0, Math.PI * 2);
    ctx.fill();
    // the button, and its number
    ctx.fillStyle = '#d9d6cc';
    ctx.fillRect(w * 0.18, y + rowH * 0.12, w * 0.16, rowH * 0.66);
    ctx.fillStyle = '#1d2a3a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + Math.round(rowH * 0.5) + 'px Fredoka, sans-serif';
    ctx.fillText(String(i + 1), w * 0.26, y + rowH * 0.47);
    // the strip of card
    ctx.fillStyle = VISITS[i] ? '#fbf8ee' : '#b9b6ac';
    ctx.fillRect(w * 0.38, y + rowH * 0.12, w * 0.58, rowH * 0.66);
    ctx.fillStyle = '#1d2a3a';
    ctx.font = '600 ' + Math.round(rowH * 0.4) + 'px Fredoka, sans-serif';
    const wide = ctx.measureText(line.label).width;
    ctx.save();
    ctx.translate(w * 0.67, y + rowH * 0.47);
    ctx.scale(Math.min(1, (w * 0.54) / Math.max(1, wide)), 1);
    ctx.fillText(line.label, 0, 0);
    ctx.restore();
  });
}

/** Everything the phone's face shows, as a string that changes whenever it does. */
function faceKey() {
  return currentLanguage() + '|' + lines().map((line) => line.label + (line.can ? '+' : '-')).join('|');
}

export function buildPhone() {
  const plastic = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5 });
  const g = new THREE.Group();
  g.name = 'deskPhone';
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
  // the body: a wedge, low at the front (+z, the teacher's side) and higher at the back
  part(g, new THREE.BoxGeometry(0.22, 0.03, 0.2), plastic, 0, 0.015, 0);
  part(g, new THREE.BoxGeometry(0.22, 0.058, 0.06), plastic, 0, 0.029, -0.07);
  const top = new THREE.Group();
  top.position.set(0, 0.03, 0.1);
  top.rotation.x = 0.2;
  g.add(top);
  part(top, new THREE.BoxGeometry(0.22, 0.022, 0.205), plastic, 0, 0.004, -0.1);
  const face = canvasTexture(drawFace, 320, 384);
  drawn = faceKey();
  const panel = part(top, new THREE.PlaneGeometry(0.135, 0.185), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }), 0.036, 0.0156, -0.1);
  panel.rotation.x = -Math.PI / 2;
  panel.castShadow = false;
  // the lamp that blinks while a call is ringing
  const lamp = new THREE.MeshStandardMaterial({ color: 0x5a1a12, roughness: 0.4, emissive: 0xff3a1a, emissiveIntensity: 0 });
  part(top, new THREE.SphereGeometry(0.008, 10, 8), lamp, -0.035, 0.017, -0.185);
  // the handset, in its cradle down the left side
  const handset = new THREE.Group();
  part(handset, new THREE.BoxGeometry(0.034, 0.02, 0.15), plastic, 0, 0.018, 0);
  for (const z of [-0.07, 0.07]) part(handset, new THREE.CylinderGeometry(0.024, 0.021, 0.026, 14), plastic, 0, 0.004, z);
  handset.position.set(-0.07, 0.022, -0.1);
  top.add(handset);
  // its cord, in a coil off the back corner
  const turns = 9, coil = [];
  for (let i = 0; i <= turns * 8; i++) {
    const a = (i / 8) * Math.PI * 2, k = i / (turns * 8);
    coil.push(new THREE.Vector3(-0.125 - Math.sin(k * Math.PI) * 0.03 + Math.cos(a) * 0.008, 0.012 + Math.sin(a) * 0.008, -0.08 + k * 0.13));
  }
  part(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), turns * 8, 0.0022, 5), plastic, 0, 0, 0).castShadow = false;
  g.position.set(TEACHER_DESK.x + AT.x, DESK_TOP, TEACHER_DESK.z + AT.z);
  g.rotation.y = TURN;
  scene.add(g);
  model = { face, lamp, handset, all: g };
}

/* ---------------- the panel ---------------- */

/** @type {HTMLButtonElement[]} the six line buttons, in order */
const buttons = [];

function renderLines() {
  const list = $('phoneLines');
  if (!buttons.length) {
    VISITS.forEach((_, i) => {
      const button = document.createElement('button');
      button.className = 'discOpt';
      button.type = 'button';
      button.dataset.line = String(i + 1);
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = String(i + 1);
      const text = document.createElement('span');
      text.className = 'optText';
      text.append(document.createElement('span'), document.createElement('small'));
      button.append(key, text);
      button.addEventListener('click', () => choosePhoneLine(i + 1));
      list.append(button);
      buttons.push(button);
    });
  }
  lines().forEach((line, i) => {
    const [label, note] = /** @type {HTMLElement[]} */ ([...buttons[i].querySelectorAll('.optText > *')]);
    label.textContent = line.label;
    note.textContent = line.note;
    note.hidden = !line.note;
    buttons[i].disabled = !line.can;
  });
}

/** Picks the phone up: the six lines, and what can be called. */
export function openPhone() {
  if (!S.running || S.phoneOpen || frozen()) return;
  S.phoneOpen = true;
  renderLines();
  releaseLook();
  stopHoverLook();
  openDialog(el.phoneOverlay, buttons.find((b) => !b.disabled) || $('phoneCancel'));
  emit('rulesChanged');
}

/** ...and puts it down. */
export function closePhone() {
  if (!S.phoneOpen) return;
  S.phoneOpen = false;
  closeDialog(el.phoneOverlay);
  if (S.running) requestLook();
  emit('rulesChanged');
}

/**
 * A line is chosen: by its number key, or a click on it.
 * @param {number} line 1 to 6
 */
export function choosePhoneLine(line) {
  if (!S.phoneOpen) return;
  const visit = VISITS[line - 1];
  const now = lineNow(line);
  if (!visit || !now.can) return;
  closePhone();
  // (a line nobody is at the other end of yet: it is not used up by trying it)
  if (!visit.start) {
    play('phoneRing');
    pushLog(t('log.phoneNoAnswer', { line: now.label }));
    return;
  }
  R.phoneCall(S.game, line);
  emit('rulesChanged');
}

/* ---------------- calls and visits ---------------- */

function loadSeen() {
  try {
    const saved = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    seen = saved && typeof saved === 'object' ? saved : {};
  } catch { seen = {}; }
}

/** The call has been made (rules.js: 'phoneCalled'). @param {number} line */
export function phoneRings(line) {
  const visit = VISITS[line - 1];
  play('phoneRing');
  pushLog(t('log.phoneCalled', { line: visit ? t(visit.label) : String(line) }));
}

/**
 * ...and answered in person ('visitArrived').
 * @param {number} line
 * @param {boolean} [booked] nobody sent for them: they were booked for today (and wait at the door, if the room is not theirs to walk into yet)
 */
export function visitArrives(line, booked = false) {
  const visit = VISITS[line - 1];
  if (booked && visit && visit.start && roomTaken()) {
    waiting = line;
    return;
  }
  if (booked) pushLog(t('log.visitBooked', { line: visit ? t(visit.label) : String(line) }));
  // (something else got here first: they take one look in at the door)
  if (!visit || !visit.start || roomTaken()) {
    R.visitOver(S.game);
    pushLog(t('log.visitTurnedBack'));
    return;
  }
  // a visit that has been seen before, on this browser, can be sent on its way
  skippable = (seen[visit.id] || 0) >= 1;
  seen[visit.id] = (seen[visit.id] || 0) + 1;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* lasts for this visit */ }
  visit.start();
  // (said to whoever has a key to do it with)
  if (skippable && !S.isTouch) pushLog(t('log.visitSkipHint', { skipKey: keyLabel('skip') }));
}

/** The visit that is on now, if one is. */
function visitNow() {
  const line = S.game.phone.visit;
  return line === null ? null : VISITS[line - 1] || null;
}

/** The skip key: a visit that has been seen before is cut short. Returns whether there was one to cut. */
export function skipVisit() {
  // (the class pet getting out is not a visit, but it is a scene that can be seen twice: monster.js)
  if (skipPetScene()) return true;
  const visit = visitNow();
  if (!S.running || frozen() || !visit || !skippable || !visit.skip) return false;
  skippable = false;
  visit.skip();
  pushLog(t('log.visitSkipped'));
  emit('rulesChanged');
  return true;
}

/**
 * Every frame.
 * @param {number} dt seconds of play since the last one (0 while everything is held still)
 */
export function updatePhone(dt) {
  const game = S.game;
  if (model) {
    clock += dt;
    // the lamp blinks and the handset is off its cradle while a call is ringing
    const ringing = S.running && !!game.phone.ringing;
    model.lamp.emissiveIntensity = ringing && Math.sin(clock * 14) > 0 ? 3 : 0;
    model.handset.position.y = ringing ? 0.06 : 0.022;
    model.handset.rotation.z = ringing ? -0.35 : 0;
    const key = faceKey();
    if (key !== drawn) {
      drawn = key;
      redrawTexture(model.face);
    }
  }
  // (somebody booked for today has been kept at the door: in they come, as soon as the room is free)
  if (waiting !== null && S.running) {
    if (roomTaken()) return;
    const line = waiting;
    waiting = null;
    visitArrives(line, true);
  }
  const visit = visitNow();
  if (!S.running) {
    // (no period is being played: whoever is here holds still, and whatever they were playing stops)
    if (visit && visit.update) visit.update(0);
    return;
  }
  if (game.phone.visit === null) return;
  // (whatever takes the period over sends a visitor packing)
  if (visit && visit.skip && S.cutscene !== null) visit.skip();
  if (visit && visit.update) visit.update(dt);
  if (!visit || !visit.finished || visit.finished()) {
    skippable = false;
    R.visitOver(game);
    emit('rulesChanged');
  }
}

/** A new period: the phone is on its cradle, and nobody it brought is in the room. */
export function resetPhone() {
  if (S.phoneOpen) closePhone();
  skippable = false;
  waiting = null;
  // (on a day of the school week that has no phone, there is none on the desk)
  if (model) model.all.visible = R.has(S.game, 'phone');
  for (const visit of VISITS) if (visit && visit.reset) visit.reset();
}

export function setupPhone() {
  loadSeen();
  $('phoneCancel').addEventListener('click', closePhone);
}

/** For tests and diagnostics. */
export function phoneNow() {
  return {
    open: S.phoneOpen,
    at: THINGS[0].position,
    lines: lines(),
    ringing: S.game.phone.ringing ? S.game.phone.ringing.line : null,
    visit: S.game.phone.visit,
    skippable,
    seen: { ...seen },
  };
}

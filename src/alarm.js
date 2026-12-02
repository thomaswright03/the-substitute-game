// The emergency button. It sits under a locked cover on the back wall, by the door. The code
// that opens it is on the sheet of instructions the regular teacher left on their desk, and is
// different every period.
// Nobody says what the button is for. (aliens.js knows.)
import * as THREE from 'three';
import './three-setup.js';
import { ROOM } from './data.js';
import { freeHands, has } from './rules.js';
import { clockAt, dayOf } from './week.js';
import { S, frozen } from './session.js';
import { scene } from './world.js';
import { TEACHER_DESK } from './data.js';
import { canvasTexture, redrawTexture } from './textures.js';
import { $, el, setText } from './dom.js';
import { keyLabel } from './keys.js';
import { emit } from './bus.js';
import { openDialog, closeDialog } from './dialogs.js';
import { pushLog } from './log.js';
import { formatClock, lookup, t } from './strings.js';
import { play } from './audio.js';
import { releaseLook, requestLook, stopHoverLook } from './pointer.js';
import { startAbduction } from './aliens.js';

const DIGITS = 4;
let code = '0000';
let unlocked = false;
let typed = '';
/** @type {THREE.Texture | null} */
let noteTex = null;
/** @type {THREE.Object3D | null} */
let cover = null;
/** @type {THREE.Object3D | null} the emergency panel on the wall, all of it */
let wallPanel = null;
/** @type {THREE.MeshStandardMaterial | null} */
let buttonMat = null;

const NOTE_AT = new THREE.Vector3(TEACHER_DESK.x + 0.02, 0.765, TEACHER_DESK.z + 0.1);
const PANEL_AT = new THREE.Vector3(-1.25, 1.3, ROOM.backZ - 0.07);

/** @type {{id: 'note' | 'panel', position: THREE.Vector3}[]} */
const THINGS = [{ id: 'note', position: NOTE_AT }, { id: 'panel', position: PANEL_AT }];

/** The things in the room the teacher can look at and use, besides the students. */
export function alarmThings() {
  return has(S.game, 'alarm') ? THINGS : THINGS.slice(0, 1);
}

// What the sheet says is what there is that day. Free Play has the lot; on a day of the school
// week, a line about something that is not in the day is left off, the day's own lines are
// added, and where there is no Triple T to be warned about the last line is the week's one rule.
/** Which lines of each list are about something a period may not have (null: every period has it). @type {Record<string, (import('./week.js').Feature | null)[]>} */
const ABOUT = {
  'alarm.sheetItems': [null, 'solo', null],
  'alarm.sheetOptions': ['pit', 'lightning', null, null],
  'alarm.sheetMore': [null, 'protest'],
};

/** What is on the sheet this period: the jobs (the last has the choices under it), what else, the code if there is one, and the last line. */
function sheetNow() {
  const game = S.game;
  /** @param {string} key */
  const lines = (key) => listOf(key).filter((_, i) => { const about = (ABOUT[key] || [])[i]; return !about || has(game, about); });
  const more = lines('alarm.sheetMore');
  const day = game.day ? dayOf(game.day.id) : null;
  for (const key of day ? day.sheet : []) {
    const booked = day && day.scheduled[0];
    const at = booked ? clockAt(booked.at, game.tuning.period) : { hours: 9, minutes: 5 };
    more.push(t(key, { time: formatClock(at.hours, at.minutes) }));
  }
  const warned = has(game, 'tripleT');
  if (game.day && warned) more.push(t('week.sheetRule'));
  return {
    items: lines('alarm.sheetItems'),
    options: lines('alarm.sheetOptions'),
    more,
    code: has(game, 'alarm') ? t('alarm.sheetCode', { code }) : null,
    loud: t(warned ? 'alarm.sheetNeverLoud' : 'week.sheetLoud'),
  };
}

/** What the prompts need to know. */
export function alarmState() {
  return { code, unlocked };
}

/** @param {string} key */
function listOf(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

// The sheet: a page of handwriting. Each line is wrapped to the page; the choices of discipline
// are set in under their line; the last line is the one in capitals, underlined twice.
/** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h */
function drawSheet(ctx, w, h) {
  ctx.fillStyle = '#fbf8ee';
  ctx.fillRect(0, 0, w, h);
  // ruled lines and a margin, as on a page torn from a pad
  ctx.strokeStyle = 'rgba(70,110,170,0.18)';
  ctx.lineWidth = 1;
  for (let y = 96; y < h - 20; y += 34) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(200,52,31,0.3)';
  ctx.beginPath();
  ctx.moveTo(52, 0);
  ctx.lineTo(52, h);
  ctx.stroke();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1d2a3a';
  ctx.font = '700 38px Fredoka, sans-serif';
  ctx.fillText(t('alarm.sheetTitle'), 64, 62);
  let y = 112;
  /** @param {string} text @param {number} x @param {string} font @param {string} [bullet] */
  const write = (text, x, font, bullet = '') => {
    ctx.font = font;
    if (bullet) ctx.fillText(bullet, x - 22, y);
    let line = '';
    for (const word of text.split(' ')) {
      const longer = line ? line + ' ' + word : word;
      if (line && ctx.measureText(longer).width > w - x - 18) {
        ctx.fillText(line, x, y);
        y += 30;
        line = word;
      } else line = longer;
    }
    ctx.fillText(line, x, y);
    y += 34;
  };
  const body = '500 25px Fredoka, sans-serif', small = '500 22px Fredoka, sans-serif';
  const sheet = sheetNow();
  sheet.items.forEach((item, i) => {
    write(item, 86, body, '•');
    // (the last of these is the one with choices under it)
    if (i === sheet.items.length - 1) for (const option of sheet.options) write(option, 124, small, '–');
  });
  for (const item of sheet.more) write(item, 86, body, '•');
  if (sheet.code) write(sheet.code, 86, '700 26px Fredoka, sans-serif', '•');
  y += 8;
  write(t('alarm.sheetNever'), 64, body);
  ctx.fillStyle = '#c8341f';
  write(sheet.loud, 64, '700 31px Fredoka, sans-serif');
  ctx.fillRect(64, y - 26, Math.min(w - 90, 390), 3);
  ctx.fillRect(64, y - 19, Math.min(w - 90, 390), 3);
}

/** Holds the sheet up to read: the whole page, close to. */
export function openInstructions() {
  if (!S.running || S.sheetOpen || frozen()) return;
  // (it is picked up to be read, and that takes a hand with nothing in it)
  if (freeHands(S.game) < 1) {
    pushLog(t('log.handsFull'));
    return;
  }
  S.sheetOpen = true;
  setText(el.sheetTitle, t('alarm.sheetTitle'));
  el.sheetList.textContent = '';
  /** @param {HTMLElement} list @param {string} text */
  const item = (list, text) => {
    const li = document.createElement('li');
    li.textContent = text;
    list.append(li);
    return li;
  };
  const sheet = sheetNow();
  sheet.items.forEach((text, i) => {
    const li = item(el.sheetList, text);
    if (i !== sheet.items.length - 1) return;
    const options = document.createElement('ul');
    for (const option of sheet.options) item(options, option);
    li.append(options);
  });
  for (const text of sheet.more) item(el.sheetList, text);
  if (sheet.code) item(el.sheetList, sheet.code).className = 'sheetCode';
  setText(el.sheetNever, t('alarm.sheetNever'));
  setText(el.sheetLoud, sheet.loud);
  setText(el.sheetClose, t('alarm.sheetDone', { seatsKey: keyLabel('seats') }));
  releaseLook();
  stopHoverLook();
  openDialog(el.sheetOverlay, el.sheetClose);
  emit('rulesChanged');
}

/** ...and puts it down again. Having read it is the first job of the period done. */
export function closeInstructions() {
  if (!S.sheetOpen) return;
  S.sheetOpen = false;
  S.instructionsRead = true;
  closeDialog(el.sheetOverlay);
  if (S.running) requestLook();
  emit('rulesChanged');
}

export function buildAlarm() {
  // the sheet the regular teacher left: what to do today, the code, and the one thing not to do
  noteTex = canvasTexture(drawSheet, 512, 716);
  const note = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.9 }));
  // lying on the desk, the right way up for whoever sits in the teacher's chair
  note.rotation.set(-Math.PI / 2, 0, Math.PI + 0.1);
  note.position.copy(NOTE_AT);
  note.receiveShadow = true;
  note.raycast = () => {};
  scene.add(note);

  // the panel: a yellow-and-black box, a keypad, and the button under its cover
  const panel = new THREE.Group();
  wallPanel = panel;
  const face = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#f2b93b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d1f22';
    for (let x = -h; x < w; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + 22, 0); ctx.lineTo(x + 22 + 40, 40); ctx.lineTo(x + 40, 40);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, h - 40); ctx.lineTo(x + 22, h - 40); ctx.lineTo(x + 22 + 40, h); ctx.lineTo(x + 40, h);
      ctx.fill();
    }
    // the keypad, bottom right
    ctx.fillStyle = '#2b2d31';
    ctx.fillRect(w * 0.6, h * 0.5, w * 0.32, h * 0.36);
    ctx.fillStyle = '#e9e6dc';
    for (let i = 0; i < 12; i++) ctx.fillRect(w * 0.625 + (i % 3) * w * 0.095, h * 0.52 + Math.floor(i / 3) * h * 0.083, w * 0.075, h * 0.062);
    ctx.fillStyle = '#c8341f';
    ctx.textAlign = 'center';
    ctx.font = '700 40px Fredoka, sans-serif';
    ctx.fillText('!', w * 0.76, h * 0.38);
  }, 384, 384);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.06), [
    new THREE.MeshStandardMaterial({ color: 0x8a6a1f }), new THREE.MeshStandardMaterial({ color: 0x8a6a1f }),
    new THREE.MeshStandardMaterial({ color: 0x8a6a1f }), new THREE.MeshStandardMaterial({ color: 0x8a6a1f }),
    new THREE.MeshStandardMaterial({ color: 0x8a6a1f }), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }),
  ]);
  buttonMat = new THREE.MeshStandardMaterial({ color: 0xc8341f, roughness: 0.35, emissive: 0xff2a10, emissiveIntensity: 0 });
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.05, 20), buttonMat);
  button.rotation.x = Math.PI / 2;
  button.position.set(0.07, 0.03, -0.05);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 20), new THREE.MeshStandardMaterial({ color: 0x25262b, roughness: 0.5 }));
  base.rotation.x = Math.PI / 2;
  base.position.set(0.07, 0.03, -0.035);
  // the cover: clear, hinged along its top edge
  cover = new THREE.Group();
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.09), new THREE.MeshPhysicalMaterial({ color: 0xdff1ff, transparent: true, opacity: 0.28, roughness: 0.05 }));
  lid.position.set(0, -0.11, -0.045);
  lid.userData.noAO = true;
  cover.add(lid);
  cover.position.set(0.07, 0.14, -0.035);
  panel.add(box, base, button, cover);
  panel.position.copy(PANEL_AT);
  panel.traverse((o) => { o.raycast = () => {}; });
  scene.add(panel);
}

/** A new period: a new code, the cover shut and locked. */
export function resetAlarm() {
  code = String(Math.floor(Math.random() * 10 ** DIGITS)).padStart(DIGITS, '0');
  unlocked = false;
  typed = '';
  if (noteTex) redrawTexture(noteTex);
  if (cover) cover.rotation.x = 0;
  // (on a day of the school week before there is an emergency button, there is none on the wall)
  if (wallPanel) wallPanel.visible = has(S.game, 'alarm');
  if (buttonMat) buttonMat.emissiveIntensity = 0;
  if (S.keypadOpen) closeKeypad();
  if (S.sheetOpen) closeInstructions();
}

function showTyped(denied = false) {
  $('keypadDisplay').textContent = denied ? t('alarm.denied') : typed.padEnd(DIGITS, '·').split('').join(' ');
  $('keypadDisplay').classList.toggle('denied', denied);
}

export function openKeypad() {
  if (!S.running || S.keypadOpen || unlocked) return;
  S.keypadOpen = true;
  typed = '';
  showTyped();
  releaseLook();
  stopHoverLook();
  openDialog(el.keypadOverlay);
}

export function closeKeypad() {
  if (!S.keypadOpen) return;
  S.keypadOpen = false;
  closeDialog(el.keypadOverlay);
  if (S.running) requestLook();
}

/**
 * A key of the keypad: a digit, 'clear' or 'enter'.
 * @param {string} key
 */
export function keypadKey(key) {
  if (!S.keypadOpen) return;
  if (key === 'clear') typed = typed.slice(0, -1);
  else if (key === 'enter') {
    if (typed.length < DIGITS) return;
    if (typed === code) {
      unlocked = true;
      if (cover) cover.rotation.x = 1.9;
      if (buttonMat) buttonMat.emissiveIntensity = 1.6;
      play('caught');
      pushLog(t('log.alarmUnlocked'));
      closeKeypad();
      return;
    }
    play('buzz');
    pushLog(t('log.alarmDenied'));
    typed = '';
    showTyped(true);
    return;
  } else if (/^\d$/.test(key) && typed.length < DIGITS) typed += key;
  showTyped();
}

/** The button itself: once the cover is open, it can be pressed. Once. */
export function pressAlarm() {
  if (!unlocked || !S.running || S.cutscene) return;
  if (buttonMat) buttonMat.emissiveIntensity = 4;
  pushLog(t('log.alarmPressed'));
  startAbduction();
}

export function setupAlarm() {
  for (const key of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('#keypadOverlay [data-key]'))) {
    key.addEventListener('click', () => keypadKey(key.dataset.key || ''));
  }
  $('keypadCancel').addEventListener('click', closeKeypad);
  el.sheetClose.addEventListener('click', closeInstructions);
}

// The emergency button. It sits under a locked cover on the back wall, by the door. The code
// that opens it is on a sticky note on the teacher's desk, and is different every period.
// Nobody says what the button is for. (aliens.js knows.)
import * as THREE from 'three';
import './three-setup.js';
import { ROOM } from './data.js';
import { S } from './session.js';
import { scene } from './world.js';
import { TEACHER_DESK } from './scene.js';
import { canvasTexture, redrawTexture } from './textures.js';
import { $, el } from './dom.js';
import { openDialog, closeDialog } from './dialogs.js';
import { pushLog } from './log.js';
import { t } from './strings.js';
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
/** @type {THREE.MeshStandardMaterial | null} */
let buttonMat = null;

const NOTE_AT = new THREE.Vector3(TEACHER_DESK.x + 0.32, 0.765, TEACHER_DESK.z + 0.12);
const PANEL_AT = new THREE.Vector3(-1.25, 1.3, ROOM.backZ - 0.07);

/** @type {{id: 'note' | 'panel', position: THREE.Vector3}[]} */
const THINGS = [{ id: 'note', position: NOTE_AT }, { id: 'panel', position: PANEL_AT }];

/** The things in the room the teacher can look at and use, besides the students. */
export function alarmThings() {
  return THINGS;
}

/** What the prompts need to know. */
export function alarmState() {
  return { code, unlocked };
}

export function buildAlarm() {
  // the note: a yellow square with the code in marker
  noteTex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#f7e06a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, 0, w, h * 0.16);
    ctx.fillStyle = '#1d2a3a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 44px Fredoka, sans-serif';
    ctx.fillText(t('alarm.note'), w / 2, h * 0.36);
    ctx.font = '700 86px Fredoka, sans-serif';
    ctx.fillText(code.split('').join(' '), w / 2, h * 0.7);
  }, 256, 256);
  const note = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19), new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.9 }));
  note.rotation.set(-Math.PI / 2, 0, 0.5);
  note.position.copy(NOTE_AT);
  note.receiveShadow = true;
  note.raycast = () => {};
  scene.add(note);

  // the panel: a yellow-and-black box, a keypad, and the button under its cover
  const panel = new THREE.Group();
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
  if (buttonMat) buttonMat.emissiveIntensity = 0;
  if (S.keypadOpen) closeKeypad();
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
}

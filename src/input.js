// Keyboard, mouse, touch and the on-screen stick, turned into look, walk and action calls.
import { applyStaticStrings, fill, lookup, setTouchStrings } from './strings.js';
import { el } from './dom.js';
import { S, teacherFree } from './session.js';
import { applyLookDelta, joy, keys, look, releaseKeys } from './player.js';
import { mouseFactor } from './looking.js';
import { topDialog } from './dialogs.js';
import { justPausedByEsc, requestLook, setupPointerLock, stopHoverLook, takeSkipNextMove } from './pointer.js';
import { currentContext, disciplineAction, peltAction, primaryAction, slapAction } from './aim.js';
import { fireAction } from './gun.js';
import { startCalling, stopCalling } from './call.js';
import { skipNote } from './asides.js';
import { setSeatChart, toggleSeatChart } from './seating.js';
import { chooseDiscipline, closeDiscipline } from './discipline.js';
import { closeInstructions, closeKeypad, keypadKey, openInstructions } from './alarm.js';
import { summonTripleT } from './triplet.js';
import { choosePhoneLine, closePhone, skipVisit } from './phone.js';
import { refreshButtonLabels, setPaused } from './round.js';
import { cancelConfirm } from './confirm.js';
import { closeSheet, isSheet } from './sheets.js';
import { audioPrefs, setMuted } from './audio.js';
import { DIGITS, actionFor, eventCode, heldKey, learnFromKeyEvent } from './keys.js';
import { on } from './bus.js';

// radians of turn for each pixel the pointer moves, at the usual speed (Settings has a slider: looking.js)
const LOOK_SENS = 0.0034;
const POINTER_LOCK_SENS = 0.0024;
const MAX_LOCKED_DELTA = 250; // browsers sometimes report one huge jump right after locking

// Typed in a row during a period, these do what saying a certain sentence out loud does (triplet.js).
const DRUMMED = ['KeyT', 'KeyU', 'KeyN', 'KeyG'];
/** @type {string[]} the last few keys pressed */
const typed = [];

let lastPX = 0, lastPY = 0;
/** @type {number | null} the finger that is turning the view */
let touchLookId = null;

/* ---------------- device ---------------- */

/** @param {boolean} on the player is using a touch screen */
export function setTouch(on) {
  if (S.isTouch === on) return;
  S.isTouch = on;
  document.body.classList.toggle('touch', on);
  setTouchStrings(on);
  applyStaticStrings(document);
  refreshButtonLabels();
  renderControlsLists();
}

export function renderControlsLists() {
  const table = lookup(S.isTouch ? 'controls.touch' : 'controls.keyboard');
  /** @type {[string, string][]} */
  const rows = Array.isArray(table) ? table : [];
  document.querySelectorAll('[data-controls]').forEach((dl) => {
    dl.textContent = '';
    for (const [key, what] of rows) {
      const item = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = fill(key); // the keyboard's own key names (keys.js)
      const dd = document.createElement('dd');
      dd.textContent = fill(what);
      item.append(dt, dd);
      dl.append(item);
    }
  });
}

/* ---------------- mouse and touch look ---------------- */

function setupPointer() {
  setupPointerLock();
  el.canvas.addEventListener('click', () => {
    if (!S.isTouch) requestLook();
  });
  el.canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    setTouch(true);
    if (touchLookId === null) {
      touchLookId = e.pointerId;
      lastPX = e.clientX;
      lastPY = e.clientY;
      try { el.canvas.setPointerCapture(e.pointerId); } catch { /* capture is optional */ }
    }
  });
  el.canvas.addEventListener('pointermove', (e) => {
    if (look.pointerLocked) return;
    if (e.pointerType === 'touch') {
      if (e.pointerId !== touchLookId) return;
      if (S.running && teacherFree()) applyLookDelta(e.clientX - lastPX, e.clientY - lastPY, LOOK_SENS * mouseFactor());
      lastPX = e.clientX;
      lastPY = e.clientY;
      return;
    }
    // mouse without pointer lock: relative look while the cursor moves over the classroom
    if (S.running && teacherFree() && look.hoverInside && !S.seatChartOpen) applyLookDelta(e.clientX - lastPX, e.clientY - lastPY, LOOK_SENS * mouseFactor());
    lastPX = e.clientX;
    lastPY = e.clientY;
    look.hoverInside = true;
    const rect = el.canvas.getBoundingClientRect();
    look.edgeX = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)));
    look.edgeY = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)));
  });
  // leaving the canvas (to the pause button, a panel, or out of the window) stops edge turning at once
  el.canvas.addEventListener('pointerleave', stopHoverLook);
  el.canvas.addEventListener('pointerout', stopHoverLook);
  window.addEventListener('blur', stopHoverLook);
  /** @param {PointerEvent} e */
  const endTouchLook = (e) => {
    if (e.pointerId === touchLookId) touchLookId = null;
  };
  el.canvas.addEventListener('pointerup', endTouchLook);
  el.canvas.addEventListener('pointercancel', endTouchLook);
  window.addEventListener('mousemove', (e) => {
    if (!look.pointerLocked || !S.running || !teacherFree()) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    if (takeSkipNextMove() || Math.abs(dx) > MAX_LOCKED_DELTA || Math.abs(dy) > MAX_LOCKED_DELTA) return;
    applyLookDelta(dx, dy, POINTER_LOCK_SENS * mouseFactor());
  });
}

/* ---------------- the on-screen stick ---------------- */

function setupJoystick() {
  el.joystick.addEventListener('pointerdown', (e) => {
    joy.active = true;
    joy.id = e.pointerId;
    try { el.joystick.setPointerCapture(e.pointerId); } catch { /* capture is optional */ }
    e.preventDefault();
  });
  el.joystick.addEventListener('pointermove', (e) => {
    if (!joy.active || e.pointerId !== joy.id) return;
    const r = el.joystick.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2;
    const len = Math.min(Math.hypot(dx, dy), max);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * len, ky = Math.sin(ang) * len;
    el.knob.style.left = 'calc(50% + ' + kx + 'px)';
    el.knob.style.top = 'calc(50% + ' + ky + 'px)';
    joy.x = kx / max;
    joy.y = ky / max;
  });
  /** @param {PointerEvent} e */
  const joyReset = (e) => {
    if (e.pointerId !== joy.id) return;
    joy.active = false;
    joy.x = joy.y = 0;
    el.knob.style.left = '50%';
    el.knob.style.top = '50%';
  };
  el.joystick.addEventListener('pointerup', joyReset);
  el.joystick.addEventListener('pointercancel', joyReset);
}

/* ---------------- keyboard ---------------- */

/** @type {Record<number, import('./rules.js').DisciplineOption>} */
const MENU_OPTIONS = { 1: 'talk', 2: 'detention', 3: 'principal', 4: 'zap', 5: 'read' };

/** @param {KeyboardEvent} e */
function onKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  learnFromKeyEvent(e);
  // bindings go by the key's position, not the character it types (see keys.js)
  const code = eventCode(e);
  const action = actionFor(code);
  const top = topDialog();

  if (isSheet(top)) {
    // how to play, settings and the Voice studio close on Escape and leave the rest to their controls
    if (top && code === 'Escape') { e.preventDefault(); closeSheet(top); }
    return;
  }
  if (top === el.discOverlay) {
    const option = MENU_OPTIONS[DIGITS[code]];
    if (option) { e.preventDefault(); chooseDiscipline(option); }
    else if (code === 'Escape') { e.preventDefault(); closeDiscipline(); }
    return;
  }
  if (top === el.keypadOverlay) {
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
    const key = digit ? digit[1] : code === 'Enter' || code === 'NumpadEnter' ? 'enter' : code === 'Backspace' || code === 'Delete' ? 'clear' : '';
    if (key) { e.preventDefault(); keypadKey(key); }
    else if (code === 'Escape') { e.preventDefault(); closeKeypad(); }
    return;
  }
  if (top === el.phoneOverlay) {
    // the phone's six lines: a number calls one; Esc, or the key that picked it up, puts it down
    const line = DIGITS[code];
    if (line) { e.preventDefault(); choosePhoneLine(line); }
    else if (code === 'Escape' || action === 'help') { e.preventDefault(); closePhone(); }
    return;
  }
  if (top === el.sheetOverlay) {
    // the sheet of instructions, held up: the key that picked it up puts it down, and so do Esc and E
    if (code === 'Escape' || action === 'seats' || action === 'help') { e.preventDefault(); closeInstructions(); }
    return;
  }
  if (top === el.confirmOverlay) {
    if (code === 'Escape') { e.preventDefault(); cancelConfirm(); }
    return;
  }
  if (top === el.pauseOverlay) {
    // some browsers deliver the Esc that released pointer lock (and paused) as a key press too
    if ((code === 'Escape' && !justPausedByEsc()) || action === 'pause') { e.preventDefault(); setPaused(false); }
    return;
  }
  if (top) return; // start / end screens: their buttons handle Enter and Space

  if (!S.running) return;
  const held = heldKey(code);
  // (a key of the drummed sentence counts toward it even when the player walks with it)
  if (!e.repeat && (!held || DRUMMED.includes(code))) {
    typed.push(code);
    if (typed.length > DRUMMED.length) typed.shift();
    if (DRUMMED.every((key, i) => typed[i] === key)) {
      typed.length = 0;
      summonTripleT();
    }
  }
  if (held) {
    keys[code] = true;
    // (the arrows and the space bar would scroll the page)
    if (!code.startsWith('Shift')) e.preventDefault();
    return;
  }
  if (e.repeat) return;
  if (code === 'Escape') {
    if (S.seatChartOpen) setSeatChart(false);
    else if (!justPausedByEsc()) setPaused(true);
    e.preventDefault();
    return;
  }
  switch (action) {
    case 'help': primaryAction(); break;
    case 'discipline': disciplineAction(); break;
    case 'slap': slapAction(); break;
    case 'pelt': peltAction(); break;
    case 'fire': fireAction(); break;
    case 'seats': {
      // (looking at the sheet on the teacher's desk, the same key picks it up to read)
      const ctx = currentContext();
      if (ctx && ctx.kind === 'note') openInstructions();
      else toggleSeatChart(true); // keyboard users land on the chart's first seat
      break;
    }
    case 'rollCall': startCalling(); break; // held to mute the microphone (or, without one, pressed to speak): see keyup
    case 'pause': setPaused(true); break;
    case 'mute': setMuted(!audioPrefs().muted); break;
    case 'skip': if (!skipNote() && !skipVisit()) return; break;
    default: return;
  }
  e.preventDefault();
}

/* ---------------- somewhere to type ---------------- */

/** Whether this is something that is typed into: a text box, or anything else that takes the keys for itself. @param {EventTarget | null} node */
function takesTyping(node) {
  if (node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) return true;
  if (node instanceof HTMLInputElement) return !['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'reset', 'color'].includes(node.type);
  return node instanceof HTMLElement && node.isContentEditable;
}

/** @type {Set<string>} the keys that were down when a text box took the keyboard: they type nothing until they have been let go */
const carried = new Set();

// A key held to walk when a text box (the hangman word, say) or a dialog takes the keyboard is
// let go there and then: its release goes to the box, not to the game, and the teacher would walk
// on until the word was in. And the key itself, still down, does not fill the box with its letter.
function letGoForTyping() {
  for (const code in keys) if (keys[code]) carried.add(code);
  releaseKeys();
  stopCalling();
}

function setupTyping() {
  document.addEventListener('focusin', (e) => { if (takesTyping(e.target)) letGoForTyping(); });
  on('dialogOpened', () => {
    releaseKeys();
    stopCalling();
  });
  // (before anything else sees the key: a box that keeps its keys to itself keeps these too)
  window.addEventListener('keydown', (e) => {
    if (!carried.size) return;
    const code = eventCode(e);
    if (e.repeat && carried.has(code) && takesTyping(e.target)) e.preventDefault();
    else carried.delete(code);
  }, true);
}

export function setupInput() {
  setupPointer();
  setupJoystick();
  setupTyping();
  window.addEventListener('keydown', onKeyDown);
  // (on its way down, so that a text box which keeps its keys to itself cannot keep a release from the game)
  window.addEventListener('keyup', (e) => {
    const code = eventCode(e);
    keys[code] = false;
    carried.delete(code);
    if (actionFor(code) === 'rollCall') stopCalling();
  }, true);
  window.addEventListener('blur', () => {
    releaseKeys();
    stopCalling();
  });
}

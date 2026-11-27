// Asking first. One dialog, two buttons: the one that does it, and the one that doesn't (which
// has the focus, so a stray Enter changes nothing). Escape says no too (input.js).
import { el } from './dom.js';
import { closeDialog, openDialog } from './dialogs.js';

/** @type {(() => void) | null} */
let onYes = null;
/** @type {(() => void) | null} */
let onNo = null;

/**
 * @param {{title: string, body: string, yes: string, no: string}} words
 * @param {() => void} action what happens on "yes"
 * @param {() => void} [otherwise] what happens when the answer is no
 */
export function askFirst(words, action, otherwise) {
  onYes = action;
  onNo = otherwise || null;
  el.confirmTitle.textContent = words.title;
  el.confirmBody.textContent = words.body;
  el.confirmYes.textContent = words.yes;
  el.confirmNo.textContent = words.no;
  openDialog(el.confirmOverlay, el.confirmNo);
}

/** Whether something is being asked right now. */
export function asking() {
  return !el.confirmOverlay.hidden;
}

/** The answer is no (or whatever was being asked no longer matters: `quietly`). @param {boolean} [quietly] */
export function cancelConfirm(quietly = false) {
  if (el.confirmOverlay.hidden) return;
  const no = onNo;
  onYes = onNo = null;
  closeDialog(el.confirmOverlay);
  if (no && !quietly) no();
}

function acceptConfirm() {
  const action = onYes;
  cancelConfirm(true);
  if (action) action();
}

export function setupConfirm() {
  el.confirmYes.addEventListener('click', acceptConfirm);
  el.confirmNo.addEventListener('click', () => cancelConfirm());
}

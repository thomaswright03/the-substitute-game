// The log at the bottom of the screen: what just happened, newest last.
import { el, setMaskedText } from './dom.js';

const LOG_LINES = 12; // kept in the log; CSS shows the newest few and fades the rest out

/** Whether things on the page may be seen to move (the player has not asked for less of it). */
function moving() {
  return typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * A new line, at the bottom. The lines above it are moved up to make room, not jumped: each
 * glides from where it was to where it is now. (The new line's own arrival is the stylesheet's.)
 * @param {string} text
 */
export function pushLog(text) {
  /** @type {[Element, number][]} where each line is before the new one takes its place */
  const before = moving() ? [...el.log.children].map((node) => [node, node.getBoundingClientRect().top]) : [];
  const line = document.createElement('div');
  setMaskedText(line, text);
  el.log.appendChild(line);
  while (el.log.children.length > LOG_LINES) el.log.children[0].remove();
  for (const [node, top] of before) {
    const now = node.getBoundingClientRect();
    // (not one that has gone, or that is no longer shown)
    if (!node.isConnected || !now.height || typeof node.animate !== 'function') continue;
    const dy = top - now.top;
    if (Math.abs(dy) > 0.5) node.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }
}

export function clearLog() {
  el.log.textContent = '';
}

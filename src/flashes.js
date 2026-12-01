// "Flashing lights" (Settings). On unless the player turns it off; and off, in effect, on a
// device that has been asked for less motion. With it off whatever would flash or flicker in the
// game (the lightning, the lights failing before a certain visitor) comes as one gentle change
// of light instead.
const KEY = 'substitute.flashes';
const lessMotion = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

function saved() {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true; // storage blocked: the default, for this visit
  }
}
let wanted = saved();

/** Whether the player has left flashing lights on. */
export function flashesWanted() {
  return wanted;
}

/** @param {boolean} on */
export function setFlashes(on) {
  wanted = !!on;
  try {
    localStorage.setItem(KEY, wanted ? '1' : '0');
  } catch { /* storage blocked: the choice lasts until the page is closed */ }
}

/** Whether what flashes should come gently instead: the player's choice, or their device's. */
export function gentleFlashes() {
  return !wanted || !!(lessMotion && lessMotion.matches);
}

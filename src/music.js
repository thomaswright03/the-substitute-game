// The menu's music: "Bossa Antigua" by Kevin MacLeod (THIRD_PARTY_NOTICES.md), going round on
// the start menu and nowhere else. It plays while the menu is up (with Settings or How to play
// open over it too), waits while the Voice studio is open (that sheet plays voices back), and
// stops dead the moment class starts: no fade. Coming back to the menu starts it from the top.
// It is streamed by an audio element. It is asked to play the moment the page is up. A browser
// that allows sound before anybody has touched the page (the desktop application is told to:
// desktop/main.mjs) plays it then; one that does not refuses, and it is asked again at the very
// first thing the player does anywhere on the page: a press or a tap, a click, a key.
import { audioPrefs, onAudioPrefsChange } from './audio.js';
import { $, el } from './dom.js';
import { S } from './session.js';

const FILE = 'assets/music/bossa-antigua.mp3';
// What a player can do that a browser takes as leave to make a sound, and the game takes as a
// reason to ask again.
const GESTURES = ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown'];

/** @type {HTMLAudioElement | null} */
let track = null;
/** @type {HTMLElement | null} */
let studio = null;
let onMenu = false; // the menu was up at the last look

/** The menu is what the player is looking at (whatever sheet is open over it). */
function menuShowing() {
  return !S.running && !el.startOverlay.hidden;
}

/**
 * Looks at where the game is, and plays or stops the music to suit. Called whenever that may
 * have changed; class starting calls it itself, so the music stops in the same instant.
 */
export function syncMusic() {
  const t = track;
  if (!t) return;
  const menu = menuShowing();
  // (back at the menu after a period: from the top)
  if (menu && !onMenu) t.currentTime = 0;
  onMenu = menu;
  const prefs = audioPrefs();
  t.volume = Math.max(0, Math.min(1, prefs.volume * prefs.music));
  t.muted = prefs.muted;
  const on = menu && !document.hidden && !!studio && studio.hidden;
  if (on && t.paused) {
    // (refused when the browser wants the player to have done something first, or something
    // more than they just did: the next thing they do asks again. Interrupted when class
    // started before the first note)
    t.play().catch(() => { /* asked again at the next gesture */ });
  } else if (!on && !t.paused) t.pause();
}

/** What the music is doing (for tests and diagnostics). */
export function musicNow() {
  const t = track;
  return t && {
    playing: !t.paused,
    time: t.currentTime,
    volume: t.volume,
    muted: t.muted,
    loop: t.loop,
    file: FILE,
    loaded: t.readyState > 0, // whether any of the file has arrived yet
  };
}

export function setupMusic() {
  track = new Audio();
  track.preload = 'none';
  track.loop = true;
  track.src = FILE;
  studio = $('studioOverlay');
  // anything the player does, anywhere on the page, asks again (it is only ever the first of
  // them that has to). A press on something that is about to be clicked waits for the click:
  // the click that starts class starts and stops the music in one go, so none of it is heard,
  // where the press before it would let half a note out
  const CONTROLS = 'button, a, input, select, textarea, label, summary, [role="button"], [role="tab"]';
  const gesture = (/** @type {Event} */ e) => {
    const press = e.type !== 'click' && e.type !== 'keydown';
    if (press && e.target instanceof Element && e.target.closest(CONTROLS)) return;
    syncMusic();
  };
  const opts = { capture: true, passive: true };
  for (const type of GESTURES) window.addEventListener(type, gesture, opts);
  // ...and it is asked now, before they have done anything at all
  syncMusic();
  // the menu coming and going, and the Voice studio over it
  const watcher = new MutationObserver(syncMusic);
  for (const node of [el.startOverlay, studio]) watcher.observe(node, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', syncMusic);
  onAudioPrefsChange(syncMusic);
}

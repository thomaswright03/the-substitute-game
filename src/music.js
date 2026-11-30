// The menu's music: "Bossa Antigua" by Kevin MacLeod (THIRD_PARTY_NOTICES.md), going round on
// the start menu and nowhere else. It plays while the menu is up (with Settings or How to play
// open over it too), waits while the Voice studio is open (that sheet plays voices back), and
// stops dead the moment class starts: no fade. Coming back to the menu starts it from the top.
// It is streamed by an audio element, and not asked for until it is first played, so it costs
// the game's start-up nothing. Browsers allow no sound before the first click or key press: the
// first one on the menu starts it.
import { audioPrefs, onAudioPrefsChange } from './audio.js';
import { $, el } from './dom.js';
import { S } from './session.js';

const FILE = 'assets/music/bossa-antigua.mp3';

/** @type {HTMLAudioElement | null} */
let track = null;
/** @type {HTMLElement | null} */
let studio = null;
let allowed = false; // the player has clicked or pressed a key: sound may start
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
  const on = allowed && menu && !document.hidden && !!studio && studio.hidden;
  if (on && t.paused) {
    // (refused when the browser wants a better gesture than this one: the next one asks again;
    // interrupted when class started before the first note)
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
  const gesture = () => {
    allowed = true;
    syncMusic();
  };
  // (a click, not a press: the click that starts class starts and stops the music in one go,
  // so none of it is heard)
  const opts = { capture: true };
  window.addEventListener('click', gesture, opts);
  window.addEventListener('keydown', gesture, opts);
  // the menu coming and going, and the Voice studio over it
  const watcher = new MutationObserver(syncMusic);
  for (const node of [el.startOverlay, studio]) watcher.observe(node, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', syncMusic);
  onAudioPrefsChange(syncMusic);
}

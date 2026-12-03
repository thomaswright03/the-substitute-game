// On a deployed build (scripts/build-site.mjs marks the page), registers the service worker
// that keeps the game's files cached between visits. `npm start` never registers it, so
// edits made during development always show up.
//
// When a new build's worker takes over from the one this page was loaded by, the page is still
// the old build: its scripts and its sounds came out of the old worker's cache. The new worker
// says so (scripts/service-worker.js), and the page loads itself again: at once on the start
// menu, and otherwise when the period being played is over and the menu is back.
import { isDesktop } from './platform.js';
import { S } from './session.js';

const NEW_BUILD = 'substitute-new-build';
const LOOK_EVERY = 1500; // ms between looks at whether the menu is back

/** Whether this is a moment at which nothing is lost by loading the page again: no period in play, and the start menu showing. */
function idle() {
  const menu = document.getElementById('startOverlay');
  return !S.running && !!menu && !menu.hidden;
}

/** Loads the page again as soon as that costs the player nothing. */
function reloadWhenIdle() {
  if (idle()) {
    window.location.reload();
    return;
  }
  const timer = setInterval(() => {
    if (!idle()) return;
    clearInterval(timer);
    window.location.reload();
  }, LOOK_EVERY);
}

export function registerServiceWorker() {
  // (the desktop application has every file on the disk already)
  if (isDesktop()) return;
  const build = document.querySelector('meta[name="substitute-build"]');
  if (!build || !('serviceWorker' in navigator)) return;
  let told = false;
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (!event.data || event.data.type !== NEW_BUILD || told) return;
    // (a worker of this page's own build has nothing new to bring)
    if (event.data.build === build.getAttribute('content')) return;
    told = true;
    // "I will see to it": the worker then leaves this page alone
    if (event.ports && event.ports[0]) event.ports[0].postMessage('ok');
    reloadWhenIdle();
  });
  navigator.serviceWorker.register('./sw.js').catch((err) => {
    // the game works without it; repeat visits just download more
    console.warn('Offline cache unavailable:', err);
  });
}

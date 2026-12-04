// What the game asks of whatever it is running on. On the web page that is very little, and
// everything here does nothing or asks the browser. In the desktop application
// (desktop/preload.cjs puts `window.substituteDesktop` on the page) the window is the
// application's own, and when the application was started with a Steam app id
// (desktop/config.json) there are achievements to unlock, a best score to post, and an overlay
// that opens on top of the game.
//
// Nothing else in the game knows whether Steam is there: it reports what happened
// (periodEnded) and this decides what, if anything, that is worth.

/** @returns {SubstituteDesktop | null} */
function desktop() {
  return (typeof window !== 'undefined' && window.substituteDesktop) || null;
}

/** Whether this is the desktop application (and not the web page). */
export function isDesktop() {
  return !!desktop();
}

/** What the player is called on Steam, as Steam has it (null on the web page, and without Steam). */
export function playerName() {
  const d = desktop();
  return d && typeof d.steamName === 'string' && d.steamName ? d.steamName : null;
}

/**
 * Roughly where the player is, as the desktop application was told by the game's own site (null
 * on the web page, where the page asks for itself: whereabouts.js).
 * @returns {Promise<{country: string | null, region: string | null} | null> | null}
 */
export function desktopPlace() {
  const d = desktop();
  return d && typeof d.place === 'function' ? d.place() : null;
}

/* ---------------- achievements and scores ---------------- */

/**
 * The achievements, by the API names they are given in Steamworks (the README lists them with
 * what each is for: they have to be created there under exactly these names).
 */
export const ACHIEVEMENTS = /** @type {const} */ ({
  bell: 'FIRST_BELL', // kept the class to the bell
  gradeA: 'STRAIGHT_A', // ...with an A on the report card
  gradeAStandard: 'STANDARD_A', // ...at the Standard difficulty
  tripleT: 'SAID_HIS_NAME', // the period ended with Triple T in the room
  abducted: 'ABDUCTED', // ...or with the class in a saucer
  eaten: 'EATEN', // ...or inside the class pet
});

/** The leaderboards, by name, one for each difficulty: the report card's score, best kept. */
export const LEADERBOARDS = /** @type {const} */ ({ standard: 'BEST_SCORE_STANDARD', relaxed: 'BEST_SCORE_RELAXED' });

/** Unlocks an achievement (once is enough; again does nothing). @param {string} id one of ACHIEVEMENTS */
export function unlock(id) {
  desktop()?.achieve(id);
}

/**
 * Posts a score to a leaderboard, where it is kept if it is the player's best.
 * @param {string} board one of LEADERBOARDS
 * @param {number} score
 */
export function postScore(board, score) {
  if (Number.isFinite(score)) desktop()?.score(board, Math.round(score));
}

/**
 * A period is over: what that unlocks, and the score that goes on the board.
 * @param {{reason: 'bell' | 'attendance' | 'tripleT' | 'abducted' | 'eaten', difficulty: 'standard' | 'relaxed', grade?: string, score?: number}} period
 * (grade and score: of a period that reached the bell)
 */
export function periodEnded({ reason, difficulty, grade, score }) {
  if (reason === 'bell') {
    unlock(ACHIEVEMENTS.bell);
    if (grade === 'A') {
      unlock(ACHIEVEMENTS.gradeA);
      if (difficulty === 'standard') unlock(ACHIEVEMENTS.gradeAStandard);
    }
    if (typeof score === 'number') postScore(LEADERBOARDS[difficulty], score);
  } else if (reason === 'tripleT' || reason === 'abducted' || reason === 'eaten') {
    unlock(ACHIEVEMENTS[reason]);
  }
}

/* ---------------- the overlay ---------------- */

let overlayIsOpen = false;
/** @type {((open: boolean) => void)[]} */
const overlayListeners = [];
let overlayWatched = false;

/** Whether the platform's overlay (Steam's, over the game) is open as far as the game knows. */
export function overlayOpen() {
  return overlayIsOpen;
}

/**
 * Listens for the overlay opening and closing: the game pauses behind it (round.js).
 * @param {(open: boolean) => void} fn
 */
export function onOverlay(fn) {
  overlayListeners.push(fn);
  const d = desktop();
  if (!d || overlayWatched) return;
  overlayWatched = true;
  d.onOverlay((open) => {
    overlayIsOpen = !!open;
    for (const listener of overlayListeners) listener(overlayIsOpen);
  });
}

/* ---------------- full screen ---------------- */

/** Whether the game fills the screen. */
export function isFullscreen() {
  const d = desktop();
  return d ? d.isFullscreen() : !!document.fullscreenElement;
}

/**
 * Into full screen, or out of it. On the web page it is `element` that fills the screen; the
 * desktop application's window does.
 * @param {HTMLElement} element
 */
export function toggleFullscreen(element) {
  const d = desktop();
  if (d) {
    d.toggleFullscreen();
    return;
  }
  if (!document.fullscreenElement) {
    const c = /** @type {any} */ (element); // older Safari has only the prefixed call
    const req = c.requestFullscreen ? c.requestFullscreen() : c.webkitRequestFullscreen ? c.webkitRequestFullscreen() : null;
    if (req && req.catch) req.catch(() => { /* fullscreen unavailable: still playable windowed */ });
  } else if (document.exitFullscreen) {
    document.exitFullscreen();
  }
}

/** Listens for the game going into or out of full screen. @param {() => void} fn */
export function onFullscreenChange(fn) {
  const d = desktop();
  if (d) d.onFullscreen(() => fn());
  else document.addEventListener('fullscreenchange', fn);
}

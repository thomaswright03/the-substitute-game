// Roughly where the player is, for one scene (the mentalist's act, hypno.js): a state of the
// United States, or a country anywhere else. Never anything nearer.
//
// It is asked for once, as a day begins, of the game's own site (api/place.js: the host works a
// country and a region out from the request, and that is all that comes back). The desktop
// application asks the same thing for the page (desktop/main.mjs). The answer is held here for as
// long as the page is open and is kept nowhere. With no answer (offline, a site without the
// function, a slow line) or one that disagrees with the device's own clock, it is the time
// zone's country that is given, or its continent: mentalist.js has the sums.
import { TEST_MODE } from './session.js';
import { desktopPlace, isDesktop } from './platform.js';
import { placeFor } from './mentalist.js';

const PATIENCE = 4000; // ms: an answer slower than this is no answer

/** @type {{country?: unknown, region?: unknown} | null} what the site said */
let geo = null;
let asked = false;
/** @type {string | null | undefined} a time zone put in the device's place, by a test */
let zoneOverride;

/** @returns {Promise<unknown>} */
async function ask() {
  if (isDesktop()) return desktopPlace();
  const response = await fetch(new URL('api/place', document.baseURI), { cache: 'no-store', signal: AbortSignal.timeout(PATIENCE), headers: { accept: 'application/json' } });
  return response.ok ? response.json() : null;
}

/** Asks, the first time it is called (a test run asks nobody: it is told, by setWhereabouts). */
export function askWhereabouts() {
  if (asked || TEST_MODE) return;
  asked = true;
  ask().then((answer) => {
    if (answer && typeof answer === 'object') geo = /** @type {{country?: unknown, region?: unknown}} */ (answer);
  }, () => { /* no answer: the time zone will do */ });
}

/** The device's time zone, as it names it ('Europe/Paris'). */
function zone() {
  if (zoneOverride !== undefined) return zoneOverride;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** Where the player is, as nearly as will be said (null: nothing to go on). */
export function whereabouts() {
  return placeFor(geo, zone());
}

/**
 * For a test: what the site said, and the device's time zone.
 * @param {{country?: string, region?: string} | null} answer
 * @param {string | null} [timeZone] (left out: the device's own)
 */
export function setWhereabouts(answer, timeZone) {
  geo = answer;
  zoneOverride = timeZone;
}

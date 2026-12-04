// Steam, for the desktop application: achievements, a best score, and the overlay. Off unless
// the application has an app id (desktop/config.json's "steamAppId", or the environment's
// SUBSTITUTE_STEAM_APP_ID): without one, nothing here loads and the game is the same game.
//
// The binding is steamworks.js (MIT; it carries Valve's redistributable steam_api library for
// Windows, macOS and Linux). As of its 0.4.0 it has achievements and stats but no leaderboards,
// and does not say when the overlay opens. So, until a binding that has them is put in here:
//  - a score is kept as a Steam stat of the leaderboard's name (the best one), which the store
//    page can show but which is not a ranked board;
//  - the overlay is taken to have opened when its key (Shift+Tab) is pressed (desktop/main.mjs).
// Everything else in the application talks to what startSteam() returns, so swapping the
// binding is a change to this file alone.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);

/** The app id the application was given, or null. */
export function steamAppId() {
  const fromEnv = Number(process.env.SUBSTITUTE_STEAM_APP_ID);
  if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  try {
    const id = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).steamAppId;
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/**
 * Where the game's own site is, for the one thing the application asks of it (desktop/main.mjs:
 * roughly where the player is, for the mentalist's act): config.json's "siteUrl", an https
 * address. Null (as it is until one is put there): nothing is asked of anybody.
 * @returns {string | null}
 */
export function siteUrl() {
  try {
    const url = new URL(JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8')).siteUrl);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** @returns {any} the binding, or null where it isn't installed or cannot load */
function binding() {
  try {
    return require('steamworks.js');
  } catch (err) {
    console.warn('Steam: the steamworks.js binding could not be loaded:', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Before the application is ready: lets Steam draw its overlay over the window (Chromium has to
 * be started a particular way for that), and, in a packaged game started from outside Steam,
 * has Steam start it again properly. Returns true if the application should quit and let it.
 * @param {number} appId
 * @param {boolean} packaged
 */
export function prepareSteam(appId, packaged) {
  const steamworks = binding();
  if (!steamworks) return false;
  try {
    if (packaged && steamworks.restartAppIfNecessary(appId)) return true;
    steamworks.electronEnableSteamOverlay();
  } catch (err) {
    console.warn('Steam: could not prepare the overlay:', err instanceof Error ? err.message : err);
  }
  return false;
}

/**
 * Connects to the Steam client that is running. Returns what the application asks of it, or
 * null if there is no Steam to talk to (not running, not the owner of the game, no binding).
 * @param {number} appId
 * @returns {{achieve: (id: string) => void, score: (board: string, value: number) => void, name: () => string | null} | null}
 */
export function startSteam(appId) {
  const steamworks = binding();
  if (!steamworks) return null;
  let client;
  try {
    client = steamworks.init(appId);
  } catch (err) {
    console.warn('Steam: not connected:', err instanceof Error ? err.message : err);
    return null;
  }
  return {
    // what the player is called on Steam (the name everybody there can see), for the mentalist's last trick
    name() {
      try {
        const name = client.localplayer.getName();
        return typeof name === 'string' && name ? name.slice(0, 200) : null;
      } catch (err) {
        console.warn('Steam: no name:', err instanceof Error ? err.message : err);
        return null;
      }
    },
    achieve(id) {
      try {
        if (!client.achievement.isActivated(id)) client.achievement.activate(id);
      } catch (err) {
        console.warn('Steam: achievement', id, 'failed:', err instanceof Error ? err.message : err);
      }
    },
    score(board, value) {
      try {
        const best = client.stats.getInt(board);
        if (best === null || value > best) {
          client.stats.setInt(board, value);
          client.stats.store();
        }
      } catch (err) {
        console.warn('Steam: score', board, 'failed:', err instanceof Error ? err.message : err);
      }
    },
  };
}

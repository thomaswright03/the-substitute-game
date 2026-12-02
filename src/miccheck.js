// Checking on the microphone: how loud what it is picking up is (for the meter in Settings), and
// whether it has gone dead in the middle of a period (for the note the game puts up, once).
// Nothing here listens or draws: these are the sums, kept apart so they can be tested alone.

/* ---------------- the level meter ---------------- */

const FLOOR_DB = -60; // quieter than this is nothing: the meter is empty
const FULL_DB = -12; // this loud, and louder, fills it (talking close to a microphone)
const FALL = 0.35; // seconds for the meter to fall back most of the way after a sound

/**
 * How loud a moment of sound is: the root of the mean of its samples squared, 0 (silence) to 1.
 * @param {ArrayLike<number>} samples each -1 to 1
 */
export function loudness(samples) {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/**
 * How full the meter is for that loudness, 0 to 1: by decibels, as the ear hears it, so that
 * quiet speech moves it and a shout does not pin it.
 * @param {number} loud 0 to 1 (see loudness)
 */
export function meterLevel(loud) {
  if (!(loud > 0)) return 0;
  const db = 20 * Math.log10(loud);
  return Math.max(0, Math.min(1, (db - FLOOR_DB) / (FULL_DB - FLOOR_DB)));
}

/**
 * The meter a moment later: it jumps up to a louder sound at once, and falls back from it over
 * a moment (so a word can be seen, not just a flicker).
 * @param {number} shown how full it is now
 * @param {number} level how full the sound of this moment would have it
 * @param {number} dt seconds since it was last drawn
 */
export function meterAfter(shown, level, dt) {
  if (level >= shown) return level;
  if (!(dt > 0)) return shown;
  const next = level + (shown - level) * Math.exp(-dt / FALL);
  return next - level < 0.002 ? level : next;
}

/* ---------------- a microphone that has gone dead ---------------- */

/** Seconds of an open microphone with nothing heard, ever, before the game says so. */
export const SILENT_FOR = 45;

/**
 * What the game knows about the microphone this visit: how long it has been open in all with
 * nothing heard (`quiet`), whether anything has ever been made out (`heard`), and whether the
 * player has been told it looks dead (`told`: it is said once, and not again).
 * @typedef {{quiet: number, heard: boolean, told: boolean}} MicWatch
 */

/** @returns {MicWatch} */
export function newMicWatch() {
  return { quiet: 0, heard: false, told: false };
}

/**
 * Keeps watch on the microphone, a frame at a time. Returns what the player should be told now,
 * if anything: 'silent' (it has been open a good while and has never made out a word) or
 * 'stopped' (the browser's recogniser has stopped and will not start again). Either is said
 * once in a visit, and after one neither is said again. A microphone that has heard anything at
 * all is working: a quiet teacher is not a dead microphone.
 * @param {MicWatch} watch
 * @param {object} now
 * @param {number} now.dt seconds since the last frame
 * @param {boolean} now.open the microphone is open and the class can hear (not held shut, not paused)
 * @param {boolean} [now.heard] something was made out since the last frame
 * @param {boolean} [now.stopped] the recogniser has just given up
 * @returns {'silent' | 'stopped' | null}
 */
export function watchMic(watch, { dt, open, heard = false, stopped = false }) {
  if (heard) {
    watch.heard = true;
    watch.quiet = 0;
  }
  if (stopped) {
    if (watch.told) return null;
    watch.told = true;
    return 'stopped';
  }
  if (watch.told || watch.heard || !open) return null;
  if (dt > 0) watch.quiet += dt;
  if (watch.quiet < SILENT_FOR) return null;
  watch.told = true;
  return 'silent';
}

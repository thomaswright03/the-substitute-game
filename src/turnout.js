// How much of the protest is left. Protesters can be shot (gun.js), and a man who is down has
// stopped shouting: the crowd is as loud as the share of it still on its feet. All of them is
// the crowd at full voice, half of them half of it, and none of them is silence (crowd.js does
// the windows and the distance; this is multiplied in on top).

/** Seconds for the crowd's loudness to settle most of the way after somebody goes down. */
export const TURNOUT_SETTLE = 0.45;
const NEAR_ENOUGH = 0.0005;

/**
 * The share of the crowd still standing, 0 to 1.
 * @param {number} standing how many are on their feet
 * @param {number} all how many there were to begin with (before the protest is built, none: that counts as all of them)
 */
export function turnout(standing, all) {
  if (!(all > 0)) return 1;
  return Math.max(0, Math.min(1, standing / all));
}

/**
 * The share the crowd is heard at, a frame later: it goes toward the share that is standing
 * over a moment and does not step, and arrives exactly (silence is silence, not nearly).
 * @param {number} heard the share it is heard at now
 * @param {number} share the share standing
 * @param {number} dt seconds since the last frame
 */
export function settle(heard, share, dt) {
  if (!(dt > 0)) return heard;
  const next = share + (heard - share) * Math.exp(-dt / TURNOUT_SETTLE);
  return Math.abs(next - share) < NEAR_ENOUGH ? share : next;
}

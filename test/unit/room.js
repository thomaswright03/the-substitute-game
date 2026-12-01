// The classroom's side of a day with a visit booked, for the simulated player (bot.js): what the
// band and the buffet do to the rules, at about the times they do it in the game (fiesta.js), and
// a teacher who opens a window once the room has started to smell.
import { cheer, eat, grazing, openBuffet, visitOver } from '../../src/rules.js';

const BAND = 1.5; // seconds after they arrive that the band strikes up
const SERVED = 14; // ...that the food is out
const LEAVE = 26; // ...that they have gone
const TO_TABLE = 3.5; // seconds from getting up for food to eating it
const NOTICED = 0.3; // how thick the air is when the teacher thinks of the windows

/**
 * @param {{airs?: boolean, reaction?: number}} [opts] whether this teacher opens a window, and how long after noticing
 * @returns {(game: import('../../src/rules.js').Game, dt: number) => {open: number}}
 */
export function fiestaRoom(opts = {}) {
  const airs = opts.airs !== false, reaction = opts.reaction ?? 4;
  /** @type {number | null} */
  let arrived = null;
  let band = false, served = false, gone = false;
  /** @type {number | null} */
  let noticed = null;
  /** @type {Record<string, number>} */
  const upSince = {};
  return (game) => {
    if (arrived === null && game.events.some((e) => e.type === 'visitArrived')) arrived = game.elapsed;
    if (arrived !== null) {
      const since = game.elapsed - arrived;
      if (!band && since >= BAND) { band = true; cheer(game, game.tuning.bandCheer); }
      if (!served && since >= SERVED) { served = true; cheer(game, game.tuning.buffetCheer); openBuffet(game); }
      if (!gone && since >= LEAVE) { gone = true; visitOver(game); }
    }
    for (const s of game.roster) {
      if (!grazing(game, s.id)) { delete upSince[s.id]; continue; }
      upSince[s.id] ??= game.elapsed;
      if (game.elapsed - upSince[s.id] >= TO_TABLE) eat(game, s.id);
    }
    if (noticed === null && game.haze >= NOTICED) noticed = game.elapsed;
    return { open: airs && noticed !== null && game.elapsed >= noticed + reaction ? 1 : 0 };
  };
}

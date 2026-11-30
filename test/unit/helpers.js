import { callName, createGame, endPeriod, tick } from '../../src/rules.js';

// Small deterministic PRNG so every rules test is reproducible.
export function seeded(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newGame(opts = {}) {
  return createGame({ rng: seeded(opts.seed ?? 1), ...opts });
}

// Advance the clock in small steps, the way the render loop does. A period that reaches its bell
// on the way goes on to its summary, as a teacher who answers "See period summary" would send
// it (tests of the bell's question itself call tick, and answer it themselves).
export function run(game, seconds, view = {}, step = 1 / 30) {
  let left = seconds;
  while (left > 1e-9 && game.phase !== 'over' && game.bell !== 'ringing') {
    const dt = Math.min(step, left);
    tick(game, dt, view);
    left -= dt;
  }
  if (game.bell === 'ringing') endPeriod(game);
}

export function eventsOf(game, type) {
  return game.events.filter((e) => e.type === type);
}

// Calls a name from right beside the student, whatever the wait between calls (for tests that
// are about something else).
export function callFrom(game, id, distance = 1) {
  game.attendance.callReadyAt = 0;
  return callName(game, id, distance);
}

// Marks everyone present at once (for tests that are about the lesson, not attendance).
export function finishAttendance(game) {
  for (const id of [...game.attendance.remaining]) callFrom(game, id);
}

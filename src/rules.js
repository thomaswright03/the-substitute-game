// The rules of a class period, independent of rendering and input.
//
// A game is a plain object created by createGame(). The UI calls tick() once per frame with
// the unpaused real time that passed, plus the player's action functions (callName, help,
// discipline, ...). The rules never produce text: they push semantic events onto
// game.events, which the UI drains and turns into log lines, sounds and effects.
import { DESK_ITEMS, DIFFICULTY, ITEMS, ITEMS_PER_DESK, STUDENTS, TUNING, isDifficulty } from './data.js';
import { stepHaze } from './haze.js';

/** @typedef {import('./data.js').StudentConfig} StudentConfig */
/** @typedef {import('./data.js').Tuning} Tuning */
/** @typedef {import('./data.js').Difficulty} Difficulty */
/** @typedef {import('./week.js').Day} Day */
/** @typedef {import('./week.js').Feature} Feature */
/** @typedef {import('./week.js').Loss} Loss */

/** @typedef {'talk' | 'detention' | 'principal' | 'zap' | 'read'} DisciplineOption */
/** Something the teacher can throw: a classroom object, or the pistol. @typedef {import('./data.js').ItemId | 'gun'} Thrown */
/** @type {readonly DisciplineOption[]} */
export const DISCIPLINE_OPTIONS = ['talk', 'detention', 'principal', 'zap', 'read'];

/**
 * @typedef {object} StudentState
 * @property {number} escalation percent, 0 to TUNING.failAt
 * @property {boolean} active acting up
 * @property {boolean} detained in timeout: on the chair in the corner, or on their way to it
 * @property {boolean} timedOut given a timeout at some point this period (they may have been let out of the corner since)
 * @property {boolean} removed gone from the room: marched out by the principal, or out by themselves
 * @property {boolean} escaped lost it and left: out of a window, out of the door, or through the wall
 * @property {boolean} shot out for the period, flat on the floor where they fell (they count as gone from the class, like one who has been removed, but they are still lying there)
 * @property {boolean} eaten gone for the period, down the class pet
 * @property {boolean} thrown gone for the period, out of a window, and not by choice (a visitor threw them)
 * @property {boolean} atDesk called up to the teacher's desk (on their way there, or standing at it)
 * @property {number} activatedAt game time they started acting up
 * @property {number} warnedUntil the phone warning lasts until this game time
 * @property {boolean} warnedHigh the "about to lose it" warning was given
 * @property {number} frozenUntil stopped in their tracks by a shout until this game time
 * @property {number} shoutedAt when the teacher last shouted their name
 * @property {number} grazingUntil up at the buffet, helping themselves, until this game time (-1: not)
 * @property {{next: number, until: number, count: number} | null} gas what the buffet has done to them, once they have eaten from it: the game time of their next bout, the time the bout that is on ends, and how many they have had (null: they have not eaten)
 * @property {boolean} up out of their seat (said once, when their escalation first passes upAt)
 * @property {number} caughtUntil caught throwing: can be disciplined until this game time
 * @property {number} lastHelpAt
 * @property {boolean} eggedOnNoted the "egging each other on" message was given
 * @property {import('./data.js').ItemId[]} items what is still on their desk (the class's kit, less what they threw)
 */

/** @typedef {{row: number, col: number}} Seat */

/**
 * How a period ended.
 * @typedef {{won: true, reason: 'bell'}
 *   | {won: false, reason: 'attendance', unmarked: number}
 *   | {won: false, reason: 'tripleT' | 'abducted' | 'eaten'}
 *   | {won: false, reason: 'lost', id: string, how: Loss}} Outcome
 * ('lost': a day of the school week, lost with the student who is named: see `Game.day`.)
 */

/**
 * A throw in progress. `brazen`: the teacher could see the thrower when they started winding up.
 * @typedef {{id: string, phase: 'windup' | 'flight', t: number, item: import('./data.js').ItemId, brazen: boolean}} Throw
 */

/** @typedef {'warned' | 'calmed' | 'eased' | 'missed'} HelpResult */

/**
 * What the rules report to the UI, which turns each one into log lines, sounds and effects.
 * @typedef {{type: 'activate' | 'nearlyLost' | 'markedByOffice' | 'gotUp'
 *     | 'principal' | 'escaped' | 'throwCancelled' | 'summoned' | 'dismissed' | 'sentBack', id: string}
 *   | {type: 'throwWindup', id: string, brazen: boolean}
 *   | {type: 'called', id: string, result: CallResult}
 *   | {type: 'shouted', id: string, result: ShoutResult}
 *   | {type: 'throwLaunched', id: string, item: import('./data.js').ItemId}
 *   | {type: 'caught', id: string, item: import('./data.js').ItemId, brazen: boolean, kept: boolean}
 *   | {type: 'eggedOn', id: string, friendId: string}
 *   | {type: 'attendanceComplete'}
 *   | {type: 'help', id: string, result: HelpResult}
 *   | {type: 'talk', id: string, stillActive: boolean}
 *   | {type: 'detention', id: string, left: number}
 *   | {type: 'released', id: string, by: string}
 *   | {type: 'zap', id: string}
 *   | {type: 'zapStrike', id: string, setOffId: string | null}
 *   | {type: 'readNote', id: string}
 *   | {type: 'teacherHit', id: string, how: 'slap' | 'throw', item: Thrown | null, angry: boolean}
 *   | {type: 'swap', a: string, b: string, separated: string[][], together: string[][]}
 *   | {type: 'hit', id: string, first: boolean, item: import('./data.js').ItemId, brazen: boolean}
 *   | {type: 'dropped', item: import('./data.js').ItemId}
 *   | {type: 'thrown', item: Thrown, hand: 'left' | 'right'}
 *   | {type: 'gunBack', rounds: number}
 *   | {type: 'gunTaken', rounds: number}
 *   | {type: 'gunReloaded', rounds: number}
 *   | {type: 'shot', id: string, left: number}
 *   | {type: 'gunFired', left: number}
 *   | {type: 'gunEmpty'}
 *   | {type: 'phoneCalled', line: number}
 *   | {type: 'visitArrived', line: number, booked?: boolean}
 *   | {type: 'uninvited', who: 'tripleT'}
 *   | {type: 'jolt'}
 *   | {type: 'tranced' | 'chickens' | 'tranceOver'}
 *   | {type: 'gas', id: string, quiet: boolean}
 *   | {type: 'petFed', item: import('./data.js').ItemId, by: 'hand' | 'throw', fed: number, state: PetState}
 *   | {type: 'eaten', id: string, count: number}
 *   | {type: 'thrownOut', id: string}
 *   | {type: 'bell'}
 *   | {type: 'over', outcome: Outcome}} RuleEvent
 */
/** @typedef {RuleEvent & {t: number}} GameEvent a RuleEvent, stamped with the game time */
/** Where the class pet is: in its tank, in its tank with the glass cracked (one more feed and it is out), or loose in the room. @typedef {'tank' | 'cracked' | 'loose'} PetState */

/**
 * @typedef {object} Game
 * @property {StudentConfig[]} roster
 * @property {Tuning} tuning
 * @property {Difficulty} difficulty
 * @property {{id: import('./week.js').DayId, features: readonly Feature[], lines: readonly number[], lost: readonly Loss[], scheduled: ({at: number, line: number, done: boolean} | {at: number, who: 'tripleT', done: boolean})[]} | null} day the day of the school week this period is (week.js): what is in it, what loses it, and who is booked to turn up. Null in Free Play, which has everything in it and is not lost by losing anybody
 * @property {string[]} hands the students who have a hand up for a guess at hangman (hangman.js keeps this)
 * @property {number} din how much of the protest is in the room, 0 (none of it) to 1 (a window wide open on all of it), as last heard
 * @property {number} haze how thick the air is with what the buffet did, 0 to 1 (only kept on a day when it makes the class restless: tuning.hazeRate)
 * @property {() => number} rng
 * @property {'attendance' | 'lesson' | 'over'} phase
 * @property {Outcome | null} outcome set when phase becomes 'over'
 * @property {number} elapsed seconds of play
 * @property {null | 'ringing' | 'overtime'} bell null until the period's time is up; then 'ringing' while the teacher decides whether to stay (nothing moves), and 'overtime' once they have said they will
 * @property {number} spawnTimer
 * @property {Record<string, Seat>} seats
 * @property {Record<string, StudentState>} students
 * @property {{remaining: string[], delivered: number, callReadyAt: number, lastCalled: string | null}} attendance who is still to be marked present, and when the teacher can next call a name
 * @property {{helps: number, talks: number, detentions: number, principalCalls: number, zaps: number, hits: number, catches: number, slaps: number, pelts: number, escapes: number}} counters
 * @property {{tripleT: number, aliens: number, summons: number, gunshots: number, shot: number, eaten: number, gassed: number, laidOut: number, trouble: Record<string, number>}} tally what the end-of-period breakdown counts: the visitors, the students called up to the desk, the shots fired and the students they hit, the students the class pet has eaten, the students Triple T has laid out, and how many seconds each student has spent acting up
 * @property {{held: boolean, rounds: number}} gun the pistol: whether the teacher has it, and how many rounds are left in it
 * @property {{fed: number, state: PetState}} pet the class pet: how many times it has been fed this period, and where that has got it
 * @property {boolean} gunLoose the teacher has thrown the pistol: it is in the air or lying somewhere in the room, with the rounds it had
 * @property {boolean} gunAway the teacher has handed the pistol out of the window to be reloaded: it is theirs still, and that hand is kept for it, but until it comes back it cannot be fired or thrown
 * @property {number} zapReadyAt
 * @property {{id: string, at: number} | null} zapStrike a bolt on its way: who it is for, and the game time it lands
 * @property {Throw | null} throw
 * @property {import('./data.js').ItemId[]} kit the things on every desk this period
 * @property {{id: string | null, item: Thrown}[]} floor what is lying on the floor for the teacher to pick up: what has hit them, and who threw it (null: the teacher let go of it themselves)
 * @property {import('./data.js').ItemId[]} stash what the teacher is carrying, ready to throw back: one thing to a hand (see hands())
 * @property {boolean} sheetHeld the attendance sheet has been picked up: it is in the teacher's left hand for as long as attendance lasts
 * @property {(import('./data.js').ItemId | null)[]} desk what is still on the teacher's own desk, place by place (null: taken)
 * @property {number} slapReadyAt
 * @property {{called: number[], ringing: {line: number, left: number} | null, visit: number | null}} phone the phone on the teacher's desk: the lines called this period, the call that is ringing now (and the seconds until it is answered in person), and the line whose visitor is in the room
 * @property {{open: boolean, next: number}} buffet whether there is food laid out at the back of the room, and the seconds until the next of the class goes up for some
 * @property {{under: number, chickens: number, clucking: boolean, was: Record<string, {active: boolean, escalation: number, up: boolean, warnedHigh: boolean, activatedAt: number}>} | null} trance the class has been hypnotised: the game times at which it stops being under and stops being chickens, whether it has got as far as chickens, and how each student who went under was carrying on before
 * @property {number} hushUntil the class is silent and still until this game time: nobody starts anything, gets any worse, throws anything or leaves their seat for the buffet (-1: it is not)
 * @property {number} maxChaos the highest chaos this period
 * @property {GameEvent[]} events
 */

/**
 * @param {{students?: StudentConfig[], difficulty?: string, tuning?: Partial<Tuning>, rng?: () => number, day?: Day | null}} [options]
 * @returns {Game}
 */
export function createGame(options = {}) {
  const roster = options.students || STUDENTS;
  const day = options.day || null;
  // (a day of the week has its own numbers: the difficulty chosen for Free Play is not asked)
  const difficulty = !day && isDifficulty(options.difficulty) ? options.difficulty : 'standard';
  /** @type {Tuning} */
  const tuning = { ...TUNING, ...DIFFICULTY[difficulty], ...(day ? day.tuning : {}), ...(options.tuning || {}) };
  /** @type {Game} */
  const game = {
    roster,
    tuning,
    difficulty,
    day: day && { id: day.id, features: [...day.features], lines: [...day.lines], lost: [...day.lost], scheduled: day.scheduled.map((s) => ({ ...s, done: false })) },
    hands: [],
    din: 0,
    haze: 0,
    rng: options.rng || Math.random,
    phase: 'attendance', // 'attendance' -> 'lesson' -> 'over'
    outcome: null, // set when phase becomes 'over'
    elapsed: 0,
    bell: null,
    spawnTimer: tuning.firstSpawnDelay,
    seats: {},
    students: {},
    attendance: {
      remaining: roster.map((s) => s.id),
      delivered: 0,
      callReadyAt: 0,
      lastCalled: null,
    },
    counters: {
      helps: 0, talks: 0, detentions: 0, principalCalls: 0, zaps: 0, hits: 0, catches: 0, slaps: 0, pelts: 0, escapes: 0,
    },
    tally: { tripleT: 0, aliens: 0, summons: 0, gunshots: 0, shot: 0, eaten: 0, gassed: 0, laidOut: 0, trouble: {} },
    gun: { held: false, rounds: 0 },
    pet: { fed: 0, state: 'tank' },
    gunLoose: false,
    gunAway: false,
    zapReadyAt: 0,
    zapStrike: null,
    throw: null,
    kit: pickKit(options.rng || Math.random),
    floor: [],
    stash: [],
    sheetHeld: false,
    desk: [...DESK_ITEMS],
    slapReadyAt: 0,
    phone: { called: [], ringing: null, visit: null },
    buffet: { open: false, next: 0 },
    hushUntil: -1,
    trance: null,
    maxChaos: 0,
    events: [],
  };
  for (const s of roster) {
    game.seats[s.id] = { row: s.row, col: s.col };
    game.students[s.id] = {
      escalation: 0,
      active: false,
      detained: false,
      timedOut: false,
      removed: false,
      escaped: false,
      shot: false,
      eaten: false,
      thrown: false,
      atDesk: false,
      activatedAt: 0,
      warnedUntil: -1,
      warnedHigh: false,
      up: false,
      frozenUntil: -1,
      shoutedAt: -Infinity,
      grazingUntil: -1,
      gas: null,
      caughtUntil: -1,
      lastHelpAt: -Infinity,
      eggedOnNoted: false,
      items: [...game.kit],
    };
  }
  return game;
}

/**
 * The few things that sit on every desk this period: a shuffle of the catalogue.
 * @param {() => number} rng
 */
function pickKit(rng) {
  const pool = [...ITEMS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, ITEMS_PER_DESK);
}

/* ---------------- queries ---------------- */

/**
 * Whether something is in this period: always, in Free Play; on a day of the school week, when
 * the day has it (week.js).
 * @param {Game} game
 * @param {Feature} feature
 */
export function has(game, feature) {
  return !game.day || game.day.features.includes(feature);
}

/**
 * @param {Game} game
 * @param {string} id
 */
export function studentConfig(game, id) {
  for (const s of game.roster) if (s.id === id) return s;
  return null;
}

// Present in the room and free to misbehave (not in the timeout corner, not marched out).
/**
 * @param {Game} game
 * @param {string} id
 */
export function canMisbehave(game, id) {
  const st = game.students[id];
  return !!st && !st.removed && !st.detained && !st.atDesk;
}

/**
 * @param {Game} game
 * @param {string} id
 */
function seatNeighbours(game, id) {
  const seat = game.seats[id];
  return game.roster
    .map((s) => s.id)
    .filter((other) => {
      if (other === id || game.students[other].removed) return false;
      const o = game.seats[other];
      return o.row === seat.row && Math.abs(o.col - seat.col) === 1;
    });
}

// The friend sitting right next to this student, if they are in a position to egg them on.
/**
 * @param {Game} game
 * @param {string} id
 */
export function adjacentFriend(game, id) {
  const cfg = studentConfig(game, id);
  if (!cfg || !cfg.friend || !canMisbehave(game, cfg.friend)) return null;
  return seatNeighbours(game, id).includes(cfg.friend) ? cfg.friend : null;
}

// Escalation per second for an acting-up student under the current conditions.
/**
 * @param {Game} game
 * @param {string} id
 */
export function escalationRate(game, id) {
  const cfg = studentConfig(game, id);
  if (!cfg) return 0;
  const t = game.tuning;
  let rate = cfg.rate * t.rateScale;
  if (game.phase === 'attendance') rate *= t.attendanceRateScale;
  if (adjacentFriend(game, id)) rate *= t.friendBoost;
  // (nobody can sit still in a room that smells like this one does)
  if (game.haze > 0) rate *= 1 + t.hazeRate * game.haze;
  return rate;
}

/** @param {Game} game */
function spawnInterval(game) {
  const t = game.tuning;
  const frac = Math.min(1, game.elapsed / t.period); // (past the bell it is as busy as it was at the bell)
  const base = t.spawnIntervalStart - frac * t.spawnIntervalShrink;
  return game.phase === 'attendance' ? base * t.attendanceSpawnScale : base;
}

/** @param {Game} game */
export function chaos(game) {
  let max = 0;
  for (const s of game.roster) {
    const st = game.students[s.id];
    if (st.active && canMisbehave(game, s.id)) max = Math.max(max, st.escalation);
  }
  return Math.min(100, max);
}

// The arguing student can only be talked down while he pauses for breath.
/**
 * @param {Game} game
 * @param {string} id
 */
export function argueReady(game, id) {
  const st = game.students[id];
  const t = game.tuning;
  const since = game.elapsed - st.activatedAt;
  return since % t.argueCycle < t.argueReadyWindow;
}

/**
 * @param {Game} game
 * @param {string} id
 */
export function timeUntilArgueReady(game, id) {
  const st = game.students[id];
  const t = game.tuning;
  const phase = (game.elapsed - st.activatedAt) % t.argueCycle;
  return phase < t.argueReadyWindow ? 0 : t.argueCycle - phase;
}

/**
 * @param {Game} game
 * @param {string} id
 */
export function phoneWarned(game, id) {
  return game.elapsed < game.students[id].warnedUntil;
}

/* ---------------- internal helpers ---------------- */

/**
 * @param {Game} game
 * @param {RuleEvent} event
 */
function emit(game, event) {
  game.events.push({ ...event, t: game.elapsed });
}

/**
 * @param {Game} game
 * @param {string} id
 * @param {number} [escalation]
 * @param {boolean} [quiet] no event: the student starts acting up without anyone being told
 */
function activate(game, id, escalation = 0, quiet = false) {
  const st = game.students[id];
  st.active = true;
  st.escalation = escalation;
  st.activatedAt = game.elapsed;
  st.warnedUntil = -1;
  st.warnedHigh = false;
  st.up = false;
  st.eggedOnNoted = false;
  if (!quiet) emit(game, { type: 'activate', id });
}

/**
 * @param {Game} game
 * @param {string} id
 */
function calm(game, id) {
  const st = game.students[id];
  st.active = false;
  st.escalation = 0;
  st.warnedUntil = -1;
  st.warnedHigh = false;
  st.up = false;
}

/**
 * @param {Game} game
 * @param {Outcome} outcome
 */
function finish(game, outcome) {
  if (game.phase === 'over') return;
  // a student reaching 100% ends the tick before the usual update, so record the peak here
  game.maxChaos = Math.max(game.maxChaos, chaos(game));
  game.phase = 'over';
  game.outcome = outcome;
  game.throw = null;
  emit(game, { type: 'over', outcome });
}

/**
 * @param {Game} game
 * @param {string} id
 * @param {number} delta
 */
function changeEscalation(game, id, delta) {
  const st = game.students[id];
  st.escalation = Math.max(0, st.escalation + delta);
  if (st.active && st.escalation <= 0) calm(game, id);
  checkFail(game, id);
}

/**
 * @param {Game} game
 * @param {string} id
 */
function checkFail(game, id) {
  const st = game.students[id];
  if (game.phase === 'over' || !st.active) return;
  // restless enough to leave their seat (world.js has them wander, and make for an exit later)
  if (!st.up && st.escalation >= game.tuning.upAt) {
    st.up = true;
    emit(game, { type: 'gotUp', id });
  }
  if (!st.warnedHigh && st.escalation >= game.tuning.warnAt) {
    st.warnedHigh = true;
    emit(game, { type: 'nearlyLost', id });
  }
  if (st.escalation >= game.tuning.failAt) leave(game, id);
}

// A student who loses it doesn't end the period any more: they end their own. Out of a window,
// out of the door, or through a hole in the wall that wasn't there a moment ago (world.js and
// roam.js see to how). The class enjoys it, the report card doesn't. Even when the last of them
// has gone the period runs on to the bell: an empty room is still a room to mind.
/**
 * @param {Game} game
 * @param {string} id
 */
function leave(game, id) {
  const st = game.students[id];
  const t = game.tuning;
  game.maxChaos = Math.max(game.maxChaos, t.failAt); // (it doesn't get closer than this)
  calm(game, id);
  st.removed = true;
  st.escaped = true;
  game.counters.escapes++;
  emit(game, { type: 'escaped', id });
  lose(game, id, 'escaped');
  bumpOthers(game, id, t.escapeClassBump);
  resolveAttendanceForRemoved(game, id);
}

// The school week's one rule: the class is a student short, and if that is a way of losing one
// that counts on this day, the day is lost with them, there and then.
/**
 * @param {Game} game
 * @param {string} id
 * @param {Loss} how
 */
function lose(game, id, how) {
  if (game.day && game.day.lost.includes(how)) finish(game, { won: false, reason: 'lost', id, how });
}

/**
 * @param {Game} game
 * @param {string} exceptId
 * @param {number} delta
 */
function bumpOthers(game, exceptId, delta) {
  for (const s of game.roster) {
    if (s.id === exceptId || !canMisbehave(game, s.id)) continue;
    if (game.students[s.id].active) changeEscalation(game, s.id, delta);
  }
}

/**
 * @param {Game} game
 * @param {StudentConfig[]} list
 */
function pick(game, list) {
  return list[Math.floor(game.rng() * list.length)];
}

// Relaxed's gentle start: until the first name card is handed out, nobody throws anything,
// and nobody sitting next to a friend is set off by the spawn timer or a zap's commotion.
/** @param {Game} game */
function gentleWindow(game) {
  return game.tuning.gentleStart && game.attendance.delivered === 0;
}

/** @param {Game} game */
function calmPool(game) {
  // (nobody starts anything with a plate in their hand)
  // (...nor, on a day when hangman holds them, with a hand in the air waiting to be called on)
  const held = game.tuning.handsHold ? game.hands : [];
  const pool = game.roster.filter((s) => canMisbehave(game, s.id) && !game.students[s.id].active && !grazing(game, s.id) && !held.includes(s.id));
  if (gentleWindow(game)) return pool.filter((s) => !adjacentFriend(game, s.id));
  return pool;
}

/** @param {Game} game */
function completeAttendanceIfDone(game) {
  if (game.phase === 'attendance' && game.attendance.delivered >= game.roster.length) {
    game.phase = 'lesson';
    game.spawnTimer = Math.min(game.spawnTimer, spawnInterval(game));
    emit(game, { type: 'attendanceComplete' });
  }
}

/* ---------------- the clock ---------------- */

// What the teacher can't see decides who dares to throw. view.unseen lists the students out of
// the teacher's sight (behind them); view.facingBoard says the teacher has their back to the
// whole class.
/**
 * What the teacher can see: `unseen` the students well behind them, `watched` the one they are
 * looking straight at (if any), `facingBoard` everyone out of sight at once.
 * `open` is how much air the windows are letting in: 0 all shut, 1 one wide open; `din` how
 * much of the protest outside is in the room, 0 to 1.
 * @typedef {{facingBoard?: boolean, unseen?: readonly string[], watched?: string | null, open?: number, din?: number}} View
 */

/**
 * @param {View} view
 * @param {string} id
 */
function unseen(view, id) {
  return !!view.facingBoard || (!!view.unseen && view.unseen.includes(id));
}

/**
 * @param {Game} game
 * @param {number} dt
 * @param {View} [view]
 */
export function tick(game, dt, view = {}) {
  // (while the bell is ringing nothing moves: the teacher is being asked whether they are staying)
  if (game.phase === 'over' || game.bell === 'ringing' || !(dt > 0)) return;
  const t = game.tuning;
  // the clock stops at the bell, unless the teacher has stayed on past it
  game.elapsed = game.bell ? game.elapsed + dt : Math.min(t.period, game.elapsed + dt);
  // (with the class pet loose nobody has a thought to spare for acting up: nobody starts, nobody
  // gets worse, nobody throws anything. The clock runs, and that is all)
  const loose = game.pet.state === 'loose';

  // (somebody is speaking whom even this class listens to: for as long as that lasts nobody starts
  // anything or gets any worse;
  // ...or the class is not itself: under a hypnotist's spell, or chickens)
  updateTrance(game);
  const quiet = hushed(game) || game.trance !== null;

  // misbehaviour starts on its own timer, during attendance as well as the lesson
  if (!quiet) game.spawnTimer -= dt;
  if (game.spawnTimer <= 0 && !loose) {
    const pool = calmPool(game);
    if (pool.length) activate(game, pick(game, pool).id);
    game.spawnTimer = spawnInterval(game);
  }

  for (const s of game.roster) {
    const st = game.students[s.id];
    if (!st.active || !canMisbehave(game, s.id) || loose) continue;
    game.tally.trouble[s.id] = (game.tally.trouble[s.id] || 0) + dt; // (the breakdown names whoever has the most)
    const friend = adjacentFriend(game, s.id);
    if (friend && !st.eggedOnNoted) {
      st.eggedOnNoted = true;
      // one message for the pair, even when both of them are acting up
      if (game.students[friend].active) game.students[friend].eggedOnNoted = true;
      emit(game, { type: 'eggedOn', id: s.id, friendId: friend });
    }
    // stopped in their tracks by a shout: for a moment they get no worse (nor while their
    // stomach has all of their attention)
    if (game.elapsed < st.frozenUntil || quiet || (st.gas && game.elapsed < st.gas.until)) continue;
    st.escalation += escalationRate(game, s.id) * dt;
    checkFail(game, s.id);
  }

  // the bolt lands: the commotion sets someone else off
  if (game.zapStrike && game.elapsed >= game.zapStrike.at) {
    const { id } = game.zapStrike;
    game.zapStrike = null;
    const pool = calmPool(game).filter((s) => s.id !== id);
    const setOff = pool.length && !loose ? pick(game, pool).id : null;
    emit(game, { type: 'zapStrike', id, setOffId: setOff });
    if (setOff) activate(game, setOff, t.zapCommotionEscalation);
  }

  // (what is already in the air lands; nothing new is thrown)
  if (!loose && (!quiet || game.throw)) updateThrow(game, dt, view);

  // the phone has rung for long enough: whoever was called is here
  const phone = game.phone;
  if (phone.ringing && (phone.ringing.left -= dt) <= 0) {
    phone.visit = phone.ringing.line;
    phone.ringing = null;
    emit(game, { type: 'visitArrived', line: phone.visit });
  }

  if (game.day) updateBooked(game);
  if (!quiet) updateBuffet(game, dt);
  if (!loose && !hushed(game)) updateGas(game);
  // (the air, on a day when it matters: as thick as the number of them the food has disagreed
  // with, and as clear as the windows let it be)
  game.din = Math.max(0, Math.min(1, view.din || 0));
  if (t.hazeRate > 0) game.haze = stepHaze(game.haze, game.roster.filter((s) => gassy(game, s.id)).length, view.open || 0, dt);

  game.maxChaos = Math.max(game.maxChaos, chaos(game));

  ringBell(game);
}

// The bell: class is finished, and it is for the teacher to say whether they are (stayOn, endPeriod).
/** @param {Game} game */
function ringBell(game) {
  if (game.bell || game.elapsed < game.tuning.period) return;
  // (a day of the school week ends at its bell: there is no staying on)
  if (game.day) {
    finish(game, verdict(game));
    return;
  }
  game.bell = 'ringing';
  emit(game, { type: 'bell' });
}

/**
 * The clock alone. Somebody has the room who will not be kept waiting by it (Triple T, once his
 * name has been said): the class is in no state to start anything, nothing is thrown, nobody
 * booked turns up, but the period goes on running out, and its bell goes when it is due as it
 * would have. (On a day of the school week that is the day over, passed or not as the rules say.)
 * @param {Game} game
 * @param {number} dt seconds
 */
export function runClock(game, dt) {
  if (game.phase === 'over' || game.bell === 'ringing' || !(dt > 0)) return;
  game.elapsed = game.bell ? game.elapsed + dt : Math.min(game.tuning.period, game.elapsed + dt);
  ringBell(game);
}

// Whoever is booked for today turns up when their time comes, unsent for: at once if the phone
// is free, and as soon as it is if somebody it brought is still in the room.
/** @param {Game} game */
function updateBooked(game) {
  const phone = game.phone;
  for (const booked of game.day ? game.day.scheduled : []) {
    if (booked.done || game.elapsed < booked.at) continue;
    // (Triple T is on no line of the phone, and waits for nobody)
    if ('who' in booked) {
      booked.done = true;
      emit(game, { type: 'uninvited', who: booked.who });
      continue;
    }
    if (phone.ringing || phone.visit !== null) continue;
    booked.done = true;
    phone.called.push(booked.line);
    phone.visit = booked.line;
    emit(game, { type: 'visitArrived', line: booked.line, booked: true });
  }
}

/* ---------------- the bell ---------------- */

/**
 * What the period comes to as things stand: made it to the bell, or the roll still not taken.
 * @param {Game} game
 * @returns {Outcome}
 */
export function verdict(game) {
  if (game.phase === 'attendance') return { won: false, reason: 'attendance', unmarked: game.roster.length - game.attendance.delivered };
  return { won: true, reason: 'bell' };
}

/**
 * The bell has rung and the teacher carries on: the same period, with no time limit. It ends
 * when they say so (endPeriod).
 * @param {Game} game
 */
export function stayOn(game) {
  if (game.phase === 'over' || game.bell !== 'ringing') return false;
  game.bell = 'overtime';
  return true;
}

/**
 * The teacher calls it a day, at the bell or any time after it: the period ends, judged as it
 * stands at this moment. (Before the bell there is no leaving early.)
 * @param {Game} game
 */
export function endPeriod(game) {
  if (game.phase === 'over' || !game.bell) return false;
  finish(game, verdict(game));
  return true;
}

/* ---------------- attendance ---------------- */

// How far the teacher's voice carries: across the room when the class is quiet, only to the
// nearest desks when it is in uproar.
/** @param {Game} game */
function hearingRange(game) {
  const t = game.tuning;
  // (...and, on a day when the protest drowns it, less far the more of the crowd is in the room)
  return (t.hearQuiet - (t.hearQuiet - t.hearLoud) * Math.min(1, chaos(game) / 100)) * (1 - t.dinDeafens * game.din);
}

/** @param {Game} game */
export function canCall(game) {
  return game.phase === 'attendance' && game.elapsed >= game.attendance.callReadyAt;
}

/** @typedef {'present' | 'busy' | 'unheard' | 'already'} CallResult */

// The teacher calls a name off the attendance sheet. A student who hears it, and isn't too
// busy acting up to notice, answers and is marked present. `distance` is how far away they
// sit, in metres. Returns what happened, or null when it isn't the time to call anyone.
/**
 * @param {Game} game
 * @param {string} id
 * @param {number} distance
 * @returns {CallResult | null}
 */
export function callName(game, id, distance) {
  const a = game.attendance;
  const st = game.students[id];
  if (!canCall(game) || !st) return null;
  a.callReadyAt = game.elapsed + game.tuning.callCooldown;
  a.lastCalled = id;
  /** @type {CallResult} */
  let result;
  if (!a.remaining.includes(id)) result = 'already';
  else if (distance > hearingRange(game)) result = 'unheard';
  else if (st.active && canMisbehave(game, id)) result = 'busy';
  else result = 'present';
  if (result === 'present') {
    a.remaining.splice(a.remaining.indexOf(id), 1);
    a.delivered++;
  }
  emit(game, { type: 'called', id, result });
  if (result === 'present') completeAttendanceIfDone(game);
  return result;
}

/** @typedef {'stoppedThrow' | 'froze' | 'ignored' | 'startled' | 'unheard'} ShoutResult */

/** @param {Game} game */
export function canShout(game) {
  return game.phase !== 'over' && game.elapsed >= game.attendance.callReadyAt;
}

// The teacher shouts a student's name across the room. It stops a throw being wound up (and
// the thrower is caught), and stops a student who is acting up in their tracks for a moment,
// a little calmer for it. It only works now and then on the same student, and never on one who
// can't hear it. `distance` is how far away they are, in metres.
/**
 * @param {Game} game
 * @param {string} id
 * @param {number} distance
 * @returns {ShoutResult | null}
 */
export function shoutAt(game, id, distance) {
  const st = game.students[id];
  const t = game.tuning;
  if (!canShout(game) || !st || !canMisbehave(game, id)) return null;
  game.attendance.callReadyAt = game.elapsed + t.callCooldown;
  /** @type {ShoutResult} */
  let result;
  if (distance > hearingRange(game) * t.shoutCarries) result = 'unheard';
  else if (game.throw && game.throw.id === id && game.throw.phase === 'windup') {
    game.throw = null;
    st.caughtUntil = game.elapsed + t.caughtWindow;
    result = 'stoppedThrow';
  } else if (!st.active) result = 'startled';
  else if (game.elapsed - st.shoutedAt < t.shoutAgain) result = 'ignored';
  else {
    st.frozenUntil = game.elapsed + t.shoutFreeze;
    changeEscalation(game, id, -t.shoutCalm);
    result = 'froze';
  }
  if (result !== 'unheard') st.shoutedAt = game.elapsed;
  emit(game, { type: 'shouted', id, result });
  return result;
}

/** The student who has been called up to the teacher's desk, if there is one. @param {Game} game */
export function atTheDesk(game) {
  const s = game.roster.find((r) => game.students[r.id].atDesk);
  return s ? s.id : null;
}

// The teacher, sitting at their desk, calls a student up for a word. One at a time, and only
// one who has answered the roll and is still in the room. Whatever they were up to, they stop
// it to come (it is the long walk to the front); while they are up there they are no trouble.
/**
 * @param {Game} game
 * @param {string} id
 */
export function summon(game, id) {
  const st = game.students[id];
  if (game.phase === 'over' || !st || st.removed || st.detained || atTheDesk(game) || game.attendance.remaining.includes(id)) return false;
  if (game.throw && game.throw.id === id) game.throw = null;
  calm(game, id);
  st.atDesk = true;
  game.tally.summons++;
  emit(game, { type: 'summoned', id });
  return true;
}

// ...and sends them back to their seat.
/**
 * @param {Game} game
 * @param {string} id
 */
export function dismiss(game, id) {
  const st = game.students[id];
  if (!st || !st.atDesk) return false;
  st.atDesk = false;
  emit(game, { type: 'dismissed', id });
  return true;
}

// The next name down the sheet after the one called last: what calling "the next name" calls.
/** @param {Game} game */
export function nextName(game) {
  const a = game.attendance;
  if (!a.remaining.length) return null;
  const order = game.roster.map((s) => s.id);
  const from = a.lastCalled ? order.indexOf(a.lastCalled) : -1;
  for (let i = 1; i <= order.length; i++) {
    const id = order[(from + i) % order.length];
    if (a.remaining.includes(id)) return id;
  }
  return null;
}

// A student marched out by the principal can't answer to their name, so the office marks them.
/**
 * @param {Game} game
 * @param {string} id
 */
function resolveAttendanceForRemoved(game, id) {
  const a = game.attendance;
  if (game.phase !== 'attendance') return;
  if (!a.remaining.includes(id)) return;
  a.remaining.splice(a.remaining.indexOf(id), 1);
  a.delivered++;
  emit(game, { type: 'markedByOffice', id });
  completeAttendanceIfDone(game);
}

/* ---------------- helping (E) ---------------- */

// Returns what happened: 'warned', 'calmed', 'eased', 'missed', or null if nothing to do.
/**
 * @param {Game} game
 * @param {string} id
 */
export function help(game, id) {
  const st = game.students[id];
  const cfg = studentConfig(game, id);
  const t = game.tuning;
  if (game.phase === 'over' || !st || !cfg || !st.active || !canMisbehave(game, id)) return null;
  if (game.elapsed - st.lastHelpAt < t.helpRepeatGuard) return null;
  st.lastHelpAt = game.elapsed;
  game.counters.helps++;

  /** @type {HelpResult} */
  let result;
  if (cfg.type === 'phone' && !phoneWarned(game, id)) {
    st.warnedUntil = game.elapsed + t.phoneWarnWindow;
    changeEscalation(game, id, -t.phoneWarnCalm);
    result = 'warned';
  } else if (cfg.type === 'phone') {
    changeEscalation(game, id, -st.escalation);
    result = 'calmed';
  } else if (cfg.type === 'argue' && !argueReady(game, id)) {
    changeEscalation(game, id, t.argueMissPenalty);
    result = 'missed';
  } else {
    changeEscalation(game, id, cfg.type === 'argue' ? -t.argueCalm : -t.helpCalm);
    result = st.active ? 'eased' : 'calmed';
  }
  emit(game, { type: 'help', id, result });
  return result;
}

/* ---------------- discipline (F) ---------------- */

// Why the discipline menu can or can't open for this student.
/** @typedef {Readonly<{ok: true}> | Readonly<{ok: false, reason: 'over' | 'removed' | 'detained' | 'calm'}>} Eligibility */
/** @type {Record<string, Eligibility>} */
const ELIGIBILITY = {
  ok: Object.freeze({ ok: true }),
  over: Object.freeze({ ok: false, reason: 'over' }),
  removed: Object.freeze({ ok: false, reason: 'removed' }),
  detained: Object.freeze({ ok: false, reason: 'detained' }),
  calm: Object.freeze({ ok: false, reason: 'calm' }),
};

// Whether `id` can be disciplined now. The UI asks every frame, so the answers are shared constants.
/**
 * @param {Game} game
 * @param {string} id
 * @returns {Eligibility}
 */
export function disciplineEligibility(game, id) {
  const st = game.students[id];
  if (game.phase === 'over' || !st) return ELIGIBILITY.over;
  if (st.removed) return ELIGIBILITY.removed;
  if (st.detained) return ELIGIBILITY.detained;
  if (st.active || game.elapsed < st.caughtUntil) return ELIGIBILITY.ok;
  return ELIGIBILITY.calm;
}

// The state of each option for the menu: whether it can be chosen and what's left of it.
/**
 * @param {Game} game
 * @param {string} id
 */
export function disciplineMenu(game, id) {
  const t = game.tuning;
  const c = game.counters;
  const eligible = disciplineEligibility(game, id).ok;
  const detentionsLeft = t.detentionsPerPeriod - c.detentions;
  const principalLeft = t.principalCallsPerPeriod - c.principalCalls;
  const zapIn = Math.max(0, game.zapReadyAt - game.elapsed);
  return {
    talk: { available: eligible },
    detention: { available: eligible && detentionsLeft > 0, left: detentionsLeft },
    // (`absent`: not a thing that can be done this period at all, and not on the menu)
    principal: { available: eligible && principalLeft > 0 && has(game, 'pit'), left: principalLeft, absent: !has(game, 'pit') },
    zap: { available: eligible && zapIn === 0 && has(game, 'lightning'), cooldown: zapIn, absent: !has(game, 'lightning') },
    // only a student who is passing notes has a note to read
    read: { available: eligible && studentConfig(game, id)?.type === 'notes' && has(game, 'notes'), absent: !has(game, 'notes') },
  };
}

/**
 * @param {Game} game
 * @param {string} id
 * @param {DisciplineOption} option
 */
export function discipline(game, id, option) {
  const t = game.tuning;
  const menu = disciplineMenu(game, id);
  if (!menu[option] || !menu[option].available) return false;
  const st = game.students[id];
  st.caughtUntil = -1;

  switch (option) {
    case 'talk':
      game.counters.talks++;
      changeEscalation(game, id, -t.talkCalm);
      emit(game, { type: 'talk', id, stillActive: st.active });
      break;
    case 'detention': {
      game.counters.detentions++;
      calm(game, id);
      // there is one chair in the corner: whoever has it (or is on their way to it) is let out,
      // and goes back to their own desk as one of the class again
      const out = game.roster.map((s) => s.id).filter((other) => other !== id && game.students[other].detained && !game.students[other].removed);
      for (const other of out) game.students[other].detained = false;
      st.detained = true;
      st.timedOut = true;
      // said in the order it happens: the chair is given up, then taken
      for (const other of out) emit(game, { type: 'released', id: other, by: id });
      emit(game, { type: 'detention', id, left: t.detentionsPerPeriod - game.counters.detentions });
      bumpOthers(game, id, t.detentionClassBump);
      break;
    }
    case 'principal':
      game.counters.principalCalls++;
      calm(game, id);
      st.removed = true;
      emit(game, { type: 'principal', id });
      lose(game, id, 'sacrificed');
      bumpOthers(game, id, -t.principalClassCalm);
      resolveAttendanceForRemoved(game, id);
      break;
    case 'read':
      calm(game, id);
      emit(game, { type: 'readNote', id });
      bumpOthers(game, id, t.readClassBump);
      break;
    case 'zap': {
      game.counters.zaps++;
      calm(game, id);
      game.zapReadyAt = game.elapsed + t.zapCooldown;
      // the student freezes as the storm gathers over them; the bolt lands a moment later
      game.zapStrike = { id, at: game.elapsed + t.zapBuildUp };
      emit(game, { type: 'zap', id });
      break;
    }
  }
  return true;
}

/* ---------------- seating (R) ---------------- */

/** @param {Game} game */
function friendPairsSeatedTogether(game) {
  const pairs = new Set();
  for (const s of game.roster) {
    if (s.friend && adjacentFriend(game, s.id)) pairs.add([s.id, s.friend].sort().join('+'));
  }
  return pairs;
}

/**
 * The teacher ends a timeout themselves: the student in the corner (or on their way to it) goes
 * back to their own desk, one of the class again, as calm as the timeout made them. Nothing else
 * comes of it: the timeout was still given, so it stays on the count for the period and on the
 * report, and the class does not grumble a second time.
 * @param {Game} game
 * @param {string} id
 * @returns {boolean} whether there was a timeout to end
 */
export function endTimeout(game, id) {
  const st = game.students[id];
  if (game.phase === 'over' || !st || !st.detained || st.removed) return false;
  st.detained = false;
  emit(game, { type: 'sentBack', id });
  return true;
}

// Swap two students' seats. A removed student's seat is empty, so swapping with them
// simply moves the other student into the empty desk.
/**
 * @param {Game} game
 * @param {string} idA
 * @param {string} idB
 */
export function swapSeats(game, idA, idB) {
  if (game.phase === 'over' || idA === idB || !game.seats[idA] || !game.seats[idB]) return false;
  if (game.students[idA].removed && game.students[idB].removed) return false;
  const before = friendPairsSeatedTogether(game);
  const tmp = game.seats[idA];
  game.seats[idA] = game.seats[idB];
  game.seats[idB] = tmp;
  const after = friendPairsSeatedTogether(game);
  const separated = [...before].filter((p) => !after.has(p)).map((p) => p.split('+'));
  const together = [...after].filter((p) => !before.has(p)).map((p) => p.split('+'));
  for (const pair of together) {
    for (const id of pair) game.students[id].eggedOnNoted = false;
  }
  emit(game, { type: 'swap', a: idA, b: idB, separated, together });
  return true;
}

/* ---------------- thrown objects ---------------- */

/** @param {Game} game */
function throwCandidates(game) {
  return game.roster.filter((s) => {
    if (!canMisbehave(game, s.id)) return false;
    // while attendance is on, anyone might chance it; later only the kids already acting up
    return game.students[s.id].items.length > 0 && (game.phase === 'attendance' || game.students[s.id].active);
  });
}

/**
 * @param {Game} game
 * @param {number} dt
 * @param {View} view
 */
function updateThrow(game, dt, view) {
  const t = game.tuning;
  const th = game.throw;
  if (!th) {
    // a hit sets the thrower off and bumps the class, so the gentle start holds all throws
    if (gentleWindow(game)) return;
    // someone the teacher can't see is the likeliest to dare, and the more of them there are the
    // likelier it is; now and then somebody does it to the teacher's face
    const all = throwCandidates(game);
    const hidden = all.filter((s) => unseen(view, s.id));
    const weight = hidden.length + (all.length - hidden.length) * t.throwSeenWeight;
    if (weight <= 0) return;
    const chance = (game.phase === 'attendance' ? t.throwChanceAttendance : t.throwChanceLesson) * Math.min(1, weight / t.throwFullCrowd);
    if (game.rng() < chance * dt) {
      const brazen = game.rng() * weight >= hidden.length;
      const pool = brazen ? all.filter((s) => !hidden.includes(s)) : hidden;
      const id = pick(game, pool).id;
      const items = game.students[id].items;
      game.throw = { id, phase: 'windup', t: 0, item: items[Math.floor(game.rng() * items.length)], brazen };
      emit(game, { type: 'throwWindup', id, brazen });
    }
    return;
  }
  if (!canMisbehave(game, th.id)) {
    game.throw = null;
    emit(game, { type: 'throwCancelled', id: th.id });
    return;
  }
  th.t += dt;
  if (th.phase === 'windup' && th.t >= t.throwWindup) {
    th.phase = 'flight';
    th.t = 0;
    // it leaves the desk as it is thrown
    game.students[th.id].items = game.students[th.id].items.filter((i) => i !== th.item);
    emit(game, { type: 'throwLaunched', id: th.id, item: th.item });
  } else if (th.phase === 'flight' && th.t >= t.throwFlight) {
    game.throw = null;
    // thrown from behind: still out of sight when it lands is a hit, turned round in time is
    // catching them in the act. Thrown to the teacher's face: it lands unless they are looking
    // straight at the thrower, ready for it
    const ready = th.brazen ? view.watched === th.id : !unseen(view, th.id);
    if (ready) throwCaught(game, th.id, th.item, th.brazen);
    else throwHit(game, th.id, th.item, th.brazen);
  }
}

/**
 * @param {Game} game
 * @param {string} id
 * @param {import('./data.js').ItemId} item
 * @param {boolean} brazen the teacher saw who threw it
 */
function throwHit(game, id, item, brazen) {
  const t = game.tuning;
  const st = game.students[id];
  game.counters.hits++;
  game.floor.push({ id, item });
  emit(game, { type: 'hit', id, first: game.counters.hits === 1, item, brazen });
  // from behind, nobody announces who it was: the teacher has to work that out from the desks.
  // To their face, they know, and can do something about it
  if (brazen) st.caughtUntil = game.elapsed + t.caughtWindow;
  if (!st.active) activate(game, id, 0, true);
  bumpOthers(game, id, t.hitClassBump);
  if (game.phase !== 'over') changeEscalation(game, id, t.hitThrowerBump);
}

/**
 * @param {Game} game
 * @param {string} id
 * @param {import('./data.js').ItemId} item
 * @param {boolean} brazen
 */
function throwCaught(game, id, item, brazen) {
  game.counters.catches++;
  game.students[id].caughtUntil = game.elapsed + game.tuning.caughtWindow;
  // confiscated: kept to throw back, or (both hands full) dropped at the teacher's feet
  const kept = stow(game, item);
  if (!kept) game.floor.push({ id, item });
  emit(game, { type: 'caught', id, item, brazen, kept });
}

/* ---------------- hands-on teaching ---------------- */

// The teacher has two hands, and each holds one thing at most. The attendance sheet is in the
// left for as long as attendance lasts; the pistol, once they have it, is in the right; whatever
// they carry to throw fills what is free, the right hand first (it is the one that throws).
const HANDS = 2;

/**
 * Whether the attendance sheet is in the teacher's hand now.
 * @param {Game} game
 */
function holdsSheet(game) {
  return game.sheetHeld && game.phase === 'attendance';
}

/**
 * How many of the teacher's hands have nothing in them.
 * @param {Game} game
 */
export function freeHands(game) {
  return Math.max(0, HANDS - (holdsSheet(game) ? 1 : 0) - (game.gun.held ? 1 : 0) - game.stash.length);
}

/**
 * What is in each of the teacher's hands: 'sheet', 'gun', something to throw, or null.
 * @param {Game} game
 * @returns {{left: 'sheet' | import('./data.js').ItemId | null, right: 'gun' | import('./data.js').ItemId | null}}
 */
export function hands(game) {
  const [first = null, second = null] = game.stash;
  const sheet = holdsSheet(game);
  if (game.gun.held) return { left: sheet ? 'sheet' : first, right: 'gun' };
  return { left: sheet ? 'sheet' : second, right: first };
}

/**
 * Keeps an item to throw, if there is a hand free for it.
 * @param {Game} game
 * @param {import('./data.js').ItemId} item
 */
function stow(game, item) {
  if (freeHands(game) < 1) return false;
  game.stash.push(item);
  return true;
}

/**
 * Picks something up off the floor (a thing that hit you, or one you threw) and keeps it to
 * throw. The pistol, thrown and picked up again, is back in the right hand with the rounds it had.
 * @param {Game} game
 * @param {Thrown} item
 */
export function collectItem(game, item) {
  const at = game.floor.findIndex((f) => f.item === item);
  if (at < 0) return false;
  if (item === 'gun') {
    if (game.phase === 'over' || freeHands(game) < 1) return false;
    game.gun.held = true;
    game.gunLoose = false;
    emit(game, { type: 'gunBack', rounds: game.gun.rounds });
  } else if (!stow(game, item)) return false;
  game.floor.splice(at, 1);
  return true;
}

/**
 * Takes something off the teacher's own desk, to throw. `place` is its place on the desk.
 * @param {Game} game
 * @param {number} place
 */
export function takeFromDesk(game, place) {
  const item = game.desk[place];
  if (game.phase === 'over' || !item || !stow(game, item)) return false;
  game.desk[place] = null;
  return true;
}

/**
 * Whether a student can be slapped or pelted now: anyone in the room.
 * @param {Game} game
 * @param {string} id
 */
function canTouch(game, id) {
  const st = game.students[id];
  return game.phase !== 'over' && !!st && !st.removed;
}

// A student who was behaving takes it badly; one who was acting up is settled.
/**
 * @param {Game} game
 * @param {string} id
 * @param {number} calmBy
 * @param {number} anger
 */
function takeIt(game, id, calmBy, anger) {
  const st = game.students[id];
  if (st.active) {
    if (calmBy >= st.escalation) calm(game, id);
    else changeEscalation(game, id, -calmBy);
  } else if (!st.detained) activate(game, id, anger);
}

/**
 * Whether the teacher can slap now (the caller checks they are close enough).
 * @param {Game} game
 * @param {string} id
 */
export function canSlap(game, id) {
  return canTouch(game, id) && game.elapsed >= game.slapReadyAt;
}

/**
 * A slap: settles a student who was acting up, upsets one who wasn't, and shocks the class.
 * @param {Game} game
 * @param {string} id
 */
export function slap(game, id) {
  if (!canSlap(game, id)) return false;
  const t = game.tuning;
  game.counters.slaps++;
  game.slapReadyAt = game.elapsed + t.slapCooldown;
  game.students[id].caughtUntil = -1;
  const angry = !game.students[id].active;
  takeIt(game, id, Infinity, t.slapAnger);
  emit(game, { type: 'teacherHit', id, how: 'slap', item: null, angry });
  bumpOthers(game, id, t.slapClassBump);
  return true;
}

/**
 * What the throw key would throw now: the first thing the teacher is carrying, or, with nothing
 * else in their hands, the pistol itself. Null when their hands are empty.
 * @param {Game} game
 * @returns {Thrown | null}
 */
export function nextThrown(game) {
  if (game.phase === 'over') return null;
  return game.stash[0] || (game.gun.held && !game.gunAway ? 'gun' : null);
}

/**
 * The teacher throws the first thing they are carrying (wherever they are looking: effects.js
 * has its flight). With nothing else to throw it is the pistol that goes, loaded or not: it keeps
 * its rounds, wherever it ends up. Returns what was thrown, or null when there was nothing.
 * @param {Game} game
 * @returns {Thrown | null}
 */
export function throwItem(game) {
  const item = nextThrown(game);
  if (!item) return null;
  // (the right hand throws, unless it has the pistol in it and something else is thrown)
  const hand = item !== 'gun' && game.gun.held ? 'left' : 'right';
  if (item === 'gun') {
    game.gun.held = false;
    game.gunLoose = true;
  } else game.stash.shift();
  emit(game, { type: 'thrown', item, hand });
  return item;
}

/**
 * Something the teacher threw has come down without hitting anybody (or has dropped off the one
 * it hit): it is on the floor now, for the teacher to pick up again.
 * @param {Game} game
 * @param {Thrown} item
 */
export function landItem(game, item) {
  game.floor.push({ id: null, item });
}

/**
 * Something the teacher threw has hit a student.
 * @param {Game} game
 * @param {string} id
 * @param {Thrown} item
 */
export function pelt(game, id, item) {
  if (!canTouch(game, id)) return false;
  const t = game.tuning;
  game.counters.pelts++;
  game.students[id].caughtUntil = -1;
  const angry = !game.students[id].active;
  takeIt(game, id, t.peltCalm, t.peltAnger);
  emit(game, { type: 'teacherHit', id, how: 'throw', item, angry });
  return true;
}

// The period ends some way the school has no form for: a visitor through the door, the sky, or
// the class pet.
/**
 * @param {Game} game
 * @param {'tripleT' | 'abducted' | 'eaten'} reason
 */
export function endSpecial(game, reason) {
  finish(game, { won: false, reason });
}

/* ---------------- the phone on the teacher's desk ---------------- */

/**
 * Whether a line of the phone can be called now. Each line can be called once a period, and one
 * call at a time: not while another is ringing, nor while whoever the last one brought is still
 * in the room.
 * @param {Game} game
 * @param {number} line 1 to tuning.phoneLines
 * @returns {{ok: true} | {ok: false, reason: 'over' | 'noLine' | 'used' | 'engaged' | 'booked'}}
 */
export function phoneLine(game, line) {
  if (game.phase === 'over') return { ok: false, reason: 'over' };
  if (!has(game, 'phone') || !Number.isInteger(line) || line < 1 || line > game.tuning.phoneLines) return { ok: false, reason: 'noLine' };
  // (whoever is booked for today is coming anyway, and is not sent for twice)
  // (a line that is not connected on this day of the week)
  if (game.day && !game.day.lines.includes(line)) return { ok: false, reason: 'noLine' };
  if (game.day && game.day.scheduled.some((s) => 'line' in s && s.line === line && !s.done)) return { ok: false, reason: 'booked' };
  if (game.phone.called.includes(line)) return { ok: false, reason: 'used' };
  if (game.phone.ringing || game.phone.visit !== null) return { ok: false, reason: 'engaged' };
  return { ok: true };
}

/**
 * The teacher calls a line: it rings, and tuning.phoneArrives seconds of play later whoever
 * answers it is in the room ('visitArrived').
 * @param {Game} game
 * @param {number} line
 */
export function phoneCall(game, line) {
  if (!phoneLine(game, line).ok) return false;
  game.phone.called.push(line);
  game.phone.ringing = { line, left: game.tuning.phoneArrives };
  emit(game, { type: 'phoneCalled', line });
  return true;
}

/**
 * Whoever the phone brought has gone again (or never came): the phone is free for another call.
 * @param {Game} game
 */
export function visitOver(game) {
  game.phone.visit = null;
}

/**
 * The class is shamed quiet by something a visitor says: everybody in the room who is acting up
 * is brought down by `amount` (and settles, if that is all they had in them).
 * @param {Game} game
 * @param {number} amount percent of escalation
 */
export function shame(game, amount) {
  if (game.phase === 'over') return;
  for (const s of game.roster) {
    if (game.students[s.id].active && canMisbehave(game, s.id)) changeEscalation(game, s.id, -Math.abs(amount));
  }
}

/**
 * ...or cheered up by what a visitor brings, which comes to the same thing.
 * @param {Game} game
 * @param {number} amount percent of escalation
 */
export function cheer(game, amount) {
  shame(game, amount);
}

/**
 * The class falls silent, and stays that way for `seconds` from now (or for as long as it was
 * already going to, if that is longer).
 * @param {Game} game
 * @param {number} seconds
 */
export function hush(game, seconds) {
  if (game.phase === 'over' || !(seconds > 0)) return;
  game.hushUntil = Math.max(game.hushUntil, game.elapsed + seconds);
}

/** Whether the class is being silent and still. @param {Game} game */
export function hushed(game) {
  return game.elapsed < game.hushUntil;
}

/**
 * A hypnotist puts the class under. Every student who is in the room and free to take part (not
 * gone, not on the timeout chair) is, for tuning.tranceSeconds, a perfect student: whatever they
 * were up to stops, anyone at the teacher's desk or the buffet goes back to their seat, and
 * nobody starts anything, gets any worse or throws anything. Then, for tuning.chickenSeconds,
 * they are chickens (and no more trouble than chickens are). Then they are themselves again,
 * exactly as rowdy as they were when he came.
 * @param {Game} game
 */
export function hypnotise(game) {
  if (game.phase === 'over' || game.trance) return false;
  const t = game.tuning;
  /** @type {NonNullable<Game['trance']>['was']} */
  const was = {};
  for (const s of game.roster) {
    const st = game.students[s.id];
    if (st.removed || st.detained) continue;
    if (st.atDesk) dismiss(game, s.id);
    was[s.id] = { active: st.active, escalation: st.escalation, up: st.up, warnedHigh: st.warnedHigh, activatedAt: st.activatedAt };
    calm(game, s.id);
    st.grazingUntil = -1;
  }
  // (an arm that was winding up to throw comes down again; what is already in the air lands)
  if (game.throw && game.throw.phase === 'windup' && was[game.throw.id]) {
    const { id } = game.throw;
    game.throw = null;
    emit(game, { type: 'throwCancelled', id });
  }
  game.trance = { under: game.elapsed + t.tranceSeconds, chickens: game.elapsed + t.tranceSeconds + t.chickenSeconds, clucking: false, was };
  emit(game, { type: 'tranced' });
  return true;
}

/** Whether the class is under a hypnotist's spell, at either stage of it. @param {Game} game */
export function spellbound(game) {
  return game.trance !== null;
}

/**
 * What the spell has made of a student just now: 'under' (the perfect student), 'chickens', or
 * null (themselves: there is no spell, or they were in no state to take part). One on the
 * timeout chair stays as they are while the rest are under, and clucks where they sit after.
 * @param {Game} game
 * @param {string} id
 * @returns {'under' | 'chickens' | null}
 */
export function entranced(game, id) {
  const tr = game.trance, st = game.students[id];
  if (!tr || !st || st.removed) return null;
  if (!tr.clucking) return tr.was[id] && !st.detained ? 'under' : null;
  return tr.was[id] || st.detained ? 'chickens' : null;
}

// The spell runs its course: under, then chickens, then over, and everybody is put back as they were.
/** @param {Game} game */
function updateTrance(game) {
  const tr = game.trance;
  if (!tr) return;
  if (!tr.clucking && game.elapsed >= tr.under) {
    tr.clucking = true;
    emit(game, { type: 'chickens' });
  }
  if (game.elapsed < tr.chickens) return;
  for (const [id, was] of Object.entries(tr.was)) {
    const st = game.students[id];
    // (whoever has been taken out of it meanwhile stays out of it)
    if (!was.active || st.removed || st.detained || st.atDesk) continue;
    Object.assign(st, was);
  }
  game.trance = null;
  emit(game, { type: 'tranceOver' });
}

/**
 * Something is eaten off a student's desk (by a horse): the apple, if there is one on it, or
 * whatever is first to hand. It is gone for the period, like a thing thrown.
 * @param {Game} game
 * @param {string} id whose desk
 * @returns {import('./data.js').ItemId | null} what went
 */
export function eatFromDesk(game, id) {
  const st = game.students[id];
  if (!st || !st.items.length) return null;
  const at = Math.max(0, st.items.indexOf('apple'));
  return st.items.splice(at, 1)[0];
}

/**
 * Whether a student is up at the buffet (or on their way there, or still to notice it is time
 * they sat down again).
 * @param {Game} game
 * @param {string} id
 */
export function grazing(game, id) {
  const st = game.students[id];
  return !!st && st.grazingUntil >= 0;
}

/**
 * There is food at the back of the room, for the rest of the period: the class will be up for
 * it, a few at a time.
 * @param {Game} game
 */
export function openBuffet(game) {
  if (game.buffet.open) return;
  game.buffet.open = true;
  game.buffet.next = 1;
}

/**
 * A student eats from the buffet (they have got to the tables). It will not agree with them:
 * tuning.gasDelay seconds from now, give or take, it starts, and it goes on for the rest of the
 * period.
 * @param {Game} game
 * @param {string} id
 * @returns {boolean} whether this was their first helping
 */
export function eat(game, id) {
  const st = game.students[id];
  if (game.phase === 'over' || !st || st.removed || st.gas) return false;
  st.gas = { next: game.elapsed + game.tuning.gasDelay * (0.7 + game.rng() * 0.9), until: -1, count: 0 };
  game.tally.gassed++;
  return true;
}

/** Whether a student has eaten from the buffet, and is paying for it (or is about to). @param {Game} game @param {string} id */
export function gassy(game, id) {
  const st = game.students[id];
  return !!st && !!st.gas && !st.removed;
}

// Whoever has eaten goes off, again and again: often at first, and less often as it goes on.
// Everybody else who is acting up gets a little rowdier for it (they are laughing), unless the
// one it happened to is hypnotised: then it happens, and nobody so much as blinks.
/** @param {Game} game */
function updateGas(game) {
  const t = game.tuning;
  for (const s of game.roster) {
    const st = game.students[s.id];
    if (!st.gas || st.removed || game.elapsed < st.gas.next) continue;
    const quiet = entranced(game, s.id) !== null;
    st.gas.count++;
    st.gas.until = game.elapsed + t.gasBout;
    st.gas.next = game.elapsed + Math.min(t.gasEveryMost, t.gasEvery + (st.gas.count - 1) * t.gasSlows) * (0.6 + game.rng() * 0.8);
    emit(game, { type: 'gas', id: s.id, quiet });
    if (!quiet) bumpOthers(game, s.id, t.gasClassBump);
  }
}

/**
 * @param {Game} game
 * @param {number} dt
 */
function updateBuffet(game, dt) {
  if (!game.buffet.open) return;
  const t = game.tuning;
  let up = 0;
  for (const s of game.roster) {
    const st = game.students[s.id];
    if (st.grazingUntil < 0) continue;
    // back to their seat when they have had enough, or when anything else takes them
    if (game.elapsed >= st.grazingUntil || st.active || !canMisbehave(game, s.id)) st.grazingUntil = -1;
    else up++;
  }
  game.buffet.next -= dt;
  if (game.buffet.next > 0) return;
  game.buffet.next = t.buffetEvery;
  const pool = calmPool(game);
  if (up >= t.buffetAtOnce || !pool.length) return;
  game.students[pick(game, pool).id].grazingUntil = game.elapsed + t.buffetStay;
}

/* ---------------- end of period ---------------- */

/** @param {Game} game */
export function interventions(game) {
  const c = game.counters;
  return c.helps + c.talks + c.detentions + c.principalCalls + c.zaps + c.slaps + c.pelts + game.tally.shot;
}

// The report card for a round that reached the bell. Every deduction is listed.
/** @param {Game} game */
export function report(game) {
  const p = game.tuning.report;
  const c = game.counters;
  const deductions = [];
  if (c.hits) deductions.push({ kind: 'hits', count: c.hits, points: c.hits * p.hit });
  if (c.detentions) deductions.push({ kind: 'detentions', count: c.detentions, points: c.detentions * p.detention });
  if (c.principalCalls) deductions.push({ kind: 'principal', count: c.principalCalls, points: c.principalCalls * p.principal });
  if (c.zaps) deductions.push({ kind: 'zaps', count: c.zaps, points: c.zaps * p.zap });
  if (c.slaps) deductions.push({ kind: 'slaps', count: c.slaps, points: c.slaps * p.slap });
  if (c.pelts) deductions.push({ kind: 'pelts', count: c.pelts, points: c.pelts * p.pelt });
  if (c.escapes) deductions.push({ kind: 'escapes', count: c.escapes, points: c.escapes * p.escape });
  if (game.tally.shot) deductions.push({ kind: 'shot', count: game.tally.shot, points: game.tally.shot * p.shot });
  if (game.tally.eaten) deductions.push({ kind: 'eaten', count: game.tally.eaten, points: game.tally.eaten * p.eaten });
  if (game.maxChaos >= p.veryCloseCallAt) deductions.push({ kind: 'closeCall', count: 1, points: p.veryCloseCall });
  else if (game.maxChaos >= p.closeCallAt) deductions.push({ kind: 'closeCall', count: 1, points: p.closeCall });
  const score = Math.max(0, 100 - deductions.reduce((sum, d) => sum + d.points, 0));
  const g = p.grades;
  const grade = score >= g.A ? 'A' : score >= g.B ? 'B' : score >= g.C ? 'C' : 'D';
  return { score, grade, deductions };
}

/** @param {Game} game */
export function removedStudents(game) {
  return game.roster.filter((s) => game.students[s.id].removed && !game.students[s.id].escaped && !game.students[s.id].shot && !game.students[s.id].eaten && !game.students[s.id].thrown).map((s) => s.id);
}

/** Who a visitor threw out of a window. @param {Game} game */
export function thrownStudents(game) {
  return game.roster.filter((s) => game.students[s.id].thrown).map((s) => s.id);
}

/**
 * A visitor has thrown a student out of a window (the motivational speaker, asked the wrong
 * question: guru.js). They are gone for the period. It is not an escape: they did not choose it,
 * and on a day of the school week it does not lose the day (though the class is no longer whole).
 * @param {Game} game
 * @param {string} id
 */
export function throwOut(game, id) {
  const st = game.students[id];
  if (game.phase === 'over' || !st || st.removed) return false;
  calm(game, id);
  st.atDesk = false;
  st.removed = true;
  st.thrown = true;
  emit(game, { type: 'thrownOut', id });
  lose(game, id, 'thrown');
  resolveAttendanceForRemoved(game, id);
  return true;
}

/** Who the class pet ate. @param {Game} game */
export function eatenStudents(game) {
  return game.roster.filter((s) => game.students[s.id].eaten).map((s) => s.id);
}

/** Who was shot, and spent the rest of the period on the floor. @param {Game} game */
export function shotStudents(game) {
  return game.roster.filter((s) => game.students[s.id].shot).map((s) => s.id);
}

/** Who lost it and left, by a window, the door or the wall. @param {Game} game */
export function escapedStudents(game) {
  return game.roster.filter((s) => game.students[s.id].escaped).map((s) => s.id);
}

/** Who was given a timeout this period: whoever is in the corner now, and anybody let out of it since. @param {Game} game */
export function detainedStudents(game) {
  return game.roster.filter((s) => game.students[s.id].detained || game.students[s.id].timedOut).map((s) => s.id);
}

/* ---------------- the pistol ---------------- */

// A protester's pistol, handed in through an open window (gun.js). The teacher has it for the
// rest of the period, with the rounds that were in it.
/** @param {Game} game */
export function takeGun(game) {
  // (there is only the one: not while the teacher has it, nor once they have thrown it away)
  if (game.phase === 'over' || game.gun.held || game.gunLoose || !has(game, 'gun')) return false;
  // it needs a hand: with both full, the last thing picked up is let go of, and falls at the teacher's feet
  const dropped = freeHands(game) < 1 ? game.stash.pop() : undefined;
  if (dropped) {
    game.floor.push({ id: null, item: dropped });
    emit(game, { type: 'dropped', item: dropped });
  }
  game.gun.held = true;
  game.gun.rounds = game.tuning.gunRounds;
  emit(game, { type: 'gunTaken', rounds: game.gun.rounds });
  return true;
}

/**
 * The teacher hands the pistol back out of the window to be reloaded (gun.js: the man who gave
 * it does it, for the asking, as often as he is asked). Only a pistol that is in their hand, with
 * less than a full load in it. Until it comes back it is neither fired nor thrown.
 * @param {Game} game
 * @returns {boolean} whether it went
 */
export function handOutGun(game) {
  // (on a day of the school week the rounds that were in it are the rounds for the day)
  if (game.phase === 'over' || !game.gun.held || game.gunAway || game.gun.rounds >= game.tuning.gunRounds || !has(game, 'reload')) return false;
  game.gunAway = true;
  return true;
}

/**
 * ...and it comes back, full.
 * @param {Game} game
 * @returns {boolean} whether there was a pistol out there to come back
 */
export function reloadGun(game) {
  if (!game.gunAway) return false;
  game.gunAway = false;
  game.gun.rounds = game.tuning.gunRounds;
  emit(game, { type: 'gunReloaded', rounds: game.gun.rounds });
  return true;
}

/**
 * The teacher pulls the trigger, with `id` in the crosshairs (or nobody). Returns what came of
 * it: 'hit' (that student is out for the period, flat on the floor), 'missed' (a round gone, and
 * nobody the worse for it), 'empty' (a click), or null when there is no pistol to fire.
 * A student who is hit is gone from the class as far as every other rule goes: no misbehaving,
 * no roll call, no desk, no game. If they were the last one in the room, the period still runs
 * on to the bell, as it does when the last of them walks out.
 * @param {Game} game
 * @param {string | null} id
 * @returns {'hit' | 'missed' | 'empty' | null}
 */
export function fire(game, id) {
  if (game.phase === 'over' || !game.gun.held || game.gunAway) return null;
  if (game.gun.rounds <= 0) {
    emit(game, { type: 'gunEmpty' });
    return 'empty';
  }
  const t = game.tuning;
  game.gun.rounds--;
  game.tally.gunshots++;
  const st = id ? game.students[id] : null;
  if (!id || !st || st.removed) {
    emit(game, { type: 'gunFired', left: game.gun.rounds });
    // everybody heard it
    bumpOthers(game, '', -t.gunClassCalm / 2);
    return 'missed';
  }
  if (game.throw && game.throw.id === id) game.throw = null;
  calm(game, id);
  st.atDesk = false;
  st.removed = true;
  st.shot = true;
  game.tally.shot++;
  emit(game, { type: 'shot', id, left: game.gun.rounds });
  lose(game, id, 'shot');
  bumpOthers(game, id, -t.gunClassCalm);
  resolveAttendanceForRemoved(game, id);
  return 'hit';
}

/* ---------------- the class pet ---------------- */

// A baby monster in a glass tank (monster.js). Anything the teacher is carrying will do to feed
// it, and every feed makes it bigger. At the feed before the last the glass cracks; at the last
// it is too big for the tank and it is out. Loose, it eats whoever it gets to (pet.js has how it
// goes about that), and there is no putting it back.

/**
 * What the teacher would feed it now: the first thing they are carrying (never the pistol), or
 * null when there is nothing, or it is past feeding.
 * @param {Game} game
 * @returns {import('./data.js').ItemId | null}
 */
export function petFood(game) {
  if (game.phase === 'over' || game.pet.state === 'loose' || !has(game, 'pet')) return null;
  return game.stash[0] || null;
}

/**
 * Something has gone into the tank, out of the teacher's hand (`feedPet`) or thrown in from
 * across the room. It is eaten, whatever it is, and the pet is a size bigger.
 * @param {Game} game
 * @param {Thrown} item
 * @param {'hand' | 'throw'} [by]
 * @returns {boolean} whether it was eaten (not the pistol, and not once the pet is out)
 */
export function petFed(game, item, by = 'throw') {
  const pet = game.pet;
  if (game.phase === 'over' || pet.state === 'loose' || item === 'gun' || !has(game, 'pet')) return false;
  pet.fed++;
  const left = game.tuning.petFeeds - pet.fed;
  pet.state = left <= 0 ? 'loose' : left === 1 ? 'cracked' : 'tank';
  emit(game, { type: 'petFed', item, by, fed: pet.fed, state: pet.state });
  // (on a day when it is a sight worth stopping for, the class stops to watch it eat)
  hush(game, game.tuning.petHush);
  if (pet.state === 'loose') {
    // whatever anybody was up to, they have stopped
    game.throw = null;
    for (const s of game.roster) if (!game.students[s.id].removed) calm(game, s.id);
  }
  return true;
}

/**
 * The teacher feeds it the first thing they are carrying.
 * @param {Game} game
 */
export function feedPet(game) {
  const item = petFood(game);
  if (!item) return false;
  game.stash.shift();
  return petFed(game, item, 'hand');
}

/**
 * The pet, loose, has got to a student: they are gone for the period.
 * @param {Game} game
 * @param {string} id
 */
export function eatStudent(game, id) {
  const st = game.students[id];
  if (game.phase === 'over' || game.pet.state !== 'loose' || !st || st.removed) return false;
  calm(game, id);
  st.atDesk = false;
  st.removed = true;
  st.eaten = true;
  game.tally.eaten++;
  emit(game, { type: 'eaten', id, count: game.tally.eaten });
  lose(game, id, 'eaten');
  resolveAttendanceForRemoved(game, id);
  return true;
}

/* ---------------- the breakdown ---------------- */

/* ---------------- what only a day of the school week switches on ---------------- */

/**
 * A letter has been chalked up at hangman: a right one settles everybody who is acting up a
 * little (tuning.hangmanRight), a wrong one winds them up (tuning.hangmanWrong).
 * @param {Game} game
 * @param {boolean} right
 */
export function guessed(game, right) {
  if (game.phase === 'over') return;
  const t = game.tuning;
  if (right && t.hangmanRight > 0) shame(game, t.hangmanRight);
  if (!right && t.hangmanWrong > 0) bumpOthers(game, '', t.hangmanWrong);
}

/**
 * Who has a hand up for a guess at hangman, as of now. (Where tuning.handsHold says so, nothing
 * sets them off while it is up.)
 * @param {Game} game
 * @param {Iterable<string>} ids
 */
export function setHands(game, ids) {
  game.hands = [...ids];
}

/**
 * A burst of gunfire from the man outside: everybody who is acting up is the worse for it
 * (tuning.volleyBump).
 * @param {Game} game
 */
export function jolt(game) {
  if (game.phase === 'over' || !(game.tuning.volleyBump > 0)) return;
  emit(game, { type: 'jolt' });
  bumpOthers(game, '', game.tuning.volleyBump);
}

/**
 * Triple T has gone, and has left the class as he leaves a class: whoever he was near is acting
 * up, tuning.rattleRate gone for each second he was near them, tuning.rattleMost at the most
 * (which is short of walking out: that is left to them). One who was already further gone than
 * that is no better for it. Then, for tuning.rattleBreath seconds, nobody moves.
 * @param {Game} game
 * @param {Record<string, number>} near seconds he spent near each student
 */
export function rattle(game, near) {
  const t = game.tuning;
  if (game.phase === 'over' || !(t.rattleRate > 0)) return;
  for (const s of game.roster) {
    const st = game.students[s.id];
    const to = Math.min(t.rattleMost, (near[s.id] || 0) * t.rattleRate);
    if (!canMisbehave(game, s.id) || !(to > st.escalation)) continue;
    if (st.active) st.escalation = to;
    else activate(game, s.id, to);
    checkFail(game, s.id);
  }
  // (a moment in which nobody moves: the lights are back on, and he is not there)
  hush(game, t.rattleBreath);
}

/**
 * Triple T has laid a student out. (They get up again, in time: but it is not nothing.)
 * @param {Game} game
 */
export function noteLaidOut(game) {
  game.tally.laidOut++;
}

/**
 * Whether the whole class is still in the room and none the worse for the period: nobody has
 * got out, been shot, been eaten or been sent to the principal, nobody has been laid out by
 * Triple T, and nobody has been taken up into a saucer. (The timeout corner does not count: they
 * are still here.) A day of the school week that ends like this has its gold star.
 * @param {Game} game
 */
export function wholeClass(game) {
  return game.roster.every((s) => !game.students[s.id].removed) && game.tally.laidOut === 0 && game.tally.aliens === 0;
}

// Somebody came to the period that the school has no form for. It is counted all the same.
/**
 * @param {Game} game
 * @param {'tripleT' | 'aliens'} who
 */
export function noteVisitor(game, who) {
  game.tally[who]++;
}

/**
 * The student who gave the most trouble this period: the one who spent longest acting up, with
 * walking out counted as a good while more of it. Null when nobody was any trouble at all.
 * @param {Game} game
 */
export function biggestNuisance(game) {
  let worst = null, most = 0;
  for (const s of game.roster) {
    const trouble = (game.tally.trouble[s.id] || 0) + (game.students[s.id].escaped ? game.tuning.escapeTrouble : 0);
    if (trouble > most) { most = trouble; worst = s.id; }
  }
  return worst;
}

/** What the breakdown counts, in the order it is read out. */
const BREAKDOWN = /** @type {const} */ (['slaps', 'sacrificed', 'shot', 'eaten', 'aliens', 'tripleT', 'hits', 'pelts', 'escapes', 'summons', 'zaps', 'detentions']);

/**
 * The period by the numbers, for the end screen: each count in the order it is read out, and
 * the biggest nuisance (a student's id, or null).
 * @param {Game} game
 */
export function breakdown(game) {
  const c = game.counters;
  const n = { ...c, ...game.tally, sacrificed: c.principalCalls };
  return { counts: BREAKDOWN.map((kind) => ({ kind, count: n[kind] })), nuisance: biggestNuisance(game) };
}

// How the class takes each turn of a game of hangman: who does what, and when. A right letter is
// a quick celebration each (not all the same one, and not all on the same beat); the word solved
// has them out of their seats and jumping, a few of them high-fiving the neighbour beside them,
// with confetti off the board; a wrong letter is a slump (a head on the desk, a face in a hand,
// arms thrown up); and the man hanged is the same, bigger and longer.
// Nothing here draws or makes a sound (hangman.js, characters.js and confetti.js do that): these
// are the plans, kept apart so they can be tested on their own.

/** @typedef {'hit' | 'won' | 'miss' | 'lost'} Moment */
/** @typedef {'pump' | 'bounce' | 'clap' | 'jump' | 'highFive' | 'handsUp' | 'deflated' | 'headDesk' | 'facepalm' | 'despair' | 'pencilDown'} Reaction */
/** A student who is playing, and the desk they are at. @typedef {{id: string, row: number, col: number}} Player */
/**
 * One student's part in a reaction: the pose, `at` seconds after the reaction begins, for `span`
 * seconds. `side` is which way they step out of their seat, or lean (1 toward the next column
 * along, -1 the other way, 0 for neither); `beat` sets their own time within the pose (a jumper's
 * rhythm; for two who high-five, the same moment for both).
 * @typedef {{id: string, pose: Reaction, at: number, span: number, side: number, beat: number}} Part
 */

/** The poses that have a student up out of their seat. @type {readonly Reaction[]} */
export const ON_THEIR_FEET = ['jump', 'highFive'];
/** How long each quick celebration of a right letter lasts, at most, with its wait: seconds. */
export const HIT_SPAN = 1.6;
const QUICK = /** @type {const} */ (['pump', 'bounce', 'clap']);
const SLUMPS = /** @type {const} */ (['headDesk', 'facepalm', 'deflated']);

/** @param {unknown[]} list @param {() => number} luck */
function shuffled(list, luck) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(luck() * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The class's reaction to a moment of the game: a part for every player.
 * @param {Moment} moment
 * @param {Player[]} players who is playing (in their own seats, and behaving)
 * @param {() => number} luck the dice: 0 to 1
 * @param {object} [how]
 * @param {number} [how.span] seconds the reaction lasts (as long as its sound does)
 * @param {boolean} [how.still] less motion is wanted: nobody leaves their seat or jumps
 * @param {string | null} [how.speaker] who is about to say something about it (the game lost)
 * @param {(player: Player, side: number) => boolean} [how.taken] whether the floor beside a seat, on that side, is in use
 * @returns {Part[]}
 */
export function classReaction(moment, players, luck, { span = 1.5, still = false, speaker = null, taken = () => false } = {}) {
  const order = /** @type {Player[]} */ (shuffled(players, luck));
  const n = order.length;
  if (!n) return [];
  /** @param {Player} p @param {Reaction} pose @param {number} at @param {number} [side] @param {number} [beat] @returns {Part} */
  const part = (p, pose, at, side = 0, beat = 0) => ({ id: p.id, pose, at, span: Math.max(0.3, span - at), side, beat });

  switch (moment) {
    case 'hit': {
      // one after another over the first half second, each with a celebration of their own
      const first = Math.min(QUICK.length - 1, Math.floor(luck() * QUICK.length));
      return order.map((p, i) => {
        const at = n > 1 ? (i / (n - 1)) * 0.45 : 0;
        const each = 0.95 + luck() * 0.2;
        return { ...part(p, still ? 'handsUp' : QUICK[(first + i) % QUICK.length], at), span: Math.min(each, HIT_SPAN - at) };
      });
    }
    case 'won': {
      if (still) return order.map((p, i) => part(p, 'handsUp', (i / n) * 0.3));
      /** @type {Part[]} */
      const parts = [];
      const done = new Set();
      // a few of them high-five the neighbour beside them: two in the same row, a desk apart,
      // meeting in the aisle between
      const pairs = Math.max(n > 1 ? 1 : 0, Math.floor(n / 4));
      for (const p of order) {
        if (parts.length >= pairs * 2) break;
        if (done.has(p.id)) continue;
        const q = order.find((o) => !done.has(o.id) && o.row === p.row && Math.abs(o.col - p.col) === 1);
        if (!q) continue;
        const [left, right] = p.col < q.col ? [p, q] : [q, p];
        if (taken(left, 1) || taken(right, -1)) continue;
        // (up together, and the slap at the same moment for both)
        const at = luck() * 0.25, slap = 0.8 + luck() * 0.4;
        parts.push(part(left, 'highFive', at, 1, slap), part(right, 'highFive', at, -1, slap));
        done.add(left.id).add(right.id);
      }
      for (const p of order) {
        if (done.has(p.id)) continue;
        // out into the aisle on whichever side is free (or, with neither, hands up where they sit)
        const way = luck() < 0.5 ? 1 : -1;
        const side = !taken(p, way) ? way : !taken(p, -way) ? -way : 0;
        parts.push(side ? part(p, 'jump', luck() * 0.35, side, luck()) : part(p, 'handsUp', luck() * 0.35));
      }
      return parts;
    }
    case 'miss': {
      // all at once, as the groan starts: arms thrown up for one or two, and the rest slump each their own way
      const thrown = n >= 7 ? 2 : n >= 3 ? 1 : 0;
      const first = Math.min(SLUMPS.length - 1, Math.floor(luck() * SLUMPS.length));
      return order.map((p, i) => part(p, i < thrown ? 'despair' : SLUMPS[(first + i - thrown) % SLUMPS.length], 0));
    }
    case 'lost': {
      // the one with something to say throws their arms up to say it; somebody throws their
      // pencil down; and the rest go down onto their desks, or into their hands
      const rest = order.filter((p) => p.id !== speaker);
      /** @type {Part[]} */
      const parts = order.filter((p) => p.id === speaker).map((p) => part(p, 'despair', 0));
      rest.forEach((p, i) => {
        const pose = i === 0 ? 'pencilDown' : i % 3 === 2 ? 'facepalm' : 'headDesk';
        parts.push(part(p, pose, i === 0 ? 0 : luck() * 0.3));
      });
      return parts;
    }
    default: return [];
  }
}

/* ---------------- out of the seat ---------------- */

const UP = 0.3; // seconds to get up out of the seat
const DOWN = 0.45; // ...and to sit back down in it
const HOP = 0.17; // metres off the floor at the top of a jump

/** @param {number} k */
function smooth(k) {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
}

/**
 * Where a student who is celebrating on their feet is in it: `rise` is how far out of the seat
 * they are (0 sitting, 1 standing beside it), and `hop` how far off the floor, in metres.
 * @param {number} age seconds since the pose began
 * @param {number} span seconds it lasts
 * @param {number} beat 0 to 1: their own rhythm
 */
export function leap(age, span, beat) {
  const rise = Math.min(smooth(age / UP), smooth((span - age) / DOWN));
  // jumping for as long as they are up: a little faster or slower than the next one, and landed
  // in time to sit down
  const tempo = 2.1 + (beat % 1) * 0.7;
  const airborne = age > UP && age < span - DOWN - 0.15;
  const hop = airborne ? HOP * Math.abs(Math.sin((age - UP) * Math.PI * tempo)) * smooth((span - DOWN - 0.15 - age) / 0.3) : 0;
  return { rise, hop };
}

/* ---------------- confetti ---------------- */

/** Where the confetti comes from: the face of the board, in the room's own metres. @typedef {{halfWidth: number, bottom: number, top: number, z: number, ceiling: number}} Board */
/**
 * A piece of paper, as it leaves the board (`late` seconds after the burst), and how long after
 * that it reaches the floor (`lands`).
 * @typedef {{x: number, y: number, z: number, vx: number, vy: number, vz: number, turn: number, spin: number, colour: number, late: number, lands: number}} Piece
 */

const DRAG = 1.5; // how fast the air stops a piece of paper (per second)
const FALL = 0.85; // metres a second it comes down at, once it is only falling
const LAND = 0.02; // metres above the floor it lies at

// (the same dice every time, so that a burst can be tested: mulberry32)
/** @param {number} seed */
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far the air lets something thrown at one metre a second get in `age` seconds. @param {number} age */
function carried(age) {
  return (1 - Math.exp(-DRAG * age)) / DRAG;
}

/** @param {{y: number, vy: number}} piece @param {number} age */
function height(piece, age) {
  return piece.y + (piece.vy + FALL) * carried(age) - FALL * age;
}

/**
 * A burst of confetti off the board: `count` pieces, each thrown up and out into the room.
 * @param {number} count
 * @param {Board} board
 * @param {number} colours how many colours there are to choose from
 * @param {number} [seed]
 * @returns {Piece[]}
 */
export function confettiBurst(count, board, colours, seed = 1) {
  const roll = dice(seed);
  /** @type {Piece[]} */
  const pieces = [];
  for (let i = 0; i < count; i++) {
    const x = (roll() * 2 - 1) * board.halfWidth;
    const piece = {
      x,
      y: board.bottom + roll() * (board.top - board.bottom),
      z: board.z,
      // (out to the sides a little, and more so from the ends of the board)
      vx: (roll() * 2 - 1) * 1.3 + (x / board.halfWidth) * 0.7,
      vy: 1 + roll() * 2.6,
      vz: 1.2 + roll() * 4.6,
      turn: roll() * Math.PI * 2,
      spin: 5 + roll() * 9,
      colour: Math.min(colours - 1, Math.floor(roll() * colours)),
      late: roll() * 0.25,
      lands: 0,
    };
    // when it reaches the floor (found by halving: past the top of its flight, it only comes down)
    let lo = Math.log(1 + piece.vy / FALL) / DRAG, hi = 30;
    for (let j = 0; j < 40; j++) {
      const mid = (lo + hi) / 2;
      if (height(piece, mid) > LAND) lo = mid; else hi = mid;
    }
    piece.lands = hi;
    pieces.push(piece);
  }
  return pieces;
}

/**
 * Where a piece of confetti is `t` seconds after the burst: thrown out against the air, then
 * fluttering down, and lying where it lands. `shown` is false until it has left the board.
 * @param {Piece} piece
 * @param {number} t
 * @param {Board} board
 */
export function confettiAt(piece, t, board) {
  const age = t - piece.late;
  if (age <= 0) return { x: piece.x, y: piece.y, z: piece.z, turn: piece.turn, tip: 0, shown: false, landed: false };
  const landed = age >= piece.lands;
  const flown = Math.min(age, piece.lands), k = carried(flown);
  const flutter = landed ? 0 : Math.sin(age * piece.spin * 0.45 + piece.turn);
  // (what would go through the ceiling comes back off it)
  const top = board.ceiling - 0.05, y = height(piece, flown);
  return {
    x: piece.x + piece.vx * k + flutter * 0.05,
    y: landed ? LAND : y > top ? top - (y - top) * 0.25 : y,
    z: piece.z + piece.vz * k,
    turn: piece.turn + flown * piece.spin,
    tip: landed ? Math.PI / 2 : flutter * 1.1,
    shown: true,
    landed,
  };
}

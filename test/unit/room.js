// The classroom's side of a day of the school week, for the simulated player (bot.js): what the
// room itself does to the rules, at about the times it does it in the game, where in the game it
// is the page that does it. Each part is on only when the day has it.
//  - lunch (fiesta.js): the band strikes up, the food is laid out, the class goes up for it and
//    eats; and a teacher who opens a window once the room has started to smell;
//  - the motivational speaker (guru.js): six lines, each of which shames the class;
//  - hangman (hangman.js): once the roll is taken, a guess every few seconds, right or wrong,
//    with a hand or two up between them and the teacher's back to the class as each is chalked;
//  - the protest (crowd.js, gun.js): its noise in the room through shut windows, and a burst of
//    gunfire from the man outside every so often;
//  - Triple T (triplet.js): he is in the room and out of it again between one tick and the next
//    (the game's clock stops for him), leaving two laid out and three of the rest rattled;
//  - and, for a teacher who knows about it, one lifeline: the hypnotist, called when three of
//    them are acting up at once (the first line of that kind the day has).
import {
  cheer, eat, grazing, guessed, has, hypnotise, jolt, noteLaidOut, openBuffet, phoneCall, phoneLine, rattle, setHands, shame, visitOver,
} from '../../src/rules.js';
import { seeded } from './helpers.js';

const BAND = 1.5; // seconds after they arrive that the band strikes up
const SERVED = 14; // ...that the food is out
const LEAVE = 26; // ...that they have gone
const TO_TABLE = 3.5; // seconds from getting up for food to eating it
const NOTICED = 0.3; // how thick the air is when the teacher thinks of the windows
const LECTURE = { first: 8, every: 3.2, lines: 6, gone: 34 }; // the speaker: seconds after he arrives
const HANGMAN = { settles: 8, every: 7, right: 0.55, misses: 6, rights: 8, chalk: 1.5 }; // the game at the board
const VOLLEY = { first: 8, every: 50 }; // the man outside (volley.js)
const DIN_SHUT = 0.4; // how much of the crowd is in the room with the windows shut (crowd.js)

/**
 * @param {{airs?: boolean, reaction?: number, lifeline?: boolean, seed?: number}} [opts] whether this teacher opens a window (and how long after noticing), and whether they know to call the hypnotist
 * @returns {(game: import('../../src/rules.js').Game, dt: number) => {open: number, din: number, facingBoard?: boolean}}
 */
export function dayRoom(opts = {}) {
  const airs = opts.airs !== false, reaction = opts.reaction ?? 4, lifeline = opts.lifeline === true;
  const rnd = seeded(7000 + (opts.seed ?? 1));
  let seen = 0; // how many of the game's events have been looked at
  /** @type {number | null} */
  let lunch = null;
  let band = false, served = false, gone = false;
  /** @type {number | null} */
  let speaker = null;
  let lines = 0, speakerGone = false;
  /** @type {number | null} */
  let noticed = null;
  /** @type {Record<string, number>} */
  const upSince = {};
  /** @type {{next: number, misses: number, rights: number, chalkUntil: number} | null} */
  let board = null;
  let boardDone = false;
  let nextVolley = VOLLEY.first;
  let called = false;

  return (game) => {
    for (const e of game.events.slice(seen)) {
      if (e.type === 'visitArrived' && e.line === 2) lunch = game.elapsed;
      if (e.type === 'visitArrived' && e.line === 1) speaker = game.elapsed;
      if (e.type === 'visitArrived' && e.line === 4) { hypnotise(game); visitOver(game); }
      if (e.type === 'uninvited') {
        // he lays two of them out and frightens three more, and is gone
        const up = game.roster.map((s) => s.id).filter((id) => !game.students[id].removed && !game.students[id].detained);
        for (let i = 0; i < 2; i++) noteLaidOut(game);
        /** @type {Record<string, number>} */
        const near = {};
        for (let i = 0; i < 3 && up.length; i++) near[up.splice(Math.floor(rnd() * up.length), 1)[0]] = 1.5 + rnd() * 4;
        rattle(game, near);
      }
    }
    seen = game.events.length;

    if (lunch !== null) {
      const since = game.elapsed - lunch;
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

    if (speaker !== null) {
      const since = game.elapsed - speaker;
      while (lines < LECTURE.lines && since >= LECTURE.first + lines * LECTURE.every) { lines++; shame(game, game.tuning.lectureShame); }
      if (!speakerGone && since >= LECTURE.gone) { speakerGone = true; visitOver(game); }
    }

    let facingBoard = false;
    if (has(game, 'hangman') && game.day && game.phase === 'lesson' && !boardDone) {
      board ??= { next: game.elapsed + HANGMAN.settles, misses: 0, rights: 0, chalkUntil: -1 };
      const calm = game.roster.map((s) => s.id).filter((id) => !game.students[id].active && !game.students[id].removed && !game.students[id].detained);
      setHands(game, calm.slice(0, 2));
      if (game.elapsed >= board.next) {
        const right = rnd() < HANGMAN.right;
        guessed(game, right);
        if (right) board.rights++;
        else board.misses++;
        board.next = game.elapsed + HANGMAN.every;
        board.chalkUntil = game.elapsed + HANGMAN.chalk;
        if (board.misses >= HANGMAN.misses || board.rights >= HANGMAN.rights) { boardDone = true; setHands(game, []); }
      }
      facingBoard = game.elapsed < board.chalkUntil;
    }

    const protest = !!game.day && has(game, 'protest');
    if (protest && game.elapsed >= nextVolley) {
      nextVolley = game.elapsed + VOLLEY.every;
      jolt(game);
    }

    if (lifeline && !called && phoneLine(game, 4).ok && game.roster.filter((s) => game.students[s.id].active).length >= 3) called = phoneCall(game, 4);

    return { open: airs && noticed !== null && game.elapsed >= noticed + reaction ? 1 : 0, din: protest ? DIN_SHUT : 0, ...(facingBoard ? { facingBoard } : {}) };
  };
}

/** The room on a day when lunch is the only thing that comes (Tuesday). */
export const fiestaRoom = dayRoom;

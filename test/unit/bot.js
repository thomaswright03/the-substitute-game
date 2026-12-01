// A simulated first-time player, used to check that a round can be won by someone who has never
// seen the class before.
//
// It takes attendance the way a person does: it reads the next name off the sheet, out loud,
// from wherever it happens to be standing, looking at nobody in particular. When nobody answers
// (too far away for the noise), it walks toward that desk and tries again; when the student is
// too busy acting up to hear, it goes and settles them first. Saying a name takes a moment, and
// now and then the microphone doesn't catch it. Every trip is timed from the floor plan at the
// teacher's walking speed, plus time to turn and aim. Whoever is behind it as it walks and calls
// is out of its sight (so they may throw); it reacts to misbehaviour after a delay, and only
// disciplines a thrower it has caught.
import {
  argueReady, callName, canCall, discipline, endPeriod, help, nextName, phoneWarned, swapSeats, tick,
} from '../../src/rules.js';
import { ROOM, TEACHER } from '../../src/data.js';
import { seeded } from './helpers.js';

const DT = 0.1;

export const FIRST_TIMER = {
  reaction: 2.5, // seconds before noticing a student acting up
  aim: 0.7, // seconds to turn, find the student and line up the crosshair after a walk
  pathFactor: 1.25, // real paths weave between desks: this much longer than the straight line
  sayName: 2.2, // seconds to find the next name on the sheet, hold the key and say it
  misheard: 0.15, // chance the microphone makes nothing of it, and the name has to be said again
  takeIn: 1.5, // seconds to take in what happened (who answered, or that nobody did)
  splitFriends: false, // a first-timer doesn't know about friends yet
  // (`room`: called before every tick with the game and the seconds about to pass, for whatever
  // the classroom itself does to the rules that period; what it returns is added to the view)
};

export function playWell(game, opts = {}) {
  const o = { ...FIRST_TIMER, ...opts };
  const rng = seeded(opts.botSeed ?? 1);

  let pos = { x: 0, z: TEACHER.startZ };
  let facing = { x: 0, z: -1 }; // toward the board, the whole class in view
  let busyUntil = 0;
  let helping = null; // id of the student being helped once we have arrived
  let nextPress = 0;
  let closer = null; // id of a student who couldn't hear: walk up to them before calling again
  let caught = null;
  let watching = null; // someone winding up in plain sight, and when the bot has got its eyes on them

  // where a student sits
  function deskOf(id) {
    const seat = game.seats[id];
    return { x: ROOM.colsX[seat.col], z: ROOM.rowsZ[seat.row] + 0.5 };
  }

  // everyone behind the way the bot faces
  function unseen() {
    return game.roster.map((s) => s.id).filter((id) => {
      const d = deskOf(id);
      const dx = d.x - pos.x, dz = d.z - pos.z, len = Math.hypot(dx, dz) || 1;
      return (dx * facing.x + dz * facing.z) / len < -0.25;
    });
  }

  function advance(seconds) {
    for (let s = 0; s < seconds - 1e-9 && game.phase !== 'over'; s += DT) {
      const before = game.events.length;
      // (it sees a throw coming from in front, and looks at whoever is winding up: that catches it)
      const watched = watching && game.throw && game.throw.id === watching.id && game.elapsed >= watching.from ? watching.id : null;
      // (whatever else is going on in the room this period, and how open the windows are: `room`)
      const room = o.room ? o.room(game, DT) : null;
      tick(game, DT, { unseen: unseen(), watched, ...(room || {}) });
      // (the bell: this player has had enough, and asks for the summary)
      if (game.bell === 'ringing') endPeriod(game);
      for (const e of game.events.slice(before)) {
        if (e.type === 'caught') caught = e.id;
        if (e.type === 'throwWindup' && e.brazen) watching = { id: e.id, from: game.elapsed + o.aim + o.reaction };
      }
    }
  }

  function spotOf(id) {
    // in front of the student's desk, where the crosshair can reach their face
    const seat = game.seats[id];
    return { x: ROOM.colsX[seat.col], z: ROOM.rowsZ[seat.row] - 0.9 };
  }

  function face(point) {
    const dx = point.x - pos.x, dz = point.z - pos.z, len = Math.hypot(dx, dz);
    if (len > 0.01) facing = { x: dx / len, z: dz / len };
  }

  // Starts a walk; the bot is busy until it has arrived and aimed.
  function walkTo(spot) {
    face(spot);
    const metres = Math.hypot(spot.x - pos.x, spot.z - pos.z) * o.pathFactor;
    busyUntil = game.elapsed + metres / TEACHER.speed + o.aim;
    pos = spot;
  }

  function mostUrgent() {
    let best = null;
    for (const s of game.roster) {
      const st = game.students[s.id];
      if (!st.active || st.detained || st.removed) continue;
      if (game.elapsed - st.activatedAt < o.reaction) continue;
      if (!best || st.escalation > game.students[best].escalation) best = s.id;
    }
    return best;
  }

  if (o.splitFriends) {
    swapSeats(game, 'benDover', 'mikeHunt');
    swapSeats(game, 'steve', 'hughJass');
    swapSeats(game, 'gabeIches', 'moeLester');
    advance(3);
  }

  while (game.phase !== 'over') {
    if (game.elapsed < busyUntil) {
      advance(DT);
      continue;
    }

    if (caught) {
      discipline(game, caught, 'talk');
      caught = null;
      continue;
    }

    if (helping) {
      const st = game.students[helping];
      const cfg = game.roster.find((s) => s.id === helping);
      face(deskOf(helping));
      if (!st.active) {
        helping = null;
        continue;
      }
      if (game.elapsed >= nextPress) {
        const canPress = cfg.type !== 'argue' || argueReady(game, helping);
        if (canPress) {
          help(game, helping);
          nextPress = game.elapsed + (cfg.type === 'phone' && phoneWarned(game, helping) ? 0.4 : 0.5);
        }
      }
      advance(DT);
      continue;
    }

    const urgent = mostUrgent();
    if (urgent) {
      helping = urgent;
      walkTo(spotOf(urgent));
      continue;
    }

    if (game.phase === 'attendance' && game.attendance.remaining.length) {
      // somebody couldn't hear: go and stand by their desk first
      if (closer && game.attendance.remaining.includes(closer)) {
        const spot = spotOf(closer);
        if (pos.x !== spot.x || pos.z !== spot.z) {
          walkTo(spot);
          continue;
        }
      }
      const id = closer && game.attendance.remaining.includes(closer) ? closer : nextName(game);
      closer = null;
      // reading the name out takes a moment, with eyes on the sheet and then on the room
      advance(o.sayName);
      if (game.phase !== 'attendance' || !id || !game.attendance.remaining.includes(id)) continue;
      if (rng() < o.misheard) continue; // nothing was made of it: say it again
      while (!canCall(game) && game.phase === 'attendance') advance(DT);
      face(deskOf(id));
      const d = deskOf(id);
      const result = callName(game, id, Math.hypot(d.x - pos.x, d.z - pos.z));
      advance(o.takeIn);
      if (result === 'unheard') closer = id;
      else if (result === 'busy') {
        helping = id;
        walkTo(spotOf(id));
      }
      continue;
    }

    advance(DT);
  }
  return game.outcome;
}

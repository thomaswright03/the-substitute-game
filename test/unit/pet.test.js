import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../../src/rules.js';
import { TEACHER, biteLoudness, nearestPrey, newChase, petRadius, petReach, petSpeed, rockBack, stepChase } from '../../src/pet.js';
import { isDashing, keepApart, onTheirFeet, resetRoam, stepRoam, takenAway } from '../../src/roam.js';
import { PET_TANK, ROOM, TEACHER as TEACHER_WALKS, TUNING } from '../../src/data.js';
import { newGame, run } from './helpers.js';

const FEEDS = TUNING.petFeeds;

/** A period with the roll taken, and the teacher's hands full of `items`. */
function lesson(items = []) {
  const game = newGame();
  game.phase = 'lesson';
  game.attendance.remaining = [];
  game.stash = [...items];
  game.events.length = 0;
  return game;
}

/** Feeds it `n` times, by throwing things in. */
function feed(game, n) {
  for (let i = 0; i < n; i++) assert.equal(R.petFed(game, 'apple'), true);
}

describe('the class pet: feeding it', () => {
  test('it is fed out of the teacher’s hand: the first thing they are carrying, and that is gone', () => {
    const game = lesson(['apple', 'book']);
    assert.equal(R.petFood(game), 'apple');
    assert.equal(R.feedPet(game), true);
    assert.deepEqual(game.stash, ['book']);
    assert.equal(game.pet.fed, 1);
    assert.deepEqual(game.events, [{ type: 'petFed', item: 'apple', by: 'hand', fed: 1, state: 'tank', t: game.elapsed }]);
    // (it is not on the floor either: it has been eaten)
    assert.deepEqual(game.floor, []);
  });

  test('with nothing in their hands there is nothing to feed it', () => {
    const game = lesson();
    assert.equal(R.petFood(game), null);
    assert.equal(R.feedPet(game), false);
    assert.equal(game.pet.fed, 0);
  });

  test('the pistol is not food: in the hand it is not offered, and thrown in it is not eaten', () => {
    const game = lesson();
    R.takeGun(game);
    assert.equal(R.petFood(game), null);
    assert.equal(R.feedPet(game), false);
    assert.equal(R.petFed(game, 'gun'), false);
    assert.equal(game.pet.fed, 0);
    assert.equal(game.gun.held, true);
  });

  test('something thrown into the tank feeds it too', () => {
    const game = lesson(['mug']);
    assert.equal(R.throwItem(game), 'mug');
    assert.equal(R.petFed(game, 'mug'), true);
    assert.equal(game.pet.fed, 1);
    assert.equal(game.events.at(-1).by, 'throw');
  });

  test('every feed makes it bigger, and it starts small', () => {
    assert.ok(petRadius(0, FEEDS, 0) <= 0.12, 'a baby: it would sit in two hands');
    for (let fed = 1; fed <= FEEDS; fed++) {
      assert.ok(petRadius(fed, FEEDS, 0) > petRadius(fed - 1, FEEDS, 0) + 0.02, `feed ${fed} shows`);
    }
  });

  test('it fits in the tank until the last feed, and not after it', () => {
    const inside = Math.min(PET_TANK.halfWidth, PET_TANK.halfDepth, (PET_TANK.top - PET_TANK.standTop) / 2);
    for (let fed = 0; fed < FEEDS; fed++) assert.ok(petRadius(fed, FEEDS, 0) <= inside + 1e-9, `fed ${fed} times`);
    assert.ok(petRadius(FEEDS - 1, FEEDS, 0) > inside * 0.9, 'at the last it fills the tank');
    assert.ok(petRadius(FEEDS, FEEDS, 0) > inside);
  });
});

describe('the class pet: breaking out', () => {
  test('the glass cracks on the feed before the last, and it is out on the last', () => {
    const game = lesson();
    const states = [];
    for (let i = 0; i < FEEDS; i++) {
      R.petFed(game, 'pencil');
      states.push(game.pet.state);
    }
    assert.deepEqual(states, [...Array(FEEDS - 2).fill('tank'), 'cracked', 'loose']);
    assert.deepEqual(game.events.filter((e) => e.type === 'petFed').map((e) => e.state), states);
  });

  test('once it is out there is no feeding it', () => {
    const game = lesson(['apple']);
    feed(game, FEEDS);
    assert.equal(R.petFood(game), null);
    assert.equal(R.feedPet(game), false);
    assert.equal(R.petFed(game, 'apple'), false);
    assert.equal(game.pet.fed, FEEDS);
    assert.deepEqual(game.stash, ['apple']);
  });

  test('whatever anybody was up to, they stop: nobody acts up with it loose, and the clock still runs to the bell', () => {
    const game = lesson();
    run(game, 40);
    game.students.steve.active = true;
    game.students.steve.escalation = 60;
    game.throw = { id: 'steve', phase: 'windup', t: 0, item: 'eraser', brazen: false };
    feed(game, FEEDS);
    assert.equal(game.students.steve.active, false);
    assert.equal(game.throw, null);
    const at = game.elapsed;
    for (let i = 0; i < 30 * 30; i++) R.tick(game, 1 / 30);
    assert.ok(game.elapsed > at + 29);
    assert.equal(game.roster.some((s) => game.students[s.id].active), false);
    assert.equal(game.phase, 'lesson');
    // and at the end of the period the bell rings as it always does
    for (let i = 0; i < 30 * 400 && !game.bell; i++) R.tick(game, 1 / 30);
    assert.equal(game.bell, 'ringing');
    assert.equal(R.endPeriod(game), true);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
  });

  test('a period it is never fed in is like any other', () => {
    const fedNever = newGame({ seed: 4 }), other = newGame({ seed: 4 });
    run(fedNever, 60);
    run(other, 60);
    assert.deepEqual(fedNever.students, other.students);
    assert.deepEqual(fedNever.pet, { fed: 0, state: 'tank' });
  });
});

describe('the class pet: eating', () => {
  test('it eats nobody from inside its tank', () => {
    const game = lesson();
    feed(game, FEEDS - 1);
    assert.equal(R.eatStudent(game, 'steve'), false);
    assert.equal(game.students.steve.removed, false);
  });

  test('a student it gets to is gone for the period, and counted', () => {
    const game = lesson();
    feed(game, FEEDS);
    game.students.benDover.atDesk = true;
    assert.equal(R.eatStudent(game, 'benDover'), true);
    const st = game.students.benDover;
    assert.deepEqual([st.removed, st.eaten, st.atDesk, st.active], [true, true, false, false]);
    assert.deepEqual(game.events.at(-1), { type: 'eaten', id: 'benDover', count: 1, t: game.elapsed });
    assert.equal(R.eatStudent(game, 'benDover'), false, 'nobody is eaten twice');
    R.eatStudent(game, 'steve');
    assert.deepEqual(R.eatenStudents(game), ['benDover', 'steve']);
    // (they were not sent anywhere, they did not walk out, and they were not shot)
    assert.deepEqual(R.removedStudents(game), []);
    assert.deepEqual(R.escapedStudents(game), []);
    assert.deepEqual(R.shotStudents(game), []);
    assert.equal(R.breakdown(game).counts.find((c) => c.kind === 'eaten').count, 2);
    assert.deepEqual(R.report(game).deductions.find((d) => d.kind === 'eaten'), { kind: 'eaten', count: 2, points: 2 * TUNING.report.eaten });
    assert.equal(R.canSlap(game, 'benDover'), false);
  });

  test('one who had not answered the roll is marked by the office', () => {
    const game = newGame();
    feed(game, FEEDS);
    const left = game.attendance.remaining.length;
    R.eatStudent(game, 'mikeHunt');
    assert.equal(game.attendance.remaining.includes('mikeHunt'), false);
    assert.equal(game.attendance.remaining.length, left - 1);
    assert.ok(game.events.some((e) => e.type === 'markedByOffice' && e.id === 'mikeHunt'));
  });

  test('every one it eats makes it bigger, up to a size that still fits the room', () => {
    for (let eaten = 1; eaten <= 8; eaten++) {
      assert.ok(petRadius(FEEDS, FEEDS, eaten) >= petRadius(FEEDS, FEEDS, eaten - 1));
    }
    assert.ok(petRadius(FEEDS, FEEDS, 3) > petRadius(FEEDS, FEEDS, 0) + 0.2);
    assert.ok(petRadius(FEEDS, FEEDS, 8) * 2.4 < ROOM.height, 'it stands under the ceiling');
    assert.equal(petRadius(FEEDS, FEEDS, 80), petRadius(FEEDS, FEEDS, 800));
  });

  test('it starts slower than the teacher can run, gets quicker as it grows, and is never as quick as the teacher', () => {
    assert.ok(petSpeed(0) < TEACHER_WALKS.speed * 0.6);
    for (let eaten = 1; eaten <= 8; eaten++) assert.ok(petSpeed(eaten) >= petSpeed(eaten - 1));
    assert.ok(petSpeed(8) > petSpeed(0) + 1);
    assert.ok(petSpeed(80) < TEACHER_WALKS.speed);
  });

  test('it can eat the teacher too, and that is the period: lost, with an ending of its own', () => {
    const game = lesson();
    feed(game, FEEDS);
    R.eatStudent(game, 'steve');
    R.endSpecial(game, 'eaten');
    assert.equal(game.phase, 'over');
    assert.deepEqual(game.outcome, { won: false, reason: 'eaten' });
    assert.deepEqual(game.events.at(-1), { type: 'over', outcome: { won: false, reason: 'eaten' }, t: game.elapsed });
    assert.equal(R.eatStudent(game, 'benDover'), false);
  });
});

describe('the class pet: how loud its bite is', () => {
  // every bite there can be in a period, in order: each feed (heard at the size it leaves the pet), each student, and the teacher last
  const bites = [
    ...Array.from({ length: FEEDS }, (_, i) => petRadius(i + 1, FEEDS, 0)),
    ...Array.from({ length: 8 }, (_, i) => petRadius(FEEDS, FEEDS, i + 1)),
  ].map(biteLoudness);

  test('it goes by its size: nothing for the baby as it is first seen, everything at its largest, and never outside that', () => {
    assert.equal(biteLoudness(petRadius(0, FEEDS, 0)), 0);
    assert.equal(biteLoudness(petRadius(FEEDS, FEEDS, 8)), 1);
    assert.equal(biteLoudness(petRadius(FEEDS, FEEDS, 80)), 1);
    assert.equal(biteLoudness(0), 0);
    assert.equal(biteLoudness(5), 1);
  });

  test('every feed and every student is a step louder than the one before', () => {
    for (let i = 1; i < bites.length; i++) assert.ok(bites[i] > bites[i - 1] + 0.03, `bite ${i + 1}: ${bites[i].toFixed(3)} after ${bites[i - 1].toFixed(3)}`);
    // (no one step is a jump: the biggest is breaking out of the tank)
    for (let i = 1; i < bites.length; i++) assert.ok(bites[i] - bites[i - 1] < 0.12);
  });

  test('the first feed is quiet and a full-grown bite is not: well over twice as loud as played', () => {
    assert.ok(bites[0] < 0.1);
    assert.equal(bites.at(-1), 1);
    // (a recording is played at a quarter of its volume for 0, and all of it for 1: audio.js)
    const played = (loud) => 0.25 + 0.75 * loud;
    assert.ok(played(bites.at(-1)) / played(bites[0]) > 3);
    assert.ok(played(bites.at(-1)) <= 1, 'and never louder than it was recorded');
    // out of the tank it is already plainly louder than it ever was in it
    assert.ok(played(bites[FEEDS]) / played(bites[0]) > 1.6);
  });
});

describe('the class pet, loose: who it goes for', () => {
  const still = (c) => { c.rest = 0; return c; };

  test('whoever is nearest: a student, or the teacher', () => {
    const c = still(newChase(0, 0));
    const people = [{ id: 'a', x: 3, z: 0 }, { id: 'b', x: 0, z: -2 }, { id: TEACHER, x: 2.5, z: 0 }];
    assert.equal(nearestPrey(c, people).id, 'b');
    assert.equal(nearestPrey(c, [people[0], people[2]]).id, TEACHER);
    assert.equal(nearestPrey(c, [people[0]]).id, 'a');
    assert.equal(nearestPrey(c, []), null);
  });

  test('it looks again as people move: somebody who comes nearer is the one it is after now', () => {
    const c = still(newChase(0, 0));
    const a = { id: 'a', x: 4, z: 0 }, teacher = { id: TEACHER, x: -6, z: 0 };
    stepChase(c, [a, teacher], 0, 0.1);
    assert.equal(c.target, 'a');
    assert.ok(c.x > 0, 'and it has set off after them');
    // the teacher walks up to it
    teacher.x = c.x - 1.5;
    stepChase(c, [a, teacher], 0, 0.1);
    assert.equal(c.target, TEACHER);
    // ...and off again, a long way
    teacher.x = -6;
    stepChase(c, [a, teacher], 0, 0.1);
    assert.equal(c.target, 'a');
  });

  test('it does not dither between two who are about as near as each other', () => {
    const c = still(newChase(0, 0));
    const a = { id: 'a', x: 3, z: 0 }, b = { id: 'b', x: -3.2, z: 0 };
    stepChase(c, [a, b], 0, 0.05);
    assert.equal(c.target, 'a');
    b.x = -2.8; // (a little nearer than the one it is after, and not by enough)
    stepChase(c, [a, b], 0, 0.05);
    assert.equal(c.target, 'a');
    b.x = -1;
    stepChase(c, [a, b], 0, 0.05);
    assert.equal(c.target, 'b');
  });

  test('it has a moment in front of its tank before it starts', () => {
    const c = newChase();
    assert.ok(c.rest > 1.5);
    assert.ok(Math.abs(c.x - PET_TANK.x) < 0.01 && c.z > PET_TANK.z + PET_TANK.halfDepth, 'on the floor in front of it');
    const at = { x: c.x, z: c.z };
    assert.equal(stepChase(c, [{ id: TEACHER, x: c.x, z: c.z + 0.3 }], 0, 1), null, 'even with the teacher right there');
    assert.deepEqual({ x: c.x, z: c.z }, at);
  });

  test('it gets to somebody who stands still, at its own speed, and eats them; then it takes a moment over it', () => {
    const c = still(newChase(0, 0));
    const people = [{ id: 'a', x: 4, z: 3 }];
    let got = null, t = 0;
    while (!got && t < 20) {
      got = stepChase(c, people, 0, 1 / 30);
      t += 1 / 30;
    }
    assert.equal(got, 'a');
    const far = 5 - petReach(0);
    assert.ok(Math.abs(t - far / petSpeed(0)) < 0.1, `${t.toFixed(2)} s to cover ${far.toFixed(2)} m`);
    assert.ok(c.rest > 0.5);
    const at = { x: c.x, z: c.z };
    assert.equal(stepChase(c, [{ id: 'b', x: c.x + 0.2, z: c.z }], 1, 0.3), null, 'its mouth is full');
    assert.deepEqual({ x: c.x, z: c.z }, at);
  });

  test('it eats whoever it gets to, whoever it was after', () => {
    const c = still(newChase(0, 0));
    // after one of them, with another stood right beside it
    c.target = 'far';
    const got = stepChase(c, [{ id: 'far', x: 1.2, z: 0 }, { id: 'near', x: 0.4, z: 0.3 }], 0, 0.01);
    assert.equal(got, 'near');
  });

  test('the bigger it is, the further off it gets hold of somebody', () => {
    assert.ok(petReach(0) < 0.75);
    assert.ok(petReach(8) > petReach(0) + 0.5);
  });

  test('it stays in the room', () => {
    const c = still(newChase(4, 5.5));
    for (let i = 0; i < 300; i++) stepChase(c, [{ id: TEACHER, x: 9, z: 12 }], 8, 1 / 30);
    assert.ok(c.x < ROOM.halfWidth && c.z < ROOM.backZ);
  });

  test('something that hits it holds it up for a moment, and no more', () => {
    const c = still(newChase(0, 0));
    const people = [{ id: 'a', x: 5, z: 0 }];
    rockBack(c);
    assert.ok(c.rest > 0.2 && c.rest < 0.8);
    stepChase(c, people, 0, 0.1);
    assert.equal(c.x, 0);
    for (let i = 0; i < 10; i++) stepChase(c, people, 0, 0.1);
    assert.ok(c.x > 0.5, 'and then it is coming again');
  });

  test('the class is told where it is, where it is going, who it is after and how big it has got', () => {
    const c = still(newChase(0, 0));
    stepChase(c, [{ id: 'a', x: 5, z: 0 }], 0, 0.1);
    assert.equal(c.threat.after, 'a');
    assert.ok(c.threat.next.x > c.threat.x + 0.5);
    assert.ok(c.threat.chased > 0);
    const small = c.threat.size;
    stepChase(c, [{ id: TEACHER, x: 2, z: 0 }], 8, 0.1);
    assert.equal(c.threat.after, null, 'the teacher is nobody the class has to worry for');
    assert.ok(c.threat.size > small + 0.4);
  });
});

describe('the class pet, loose, and the class', () => {
  const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const chairs = Object.fromEntries(ids.map((id, i) => [id, { x: ROOM.colsX[i % 4], z: ROOM.rowsZ[Math.floor(i / 4)] + 0.5 }]));

  // The whole of it, as world.js and monster.js play it: the class runs, it goes for whoever is
  // nearest, and whoever it gets to is gone. `teacher` says where the teacher is, if they are
  // anywhere it can get at them.
  const loose = (seed, teacher = null, dt = 1 / 30, limit = 300) => {
    resetRoam();
    const roll = dice(seed);
    const c = newChase();
    const gone = new Set(), dashing = new Set();
    let t = 0, ateTeacher = false, biggest = 0;
    const meals = [];
    ids.forEach((id) => stepRoam(id, 'wander', chairs[id], 0, 0, roll, true, c.threat));
    while (gone.size < ids.length && !ateTeacher && t < limit) {
      t += dt;
      const before = Object.fromEntries(onTheirFeet().map((o) => [o.id, o]));
      for (const id of ids) {
        if (gone.has(id)) continue;
        const to = stepRoam(id, 'wander', chairs[id], dt, 0, roll, true, c.threat);
        if (isDashing(id)) {
          dashing.add(id);
          continue; // (the one time anybody may move toward it)
        }
        dashing.delete(id);
        const was = Math.hypot(before[id].x - c.x, before[id].z - c.z), is = Math.hypot(to.x - c.x, to.z - c.z);
        assert.ok(is >= was - 1e-6, `${id} stepped toward it at ${t.toFixed(2)} s (seed ${seed})`);
      }
      keepApart();
      const people = onTheirFeet().filter((o) => !gone.has(o.id));
      const at = teacher ? teacher(t, c) : null;
      if (at) people.push({ id: TEACHER, ...at });
      const got = stepChase(c, people, gone.size, dt);
      if (got === TEACHER) ateTeacher = true;
      else if (got) {
        gone.add(got);
        takenAway(got);
        meals.push(t);
      }
      biggest = Math.max(biggest, petRadius(FEEDS, FEEDS, gone.size));
    }
    return { t, gone, ateTeacher, meals, biggest };
  };

  test('with the teacher out of its way it eats the whole class, every time; and nobody steps toward it but to dash past', () => {
    let longest = 0, soonest = Infinity;
    for (let seed = 1; seed <= 40; seed++) {
      const run = loose(seed * 7919);
      assert.equal(run.gone.size, ids.length, `all of them, in ${run.t.toFixed(0)} s (seed ${seed})`);
      assert.ok(run.t < 120, `it took ${run.t.toFixed(0)} s (seed ${seed})`);
      // no meal is long in coming: every chase ends
      const gaps = run.meals.map((at, i) => at - (run.meals[i - 1] || 0));
      assert.ok(Math.max(...gaps) < 40, `${Math.max(...gaps).toFixed(0)} s between two of them (seed ${seed})`);
      longest = Math.max(longest, run.t);
      soonest = Math.min(soonest, run.meals[0]);
      assert.equal(run.biggest, petRadius(FEEDS, FEEDS, 8));
    }
    // early on it can be got away from: nobody is eaten in the first few seconds
    assert.ok(soonest > 4, `the first of them went after ${soonest.toFixed(1)} s`);
    assert.ok(longest > 30, 'and the class gives it a run');
  });

  test('when the glass goes, every one of them is out of their seat and away: nobody sits and watches', () => {
    for (let seed = 1; seed <= 150; seed++) {
      resetRoam();
      const roll = dice(seed * 7919);
      const c = newChase();
      for (let t = 0; t < 4; t += 0.25) {
        for (const id of ids) stepRoam(id, 'wander', chairs[id], 0.25, 0, roll, true, c.threat);
        keepApart();
        stepChase(c, onTheirFeet(), 0, 0.25);
      }
      for (const o of onTheirFeet()) {
        assert.ok(Math.hypot(o.x - chairs[o.id].x, o.z - chairs[o.id].z) > 0.5, `${o.id} is still at their desk after four seconds (seed ${seed})`);
      }
    }
  });

  test('it comes out the same on a slow machine and a fast one', () => {
    for (const dt of [1 / 144, 1 / 12, 0.25]) {
      for (const seed of [5, 6, 7]) {
        const run = loose(seed * 104729, null, dt);
        assert.equal(run.gone.size, ids.length, `dt ${dt.toFixed(3)}, seed ${seed}`);
        assert.ok(run.t < 150, `${run.t.toFixed(0)} s at dt ${dt.toFixed(3)}`);
      }
    }
  });

  test('a teacher who stands and watches is eaten, as soon as they are the nearest', () => {
    let eaten = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = loose(seed * 31, () => ({ x: -4, z: 5.5 }));
      if (run.ateTeacher) eaten++;
      else assert.equal(run.gone.size, ids.length);
      assert.ok(run.t < 120);
    }
    assert.ok(eaten > 10, `${eaten} of 20 teachers who stood in the corner`);
  });

  test('a teacher who stands right in front of the tank is the first thing it eats', () => {
    const c = newChase();
    const run = loose(11, () => ({ x: c.x + 0.4, z: c.z + 1.2 }));
    assert.equal(run.ateTeacher, true);
    assert.equal(run.gone.size, 0);
    assert.ok(run.t < 4);
  });

  test('a teacher who runs from it gets away: easily while it is small, and only just once it has eaten the class', () => {
    for (const [eaten, gains] of [[0, 2], [8, 0.1]]) {
      const c = newChase(-4, 0);
      c.rest = 0;
      const me = { id: TEACHER, x: -2, z: 0 };
      for (let i = 0; i < 45; i++) {
        me.x += TEACHER_WALKS.speed / 30;
        assert.equal(stepChase(c, [me], eaten, 1 / 30), null);
      }
      assert.ok(me.x - c.x > 2 + gains, `${(me.x - c.x).toFixed(2)} m ahead of it after a second and a half, with ${eaten} eaten`);
    }
  });
});

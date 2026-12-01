// The pistol (rules.js): taking it, firing it, and what a student who is hit is to the class
// afterwards (nothing: they are out for the period).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  atTheDesk, breakdown, callName, canMisbehave, collectItem, discipline, disciplineEligibility, fire, freeHands, handOutGun, hands, interventions, landItem, nextThrown, pelt, reloadGun, removedStudents, report, shotStudents, slap, summon, takeGun, throwItem,
} from '../../src/rules.js';
import { TUNING } from '../../src/data.js';
import { eventsOf, finishAttendance, newGame, run } from './helpers.js';

function quietGame() {
  const game = newGame();
  finishAttendance(game);
  game.spawnTimer = Infinity;
  game.tuning.throwChanceLesson = 0;
  return game;
}

function actUp(game, id, escalation = 40) {
  const st = game.students[id];
  st.active = true;
  st.escalation = escalation;
  st.activatedAt = game.elapsed;
}

describe('the pistol', () => {
  test('there is none until it is taken, and then it has six rounds', () => {
    const game = quietGame();
    assert.deepEqual(game.gun, { held: false, rounds: 0 });
    assert.equal(fire(game, 'steve'), null, 'nothing to fire');
    assert.equal(game.students.steve.removed, false);
    assert.equal(takeGun(game), true);
    assert.deepEqual(game.gun, { held: true, rounds: 6 });
    assert.equal(TUNING.gunRounds, 6);
    assert.deepEqual(eventsOf(game, 'gunTaken').map((e) => e.rounds), [6]);
    assert.equal(takeGun(game), false, 'there is only the one');
    assert.equal(game.gun.rounds, 6);
  });

  test('a student in the crosshairs is hit: out for the period, and gone from the class as far as the rules go', () => {
    const game = quietGame();
    takeGun(game);
    actUp(game, 'steve');
    assert.equal(fire(game, 'steve'), 'hit');
    const st = game.students.steve;
    assert.deepEqual({ removed: st.removed, shot: st.shot, active: st.active, escalation: st.escalation, escaped: st.escaped }, { removed: true, shot: true, active: false, escalation: 0, escaped: false });
    assert.equal(game.gun.rounds, 5);
    assert.deepEqual(eventsOf(game, 'shot').map((e) => [e.id, e.left]), [['steve', 5]]);
    // no trouble from them, and nothing to be done to them
    assert.equal(canMisbehave(game, 'steve'), false);
    assert.equal(disciplineEligibility(game, 'steve').ok, false);
    assert.equal(summon(game, 'steve'), false);
    assert.equal(slap(game, 'steve'), false);
    run(game, 30);
    assert.equal(st.active, false);
    // they are not in the principal's office, and did not walk out: they were shot
    assert.deepEqual(shotStudents(game), ['steve']);
    assert.deepEqual(removedStudents(game), []);
    assert.equal(game.counters.escapes, 0);
    assert.equal(game.phase, 'lesson', 'the period goes on');
  });

  test('it takes a student out of whatever they were in the middle of', () => {
    const game = quietGame();
    takeGun(game);
    assert.equal(summon(game, 'benDover'), true);
    assert.equal(fire(game, 'benDover'), 'hit');
    assert.equal(atTheDesk(game), null, 'the desk is free again');
    game.throw = { id: 'hughJass', phase: 'windup', t: 0, item: game.kit[0], brazen: false };
    assert.equal(fire(game, 'hughJass'), 'hit');
    assert.equal(game.throw, null, 'what they were about to throw is not thrown');
  });

  test('with nobody in the crosshairs it still goes off, and a round is gone', () => {
    const game = quietGame();
    takeGun(game);
    assert.equal(fire(game, null), 'missed');
    assert.equal(fire(game, 'nobody'), 'missed');
    assert.equal(game.gun.rounds, 4);
    assert.deepEqual(eventsOf(game, 'gunFired').map((e) => e.left), [5, 4]);
    assert.equal(game.tally.gunshots, 2);
    assert.equal(game.tally.shot, 0);
    // somebody already on the floor is not hit twice
    fire(game, 'steve');
    assert.equal(fire(game, 'steve'), 'missed');
    assert.equal(game.tally.shot, 1);
    assert.equal(game.gun.rounds, 2);
  });

  test('six rounds, and then it clicks', () => {
    const game = quietGame();
    takeGun(game);
    for (let i = 0; i < 6; i++) assert.equal(fire(game, null), 'missed');
    assert.equal(game.gun.rounds, 0);
    assert.equal(fire(game, 'steve'), 'empty');
    assert.equal(fire(game, null), 'empty');
    assert.equal(game.students.steve.removed, false);
    assert.equal(game.tally.gunshots, 6, 'a click is not a shot');
    assert.equal(eventsOf(game, 'gunEmpty').length, 2);
    assert.equal(game.gun.held, true, 'it is still in the teacher’s hand');
  });

  test('the bang shuts the rest of the class up, a hit more than a miss', () => {
    const game = quietGame();
    game.tuning.failAt = Infinity;
    takeGun(game);
    actUp(game, 'benDover', 80);
    actUp(game, 'hughJass', 80);
    fire(game, null);
    assert.equal(game.students.benDover.escalation, 80 - TUNING.gunClassCalm / 2);
    fire(game, 'steve');
    assert.equal(game.students.benDover.escalation, 80 - TUNING.gunClassCalm / 2 - TUNING.gunClassCalm);
    assert.equal(game.students.hughJass.escalation, game.students.benDover.escalation);
    assert.ok(TUNING.gunClassCalm >= 20);
  });

  test('a student shot before they were marked present is marked by the office, like one who was removed', () => {
    const game = newGame();
    game.spawnTimer = Infinity;
    takeGun(game);
    assert.ok(game.attendance.remaining.includes('steve'));
    fire(game, 'steve');
    assert.ok(!game.attendance.remaining.includes('steve'));
    assert.deepEqual(eventsOf(game, 'markedByOffice').map((e) => e.id), ['steve']);
    game.attendance.callReadyAt = 0;
    assert.notEqual(callName(game, 'steve', 1), 'present');
  });

  test('when the last student in the room goes down the period still runs to the bell', () => {
    const game = quietGame();
    game.tuning.gunRounds = 8;
    takeGun(game);
    const ids = game.roster.map((s) => s.id);
    for (const id of ids) assert.equal(fire(game, id), 'hit');
    run(game, 30);
    assert.equal(game.phase, 'lesson', 'nobody left to teach, and the clock runs on');
    run(game, TUNING.period);
    assert.equal(game.phase, 'over');
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
    assert.equal(fire(game, null), null, 'and nothing fires once the period is over');
  });

  test('the report takes it seriously, and the breakdown counts it', () => {
    const game = quietGame();
    takeGun(game);
    actUp(game, 'moeLester');
    discipline(game, 'moeLester', 'principal');
    const before = interventions(game);
    fire(game, 'steve');
    fire(game, 'benDover');
    fire(game, null);
    assert.equal(interventions(game), before + 2);
    const r = report(game);
    assert.deepEqual(r.deductions.find((d) => d.kind === 'shot'), { kind: 'shot', count: 2, points: 2 * TUNING.report.shot });
    assert.ok(TUNING.report.shot >= TUNING.report.principal, 'dearer than a call to the principal');
    const b = breakdown(game).counts;
    assert.deepEqual(b.map((c) => c.kind).slice(0, 4), ['slaps', 'sacrificed', 'shot', 'aliens']);
    assert.equal(b.find((c) => c.kind === 'shot').count, 2);
    assert.equal(b.find((c) => c.kind === 'sacrificed').count, 1, 'the principal’s are still the principal’s');
    // a period with no pistol in it has nothing to say about one
    assert.equal(report(quietGame()).deductions.some((d) => d.kind === 'shot'), false);
    assert.equal(breakdown(quietGame()).counts.find((c) => c.kind === 'shot').count, 0);
  });
});

describe('throwing the pistol', () => {
  test('with nothing else in hand the throw key throws it, loaded or not, and it keeps its rounds', () => {
    const game = quietGame();
    assert.equal(nextThrown(game), null);
    takeGun(game);
    fire(game, null);
    fire(game, null);
    assert.equal(game.gun.rounds, 4);
    assert.equal(nextThrown(game), 'gun');
    assert.equal(throwItem(game), 'gun');
    assert.deepEqual(game.gun, { held: false, rounds: 4 });
    assert.equal(game.gunLoose, true);
    assert.deepEqual(eventsOf(game, 'thrown').map((e) => [e.item, e.hand]), [['gun', 'right']]);
    assert.deepEqual(hands(game), { left: null, right: null });
    // out of the hand it does not fire, and there is nothing more to throw
    assert.equal(fire(game, 'steve'), null);
    assert.equal(game.gun.rounds, 4);
    assert.equal(throwItem(game), null);
    // nor is there another to be had from the man at the window
    assert.equal(takeGun(game), false);
    assert.equal(game.gun.rounds, 4);
  });

  test('an empty pistol is thrown just the same', () => {
    const game = quietGame();
    takeGun(game);
    for (let i = 0; i < TUNING.gunRounds; i++) fire(game, null);
    assert.equal(game.gun.rounds, 0);
    assert.equal(throwItem(game), 'gun');
    landItem(game, 'gun');
    assert.equal(collectItem(game, 'gun'), true);
    assert.deepEqual(game.gun, { held: true, rounds: 0 });
    assert.equal(fire(game, 'steve'), 'empty');
  });

  test('what else is carried is thrown first: the pistol is the last thing to go', () => {
    const game = quietGame();
    takeGun(game);
    game.stash.push('apple');
    assert.equal(nextThrown(game), 'apple');
    assert.equal(throwItem(game), 'apple');
    assert.equal(eventsOf(game, 'thrown')[0].hand, 'left', 'the left hand throws it: the right has the pistol');
    assert.equal(game.gun.held, true);
    assert.equal(throwItem(game), 'gun');
    assert.equal(game.gun.held, false);
  });

  test('a student it hits takes it as they take anything thrown at them', () => {
    const game = quietGame();
    takeGun(game);
    actUp(game, 'steve', 80);
    throwItem(game);
    assert.equal(pelt(game, 'steve', 'gun'), true);
    assert.equal(game.students.steve.escalation, 80 - TUNING.peltCalm);
    assert.equal(game.students.steve.shot, false, 'hit with it, not shot with it');
    assert.equal(game.students.steve.removed, false);
    const hit = eventsOf(game, 'teacherHit');
    assert.deepEqual(hit.map((e) => [e.id, e.how, e.item]), [['steve', 'throw', 'gun']]);
    assert.equal(game.counters.pelts, 1);
    assert.equal(game.tally.gunshots, 0);
    assert.ok(report(game).deductions.some((d) => d.kind === 'pelts'));
    assert.equal(report(game).deductions.some((d) => d.kind === 'shot'), false);
  });

  test('it lies where it lands, and picked up again it has the rounds it had and is back in the right hand', () => {
    const game = quietGame();
    takeGun(game);
    fire(game, null);
    throwItem(game);
    assert.equal(collectItem(game, 'gun'), false, 'still in the air: there is nothing on the floor to pick up');
    landItem(game, 'gun');
    assert.deepEqual(game.floor, [{ id: null, item: 'gun' }]);
    // something else picked up in the meantime: it is in the right hand for now
    game.stash.push('mug');
    assert.deepEqual(hands(game), { left: null, right: 'mug' });
    assert.equal(collectItem(game, 'gun'), true);
    assert.deepEqual(game.gun, { held: true, rounds: 5 });
    assert.equal(game.gunLoose, false);
    assert.deepEqual(game.floor, []);
    assert.deepEqual(eventsOf(game, 'gunBack').map((e) => e.rounds), [5]);
    assert.deepEqual(hands(game), { left: 'mug', right: 'gun' }, 'the pistol has the right hand again');
    // and it fires
    actUp(game, 'steve');
    assert.equal(fire(game, 'steve'), 'hit');
    assert.equal(game.gun.rounds, 4);
  });

  test('with both hands full it stays on the floor, and nothing is thrown or picked up once the period is over', () => {
    const game = quietGame();
    takeGun(game);
    throwItem(game);
    landItem(game, 'gun');
    game.stash.push('mug', 'apple');
    assert.equal(freeHands(game), 0);
    assert.equal(collectItem(game, 'gun'), false);
    assert.deepEqual(game.floor, [{ id: null, item: 'gun' }]);
    assert.equal(game.gun.held, false);
    throwItem(game);
    game.phase = 'over';
    assert.equal(collectItem(game, 'gun'), false);
    const over = quietGame();
    takeGun(over);
    over.phase = 'over';
    assert.equal(nextThrown(over), null);
    assert.equal(throwItem(over), null);
    assert.equal(over.gun.held, true);
  });
});

describe('reloading the pistol', () => {
  test('handed out of the window with rounds missing, it comes back full', () => {
    const game = quietGame();
    takeGun(game);
    for (let i = 0; i < 4; i++) fire(game, null);
    assert.equal(game.gun.rounds, 2);
    assert.equal(handOutGun(game), true);
    assert.equal(game.gunAway, true);
    // it is out of the hand: not fired, not thrown, and no second one goes out after it
    assert.equal(fire(game, 'steve'), null);
    assert.equal(game.students.steve.removed, false);
    assert.equal(nextThrown(game), null);
    assert.equal(throwItem(game), null);
    assert.equal(handOutGun(game), false);
    assert.equal(game.gun.rounds, 2, 'nothing has gone into it yet');
    // (that hand is kept for it: nothing else is picked up into it)
    assert.equal(freeHands(game), 1);
    assert.equal(reloadGun(game), true);
    assert.equal(game.gunAway, false);
    assert.deepEqual(game.gun, { held: true, rounds: 6 });
    assert.deepEqual(eventsOf(game, 'gunReloaded').map((e) => e.rounds), [6]);
    assert.equal(fire(game, null), 'missed');
    assert.equal(game.gun.rounds, 5);
    assert.equal(game.tally.gunshots, 5, 'the shots fired are still the shots fired');
  });

  test('an empty one is reloaded like any other, and as often as it is asked', () => {
    const game = quietGame();
    game.tuning.gunRounds = 8;
    takeGun(game);
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 8; i++) fire(game, null);
      assert.equal(fire(game, null), 'empty');
      assert.equal(handOutGun(game), true);
      assert.equal(reloadGun(game), true);
      assert.equal(game.gun.rounds, 8);
    }
    assert.equal(eventsOf(game, 'gunReloaded').length, 3);
  });

  test('only a pistol that is in the hand, with room in it', () => {
    const none = quietGame();
    assert.equal(handOutGun(none), false, 'no pistol');
    assert.equal(reloadGun(none), false);
    assert.deepEqual(none.gun, { held: false, rounds: 0 });

    const full = quietGame();
    takeGun(full);
    assert.equal(handOutGun(full), false, 'a full one');
    assert.equal(full.gunAway, false);
    assert.equal(reloadGun(full), false, 'nothing went out, so nothing comes back');
    assert.equal(eventsOf(full, 'gunReloaded').length, 0);

    const thrown = quietGame();
    takeGun(thrown);
    fire(thrown, null);
    throwItem(thrown);
    assert.equal(handOutGun(thrown), false, 'in the air');
    landItem(thrown, 'gun');
    assert.equal(handOutGun(thrown), false, 'lying on the floor');
    assert.equal(thrown.gun.rounds, 5);
    assert.equal(collectItem(thrown, 'gun'), true);
    assert.equal(handOutGun(thrown), true, 'picked up again');

    const over = quietGame();
    takeGun(over);
    fire(over, null);
    over.phase = 'over';
    assert.equal(handOutGun(over), false, 'the period is over');
  });

  test('a new period starts with no pistol out of anybody’s hand', () => {
    assert.equal(quietGame().gunAway, false);
  });
});

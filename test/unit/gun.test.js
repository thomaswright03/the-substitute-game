// The pistol (rules.js): taking it, firing it, and what a student who is hit is to the class
// afterwards (nothing: they are out for the period).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  atTheDesk, breakdown, callName, canMisbehave, discipline, disciplineEligibility, fire, interventions, removedStudents, report, shotStudents,
  slap, summon, takeGun, tick,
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

  test('when the last student in the room goes down there is nobody left to teach', () => {
    const game = quietGame();
    game.tuning.gunRounds = 8;
    takeGun(game);
    const ids = game.roster.map((s) => s.id);
    for (const id of ids.slice(0, -1)) fire(game, id);
    assert.equal(game.emptyAt, null);
    tick(game, 1);
    assert.equal(game.phase, 'lesson');
    const last = ids[ids.length - 1];
    assert.equal(fire(game, last), 'hit');
    assert.notEqual(game.emptyAt, null);
    run(game, TUNING.emptyRoomDelay + 0.5);
    assert.equal(game.phase, 'over');
    assert.deepEqual(game.outcome, { won: false, reason: 'empty', lastId: last });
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

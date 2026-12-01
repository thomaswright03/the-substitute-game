// The phone on the teacher's desk, as far as the rules go (src/rules.js): six lines, each good
// for one call a period, one call at a time, and a few seconds between the call and the visit.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cheer, discipline, eatFromDesk, endPeriod, grazing, hush, hushed, openBuffet, phoneCall, phoneLine, shame, stayOn, summon, tick, visitOver } from '../../src/rules.js';
import { TUNING } from '../../src/data.js';
import { eventsOf, newGame, run } from './helpers.js';

function quietGame() {
  const game = newGame({ seed: 3 });
  game.spawnTimer = Infinity;
  return game;
}

describe('the phone on the teacher’s desk', () => {
  test('has six lines, and nothing answers a number it has not got', () => {
    const game = quietGame();
    assert.equal(TUNING.phoneLines, 6);
    for (let line = 1; line <= 6; line++) assert.deepEqual(phoneLine(game, line), { ok: true }, 'line ' + line);
    for (const line of [0, 7, -1, 1.5, NaN]) {
      assert.deepEqual(phoneLine(game, line), { ok: false, reason: 'noLine' }, String(line));
      assert.equal(phoneCall(game, line), false);
    }
    assert.deepEqual(game.phone, { called: [], ringing: null, visit: null });
  });

  test('a call rings, and whoever was called arrives a few seconds of play later', () => {
    const game = quietGame();
    assert.equal(phoneCall(game, 2), true);
    assert.deepEqual(eventsOf(game, 'phoneCalled').map((e) => e.line), [2]);
    assert.equal(game.phone.visit, null);
    run(game, TUNING.phoneArrives - 0.5);
    assert.equal(game.phone.visit, null, 'still ringing');
    assert.equal(eventsOf(game, 'visitArrived').length, 0);
    run(game, 1);
    assert.equal(game.phone.visit, 2);
    assert.equal(game.phone.ringing, null);
    assert.deepEqual(eventsOf(game, 'visitArrived').map((e) => e.line), [2]);
    // (and they arrive once)
    run(game, 3);
    assert.equal(eventsOf(game, 'visitArrived').length, 1);
  });

  test('one call at a time: nothing else can be called while one rings, or while its visitor is in the room', () => {
    const game = quietGame();
    phoneCall(game, 1);
    assert.deepEqual(phoneLine(game, 3), { ok: false, reason: 'engaged' });
    assert.equal(phoneCall(game, 3), false);
    run(game, TUNING.phoneArrives + 0.5);
    assert.equal(game.phone.visit, 1);
    assert.deepEqual(phoneLine(game, 3), { ok: false, reason: 'engaged' });
    assert.equal(phoneCall(game, 3), false);
    visitOver(game);
    assert.equal(game.phone.visit, null);
    assert.deepEqual(phoneLine(game, 3), { ok: true });
    assert.equal(phoneCall(game, 3), true);
    assert.deepEqual(game.phone.called, [1, 3]);
  });

  test('each line can be called once a period', () => {
    const game = quietGame();
    phoneCall(game, 1);
    run(game, TUNING.phoneArrives + 0.5);
    visitOver(game);
    assert.deepEqual(phoneLine(game, 1), { ok: false, reason: 'used' });
    assert.equal(phoneCall(game, 1), false);
    assert.equal(eventsOf(game, 'phoneCalled').length, 1);
    // (a line that has been used says so even while another call is on)
    phoneCall(game, 2);
    assert.deepEqual(phoneLine(game, 1), { ok: false, reason: 'used' });
    // a new period, a new phone
    assert.deepEqual(phoneLine(quietGame(), 1), { ok: true });
  });

  test('a call that is ringing waits out the bell, and nobody is called once the period is over', () => {
    const game = quietGame();
    while (game.elapsed < TUNING.period - 1) tick(game, 1 / 30);
    assert.equal(phoneCall(game, 1), true);
    while (game.bell !== 'ringing') tick(game, 1 / 30);
    assert.ok(game.phone.ringing, 'still ringing at the bell');
    // (nothing moves while the teacher is being asked whether they are staying)
    tick(game, 10);
    assert.equal(game.phone.visit, null);
    // they stay on: the call is answered
    stayOn(game);
    for (let i = 0; i < 150; i++) tick(game, 1 / 30);
    assert.equal(game.phone.visit, 1);
    visitOver(game);
    endPeriod(game);
    assert.deepEqual(phoneLine(game, 2), { ok: false, reason: 'over' });
    assert.equal(phoneCall(game, 2), false);
  });
});

describe('what a visitor does to the class', () => {
  test('shaming them takes the same off everybody who is acting up, settles the ones with less than that in them, and leaves the rest alone', () => {
    const game = quietGame();
    const set = (id, escalation) => Object.assign(game.students[id], { active: true, escalation, activatedAt: 0 });
    // (one of them is in the corner: nothing reaches him there)
    set('moeLester', 50);
    discipline(game, 'moeLester', 'detention');
    set('steve', 60);
    set('benDover', 10);
    set('hughJass', 80);
    shame(game, TUNING.lectureShame);
    assert.equal(game.students.steve.escalation, 60 - TUNING.lectureShame);
    assert.equal(game.students.hughJass.escalation, 80 - TUNING.lectureShame);
    assert.deepEqual([game.students.benDover.active, game.students.benDover.escalation], [false, 0]);
    assert.equal(game.students.mikeHunt.active, false);
    assert.equal(game.students.mikeHunt.escalation, 0);
    // six lines of it is most of anybody's temper
    assert.ok(TUNING.lectureShame * 6 >= 80);
    for (let i = 0; i < 5; i++) shame(game, TUNING.lectureShame);
    assert.equal(game.roster.filter((s) => game.students[s.id].active).length, 0);
    // (the sign of the amount is not a way to wind them up)
    set('steve', 30);
    shame(game, -10);
    assert.equal(game.students.steve.escalation, 20);
    game.phase = 'over';
    shame(game, 10);
    assert.equal(game.students.steve.escalation, 20);
  });

  test('cheering them up does what shaming them does', () => {
    const game = quietGame();
    Object.assign(game.students.steve, { active: true, escalation: 60, activatedAt: 0 });
    Object.assign(game.students.benDover, { active: true, escalation: 10, activatedAt: 0 });
    cheer(game, TUNING.buffetCheer);
    assert.equal(game.students.steve.escalation, 60 - TUNING.buffetCheer);
    assert.equal(game.students.benDover.active, false);
  });

  test('a buffet: the class goes up to it a few at a time, each for a while, and only those who are behaving', () => {
    const game = quietGame();
    const up = () => game.roster.filter((s) => grazing(game, s.id)).map((s) => s.id);
    // no buffet, nobody up
    run(game, 20);
    assert.deepEqual(up(), []);
    // one who is acting up, one in the corner and one at the teacher's desk are not going anywhere
    Object.assign(game.students.steve, { active: true, escalation: 5, activatedAt: 0, frozenUntil: Infinity });
    Object.assign(game.students.hughJass, { active: true, escalation: 30, activatedAt: 0 });
    discipline(game, 'hughJass', 'detention');
    summon(game, 'dixieNormous');
    openBuffet(game);
    assert.deepEqual(up(), []);
    run(game, 1.2);
    assert.equal(up().length, 1, 'the first is up within a moment or two');
    const seen = new Set(up());
    let most = 1;
    const first = up()[0], wentUp = game.elapsed;
    let firstBack = null;
    for (let i = 0; i < 400; i++) {
      run(game, 0.1);
      for (const id of up()) seen.add(id);
      most = Math.max(most, up().length);
      if (firstBack === null && !up().includes(first)) firstBack = game.elapsed;
    }
    assert.equal(most, TUNING.buffetAtOnce, 'a few at a time');
    assert.ok(Math.abs(firstBack - wentUp - TUNING.buffetStay) < 1.3, 'each stays about ' + TUNING.buffetStay + ' s: ' + (firstBack - wentUp));
    for (const id of ['steve', 'hughJass', 'dixieNormous']) assert.equal(seen.has(id), false, id);
    assert.ok(seen.size >= 4, 'they take turns: ' + [...seen]);
    // one who starts something is no longer at the buffet
    const eater = up()[0];
    Object.assign(game.students[eater], { active: true, escalation: 10, activatedAt: game.elapsed });
    run(game, 0.1);
    assert.equal(grazing(game, eater), false);
    // (opening it twice changes nothing)
    const next = game.buffet.next;
    openBuffet(game);
    assert.equal(game.buffet.next, next);
  });

  test('with food out, whoever is up at it is not the one who starts acting up next', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const game = newGame({ seed });
      game.spawnTimer = Infinity;
      openBuffet(game);
      run(game, 12);
      const eating = game.roster.filter((s) => grazing(game, s.id)).map((s) => s.id);
      assert.ok(eating.length >= 2, 'seed ' + seed);
      game.spawnTimer = 0.01;
      run(game, 0.1);
      const started = eventsOf(game, 'activate').map((e) => e.id);
      assert.equal(started.length, 1);
      assert.equal(eating.includes(started[0]), false, 'seed ' + seed);
    }
  });

  test('hushed, the class is silent and still: nobody starts anything, gets worse, throws or goes up for food, until it wears off', () => {
    const game = newGame({ seed: 5 });
    game.spawnTimer = 1;
    openBuffet(game);
    run(game, 3);
    Object.assign(game.students.steve, { active: true, escalation: 40, activatedAt: game.elapsed });
    const before = { steve: game.students.steve.escalation, active: game.roster.filter((s) => game.students[s.id].active).length, timer: game.spawnTimer, up: game.roster.filter((s) => grazing(game, s.id)).length };
    assert.equal(hushed(game), false);
    hush(game, 10);
    assert.equal(hushed(game), true);
    game.throw = null;
    run(game, 9.5, { unseen: game.roster.map((s) => s.id) });
    assert.equal(hushed(game), true);
    assert.equal(game.students.steve.escalation, before.steve, 'nobody gets worse');
    assert.equal(game.roster.filter((s) => game.students[s.id].active).length, before.active, 'nobody starts');
    assert.equal(game.spawnTimer, before.timer);
    assert.equal(game.throw, null, 'nothing is thrown');
    assert.equal(eventsOf(game, 'throwWindup').filter((e) => e.t > 3).length, 0);
    assert.ok(game.roster.filter((s) => grazing(game, s.id)).length <= before.up, 'nobody new goes up for food');
    // (a shorter hush does not cut a longer one short; a longer one extends it)
    hush(game, 0.1);
    run(game, 0.3);
    assert.equal(hushed(game), true);
    run(game, 0.5);
    assert.equal(hushed(game), false);
    run(game, 2);
    assert.ok(game.students.steve.escalation > before.steve || !game.students.steve.active, 'and then it is a class again');
    // (nothing to hush once the period is over, and no negative hush)
    hush(game, -5);
    assert.equal(hushed(game), false);
    game.phase = 'over';
    hush(game, 10);
    assert.equal(hushed(game), false);
  });

  test('something already thrown when the hush falls still lands', () => {
    const game = quietGame();
    game.throw = { id: 'steve', phase: 'flight', t: 0, item: 'eraser', brazen: false };
    hush(game, 30);
    run(game, TUNING.throwFlight + 0.5, { unseen: ['steve'] });
    assert.equal(game.throw, null);
    assert.equal(eventsOf(game, 'hit').length + eventsOf(game, 'caught').length, 1);
  });

  test('a horse eats the apple off a desk if there is one, or else the first thing on it, and it is gone', () => {
    const game = quietGame();
    game.students.steve.items = ['eraser', 'apple', 'ruler'];
    assert.equal(eatFromDesk(game, 'steve'), 'apple');
    assert.deepEqual(game.students.steve.items, ['eraser', 'ruler']);
    assert.equal(eatFromDesk(game, 'steve'), 'eraser');
    assert.equal(eatFromDesk(game, 'steve'), 'ruler');
    assert.equal(eatFromDesk(game, 'steve'), null);
    assert.equal(eatFromDesk(game, 'nobody'), null);
  });
});

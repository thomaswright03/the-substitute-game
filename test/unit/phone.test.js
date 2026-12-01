// The phone on the teacher's desk, as far as the rules go (src/rules.js): six lines, each good
// for one call a period, one call at a time, and a few seconds between the call and the visit.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { endPeriod, phoneCall, phoneLine, stayOn, tick, visitOver } from '../../src/rules.js';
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

// The end-of-period breakdown (rules.js): what it counts, in what order, and who it names.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { biggestNuisance, breakdown, discipline, noteVisitor, slap, summon, dismiss, tick } from '../../src/rules.js';
import { TUNING } from '../../src/data.js';
import { finishAttendance, newGame, run } from './helpers.js';

function quietGame() {
  const game = newGame();
  finishAttendance(game);
  game.spawnTimer = Infinity;
  game.tuning.throwChanceLesson = 0;
  return game;
}

function actUp(game, id, escalation = 0) {
  const st = game.students[id];
  st.active = true;
  st.escalation = escalation;
  st.activatedAt = game.elapsed;
}

const counts = (game) => Object.fromEntries(breakdown(game).counts.map((c) => [c.kind, c.count]));

describe('the end-of-period breakdown', () => {
  test('reads the counts out in a fixed order, zeroes included', () => {
    const game = quietGame();
    assert.deepEqual(breakdown(game).counts.map((c) => c.kind),
      ['slaps', 'sacrificed', 'shot', 'eaten', 'aliens', 'tripleT', 'hits', 'pelts', 'escapes', 'summons', 'zaps', 'detentions']);
    assert.ok(breakdown(game).counts.every((c) => c.count === 0));
    assert.equal(breakdown(game).nuisance, null, 'nobody was any trouble');
  });

  test('counts what happened this period', () => {
    const game = quietGame();
    slap(game, 'steve');
    game.elapsed += TUNING.slapCooldown;
    slap(game, 'benDover');
    actUp(game, 'moeLester', 30);
    discipline(game, 'moeLester', 'principal');
    actUp(game, 'hughJass', 30);
    discipline(game, 'hughJass', 'detention');
    actUp(game, 'gabeIches', 30);
    discipline(game, 'gabeIches', 'zap');
    game.counters.hits = 3;
    game.counters.pelts = 2;
    assert.deepEqual(counts(game), { slaps: 2, sacrificed: 1, shot: 0, eaten: 0, aliens: 0, tripleT: 0, hits: 3, pelts: 2, escapes: 0, summons: 0, zaps: 1, detentions: 1 });
  });

  test('counts the visitors, and each student called up to the desk', () => {
    const game = quietGame();
    noteVisitor(game, 'tripleT');
    noteVisitor(game, 'aliens');
    noteVisitor(game, 'aliens');
    assert.equal(summon(game, 'steve'), true);
    assert.equal(summon(game, 'benDover'), false, 'the desk is taken: nobody was called up');
    dismiss(game, 'steve');
    assert.equal(summon(game, 'benDover'), true);
    const c = counts(game);
    assert.equal(c.tripleT, 1);
    assert.equal(c.aliens, 2);
    assert.equal(c.summons, 2);
  });

  test('a new period starts the count again', () => {
    const game = quietGame();
    noteVisitor(game, 'tripleT');
    summon(game, 'steve');
    const next = quietGame();
    assert.equal(counts(next).tripleT, 0);
    assert.equal(counts(next).summons, 0);
    assert.deepEqual(next.tally.trouble, {});
  });
});

describe('the biggest nuisance', () => {
  test('is whoever spent longest acting up', () => {
    const game = quietGame();
    game.tuning.failAt = Infinity;
    game.tuning.upAt = Infinity;
    actUp(game, 'benDover');
    run(game, 4);
    actUp(game, 'hughJass');
    run(game, 3);
    assert.ok(Math.abs(game.tally.trouble.benDover - 7) < 0.05);
    assert.ok(Math.abs(game.tally.trouble.hughJass - 3) < 0.05);
    assert.equal(biggestNuisance(game), 'benDover');
    assert.equal(breakdown(game).nuisance, 'benDover');
  });

  test('time spent calm, in detention or out of the room is not trouble', () => {
    const game = quietGame();
    game.tuning.failAt = Infinity;
    actUp(game, 'steve');
    tick(game, 1);
    discipline(game, 'steve', 'detention');
    run(game, 10);
    assert.ok(Math.abs(game.tally.trouble.steve - 1) < 0.05);
    assert.equal(game.tally.trouble.benDover, undefined);
  });

  test('walking out counts for a good deal', () => {
    const game = quietGame();
    game.tuning.upAt = Infinity;
    actUp(game, 'benDover');
    run(game, 10);
    discipline(game, 'benDover', 'talk');
    // Steve acts up for a moment and is gone
    actUp(game, 'steve', game.tuning.failAt - 0.01);
    run(game, 0.5);
    assert.equal(game.students.steve.escaped, true);
    assert.ok(game.tally.trouble.steve < game.tally.trouble.benDover);
    assert.equal(biggestNuisance(game), 'steve');
  });
});

// Balance: can a new player win? These use the simulated first-time player in bot.js, which
// takes attendance the way a person does (reading names out from where it stands, walking up to
// whoever couldn't hear, settling whoever was too busy to) and pays for every walk at the
// teacher's speed.
//
// Win-rate targets:
//  - Standard: the simulated first-timer wins at least 90% of seeds.
//  - Relaxed: a markedly slower player (slower to react, to aim, to say each name and to take in
//    what happened, with a microphone that mishears more) wins at least 80% of seeds, where on
//    Standard the same player almost never gets to the bell with the class still in the room
//    (a student who is left to reach 100% leaves, by a window, the door or the wall).
//  - Relaxed starts gently: a player who spends the whole first minute learning the controls,
//    doing nothing useful, has not lost anybody yet, on every seed, even with their back to the class
//    for most of it (which is when things get thrown).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { adjacentFriend, createGame, report } from '../../src/rules.js';
import { DEFAULT_DIFFICULTY } from '../../src/data.js';
import { run, seeded } from './helpers.js';
import { FIRST_TIMER, playWell } from './bot.js';

const SEEDS = 60;
const SLOW_PLAYER = { reaction: 5, aim: 2, pathFactor: 1.6, sayName: 4, misheard: 0.35, takeIn: 2.5 };

function winRate(difficulty, bot = {}) {
  let wins = 0, kept = 0;
  const losses = {};
  for (let seed = 1; seed <= SEEDS; seed++) {
    const game = createGame({ rng: seeded(seed), difficulty });
    const outcome = playWell(game, { botSeed: seed, ...bot });
    if (outcome.won) {
      wins++;
      if (!game.counters.escapes) kept++; // ...and nobody left by a window on the way
    } else losses[outcome.reason] = (losses[outcome.reason] || 0) + 1;
  }
  return { rate: wins / SEEDS, kept: kept / SEEDS, losses };
}

describe('balance', () => {
  test('the simulated player has to work for some of the names', () => {
    let repeats = 0, walks = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const game = createGame({ rng: seeded(seed), difficulty: 'standard' });
      playWell(game, { botSeed: seed });
      const called = game.events.filter((e) => e.type === 'called');
      // a name that got no answer had to be called again, after a walk or after settling the student
      repeats += called.filter((e) => e.result === 'unheard' || e.result === 'busy').length;
      walks += called.filter((e) => e.result === 'unheard').length;
    }
    assert.ok(repeats >= 10, `only ${repeats} names went unanswered in 10 periods`);
    assert.ok(walks >= 3, `only ${walks} students were out of earshot in 10 periods`);
    assert.equal(FIRST_TIMER.splitFriends, false, 'a first-timer does not know about friends');
  });

  test('a first-time player wins at least 90% of Standard periods', () => {
    const { rate, kept, losses } = winRate('standard');
    assert.ok(rate >= 0.9, `won ${Math.round(rate * 100)}%, lost ${JSON.stringify(losses)}`);
    assert.ok(kept >= 0.85, `kept the whole class in the room in only ${Math.round(kept * 100)}%`);
  });

  test('a much slower player wins at least 80% of Relaxed periods', () => {
    const { rate, kept, losses } = winRate('relaxed', SLOW_PLAYER);
    assert.ok(rate >= 0.8, `won ${Math.round(rate * 100)}%, lost ${JSON.stringify(losses)}`);
    assert.ok(kept >= 0.7, `kept the whole class in the room in only ${Math.round(kept * 100)}%`);
  });

  test('that slower player is why Relaxed exists: Standard, with half the time, is a coin toss for them', () => {
    // (the class mostly behaves now, so what beats a slow player on Standard is the clock: two
    // minutes is not long to get eight names answered)
    const standard = winRate('standard', SLOW_PLAYER), relaxed = winRate('relaxed', SLOW_PLAYER);
    assert.ok(standard.rate <= 0.7, `won ${Math.round(standard.rate * 100)}% of Standard periods`);
    assert.ok(standard.rate <= relaxed.rate - 0.2, `Standard ${Math.round(standard.rate * 100)}%, Relaxed ${Math.round(relaxed.rate * 100)}%`);
    assert.ok(Object.keys(standard.losses).every((reason) => reason === 'attendance'), `lost by ${JSON.stringify(standard.losses)}`);
  });

  test('a first visit starts on Relaxed', () => {
    assert.equal(DEFAULT_DIFFICULTY, 'relaxed');
  });

  test('a player still learning the controls survives the first minute of Relaxed', () => {
    let facing = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const game = createGame({ rng: seeded(seed), difficulty: 'relaxed' });
      const moves = seeded(1000 + seed);
      // a few seconds finding their feet, then spells with their back to the class (reading
      // the board, working out the controls) broken by glances back at it
      let clock = 6 + moves() * 6;
      run(game, clock);
      while (clock < 60 && game.phase !== 'over') {
        const facingBoard = moves() < 0.75;
        const spell = Math.min(2 + moves() * 8, 60 - clock);
        run(game, spell, { facingBoard });
        clock += spell;
        if (facingBoard) facing += spell;
        for (const s of game.roster) {
          const active = game.students[s.id].active;
          assert.ok(!active || !adjacentFriend(game, s.id), `seed ${seed}: ${s.id} acting up beside a friend`);
        }
      }
      assert.notEqual(game.phase, 'over', `seed ${seed}: lost at ${game.elapsed.toFixed(1)} s`);
      assert.equal(game.counters.escapes, 0, `seed ${seed}: a student had left by ${game.elapsed.toFixed(1)} s`);
    }
    assert.ok(facing / SEEDS >= 30, `faced the board only ${(facing / SEEDS).toFixed(0)} s a minute`);
  });

  test('doing nothing is still no way through Relaxed', () => {
    // the bell finds the roll untaken; or, the odd time the whole class has walked out and the
    // office has marked every one of them, an empty room and the worst report card there is
    let untaken = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const game = createGame({ rng: seeded(seed), difficulty: 'relaxed' });
      run(game, game.tuning.period + 5);
      assert.equal(game.phase, 'over', `seed ${seed}`);
      if (game.outcome.reason === 'attendance') untaken++;
      else {
        assert.equal(game.counters.escapes, game.roster.length, `seed ${seed}: won with students in the room`);
        assert.deepEqual([report(game).grade, report(game).score], ['D', 0], `seed ${seed}`);
      }
    }
    assert.ok(untaken >= 16, `the roll went untaken in only ${untaken} of 20`);
  });
});

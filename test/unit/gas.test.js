// What the buffet does to whoever eats from it (src/rules.js: eat, and the bouts that follow),
// and the haze the room fills with (src/haze.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { eat, gassy, hush, hypnotise, tick } from '../../src/rules.js';
import { TUNING } from '../../src/data.js';
import { hazeTarget, stepHaze } from '../../src/haze.js';
import { SITUATIONS, lineCatalogue } from '../../src/clips.js';
import { ENGLISH, LANGUAGES, setLanguage } from '../../src/strings.js';
import { spawnSync } from 'node:child_process';
import { eventsOf, newGame, run } from './helpers.js';

function quietGame(seed = 4) {
  const game = newGame({ seed });
  game.spawnTimer = Infinity;
  return game;
}
const bouts = (game, id) => eventsOf(game, 'gas').filter((e) => e.id === id);

describe('whoever eats from the buffet', () => {
  test('nobody who has not eaten is affected; one who has is, a few seconds later, for the rest of the period', () => {
    const game = quietGame();
    run(game, 30);
    assert.equal(eventsOf(game, 'gas').length, 0);
    assert.equal(gassy(game, 'steve'), false);
    const at = game.elapsed;
    assert.equal(eat(game, 'steve'), true);
    assert.equal(eat(game, 'steve'), false, 'a second helping changes nothing');
    assert.equal(gassy(game, 'steve'), true);
    assert.equal(game.tally.gassed, 1);
    // not at once
    run(game, TUNING.gasDelay * 0.65);
    assert.equal(bouts(game, 'steve').length, 0);
    run(game, TUNING.gasDelay);
    assert.equal(bouts(game, 'steve').length >= 1, true);
    const first = bouts(game, 'steve')[0].t - at;
    assert.ok(first >= TUNING.gasDelay * 0.7 - 0.05 && first <= TUNING.gasDelay * 1.6 + 0.05, 'the first comes ' + first + ' s after eating');
    // again and again, to the bell: and only him
    run(game, 60);
    assert.ok(bouts(game, 'steve').length >= 6, String(bouts(game, 'steve').length));
    assert.equal(eventsOf(game, 'gas').every((e) => e.id === 'steve' && e.quiet === false), true);
    assert.equal(eat(game, 'nobody'), false);
  });

  test('often at first, and less often as it goes on: the gaps grow, and are never the same twice', () => {
    const game = quietGame(11);
    game.tuning = { ...game.tuning, period: 600 };
    eat(game, 'benDover');
    run(game, 240);
    const times = bouts(game, 'benDover').map((e) => e.t);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    assert.ok(gaps.length >= 10, String(gaps.length));
    const early = gaps.slice(0, 4).reduce((a, b) => a + b) / 4, late = gaps.slice(-4).reduce((a, b) => a + b) / 4;
    assert.ok(late > early * 1.6, `early ${early}, late ${late}`);
    for (const gap of gaps) {
      assert.ok(gap >= TUNING.gasEvery * 0.6 - 0.05, String(gap));
      assert.ok(gap <= TUNING.gasEveryMost * 1.4 + 0.05, String(gap));
    }
    assert.ok(new Set(gaps.map((g) => g.toFixed(2))).size > gaps.length * 0.8, 'irregular');
  });

  test('several who eat at the same moment do not start at the same moment', () => {
    const game = quietGame(2);
    for (const id of ['steve', 'benDover', 'moeLester', 'gabeIches']) eat(game, id);
    run(game, 20);
    const firsts = ['steve', 'benDover', 'moeLester', 'gabeIches'].map((id) => bouts(game, id)[0].t);
    assert.equal(new Set(firsts.map((t) => t.toFixed(1))).size, 4, firsts.join(' '));
    assert.equal(game.tally.gassed, 4);
  });

  test('a student in the middle of a bout is not getting any worse; the rest of the class, who are laughing, are', () => {
    const game = quietGame();
    Object.assign(game.students.steve, { active: true, escalation: 30, activatedAt: 0, eggedOnNoted: true });
    Object.assign(game.students.hughJass, { active: true, escalation: 30, activatedAt: 0 });
    eat(game, 'steve');
    while (!bouts(game, 'steve').length) tick(game, 1 / 30);
    const steve = game.students.steve.escalation, hugh = game.students.hughJass.escalation;
    // (the laugh: a little rowdier, at once, for everybody who was acting up but him)
    assert.ok(hugh >= 30 + TUNING.gasClassBump);
    run(game, TUNING.gasBout - 0.2);
    assert.equal(game.students.steve.escalation, steve, 'his stomach has all of his attention');
    assert.ok(game.students.hughJass.escalation > hugh);
    // when it has passed he is himself again
    run(game, 1);
    assert.ok(game.students.steve.escalation > steve);
  });

  test('one who has left the room, or been taken out of it, takes it with them', () => {
    const game = quietGame();
    eat(game, 'steve');
    run(game, 20);
    const before = bouts(game, 'steve').length;
    assert.ok(before >= 1);
    game.students.steve.removed = true;
    assert.equal(gassy(game, 'steve'), false);
    run(game, 40);
    assert.equal(bouts(game, 'steve').length, before);
    assert.equal(eat(game, 'steve'), false);
  });

  test('hypnotised, they still go off, and nobody notices; while the chief speaks, nobody does', () => {
    const game = quietGame();
    Object.assign(game.students.hughJass, { active: true, escalation: 30, activatedAt: 0 });
    {
      eat(game, 'steve');
      run(game, 16);
      const loud = eventsOf(game, 'gas').length;
      assert.ok(loud >= 1);
      // a hush: nothing, for as long as it lasts
      hush(game, 20);
      run(game, 19);
      assert.equal(eventsOf(game, 'gas').length, loud);
      run(game, 12);
      assert.ok(eventsOf(game, 'gas').length > loud);
    }
    // under a hypnotist's spell: it happens, quietly, and the class does not get rowdier for it
    hypnotise(game);
    const from = eventsOf(game, 'gas').length;
    run(game, TUNING.tranceSeconds - 1);
    const under = eventsOf(game, 'gas').slice(from);
    assert.ok(under.length >= 2);
    assert.equal(under.every((e) => e.quiet === true), true);
    assert.equal(game.roster.filter((s) => game.students[s.id].active).length, 0);
  });
});

describe('the haze', () => {
  test('there is none with nobody affected, and it thickens with every student who is', () => {
    assert.equal(hazeTarget(0, 0), 0);
    let last = 0;
    for (let n = 1; n <= 8; n++) {
      const now = hazeTarget(n, 0);
      assert.ok(now > last && now < 1, n + ': ' + now);
      last = now;
    }
    // (faint with one of them, most of the way there with the whole class)
    assert.ok(hazeTarget(1, 0) < 0.3);
    assert.ok(hazeTarget(8, 0) > 0.85);
  });

  test('an open window keeps most of it from gathering, and the wider the less', () => {
    assert.ok(hazeTarget(8, 1) < hazeTarget(8, 0) * 0.15);
    assert.ok(hazeTarget(8, 0.5) < hazeTarget(8, 0) && hazeTarget(8, 0.5) > hazeTarget(8, 1));
    // (out of range is the nearest end of it)
    assert.equal(hazeTarget(8, 5), hazeTarget(8, 1));
    assert.equal(hazeTarget(8, -1), hazeTarget(8, 0));
    assert.equal(hazeTarget(-3, 0), 0);
  });

  test('it gathers over a few seconds; with the windows shut it lingers, and with one open it is gone in a few', () => {
    const after = (level, affected, open, seconds) => {
      let now = level;
      for (let t = 0; t < seconds; t += 0.1) now = stepHaze(now, affected, open, 0.1);
      return now;
    };
    const full = hazeTarget(6, 0);
    assert.ok(after(0, 6, 0, 3) > full * 0.3 && after(0, 6, 0, 3) < full * 0.5);
    assert.ok(after(0, 6, 0, 30) > full * 0.98);
    // everybody who was affected has gone, and the windows are shut: it hangs about
    assert.ok(after(full, 0, 0, 10) > full * 0.6);
    assert.ok(after(full, 0, 0, 60) > 0.05 * full);
    // a window is opened on the same haze, with the class still at it
    assert.ok(after(full, 6, 1, 5) < full * 0.25);
    assert.ok(after(full, 6, 1, 10) < full * 0.15);
    // (it never overshoots, and no time is no change)
    assert.equal(stepHaze(0.4, 6, 0, 0), 0.4);
    assert.ok(after(0, 6, 0, 600) <= full + 1e-9);
    assert.ok(after(1, 0, 1, 600) >= 0);
  });
});

describe('what they say about it', () => {
  test('the owner’s two lines are there word for word, with five more, and three for whoever is beside them: in every language', () => {
    assert.equal(ENGLISH.shout.gas[0], 'I don’t feel so good.');
    assert.equal(ENGLISH.shout.gas[1], 'What was in that food?');
    for (const { table } of Object.values(LANGUAGES)) {
      assert.equal(table.shout.gas.length, 7);
      assert.equal(table.shout.gasNear.length, 3);
      assert.equal(new Set(table.shout.gas).size, 7);
    }
  });

  test('every student has every one of them in the recordings catalogue', () => {
    setLanguage('en');
    assert.ok(SITUATIONS.includes('gas') && SITUATIONS.includes('gasNear'));
    for (const who of ['steve', 'dixieNormous', 'mikeOxlong', 'all']) {
      const groups = lineCatalogue(who);
      assert.deepEqual(groups.find((g) => g.situation === 'gas').lines.map((l) => l.slot), ['gas.0', 'gas.1', 'gas.2', 'gas.3', 'gas.4', 'gas.5', 'gas.6']);
      assert.deepEqual(groups.find((g) => g.situation === 'gasNear').lines.map((l) => l.slot), ['gasNear.0', 'gasNear.1', 'gasNear.2']);
      assert.equal(groups.find((g) => g.situation === 'gas').lines[1].text, 'What was in that food?');
    }
  });

  test('the recording script gives each of them one mood, and nothing is sent', () => {
    const script = new URL('../../scripts/elevenlabs.mjs', import.meta.url).pathname;
    const dry = spawnSync(process.execPath, [script, '--dry-run', '--force', '--directed', '--model', 'eleven_v4', '--who', 'steve'], { encoding: 'utf8', env: { ...process.env, ELEVENLABS_API_KEY: '' } });
    assert.equal(dry.status, 0, dry.stderr);
    for (const line of [
      'en/steve/gas.0: [queasy] I don’t feel so good.', 'en/steve/gas.1: [groaning] What was in that food?', 'en/steve/gas.2: [embarrassed] It wasn’t me.',
      'en/steve/gas.3: [queasy] Can I go to the nurse?', 'en/steve/gas.4: [groaning] Somebody open a window.', 'en/steve/gas.5: [groaning] I regret the beans.',
      'en/steve/gas.6: [embarrassed] Excuse me.', 'en/steve/gasNear.0: [disgusted] Ew!', 'en/steve/gasNear.1: [disgusted] Oh, come on!', 'en/steve/gasNear.2: [disgusted] Who was that?',
    ]) assert.ok(dry.stdout.includes(line), line);
    assert.match(dry.stdout, /Nothing was sent \(dry run\)\./);
  });
});

// The motivational speaker's lecture (src/lecture.js): which lines he says on a visit, how long
// each takes, and where his car's music has to start for the chosen bar to land on the wall.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { lectureScript, lineSeconds, themeStart } from '../../src/lecture.js';
import { LANGUAGES } from '../../src/strings.js';
import { seeded } from './helpers.js';

const EN = LANGUAGES.en.table.guru;

describe('the motivational speaker’s script', () => {
  test('the owner’s lines are all there, word for word where it matters', () => {
    assert.deepEqual(EN.open, ['Listen up. Look around you. Every single one of you is financially pathetic.']);
    assert.deepEqual(EN.fix, ['So fix your lives. Starting now. Delete TikTok. Fire your parents. Buy a Lamborghini.']);
    assert.equal(EN.close.length, 1);
    assert.ok(EN.close[0].startsWith('Because if you don’t, you’ll end up exactly like that man over there. A substitute teacher.'));
    assert.ok(EN.close[0].endsWith('And worst of all... hourly wages.'));
    // twelve in the pool he draws from, of which "So fix your lives" is kept apart as the fourth line
    assert.equal(EN.pool.length, 11);
    assert.equal(new Set(EN.pool).size, 11);
    for (const { table } of Object.values(LANGUAGES)) {
      assert.deepEqual([table.guru.open.length, table.guru.pool.length, table.guru.fix.length, table.guru.close.length], [1, 11, 1, 1]);
    }
  });

  test('a visit: the opener, three from the pool with no line twice, "So fix your lives", and the closer', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 300; seed++) {
      const script = lectureScript(EN.pool.length, seeded(seed));
      assert.equal(script.length, 6);
      assert.deepEqual(script[0], { key: 'guru.open', line: 0 });
      assert.deepEqual(script[4], { key: 'guru.fix', line: 0 });
      assert.deepEqual(script[5], { key: 'guru.close', line: 0 });
      const drawn = script.slice(1, 4);
      for (const line of drawn) {
        assert.equal(line.key, 'guru.pool');
        assert.ok(Number.isInteger(line.line) && line.line >= 0 && line.line < EN.pool.length);
        seen.add(line.line);
      }
      assert.equal(new Set(drawn.map((line) => line.line)).size, 3, 'seed ' + seed + ' repeats a line');
    }
    // every line in the pool comes up sooner or later, and not always the same three
    assert.equal(seen.size, EN.pool.length);
    const first = (seed) => lectureScript(EN.pool.length, seeded(seed)).slice(1, 4).map((l) => l.line).join(',');
    assert.ok(new Set(Array.from({ length: 30 }, (_, i) => first(i + 1))).size > 20);
    // (a draw at the very top of the range is still a line that exists; a short pool gives what it has)
    assert.deepEqual(lectureScript(11, () => 0.999999).slice(1, 4).map((l) => l.line), [10, 9, 8]);
    assert.deepEqual(lectureScript(11, () => 1).slice(1, 4).map((l) => l.line), [10, 9, 8]);
    assert.deepEqual(lectureScript(2, () => 0).map((l) => l.key), ['guru.open', 'guru.pool', 'guru.pool', 'guru.fix', 'guru.close']);
  });

  test('a longer line takes him longer, and no line is rushed', () => {
    assert.equal(lineSeconds('Sleep!'), 3.2);
    assert.equal(lineSeconds(''), 3.2);
    const short = lineSeconds(EN.open[0]), long = lineSeconds(EN.close[0]);
    assert.ok(long > short);
    assert.ok(long > 8 && long < 11, 'the closer: ' + long);
    // (about three words a second, which is what the fallback voice manages)
    for (const line of [...EN.open, ...EN.pool, ...EN.fix, ...EN.close]) {
      const words = line.split(/\s+/).length;
      assert.ok(lineSeconds(line) >= words / 3.3, line);
    }
  });
});

describe('the music in his car', () => {
  test('it starts as far before the chosen bar as the car is from the wall, so the bar lands on the wall', () => {
    assert.equal(themeStart(50, 6), 44);
    for (const lead of [1.5, 4, 6, 12.25]) assert.equal(themeStart(50, lead) + lead, 50);
    // a recording cannot be started before its beginning, and time does not run backwards
    assert.equal(themeStart(50, 80), 0);
    assert.equal(themeStart(50, -3), 50);
    assert.equal(themeStart(0, 6), 0);
  });
});

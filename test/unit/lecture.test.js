// The motivational speaker's lecture (src/lecture.js): which lines he says on a visit, how long
// each takes, and where his car's music has to start for the chosen bar to land on the wall.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { LINE_PATIENCE, lectureScript, lineSeconds, paceLine, themeStart } from '../../src/lecture.js';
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
    // (as the game has it: the downbeat 11.73 s into its recording, and ten seconds of lead-in)
    assert.ok(Math.abs(themeStart(11.73, 10) - 1.73) < 1e-9);
  });

  test('the recording is in the game, listed for the cue, and credited as its licence asks', () => {
    const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
    const manifest = JSON.parse(read('assets/sfx/manifest.json'));
    assert.deepEqual(manifest.sounds.guruTheme, ['guruTheme.mp3']);
    const file = statSync(new URL('../../assets/sfx/guruTheme.mp3', import.meta.url));
    assert.ok(file.size > 500_000 && file.size < 2_500_000, 'cut and re-encoded for the web: ' + file.size);
    const credit = '"Hitman" Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License. http://creativecommons.org/licenses/by/4.0/';
    assert.ok(read('THIRD_PARTY_NOTICES.md').replace(/\s+/g, ' ').includes(credit));
    assert.ok(read('index.html').includes(`<p class="credit" id="themeCredit" lang="en">${credit}</p>`));
    // the second it is cued to is in the source: the lead-in fits before it
    assert.match(read('src/guru.js'), /const BURST_AT = 11\.73;/);
  });
});

describe('a speaker waits for his own voice', () => {
  test('runs on as usual while the line has time left, or nobody is speaking', () => {
    const clock = { t: 1, waited: 0 };
    assert.equal(paceLine(clock, 0.5, 4, true), false);
    assert.equal(clock.t, 1.5);
    const silent = { t: 3.9, waited: 0 };
    assert.equal(paceLine(silent, 0.5, 4, false), false);
    assert.equal(silent.t, 4.4);
  });

  test('stops a hair short of the end of the line for as long as the line is still being said', () => {
    const clock = { t: 3.9, waited: 0 };
    for (let i = 0; i < 20; i++) assert.equal(paceLine(clock, 0.25, 4, true), true);
    assert.ok(clock.t < 4 && clock.t > 3.99);
    // the voice is done: on it goes, and the next line has its own patience
    assert.equal(paceLine(clock, 0.25, 4, false), false);
    assert.ok(clock.t >= 4);
    assert.equal(clock.waited, 0);
  });

  test('does not wait for ever on a voice that never says it has finished', () => {
    const clock = { t: 3.9, waited: 0 };
    let frames = 0;
    while (paceLine(clock, 0.5, 4, true)) frames++;
    assert.ok(frames * 0.5 >= LINE_PATIENCE && frames * 0.5 < LINE_PATIENCE + 1);
    assert.ok(clock.t >= 4);
  });

  test('stands still while everything is held', () => {
    const clock = { t: 3.9, waited: 0 };
    assert.equal(paceLine(clock, 0, 4, true), false);
    assert.equal(clock.t, 3.9);
  });
});

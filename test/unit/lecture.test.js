// The motivational speaker's lecture (src/lecture.js): which lines he says on a visit, how long
// each takes, and where his car's music has to start for the chosen bar to land on the wall.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { LINE_PATIENCE, QUESTIONS, SONS, TAKES, askSeconds, askerOf, lineSeconds, paceLine, sessionScript, sonOf, themeStart } from '../../src/lecture.js';
import { lineCatalogue } from '../../src/clips.js';
import { STUDENTS } from '../../src/data.js';
import { LANGUAGES } from '../../src/strings.js';
import { seeded } from './helpers.js';

const EN = LANGUAGES.en.table.guru;

describe('the motivational speaker’s script', () => {
  test('the owner’s lines are all there, word for word', () => {
    assert.deepEqual(EN.intro, ['I’ll keep this short because I don’t have time for you little shits. I’m rich, I get loads of women, and everyone knows who I am. I’ve forgotten more about being a G than you’ll ever know. Questions?']);
    assert.deepEqual(EN.questions, ['What can I do to become like you some day?', 'I don’t know, you seem like kind of a bad guy.', 'Have you ever been arrested?', 'What’s your best advice?', 'What can I do to become more of a man?']);
    assert.deepEqual(EN.answers, ['You have absolutely no chance. Next question.', 'What color is your Bugatti?', 'Cut off your day ones.', 'Do whatever you’ve been doing, but the opposite.']);
    assert.deepEqual(EN.outro, ['Those were easily the most unintelligent questions I’ve ever been asked, and to be honest you guys sound like children. You’re on a trajectory to end up like your teacher! No women, no Bugatti, and no money. Do better.']);
    // (...and what he says to a room with nobody in it to ask him anything)
    assert.deepEqual(EN.empty, ['Damn, everybody got slimed out. Nice.']);
    // (the old lecture is gone, in every language)
    for (const { table } of Object.values(LANGUAGES)) {
      assert.deepEqual([table.guru.intro.length, table.guru.questions.length, table.guru.answers.length, table.guru.outro.length, table.guru.empty.length], [1, 5, 4, 1, 1]);
      assert.deepEqual(Object.keys(table.guru).sort(), ['answers', 'empty', 'intro', 'outro', 'questions', 'tape']);
    }
  });

  test('each question is one student’s, four of them have an answer, and the one about being arrested has none', () => {
    assert.equal(QUESTIONS.length, EN.questions.length);
    assert.equal(new Set(QUESTIONS.map((q) => q.asker)).size, QUESTIONS.length, 'five different students');
    for (const q of QUESTIONS) assert.ok(STUDENTS.some((s) => s.id === q.asker), q.asker);
    assert.deepEqual(QUESTIONS.map((q) => q.answer), [0, 1, null, 2, 3]);
    assert.equal(EN.questions[QUESTIONS.findIndex((q) => q.answer === null)], 'Have you ever been arrested?');
    assert.deepEqual(QUESTIONS.filter((q) => q.answer !== null).map((q) => q.answer), EN.answers.map((_, i) => i));
  });

  test('a visit: his opening, three of the five questions each with what follows it, and his verdict', () => {
    const seen = new Set(), orders = new Set();
    for (let seed = 1; seed <= 300; seed++) {
      const script = sessionScript(seeded(seed));
      assert.equal(script.length, 2 + 2 * TAKES);
      assert.deepEqual(script[0], { by: 'speaker', key: 'guru.intro', line: 0 });
      assert.deepEqual(script.at(-1), { by: 'speaker', key: 'guru.outro', line: 0 });
      const asked = [];
      for (let i = 1; i < script.length - 1; i += 2) {
        const ask = script[i], then = script[i + 1];
        assert.equal(ask.by, 'student');
        asked.push(ask.question);
        // he answers it with its own answer; or, the one question, with a window
        const answer = QUESTIONS[ask.question].answer;
        assert.deepEqual(then, answer === null ? { by: 'throw', question: ask.question } : { by: 'speaker', key: 'guru.answers', line: answer });
      }
      assert.equal(new Set(asked).size, TAKES, 'seed ' + seed + ' asks one twice');
      for (const q of asked) seen.add(q);
      orders.add(asked.join(','));
    }
    // every question comes up sooner or later, and not always the same three
    assert.equal(seen.size, QUESTIONS.length);
    assert.ok(orders.size > 20);
    // (a draw at the very top of the range is still a question that exists)
    assert.deepEqual(sessionScript(() => 1).filter((b) => b.by === 'student').map((b) => b.question), [4, 3, 2]);
    assert.deepEqual(sessionScript(() => 0).filter((b) => b.by === 'student').map((b) => b.question), [0, 1, 2]);
  });

  test('a question is asked by its own student when they are in the room, and by somebody else when they are not', () => {
    const all = STUDENTS.map((s) => s.id);
    assert.equal(askerOf(2, all, []), 'benDover');
    assert.equal(askerOf(0, all, ['benDover']), 'steve');
    // Ben is not here: somebody with no question of their own asks it
    const without = all.filter((id) => id !== 'benDover');
    const stand = askerOf(2, without, []);
    assert.ok(stand && !QUESTIONS.some((q) => q.asker === stand), String(stand));
    // (nobody asks twice in a visit; and with nobody left, nobody asks)
    assert.notEqual(askerOf(2, without, [stand]), stand);
    assert.equal(askerOf(0, ['steve'], ['steve']), null);
    assert.equal(askerOf(3, [], []), null);
  });

  test('a longer line takes him longer, no line is rushed, and a question is quicker', () => {
    assert.equal(lineSeconds('Sleep!'), 3.2);
    assert.equal(lineSeconds(''), 3.2);
    const short = lineSeconds(EN.answers[1]), long = lineSeconds(EN.intro[0]);
    assert.ok(long > short);
    assert.ok(long > 10 && long < 16, 'the opening: ' + long);
    // (about three words a second, which is what the fallback voice manages)
    for (const line of [...EN.intro, ...EN.answers, ...EN.outro]) assert.ok(lineSeconds(line) >= line.split(/\s+/).length / 3.3, line);
    for (const line of EN.questions) {
      assert.ok(askSeconds(line) >= 1.8 && askSeconds(line) < lineSeconds(EN.intro[0]), line);
      assert.ok(askSeconds(line) >= line.split(/\s+/).length / 3.4, line);
    }
  });
});

describe('the boy with a question for Chief Sunfire', () => {
  const all = STUDENTS.map((s) => s.id);

  test('it is one boy’s scene, and the other boys of the class stand in for him in a fixed order, Steve last of them', () => {
    assert.deepEqual(SONS, ['moeLester', 'hughJass', 'benDover', 'mikeHunt', 'gabeIches', 'steve']);
    // (every one of them is a boy of this class, and every boy of it is one of them)
    assert.deepEqual([...SONS].sort(), STUDENTS.filter((s) => s.pronoun === 'he').map((s) => s.id).sort());
    assert.equal(sonOf(all), 'moeLester');
    assert.equal(sonOf(all.filter((id) => id !== 'moeLester')), 'hughJass');
    assert.equal(sonOf(all.filter((id) => !['moeLester', 'hughJass'].includes(id))), 'benDover');
    assert.equal(sonOf(all.filter((id) => !['moeLester', 'hughJass', 'benDover'].includes(id))), 'mikeHunt');
    assert.equal(sonOf(all.filter((id) => !['moeLester', 'hughJass', 'benDover', 'mikeHunt', 'gabeIches'].includes(id))), 'steve');
    assert.equal(sonOf(['steve', 'benDover']), 'benDover');
  });

  test('with no boy in the room somebody else asks it, and with nobody in the room nobody does', () => {
    const girls = all.filter((id) => !SONS.includes(id));
    assert.equal(sonOf(girls), girls[0]);
    assert.equal(sonOf([]), null);
  });

  test('his three lines are in his own catalogue, to be recorded in his voice, and in nobody else’s', () => {
    for (const s of STUDENTS) {
      const lines = lineCatalogue(s.id).find((g) => g.situation === 'chiefAsk')?.lines || [];
      if (s.id !== SONS[0]) assert.deepEqual(lines, [], s.id);
      else {
        assert.deepEqual(lines.map((l) => l.slot), ['chiefAsk.0', 'chiefAsk.1', 'chiefAsk.2']);
        assert.deepEqual(lines.map((l) => l.text), LANGUAGES.en.table.chief.son);
      }
    }
    // (he gets through two lines of his land acknowledgement, and has three things to say after it; the boy has three)
    for (const code of Object.keys(LANGUAGES)) {
      const chief = LANGUAGES[code].table.chief;
      assert.deepEqual([chief.lines.length, chief.replies.length, chief.son.length], [2, 3, 3], code);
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

// What the recogniser on the player's machine is told to listen for (src/vocabulary.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { vocabulary } from '../../src/vocabulary.js';
import { STUDENTS } from '../../src/data.js';
import { heardAs, saidAnyOf, saidTripleT, whoWasCalled } from '../../src/hearing.js';
import { asksForBullets, asksForIt } from '../../src/asking.js';
import { ENGLISH, LANGUAGES } from '../../src/strings.js';

const english = vocabulary('en');
const words = (text) => text.toLowerCase().replace(/[’]/g, "'").match(/\p{L}+(?:'\p{L}+)*/gu) || [];
/** Whether every word of something said is on the list (as itself, or inside a phrase that is). */
const canBeHeard = (list, text) => words(text).every((word) => list.includes(word) || list.some((entry) => entry.split(' ').includes(word)));

describe('the words the desktop application listens for', () => {
  test('every entry is lower-case words, and is there once', () => {
    for (const entry of english) assert.match(entry, /^\p{Ll}+(?:'\p{Ll}+)*(?: \p{Ll}+(?:'\p{Ll}+)*)*$/u, entry);
    assert.equal(new Set(english).size, english.length);
  });

  test('every student’s name is on it whole, and so is every way the name is misheard', () => {
    for (const student of STUDENTS) {
      const name = student.name.toLowerCase();
      assert.ok(english.includes(name), student.name);
      assert.deepEqual(whoWasCalled(name, STUDENTS).ids, [student.id]);
    }
    for (const heard of heardAs()) {
      if (heard.includes(' ')) assert.ok(english.includes(heard), heard);
    }
  });

  test('“Hugh” is not listened for by itself (it is what “you” sounds like), but his whole name is', () => {
    assert.ok(!english.includes('hugh'));
    assert.ok(english.includes('hugh jass'));
    assert.ok(english.includes('you'));
  });

  test('the lines the teacher reads out are on it a clause at a time, and their words singly', () => {
    assert.ok(english.includes('i put goofies on stretchers'));
    assert.ok(english.includes('do you want to hang out sometime'));
    assert.ok(!english.includes('i suggest jestermaxing tbh'));
    assert.ok(english.includes('go sit down'));
    for (const note of ENGLISH.note.texts) assert.ok(canBeHeard(english, note), note);
  });

  test('the usual ways of asking for something are on it whole', () => {
    for (const line of ['can i have that', 'give me that', 'more bullets', 'triple t', 'steve come on up']) assert.ok(english.includes(line), line);
  });

  test('what the game waits to hear can all be heard', () => {
    // (each of these is something a matcher in the game answers to: said with words that are
    // not on the list, the recogniser could never write it down)
    const said = ['can i have that', 'could i have the gun', 'give me that', 'hand it over', 'more bullets', 'reload', 'i am out of ammo',
      'triple t', 'triple t in the house', 'steve come on up', 'go sit down', 'back to your seat', 'never mind'];
    for (const line of said) assert.ok(canBeHeard(english, line), line);
    assert.ok(asksForIt('can i have that') && asksForBullets('more bullets') && saidTripleT('triple t'));
    assert.ok(saidAnyOf('go sit down', ENGLISH.desk.dismissals));
  });

  test('the words of the game’s own text are on it, in the language being played', () => {
    assert.ok(canBeHeard(english, ENGLISH.log.micUnavailable.replace(/\{\w+\}/g, '')));
    for (const code of ['es', 'fr']) {
      const list = vocabulary(code);
      const dismissal = LANGUAGES[code].table.desk.dismissals[0];
      assert.ok(list.includes(dismissal.toLowerCase()) || canBeHeard(list, dismissal), code + ': ' + dismissal);
      // the names are the same names in every language
      assert.ok(list.includes('mike oxlong'));
    }
  });
});

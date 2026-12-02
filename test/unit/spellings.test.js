// The spellings a player teaches the game for each student's name (spellings.js), and what the
// matcher (hearing.js) makes of them.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { STUDENTS } from '../../src/data.js';
import { whoWasCalled } from '../../src/hearing.js';
import { SPELLINGS_EACH, SPELLING_LETTERS, forgetSpelling, onSpellingsChange, setupSpellings, spellingsFor, teachSpelling, tidySpelling } from '../../src/spellings.js';

const IDS = STUDENTS.map((s) => s.id);
function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
}
const called = (heard, options) => whoWasCalled(heard, STUDENTS, options).ids;

beforeEach(() => setupSpellings(IDS, null));

describe('a taught spelling calls the student', () => {
  test('what the microphone writes for this player’s "Dixie Normous" is nobody, until it is taught', () => {
    assert.deepEqual(called('taxi door mouse'), []);
    assert.deepEqual(teachSpelling('dixieNormous', 'Taxi door mouse'), { ok: true, spelling: 'taxi door mouse' });
    assert.deepEqual(called('taxi door mouse'), ['dixieNormous']);
    // in a sentence, and however the recogniser punctuates and capitals it
    assert.deepEqual(called('Okay. Taxi, door-mouse?'), ['dixieNormous']);
    assert.deepEqual(called('is taxi door mouse here today'), ['dixieNormous']);
    // by sound, as the built-in ones are: a letter out is still her
    assert.deepEqual(called('taxi dor mouse'), ['dixieNormous']);
  });

  test('the built-in spellings and the name itself go on working beside it', () => {
    teachSpelling('benDover', 'pen clover');
    assert.deepEqual(called('pen clover'), ['benDover']);
    assert.deepEqual(called('bend over'), ['benDover']);
    assert.deepEqual(called('Ben Dover'), ['benDover']);
    assert.deepEqual(called('moe lester'), ['moeLester']);
  });

  test('it is that student’s alone, and one taught to somebody else does not move', () => {
    teachSpelling('hughJass', 'few chess');
    teachSpelling('gabeIches', 'cape witches');
    assert.deepEqual(called('few chess'), ['hughJass']);
    assert.deepEqual(called('cape witches'), ['gabeIches']);
    assert.deepEqual(called('few chess and cape witches'), ['hughJass', 'gabeIches']);
  });

  test('forgotten, it calls nobody again', () => {
    assert.deepEqual(called('chief'), []);
    teachSpelling('steve', 'chief');
    assert.deepEqual(called('chief'), ['steve']);
    forgetSpelling('steve', 'chief');
    assert.deepEqual(called('chief'), []);
    assert.deepEqual(spellingsFor('steve'), []);
    forgetSpelling('steve', 'never taught'); // (nothing to forget: nothing happens)
  });

  test('outside the roll, a taught spelling of one word has to be that very word, as a first name does', () => {
    teachSpelling('steve', 'sleeve');
    assert.deepEqual(called('roll up your sleeve', { strict: true }), ['steve']);
    assert.deepEqual(called('roll up your sleeves', { strict: true }), []);
    // ...and one of several words may still be heard as the words it sounds like
    teachSpelling('mikeOxlong', 'bike socks song');
    assert.deepEqual(called('bike sock song', { strict: true }), ['mikeOxlong']);
  });

  test('the same words taught to two students name neither: the class cannot tell who was meant', () => {
    teachSpelling('mikeHunt', 'pike pond');
    assert.deepEqual(called('pike pond'), ['mikeHunt']);
    teachSpelling('mikeOxlong', 'pike pond');
    assert.deepEqual(called('pike pond'), []);
  });
});

describe('what can be taught', () => {
  test('kept as it sounds on the page: lower case, one space between words, no punctuation', () => {
    assert.equal(tidySpelling('  Dick   is\tENORMOUS!! '), 'dick is enormous');
    assert.equal(tidySpelling('Señor  Dóver'), 'señor dóver');
    assert.equal(tidySpelling('f*** off'), 'f*** off');
    assert.equal(tidySpelling('x'.repeat(200)).length, SPELLING_LETTERS);
  });

  test('nothing with no letter in it', () => {
    for (const junk of ['', '   ', '123', '?!', '***', null, undefined, 42, {}]) {
      assert.equal(tidySpelling(junk), '', String(junk));
      assert.deepEqual(teachSpelling('steve', junk), { ok: false, reason: 'empty' });
    }
    assert.deepEqual(teachSpelling('nobody', 'a name'), { ok: false, reason: 'empty' });
  });

  test('not the same one twice, and no more than a handful each', () => {
    assert.equal(teachSpelling('steve', 'Sleeve').ok, true);
    assert.deepEqual(teachSpelling('steve', ' sleeve '), { ok: false, reason: 'known' });
    for (let i = 1; i < SPELLINGS_EACH; i++) assert.equal(teachSpelling('steve', 'steef ' + 'abcdefgh'[i]).ok, true);
    assert.deepEqual(teachSpelling('steve', 'one too many'), { ok: false, reason: 'full' });
    assert.equal(spellingsFor('steve').length, SPELLINGS_EACH);
    assert.equal(SPELLINGS_EACH, 8);
    // (somebody else still has room)
    assert.equal(teachSpelling('benDover', 'one too many').ok, true);
  });

  test('whoever is showing them is told of every change, and of nothing that changed nothing', () => {
    let told = 0;
    onSpellingsChange(() => told++);
    teachSpelling('steve', 'sleeve');
    teachSpelling('steve', 'sleeve');
    teachSpelling('steve', '!!');
    forgetSpelling('steve', 'sleeve');
    forgetSpelling('steve', 'sleeve');
    assert.equal(told, 2);
  });
});

describe('kept between visits', () => {
  test('saved as they are taught, and the matcher has them again the next time', () => {
    const storage = fakeStorage();
    setupSpellings(IDS, storage);
    teachSpelling('dixieNormous', 'taxi door mouse');
    teachSpelling('dixieNormous', 'dig see');
    teachSpelling('steve', 'sleeve');
    forgetSpelling('steve', 'sleeve');
    assert.deepEqual(JSON.parse(storage.data['substitute.heardAs']), { dixieNormous: ['taxi door mouse', 'dig see'] });

    setupSpellings(IDS, null);
    assert.deepEqual(called('taxi door mouse'), [], 'a visit with nothing saved knows none of them');
    setupSpellings(IDS, fakeStorage(storage.data));
    assert.deepEqual(spellingsFor('dixieNormous'), ['taxi door mouse', 'dig see']);
    assert.deepEqual(called('taxi door mouse'), ['dixieNormous']);
  });

  test('what is saved wrong is left out, and the rest kept', () => {
    const saved = { steve: ['Sleeve', 'sleeve', '', 7, '!!!'], nobody: ['a name'], benDover: 'bend over', hughJass: Array.from({ length: 30 }, (_, i) => 'few ' + String.fromCharCode(97 + i)) };
    setupSpellings(IDS, fakeStorage({ 'substitute.heardAs': JSON.stringify(saved) }));
    assert.deepEqual(spellingsFor('steve'), ['sleeve']);
    assert.deepEqual(spellingsFor('benDover'), []);
    assert.equal(spellingsFor('hughJass').length, SPELLINGS_EACH);
    for (const junk of ['', 'null', '[]', '"x"', '{', '7']) {
      setupSpellings(IDS, fakeStorage({ 'substitute.heardAs': junk }));
      for (const id of IDS) assert.deepEqual(spellingsFor(id), [], junk);
    }
  });

  test('storage that refuses is no reason to stop: they last for the visit', () => {
    const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    setupSpellings(IDS, broken);
    assert.equal(teachSpelling('steve', 'sleeve').ok, true);
    assert.deepEqual(called('sleeve'), ['steve']);
  });
});

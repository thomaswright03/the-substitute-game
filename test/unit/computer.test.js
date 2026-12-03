// The small machines inside the teacher's computer (src/computer/): the word game's marking, the
// calculator's sums, and what the marketplace has on its shelves.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { WORDS } from '../../src/computer/words.js';
import { LETTERS, TRIES, known, mark, newRound, press, state } from '../../src/computer/wordgame.js';
import { newCalc, pressKey } from '../../src/computer/calc.js';
import { LISTINGS, OUTCOMES, listingText } from '../../src/computer/listings.js';

describe('the word game', () => {
  test('its words are five letters each, no word twice, and there are plenty of them', () => {
    assert.ok(WORDS.length > 500);
    for (const word of WORDS) assert.match(word, /^[a-z]{5}$/);
    assert.equal(new Set(WORDS).size, WORDS.length);
  });

  test('a guess is marked letter by letter: right place, somewhere else, or not in the word', () => {
    assert.deepEqual(mark('chalk', 'chalk'), ['right', 'right', 'right', 'right', 'right']);
    assert.deepEqual(mark('latch', 'chalk'), ['near', 'near', 'no', 'near', 'near']);
    assert.deepEqual(mark('brown', 'chalk'), ['no', 'no', 'no', 'no', 'no']);
    // a letter is marked once for each time it is in the word: one L in "chalk"
    assert.deepEqual(mark('llama', 'chalk'), ['near', 'no', 'right', 'no', 'no']);
    assert.deepEqual(mark('hello', 'chalk'), ['near', 'no', 'no', 'right', 'no']);
    // ...and the one in the right place is the one that counts
    assert.deepEqual(mark('loyal', 'label'), ['right', 'no', 'no', 'near', 'right']);
    assert.deepEqual(mark('CHALK', 'chalk'), ['right', 'right', 'right', 'right', 'right']);
  });

  test('six tries: letters are typed and rubbed out, a short word is not tried, and the game is won or lost', () => {
    const round = newRound(() => 0, 'desks');
    assert.equal(state(round), 'playing');
    for (const key of ['d', 'e', 'x']) assert.equal(press(round, key), 'typed');
    assert.equal(press(round, 'enter'), 'short');
    assert.equal(press(round, 'back'), 'typed');
    assert.equal(press(round, '1'), 'ignored');
    for (const key of ['a', 'l', 't']) press(round, key);
    assert.equal(round.typing, 'dealt');
    assert.equal(press(round, 'q'), 'ignored');
    assert.equal(press(round, 'enter'), 'tried');
    assert.deepEqual(round.tries[0], { word: 'dealt', marks: ['right', 'right', 'no', 'no', 'no'] });
    assert.deepEqual(known(round), { d: 'right', e: 'right', a: 'no', l: 'no', t: 'no' });
    for (const key of 'desks') press(round, key);
    press(round, 'enter');
    assert.equal(state(round), 'won');
    assert.equal(press(round, 'a'), 'ignored');

    const lost = newRound(() => 0, 'chalk');
    for (let i = 0; i < TRIES; i++) {
      for (const key of 'brown') press(lost, key);
      press(lost, 'enter');
    }
    assert.equal(state(lost), 'lost');
    assert.equal(lost.tries.length, TRIES);
    assert.equal(LETTERS, 5);
    // a round picks its word from the list
    assert.equal(newRound(() => 0).answer, WORDS[0]);
    assert.ok(WORDS.includes(newRound().answer));
  });
});

describe('the calculator', () => {
  const sum = (keys) => keys.split(' ').reduce((calc, key) => pressKey(calc, key), newCalc()).display;

  test('it adds, takes away, multiplies and divides', () => {
    assert.equal(sum('2 + 2 ='), '4');
    assert.equal(sum('1 2 - 2 0 ='), '-8');
    assert.equal(sum('6 * 7 ='), '42');
    assert.equal(sum('9 / 4 ='), '2.25');
    assert.equal(sum('2 + 3 * 4 ='), '20'); // one thing after another, as a pocket calculator does
    assert.equal(sum('0 . 1 + 0 . 2 ='), '0.3');
    assert.equal(sum('1 / 3 ='), '0.333333333333');
  });

  test('the other keys: clear, rub out, percent, sign, and a second operator changes the first', () => {
    assert.equal(sum('1 2 3 back'), '12');
    assert.equal(sum('5 back'), '0');
    assert.equal(sum('5 0 %'), '0.5');
    assert.equal(sum('8 sign'), '-8');
    assert.equal(sum('8 sign sign'), '8');
    assert.equal(sum('7 + - 2 ='), '5');
    assert.equal(sum('7 + 2 = C'), '0');
    assert.equal(sum('. 5 + . 5 ='), '1');
    assert.equal(sum('1 . . 5'), '1.5');
    assert.equal(sum('9 = = 4'), '4');
  });

  test('dividing by nothing is an error, and only Clear gets out of it', () => {
    assert.equal(sum('5 / 0 ='), 'Error');
    assert.equal(sum('5 / 0 = 7 + 1'), 'Error');
    assert.equal(sum('5 / 0 = C 7'), '7');
  });

  test('the screen has twelve digits, and very big numbers are written short', () => {
    assert.equal(sum('1 2 3 4 5 6 7 8 9 0 1 2 3 4'), '123456789012');
    assert.match(sum('9 9 9 9 9 9 9 9 9 9 9 9 * 9 9 9 9 9 9 9 9 9 9 9 9 ='), /^1e\+24$|^9\.99\d*e\+23$/);
  });
});

describe('the marketplace', () => {
  test('every listing has a price and a name and a description in each language, and no listing is there twice', () => {
    assert.ok(LISTINGS.length >= 12);
    assert.equal(new Set(LISTINGS.map((l) => l.id)).size, LISTINGS.length);
    for (const listing of LISTINGS) {
      assert.ok(listing.price > 0, listing.id);
      for (const code of ['en', 'es', 'fr']) {
        const text = listingText(listing, code);
        assert.ok(text.name.length > 3 && text.blurb.length > 10, listing.id + ' ' + code);
      }
      // (a language nobody has written falls back to English)
      assert.deepEqual(listingText(listing, 'xx'), listing.en);
    }
    assert.ok(OUTCOMES.length >= 4);
    for (const outcome of OUTCOMES) for (const code of ['en', 'es', 'fr']) assert.ok(outcome[code].length > 20);
  });
});

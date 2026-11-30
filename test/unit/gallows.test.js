// Hangman (gallows.js): which words will do, how a guess lands, and what a student guesses.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_LETTERS, MIN_LETTERS, PARTS, checkWord, guess, newHangman, pickLetter, plain, shown } from '../../src/gallows.js';

describe('the hangman word', () => {
  test('one word of letters, put in capitals (the spaces typed round it are dropped)', () => {
    assert.deepEqual(checkWord('tea'), { ok: true, word: 'TEA' });
    assert.deepEqual(checkWord('  hotdog '), { ok: true, word: 'HOTDOG' });
    assert.deepEqual(checkWord('Détention'), { ok: true, word: 'DÉTENTION' });
    assert.deepEqual(checkWord('año'), { ok: true, word: 'AÑO' });
  });

  test('three to fourteen letters', () => {
    assert.equal(MIN_LETTERS, 3);
    assert.equal(MAX_LETTERS, 14);
    assert.deepEqual(checkWord('ox'), { ok: false, reason: 'short' });
    assert.equal(checkWord('abc').ok, true);
    assert.equal(checkWord('abcdefghijklmn').ok, true);
    assert.deepEqual(checkWord('abcdefghijklmno'), { ok: false, reason: 'long' });
  });

  test('no spaces: one word only', () => {
    for (const bad of ['hot dog', 'a b', 'año nuevo', 'hot   dog', 'hot\tdog', 'abcdefg hijklmn']) {
      assert.deepEqual(checkWord(bad), { ok: false, reason: 'spaces' }, bad);
    }
  });

  test('no digits or symbols, and nothing at all is refused too', () => {
    assert.deepEqual(checkWord(''), { ok: false, reason: 'empty' });
    assert.deepEqual(checkWord('   '), { ok: false, reason: 'empty' });
    for (const bad of ['r2d2', 'no-way', 'what?', 'it’s', 'tea!', 'a_b_c', '123', 'was d2', 'hot dog!', '😀😀😀']) {
      assert.deepEqual(checkWord(bad), { ok: false, reason: 'letters' }, bad);
    }
  });
});

describe('a game of hangman', () => {
  test('starts with every letter still a dash, and the spaces showing', () => {
    const game = newHangman('HOT DOG');
    assert.deepEqual(shown(game), [null, null, null, ' ', null, null, null]);
    assert.deepEqual(game, { word: 'HOT DOG', tried: [], misses: [], status: 'playing' });
  });

  test('a right letter goes in every place it belongs', () => {
    const game = newHangman('HOT DOG');
    assert.deepEqual(guess(game, 'o'), [1, 5]);
    assert.deepEqual(shown(game), [null, 'O', null, ' ', null, 'O', null]);
    assert.deepEqual(game.misses, []);
    assert.equal(game.status, 'playing');
  });

  test('a wrong letter is a miss, and the sixth one hangs him', () => {
    const game = newHangman('FUZZ');
    assert.equal(PARTS, 6);
    for (const [i, letter] of [...'ETAOI'].entries()) {
      assert.deepEqual(guess(game, letter), []);
      assert.equal(game.misses.length, i + 1);
      assert.equal(game.status, 'playing');
    }
    assert.deepEqual(guess(game, 'N'), []);
    assert.equal(game.status, 'lost');
    assert.deepEqual(game.misses, ['E', 'T', 'A', 'O', 'I', 'N']);
    assert.equal(guess(game, 'F'), null, 'no more guesses once it is over');
    assert.deepEqual(shown(game), [null, null, null, null]);
  });

  test('the last letter wins it', () => {
    const game = newHangman('TEA');
    guess(game, 'T');
    guess(game, 'X');
    guess(game, 'E');
    assert.equal(game.status, 'playing');
    assert.deepEqual(guess(game, 'A'), [2]);
    assert.equal(game.status, 'won');
    assert.deepEqual(shown(game), ['T', 'E', 'A']);
    assert.equal(guess(game, 'Z'), null);
    assert.deepEqual(game.misses, ['X']);
  });

  test('a letter already tried, or something that is not a letter, is no guess', () => {
    const game = newHangman('TEA');
    assert.deepEqual(guess(game, 'e'), [1]);
    assert.equal(guess(game, 'E'), null);
    assert.equal(guess(game, '7'), null);
    assert.equal(guess(game, 'EA'), null);
    assert.equal(guess(game, ''), null);
    assert.deepEqual(game.tried, ['E']);
  });

  test('an accent makes no difference to a guess, and stays on the board', () => {
    assert.equal(plain('é'), 'E');
    assert.equal(plain('Ñ'), 'N');
    const game = newHangman('ÉTÉ');
    assert.deepEqual(guess(game, 'e'), [0, 2]);
    assert.deepEqual(shown(game), ['É', null, 'É']);
    assert.deepEqual(guess(game, 'T'), [1]);
    assert.equal(game.status, 'won');
  });
});

describe('what a student guesses', () => {
  test('the commonest letters first, likeliest the commonest of all', () => {
    const game = newHangman('FUZZ');
    assert.equal(pickLetter(game, 'en', () => 0), 'E');
    assert.equal(pickLetter(game, 'en', () => 0.59), 'E');
    assert.equal(pickLetter(game, 'en', () => 0.7), 'T');
    assert.equal(pickLetter(game, 'en', () => 0.99), 'A');
    assert.equal(pickLetter(game, 'es', () => 0), 'E');
    assert.equal(pickLetter(game, 'es', () => 0.7), 'A');
    assert.equal(pickLetter(game, 'fr', () => 0.7), 'S');
    assert.equal(pickLetter(game, 'xx', () => 0), 'E', 'a language it has no list for guesses as English does');
  });

  test('never a letter that has been tried', () => {
    const game = newHangman('FUZZ');
    const picked = [];
    for (let i = 0; i < 26; i++) {
      const letter = pickLetter(game, 'en', () => (i % 3) / 3 + 0.3);
      assert.ok(letter && !game.tried.includes(letter), `guess ${i}: ${letter}`);
      picked.push(letter);
      game.tried.push(letter);
    }
    assert.equal(new Set(picked).size, 26);
    assert.equal(pickLetter(game, 'en'), null, 'when the alphabet has run out there is nothing to guess');
  });

  test('with the commonest letters, a short common word is found before the man is finished', () => {
    const game = newHangman('TEA');
    while (game.status === 'playing') guess(game, pickLetter(game, 'en', () => 0));
    assert.equal(game.status, 'won');
    assert.deepEqual(game.tried, ['E', 'T', 'A']);
  });
});

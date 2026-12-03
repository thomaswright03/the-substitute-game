// Hangman, the game itself: the word, what has been guessed, and how much of the man there is.
// Nothing here draws or speaks (hangman.js does that): these are the rules, kept apart so they
// can be tested on their own.

/** How many wrong guesses hang him: head, body, two arms, two legs. */
export const PARTS = 6;
export const MIN_LETTERS = 3;
export const MAX_LETTERS = 14;

/** The letters of each language, commonest first: what a student who is trying guesses in. @type {Record<string, string>} */
const COMMONEST = {
  en: 'ETAOINSHRDLCUMWFGYPBVKJXQZ',
  es: 'EAOSRNIDLCTUMPBGVYQHFZJXWK',
  fr: 'ESAITNRULODCPMVQFBGHJXYZWK',
};

/**
 * A letter as it is guessed: without its accent, in capitals (É is E, and so is e).
 * @param {string} letter
 */
export function plain(letter) {
  return letter.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
}

/**
 * Whether the teacher's word will do: one word, nothing but letters, three to fourteen of them
 * (no digits, no punctuation, no spaces; the spaces typed round it by accident are dropped).
 * Returns the word as it goes on the board (in capitals), or why not.
 * @param {string} text
 * @returns {{ok: true, word: string} | {ok: false, reason: 'empty' | 'letters' | 'spaces' | 'short' | 'long'}}
 */
export function checkWord(text) {
  const word = String(text).normalize('NFC').trim().toUpperCase();
  if (!word) return { ok: false, reason: 'empty' };
  if (!/^[\p{L}\s]+$/u.test(word)) return { ok: false, reason: 'letters' };
  if (/\s/.test(word)) return { ok: false, reason: 'spaces' };
  const letters = [...word].length;
  if (letters < MIN_LETTERS) return { ok: false, reason: 'short' };
  if (letters > MAX_LETTERS) return { ok: false, reason: 'long' };
  return { ok: true, word };
}

/**
 * A game in progress.
 * @typedef {object} Hangman
 * @property {string} word as written on the board
 * @property {string[]} tried every letter guessed so far, in order (plain capitals)
 * @property {string[]} misses the ones that were not in it
 * @property {'playing' | 'won' | 'lost'} status
 */

/** @param {string} word one that checkWord has passed @returns {Hangman} */
export function newHangman(word) {
  return { word, tried: [], misses: [], status: 'playing' };
}

/**
 * What the class can see of the word: each letter once it has been guessed, null for a dash
 * still empty, and a space where the word has one.
 * @param {Hangman} game
 * @returns {(string | null)[]}
 */
export function shown(game) {
  return [...game.word].map((c) => (c === ' ' || game.tried.includes(plain(c)) ? c : null));
}

/**
 * A letter is guessed. Returns the places in the word it goes (none: a miss), or null when it
 * is no guess at all: the game is over, it is not a letter, or it has been tried already.
 * @param {Hangman} game
 * @param {string} letter
 * @returns {number[] | null}
 */
export function guess(game, letter) {
  const l = plain(letter);
  if (game.status !== 'playing' || !/^\p{L}$/u.test(l) || game.tried.includes(l)) return null;
  game.tried.push(l);
  const places = [...game.word].map((c, i) => (plain(c) === l ? i : -1)).filter((i) => i >= 0);
  if (!places.length) game.misses.push(l);
  if (game.misses.length >= PARTS) game.status = 'lost';
  else if (shown(game).every((c) => c !== null)) game.status = 'won';
  return places;
}

/**
 * The whole word, said and right: every letter of it that was still a dash is found at once,
 * and the game is won. Returns the places filled, in order (null when the game is not being
 * played).
 * @param {Hangman} game
 * @returns {number[] | null}
 */
export function solve(game) {
  if (game.status !== 'playing') return null;
  const empty = shown(game).map((c, i) => (c === null ? i : -1)).filter((i) => i >= 0);
  for (const c of game.word) {
    const l = plain(c);
    if (c !== ' ' && !game.tried.includes(l)) game.tried.push(l);
  }
  game.status = 'won';
  return empty;
}

// One game in three, the first student called on gets the whole word. It is never two games
// running: after a game where it happened it does not, and after one where it did not it is the
// toss of a coin, which comes to one game in three in the long run.
const IN_ONE = 0.5;

/**
 * Whether the game that is starting is one where the word is got in one.
 * @param {boolean} last whether the game before this one was
 * @param {() => number} [rng]
 */
export function gotInOne(last, rng = Math.random) {
  return !last && rng() < IN_ONE;
}

/**
 * The letter a student who is trying guesses: one of the commonest three that nobody has tried
 * yet, likeliest the commonest of them. Null when every letter has been tried.
 * @param {Hangman} game
 * @param {string} language
 * @param {() => number} [rng]
 */
export function pickLetter(game, language, rng = Math.random) {
  const left = [...(COMMONEST[language] || COMMONEST.en)].filter((l) => !game.tried.includes(l));
  if (!left.length) return null;
  const r = rng();
  return left[Math.min(left.length - 1, r < 0.6 ? 0 : r < 0.85 ? 1 : 2)];
}

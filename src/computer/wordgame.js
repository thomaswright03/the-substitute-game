// The word game on the teacher's computer ("Chalkword"): a five-letter word is chalked up in six
// tries or it is not. After each try every letter is marked: in the word and in the right place,
// in the word but somewhere else, or not in it. Nothing in here touches the page.
import { WORDS } from './words.js';

export const LETTERS = 5;
export const TRIES = 6;

/** How a letter of a guess did: 'right' (right letter, right place), 'near' (in the word, somewhere else), 'no' (not in it). @typedef {'right' | 'near' | 'no'} Mark */

/**
 * Marks a guess against the answer. A letter is marked once for each time it is in the answer:
 * the right places first, then what is left of it from the left.
 * @param {string} guess
 * @param {string} answer
 * @returns {Mark[]}
 */
export function mark(guess, answer) {
  const g = guess.toLowerCase(), a = answer.toLowerCase();
  /** @type {Mark[]} */
  const marks = Array.from({ length: a.length }, () => 'no');
  /** @type {Record<string, number>} */
  const left = {};
  for (let i = 0; i < a.length; i++) {
    if (g[i] === a[i]) marks[i] = 'right';
    else left[a[i]] = (left[a[i]] || 0) + 1;
  }
  for (let i = 0; i < a.length; i++) {
    if (marks[i] === 'right' || !left[g[i]]) continue;
    marks[i] = 'near';
    left[g[i]]--;
  }
  return marks;
}

/** A game: the answer, the tries so far (each with its marks), and what is being typed. @typedef {{answer: string, tries: {word: string, marks: Mark[]}[], typing: string}} Round */

/**
 * @param {() => number} [rng]
 * @param {string} [answer] the word, for a test that wants to know it
 * @returns {Round}
 */
export function newRound(rng = Math.random, answer) {
  return { answer: answer || WORDS[Math.floor(rng() * WORDS.length)], tries: [], typing: '' };
}

/** @param {Round} round @returns {'playing' | 'won' | 'lost'} */
export function state(round) {
  const last = round.tries[round.tries.length - 1];
  if (last && last.word === round.answer) return 'won';
  return round.tries.length >= TRIES ? 'lost' : 'playing';
}

/**
 * A key: a letter (added to what is being typed), 'back' (takes the last one off), or 'enter'
 * (the word is tried, if it is five letters).
 * @param {Round} round changed in place
 * @param {string} key
 * @returns {'typed' | 'tried' | 'short' | 'ignored'}
 */
export function press(round, key) {
  if (state(round) !== 'playing') return 'ignored';
  if (key === 'back') {
    if (!round.typing) return 'ignored';
    round.typing = round.typing.slice(0, -1);
    return 'typed';
  }
  if (key === 'enter') {
    if (round.typing.length < LETTERS) return 'short';
    round.tries.push({ word: round.typing, marks: mark(round.typing, round.answer) });
    round.typing = '';
    return 'tried';
  }
  if (!/^[a-z]$/i.test(key) || round.typing.length >= LETTERS) return 'ignored';
  round.typing += key.toLowerCase();
  return 'typed';
}

/**
 * What is known of each letter so far, for the keys on the screen: the best mark it has had.
 * @param {Round} round
 * @returns {Record<string, Mark>}
 */
export function known(round) {
  /** @type {Record<string, Mark>} */
  const out = {};
  const rank = { no: 0, near: 1, right: 2 };
  for (const t of round.tries) {
    [...t.word].forEach((letter, i) => {
      if (!out[letter] || rank[t.marks[i]] > rank[out[letter]]) out[letter] = t.marks[i];
    });
  }
  return out;
}

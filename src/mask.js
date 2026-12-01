// Hiding rude words in what the microphone heard, before it is put on screen. The teacher's
// microphone is open for the whole period and what it hears is shown (the pill at the bottom,
// the attendance hint, a log line): a swear word or a slur said out loud should not end up in
// somebody's screenshot. This is for display only: everything that listens for words (names off
// the sheet, the solo, the pistol, a note read out) goes on working from exactly what was heard.
//
// The list of words is not in this repository in clear, since the source is served to every
// player: rude.js holds a hash of each word (scripts/rude-hashes.mjs makes it). A heard word is
// tidied the same way (lower case, accents and punctuation off, digits that stand for letters
// put back) and hashed, and is masked if its hash is on the list. Whole words only: a word that
// merely has a rude one inside it is left alone.
import { RUDE } from './rude.js';

/** What a masked word is replaced by, letter for letter (dom.js draws a run of these as a soft bar). */
export const MASKED = '█';

const rude = new Set(RUDE.split(' '));
const SWAPS = /** @type {Record<string, string>} */ ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' });

/**
 * The key a word is looked up by: tidied, then hashed (so that neither this file nor the list
 * has the word in it). Also what scripts/rude-hashes.mjs makes the list with.
 * @param {string} word
 */
export function wordKey(word) {
  // (ñ is a letter of its own: without it a Spanish swear word and the word for a cone are one)
  let tidy = word.normalize('NFC').toLowerCase().split('ñ').map((part) => part.normalize('NFD').replace(/[\u0300-\u036f]/g, '')).join('ñ');
  // digits and signs standing in for letters, in a word that has letters in it too
  if (/[a-zñ]/.test(tidy)) tidy = tidy.replace(/[013457@$]/g, (c) => SWAPS[c]);
  tidy = tidy.replace(/[^a-zñ]/g, '');
  // cyrb53: a small, fast hash, 53 bits of it
  let h1 = 0xdeadbeef ^ 204, h2 = 0x41c6ce57 ^ 204;
  for (let i = 0; i < tidy.length; i++) {
    const ch = tidy.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** @param {string} word */
function isRude(word) {
  // already starred out by the browser's own recogniser ("f***"): masked as it stands
  if ((word.match(/\*/g) || []).length >= 2) return true;
  if (rude.has(wordKey(word))) return true;
  // somebody's ("…'s"): the word itself
  const owner = /^(.+)['’]s$/i.exec(word);
  return !!owner && rude.has(wordKey(owner[1]));
}

let lastIn = '', lastOut = '';

/**
 * What was heard, fit to show: every rude word in it replaced, letter for letter, by MASKED.
 * The words around it are untouched.
 * @param {string} heard
 * @returns {string}
 */
export function maskRude(heard) {
  // (asked for every frame while a line is on show: the last answer is kept)
  if (heard === lastIn) return lastOut;
  lastIn = heard;
  lastOut = heard.replace(/[\p{L}\p{M}\p{N}@$*'’]+/gu, (word) => (isRude(word) ? MASKED.repeat([...word.normalize('NFC')].length) : word));
  return lastOut;
}

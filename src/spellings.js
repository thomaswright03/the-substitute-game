// "When I say Dixie, it hears ...": the spellings a player has taught the game for each
// student's name. The browser's recogniser does not know the class register, and how it writes
// a joke name down depends on who is saying it; the built-in mishearings (hearing.js) cover a
// good many accents and not all of them. These are added to them, kept in the browser, and
// handed to the matcher whenever they change.
import { setTaughtSpellings } from './hearing.js';

const KEY = 'substitute.heardAs';
/** How many a student can have, and how long one can be. */
export const SPELLINGS_EACH = 8;
export const SPELLING_LETTERS = 40;

/** @typedef {Pick<Storage, 'getItem' | 'setItem'>} Store */
/** @type {Record<string, string[]>} */
let taught = {};
/** @type {Store | null} */
let store = null;
/** @type {string[]} the students there are */
let ids = [];
/** @type {(() => void)[]} */
const listeners = [];

/**
 * A spelling, as it is kept: lower case, one space between words, no more than SPELLING_LETTERS
 * long. Returns '' for something with no letter in it (the matcher goes by letters alone).
 * @param {unknown} text
 */
export function tidySpelling(text) {
  if (typeof text !== 'string') return '';
  const tidy = text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}*'’ -]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!/\p{L}/u.test(tidy)) return '';
  return [...tidy].slice(0, SPELLING_LETTERS).join('').trim();
}

function changed() {
  setTaughtSpellings(taught);
  try {
    if (store) store.setItem(KEY, JSON.stringify(taught));
  } catch { /* storage blocked: they last until the page is closed */ }
  for (const fn of listeners) fn();
}

/** @param {() => void} fn */
export function onSpellingsChange(fn) {
  listeners.push(fn);
}

/** The spellings taught for a student, oldest first. @param {string} id */
export function spellingsFor(id) {
  return [...(taught[id] || [])];
}

/**
 * Teaches the game another spelling of a student's name. Returns whether it was taken, or why
 * not: 'empty' (nothing with a letter in it), 'known' (they have it already) or 'full'.
 * @param {string} id
 * @param {unknown} text
 * @returns {{ok: true, spelling: string} | {ok: false, reason: 'empty' | 'known' | 'full'}}
 */
export function teachSpelling(id, text) {
  const spelling = tidySpelling(text);
  if (!spelling || !ids.includes(id)) return { ok: false, reason: 'empty' };
  const have = taught[id] || [];
  if (have.includes(spelling)) return { ok: false, reason: 'known' };
  if (have.length >= SPELLINGS_EACH) return { ok: false, reason: 'full' };
  taught = { ...taught, [id]: [...have, spelling] };
  changed();
  return { ok: true, spelling };
}

/** Forgets one. @param {string} id @param {string} spelling */
export function forgetSpelling(id, spelling) {
  const have = taught[id] || [];
  if (!have.includes(spelling)) return;
  const left = have.filter((s) => s !== spelling);
  taught = { ...taught };
  if (left.length) taught[id] = left;
  else delete taught[id];
  changed();
}

/**
 * Reads what was taught on earlier visits (whatever is kept there that is not a list of
 * spellings for a student in this class is left out), and keeps later changes in the same
 * place: the browser's storage, unless another is given.
 * @param {string[]} students the ids of the students there are
 * @param {Store | null} [storage]
 */
export function setupSpellings(students, storage) {
  ids = [...students];
  taught = {};
  store = null;
  try {
    store = storage === undefined ? localStorage : storage;
    const saved = store ? JSON.parse(store.getItem(KEY) || 'null') : null;
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      for (const id of ids) {
        if (!Array.isArray(saved[id])) continue;
        const list = [...new Set(saved[id].map(tidySpelling).filter(Boolean))].slice(0, SPELLINGS_EACH);
        if (list.length) taught[id] = list;
      }
    }
  } catch { /* storage blocked, or what is in it is not ours: nothing taught */ }
  setTaughtSpellings(taught);
  for (const fn of listeners) fn();
}

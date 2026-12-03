// The notes Dixie is caught passing. She is only passing them along: each has an author, and
// what happens when the teacher reads one out to the class depends on what kind of note it is.
//  - 'sub': it is about the substitute. Its author is not embarrassed: they say it again, worse,
//    and the class howls.
//  - 'brag': its author owns every word of it, proudly.
//  - 'roast': it is aimed at another student (`target`), who fires back.
// The notes are listed in the order of `note.texts` in the string tables (the same in every
// language), and what is said afterwards is in `note.after` there. Only the sums are here, so
// that they can be tested without a classroom.

/** @typedef {'sub' | 'brag' | 'roast'} NoteKind */
/** @typedef {{kind: NoteKind, author: string, target?: string}} Note */

/** @type {readonly Note[]} */
export const NOTES = [
  { kind: 'brag', author: 'mikeOxlong' }, // the fourth law of motion
  { kind: 'sub', author: 'benDover' }, // swiss cheese
  { kind: 'sub', author: 'hughJass' }, // on a T-shirt
  { kind: 'sub', author: 'gabeIches' }, // jestermaxing
  { kind: 'roast', author: 'moeLester', target: 'steve' }, // the forehead
  { kind: 'sub', author: 'mikeHunt' }, // shampoo
  { kind: 'brag', author: 'benDover' }, // NPC
  { kind: 'sub', author: 'steve' }, // when the plane lands
  { kind: 'brag', author: 'gabeIches' }, // goofies
];

/**
 * Who has something to say when a note has been read out, and from which list of `note.after`:
 * its author for one about the substitute ('sub') or a boast ('brag'), and whoever a roast was
 * aimed at ('back').
 * @param {Note} note
 * @returns {{id: string, list: 'sub' | 'brag' | 'back'}}
 */
export function answers(note) {
  return note.kind === 'roast' && note.target ? { id: note.target, list: 'back' } : { id: note.author, list: note.kind === 'roast' ? 'brag' : note.kind };
}

/**
 * Which note it is this time: one whose author is in the room to enjoy it (and, for a roast,
 * whoever it is about), and not the one that was read last if there is another. With nobody
 * left who wrote any of them, any note at all.
 * @param {(id: string) => boolean} here whether a student is in the room
 * @param {() => number} [rnd]
 * @param {number} [last] the note read last time
 * @returns {number} its place in NOTES
 */
export function pickNote(here, rnd = Math.random, last = -1) {
  const all = NOTES.map((_, i) => i);
  let pool = all.filter((i) => here(NOTES[i].author) && (!NOTES[i].target || here(/** @type {string} */ (NOTES[i].target))));
  if (!pool.length) pool = all;
  if (pool.length > 1) pool = pool.filter((i) => i !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
}

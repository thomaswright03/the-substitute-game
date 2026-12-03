// The notes Dixie passes: what each one is, who wrote it, and what happens in the room once it
// has been read out. She is only the one caught with it. The words are `note.texts` in the
// string tables, in this order; what is said afterwards is `note.after.<list>.<student id>`.
// Nobody is embarrassed by one about the substitute or by a boast: its author doubles down. A
// roast is answered by whoever it was about. Steve's two are another matter.

/**
 * 'sub': about the substitute. 'brag': a boast. 'roast': about another student (`target`).
 * 'crush': a confession, about the teacher. 'love': a love letter, to another student (`target`).
 * @typedef {'sub' | 'brag' | 'roast' | 'crush' | 'love'} NoteKind
 */
/**
 * One thing that happens after a note has been read out. A scene is a list of them, and each is
 * over before the next begins: a line is said to its end.
 *  - `say`: that student says a line of `note.after.<list>.<their id>`: the one numbered `line`,
 *    or any of them. With `to`, they turn to that student to say it.
 *  - `wait`: nobody says anything, for this many seconds.
 *  - `laugh`: the class laughs: `sound` is the laugh, of the ones the game has; `at` is the
 *    student they all turn to look at, wherever in the room that is (nobody, if it is just a
 *    laugh); and it is `seconds` before the next thing (0: the next thing comes over the laugh).
 * @typedef {{say: string, list: string, line?: number, to?: string}
 *   | {wait: number}
 *   | {laugh: 'laughClass' | 'laughBig', at?: string, seconds: number}} Beat
 */
/**
 * @typedef {object} Note
 * @property {NoteKind} kind
 * @property {string} author
 * @property {string} [target] who it is about, or to: they have to be in the room as well
 * @property {Beat[]} scene what happens when it has been read out
 */

/** Its author says one of the things they have to say about it, `list` of theirs. @param {string} author @param {string} list @returns {Beat[]} */
const owns = (author, list) => [{ say: author, list }];

/** @type {Note[]} */
export const NOTES = [
  { kind: 'sub', author: 'gabeIches', scene: owns('gabeIches', 'swiss') }, // swiss cheese
  { kind: 'sub', author: 'gabeIches', scene: owns('gabeIches', 'shirt') }, // on a T-shirt
  { kind: 'roast', author: 'hughJass', target: 'steve', scene: owns('steve', 'back') }, // the forehead
  { kind: 'sub', author: 'hughJass', scene: owns('hughJass', 'sub') }, // shampoo
  { kind: 'sub', author: 'gabeIches', scene: owns('gabeIches', 'plane') }, // when the plane lands
  { kind: 'brag', author: 'gabeIches', scene: owns('gabeIches', 'brag') }, // goofies
  // a crush on the teacher: the whole class turns to look at him, wherever he is, and laughs
  {
    kind: 'crush',
    author: 'steve',
    scene: [{ laugh: 'laughBig', at: 'steve', seconds: 3.4 }, { say: 'steve', list: 'crush', line: 0 }],
  },
  // a love letter to the one caught holding it: three seconds of nothing, and then she answers
  {
    kind: 'love',
    author: 'steve',
    target: 'dixieNormous',
    scene: [
      { wait: 3 },
      { say: 'dixieNormous', list: 'love', line: 0, to: 'steve' },
      { say: 'steve', list: 'love', line: 0 },
      { say: 'dixieNormous', list: 'love', line: 1, to: 'steve' },
      { laugh: 'laughClass', at: 'steve', seconds: 2.2 },
    ],
  },
];

/**
 * Everybody a note's scene needs: whoever speaks in it, is turned to, or is laughed at. With
 * any of them gone from the room there is no scene.
 * @param {Note} note
 * @returns {string[]} their ids
 */
export function castOf(note) {
  const cast = new Set();
  for (const beat of note.scene) {
    if ('say' in beat) {
      cast.add(beat.say);
      if (beat.to) cast.add(beat.to);
    } else if ('laugh' in beat && beat.at) cast.add(beat.at);
  }
  return [...cast];
}

/**
 * Which note it is this time: one whose author is in the room to enjoy it (and whoever it is
 * about, or to), and not the one that was read last if there is another. With nobody left who
 * wrote any of them, any note at all.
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

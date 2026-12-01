// Who the phone on the teacher's desk can bring into the room (phone.js): one entry for each of
// its lines, in order. Each visit is a module of its own; this list is all the phone knows of
// them, so a new line is a new module and a new entry here.
//
// A visit is play, not a cutscene: the period carries on round it, and the teacher keeps their
// legs and their eyes.
import { guru } from './guru.js';
import { fiesta } from './fiesta.js';
import { chief } from './chief.js';
import { hypnotist } from './hypno.js';

/**
 * What a line of the phone brings.
 * @typedef {object} Visit
 * @property {string} id
 * @property {string} label the string-table key of the name written beside the line
 * @property {() => void} [start] they arrive. (Without it nobody answers the line yet: it rings out.)
 * @property {(dt: number) => void} [update] every frame while they are here: `dt` seconds of play (0 while everything is held still, and when the period has stopped with them still in the room)
 * @property {() => boolean} [finished] they have gone, and the phone is free again
 * @property {() => void} [skip] they are sent on their way at once: whatever they would have left behind is left behind
 * @property {() => void} [reset] a new period: nobody is here, and nothing they left behind either
 */

/** The lines, 1 to 6 (null: out of order). @type {(Visit | null)[]} */
export const VISITS = [
  guru,
  fiesta,
  chief,
  hypnotist,
  null,
  null,
];

/**
 * Puts a visit on a line (the tests have one of their own).
 * @param {number} line 1 to 6
 * @param {Visit | null} visit
 */
export function setVisit(line, visit) {
  VISITS[line - 1] = visit;
}

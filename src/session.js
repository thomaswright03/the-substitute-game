// The state of the current session that the UI modules share. The rules' own state lives in
// `S.game` (see rules.js); everything else here is about what is on screen.
import { DEFAULT_DIFFICULTY, STUDENTS } from './data.js';
import { createGame } from './rules.js';

/**
 * The latest roll-call answer, and where its bubble was last drawn.
 * @typedef {object} Speech
 * @property {string} id who answered
 * @property {number} until game time the answer shows until
 * @property {number} line which of the roll-call lines they said
 * @property {string} where the key of the text saying where the voice came from
 * @property {string} answer the sentence the attendance panel shows, in the current language
 * @property {number} [bw] the bubble's size, measured the first frame it shows
 * @property {number} [bh]
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [tail]
 */

/**
 * The principal's visit to collect a student.
 * @typedef {object} PrincipalVisit
 * @property {string} id the student he collects
 * @property {'waiting' | 'walkIn' | 'grab' | 'hoist' | 'carry' | 'open' | 'toss' | 'sink' | 'close' | 'tidy' | 'walkOut'} phase
 * @property {number} t seconds into this phase
 * @property {number} clock seconds into the visit
 * @property {number} startX where the student sat
 * @property {number} startZ
 * @property {{x: number, z: number}[]} path the points he has still to walk to
 * @property {{x: number, y: number, z: number}} from where the student was when they were last picked up or let go
 * @property {boolean} [sizzled] they have reached the lava, and it has been heard
 */

/** @typedef {{mesh: import('three').Object3D, from: import('three').Vector3}} Projectile */

/**
 * A student the saucer has hold of.
 * @typedef {object} Lift
 * @property {number} y metres off the floor
 * @property {number} spin radians they have turned in the beam
 * @property {boolean} gone up and out of sight
 * @property {{x: number, y: number, z: number, yaw: number} | null} at where they stand aboard the ship, once there
 */

export const S = {
  // the current round (on the start screen, the fresh one the next period starts from)
  game: createGame({ difficulty: DEFAULT_DIFFICULTY }),
  running: false, // a round is being played (false on the start and end screens)
  paused: false,
  seatChartOpen: false,
  /** @type {string | null} the student picked first in the seating chart */
  seatFirst: null,
  /** @type {string | null} the student the discipline menu is open for */
  disciplineTarget: null,
  /** @type {PrincipalVisit | null} the principal's walk, while it plays */
  principalSeq: null,
  /** @type {'tripleT' | 'aliens' | null} something has taken the period over: the class is out of the teacher's hands */
  cutscene: null,
  /** @type {Set<string>} students laid out cold (by a visitor with a bat) */
  floored: new Set(),
  /** @type {Map<string, Lift>} students in the saucer's beam, or already aboard */
  lifted: new Map(),
  keypadOpen: false, // the emergency panel's keypad is up
  phoneOpen: false, // the phone on the teacher's desk is in their hand: its six lines are up (phone.js)
  computerOpen: false, // the teacher is at the computer on their desk (computer/computer.js): the class carries on behind the screen
  checklistUp: false, // the checklist is up in front of the teacher's face (checklist.js): the class carries on behind it
  show: false, // a performance is on: the class is held still to watch it (solo.js)
  chairLocked: false, // ...and the teacher stays in their chair for it
  /** @type {string | null} the student who has been called up to the front, not to the teacher's desk */
  onStage: null,
  dreading: false, // something is coming: nobody moves
  pinned: false, // ...and now the teacher can't either
  rooted: false, // the teacher can neither move nor look away: the class pet has just got out (monster.js)
  /** @type {string | null} the student who has gone up to the class pet to make friends with it */
  petting: null,
  pitHeld: false, // too near the principal's pit while it is open: the teacher stays put until it shuts
  /** @type {import('./roam.js').Threat | null} where the thing everybody is running from is (and where it is going, and who for) */
  threat: null,
  /** @type {Projectile | null} */
  projectile: null,
  /** @type {Speech | null} the latest roll-call answer */
  speech: null,
  /** @type {{studentId: string | null, distance: number, thing: string | null}} who (or what) the teacher is aiming at, and how far off they are */
  aim: { studentId: null, distance: Infinity, thing: null },
  isTouch: false,
  /** @type {string | null} */
  lastBestGrade: null,
};

export const TEST_MODE = new URLSearchParams(window.location.search).has('test');

// The class is frozen while a menu, the keypad, the phone's lines or the principal's visit is on screen.
export function frozen() {
  return S.paused || S.disciplineTarget !== null || S.principalSeq !== null || S.cutscene !== null || S.keypadOpen || S.phoneOpen || S.show;
}

// Whether the teacher can walk and look about. They can whenever the class isn't frozen, and
// also while a certain visitor has the run of the room: that period is out of their hands, but
// their legs and their eyes are still their own.
export function teacherFree() {
  if (S.rooted) return false;
  if (!frozen()) return true;
  // (a show holds the class, and keeps the teacher in their chair, but not their eyes)
  if (S.show && !S.paused && S.disciplineTarget === null && S.principalSeq === null && S.cutscene === null && !S.keypadOpen && !S.phoneOpen) return true;
  // (the principal's visit holds the class too, but the teacher can walk about and watch it from
  // wherever they like: principal.js stops them if they come too near the pit)
  if (S.principalSeq !== null && !S.paused && S.disciplineTarget === null && S.cutscene === null && !S.keypadOpen && !S.phoneOpen && !S.show) return true;
  return S.cutscene === 'tripleT' && !S.pinned && !S.paused && S.disciplineTarget === null && S.principalSeq === null && !S.keypadOpen && !S.phoneOpen;
}

// Whether the teacher's hands are their own, to throw what they carry and to pick things up:
// whenever the class isn't frozen, and for as much of a certain visitor's visit as their legs are
// their own too (they may not be able to teach through it, but they can throw things at it).
export function handsFree() {
  return !frozen() || (S.cutscene === 'tripleT' && teacherFree());
}

/**
 * Students are always called by their full name: two of them share a first name.
 * @param {string} id
 */
export function name(id) {
  const s = STUDENTS.find((x) => x.id === id);
  return s ? s.name : id;
}

/**
 * The student's place in the roster counting from 1, which picks their colour (data-who in the
 * stylesheet).
 * @param {string} id
 */
export function studentNumber(id) {
  return STUDENTS.findIndex((x) => x.id === id) + 1;
}

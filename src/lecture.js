// The motivational speaker's session, as far as it can be worked out without a classroom
// (guru.js gives it): what is said this time and by whom, how long each line takes, and where in
// his music the car has to start for the right bar to land on the wall.
// He says his piece, takes three questions, and says what he thinks of them. The questions are
// the class's, three of the five drawn afresh each visit; each has a student who asks it when
// they are in the room (so that it is one voice's line), and somebody else asks it when they are
// not. He answers four of them. The other one he does not answer: he throws whoever asked it
// out of a window.

/**
 * The questions, in the order of `guru.questions` in the string tables: who asks each, and which
 * of `guru.answers` he gives (null: none. He throws them out).
 * @type {readonly {asker: string, answer: number | null}[]}
 */
export const QUESTIONS = [
  { asker: 'steve', answer: 0 }, // how to become like him
  { asker: 'hughJass', answer: 1 }, // he seems like kind of a bad guy
  { asker: 'benDover', answer: null }, // has he ever been arrested
  { asker: 'gabeIches', answer: 2 }, // his best advice
  { asker: 'moeLester', answer: 3 }, // how to become more of a man
];
/** How many of them he takes in one visit. */
export const TAKES = 3;

/**
 * One thing that happens in the session: he says a line (`key`, `line`: where it is in the string
 * tables); a student asks a question; or he throws whoever asked the question before out of a window.
 * @typedef {{by: 'speaker', key: string, line: number} | {by: 'student', question: number} | {by: 'throw', question: number}} Beat
 */

/**
 * What happens on one visit: his opening; three of the questions, drawn afresh, each followed by
 * his answer (or, for the one he does not care for, by what he does instead); and his verdict.
 * @param {() => number} [rng]
 * @returns {Beat[]}
 */
export function sessionScript(rng = Math.random) {
  const left = QUESTIONS.map((_, i) => i);
  /** @type {Beat[]} */
  const beats = [{ by: 'speaker', key: 'guru.intro', line: 0 }];
  for (let n = 0; n < TAKES && left.length; n++) {
    const question = left.splice(Math.min(left.length - 1, Math.floor(rng() * left.length)), 1)[0];
    const answer = QUESTIONS[question].answer;
    beats.push({ by: 'student', question });
    beats.push(answer === null ? { by: 'throw', question } : { by: 'speaker', key: 'guru.answers', line: answer });
  }
  beats.push({ by: 'speaker', key: 'guru.outro', line: 0 });
  return beats;
}

/**
 * Who asks a question: the student whose question it is, if they are in the room; if not, the
 * first of those who are that has not asked one already this visit. Null with nobody to ask it.
 * @param {number} question
 * @param {readonly string[]} here everybody in the room who can speak
 * @param {readonly (string | null)[]} asked who has asked one already
 * @returns {string | null}
 */
export function askerOf(question, here, asked) {
  const own = QUESTIONS[question].asker;
  if (here.includes(own) && !asked.includes(own)) return own;
  // (not somebody whose own question is still to come, if anybody else will do)
  const spare = here.filter((id) => !asked.includes(id));
  return spare.find((id) => !QUESTIONS.some((q) => q.asker === id)) || spare[0] || null;
}

/** How long a student takes over a question, in seconds. @param {string} text */
export function askSeconds(text) {
  return Math.max(1.8, 0.8 + text.trim().split(/\s+/).filter(Boolean).length * 0.3);
}

/**
 * How long a line takes him to say, in seconds: he is not a man who hurries a punchline.
 * @param {string} text
 */
export function lineSeconds(text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3.2, 1.1 + words * 0.31);
}

/**
 * Where in a recording to start playing it, for the moment `mark` seconds into it to arrive
 * `lead` seconds from now. (A recording cannot be started before its beginning: with too long a
 * lead it starts there, and the mark comes early.)
 * @param {number} mark seconds into the recording
 * @param {number} lead seconds from now
 */
export function themeStart(mark, lead) {
  return Math.max(0, mark - Math.max(0, lead));
}

/** The longest a speaker waits past the time a line was given for it to finish, in seconds. */
export const LINE_PATIENCE = 14;

/**
 * A speaker's clock, kept from running into the next line while this one is still being said.
 * A line is given a length before anybody knows how long the voice will take over it (a
 * recording runs as long as it runs, and they run longer than the guess); so when the clock
 * comes to the end of the line's time and the voice is still going, it stops there, a hair
 * short, until the voice is done. Never for ever: a voice that does not say when it has
 * finished is waited for LINE_PATIENCE seconds and no longer.
 * @param {{t: number, waited: number}} clock the time into the speech, and how long it has been held at this line's end
 * @param {number} dt seconds since the last frame
 * @param {number} end when this line's time is up, on that clock
 * @param {boolean} speaking whether the line is still being said
 * @returns {boolean} whether the clock was held (the line is running over its time)
 */
export function paceLine(clock, dt, end, speaking) {
  if (!(dt > 0)) return false;
  const held = speaking && clock.t < end && clock.t + dt >= end && clock.waited < LINE_PATIENCE;
  if (held) {
    clock.waited += dt;
    clock.t = Math.max(clock.t, end - 1e-3);
    return true;
  }
  if (clock.t + dt >= end) clock.waited = 0;
  clock.t += dt;
  return false;
}

/* ---------------- Chief Sunfire's question (chief.js) ---------------- */

/**
 * The boys of the class, in the order they are asked for: the first of them is the one whose
 * scene it is (his lines are recorded in his voice, clips.js), and the others stand in for him
 * when he is not in his seat to play it.
 */
export const SONS = ['moeLester', 'hughJass', 'benDover', 'mikeHunt', 'gabeIches', 'steve'];

/**
 * Who puts a hand up in the middle of the land acknowledgement: the boy whose scene it is, or
 * the next boy who is there, or (with no boy in the room) whoever is.
 * @param {string[]} here the students who are in their seats and able to speak
 * @returns {string | null}
 */
export function sonOf(here) {
  return SONS.find((id) => here.includes(id)) || here[0] || null;
}

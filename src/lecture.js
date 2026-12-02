// The motivational speaker's lecture, as far as it can be worked out without a classroom
// (guru.js gives it): which lines he says this time, how long each takes him, and where in his
// music the car has to start for the right bar to land on the wall.

/** One line of it: the string-table key of the list it is in, and which of that list. @typedef {{key: string, line: number}} Line */

/**
 * What he says on one visit. Always the same first line and the same last; before the last,
 * always the one it answers ("So fix your lives..." / "Because if you don't..."); and between
 * the first and that, three drawn from the pool, no line twice.
 * @param {number} pool how many lines there are to draw from
 * @param {() => number} [rng]
 * @returns {Line[]}
 */
export function lectureScript(pool, rng = Math.random) {
  const left = Array.from({ length: pool }, (_, i) => i);
  /** @type {Line[]} */
  const drawn = [];
  while (drawn.length < 3 && left.length) drawn.push({ key: 'guru.pool', line: left.splice(Math.min(left.length - 1, Math.floor(rng() * left.length)), 1)[0] });
  return [{ key: 'guru.open', line: 0 }, ...drawn, { key: 'guru.fix', line: 0 }, { key: 'guru.close', line: 0 }];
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

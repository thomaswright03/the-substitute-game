// The school week: the campaign. Five days in the one classroom, Monday to Friday, each with
// something new in it and a more restless class than the day before. The rule of the week is the
// same every day: the moment the class is one student short, the day is lost, and that day
// starts again. A day is passed by getting to the bell with the roll taken and everybody still
// in the room; passing it opens the next.
//
// Everything a day is, is in its entry in DAYS: a new day is a new entry, and nothing else has
// to know. (Free Play is no day at all: every feature is in it, and nothing is lost by losing a
// student but points.) Nothing in here touches the page, so it can be tested without one.

/** @typedef {import('./data.js').Tuning} Tuning */

/**
 * What a day can have in it, beyond the roll, a talking-to, a slap, a yell, the timeout corner
 * and catching whoever throws things, which every day has:
 *  - solo: Steve's flute solo is on the plan      - hangman: so is hangman at the board
 *  - phone: the phone is on the teacher's desk    - pet: the class pet is in its tank
 *  - protest: there is a protest outside          - gun: one of them will hand his pistol in
 *  - lightning: a student can be struck by it     - pit: the principal can be sent for
 *  - alarm: the emergency button is on the wall   - tripleT: he comes when he is mentioned
 *  - notes: a note-passer's note can be read out   - desk: a student can be called up to the desk
 *  - reload: the man who hands the pistol in will reload it, as often as he is asked. (No day of
 *    the week has this: on a day, the six rounds that are in it are the six for the day.)
 * @typedef {'solo' | 'hangman' | 'phone' | 'pet' | 'protest' | 'gun' | 'lightning' | 'pit' | 'alarm' | 'tripleT' | 'notes' | 'desk' | 'reload'} Feature
 */

/**
 * A way of losing a student: out of the room by themselves, shot, eaten by the class pet, or
 * sent to the principal (who does not send them back). Only the first of them loses a day (the
 * owner's ruling, 1 December 2026: a student who is shot, eaten, put in the pit, laid out by
 * Triple T or abducted does not start the day again; they cost the day its gold star instead).
 * @typedef {'escaped' | 'shot' | 'eaten' | 'sacrificed' | 'thrown'} Loss
 */

/**
 * One day of the week.
 * @typedef {object} Day
 * @property {DayId} id
 * @property {Partial<Tuning>} tuning the day's own numbers, over the game's usual ones
 * @property {readonly Feature[]} features what is in the room and on the plan that day
 * @property {readonly number[]} lines the lines of the phone that are connected that day (the rest say so, and cannot be called)
 * @property {readonly Booked[]} scheduled who turns up without being sent for, and how many seconds into the day: somebody who answers a line of the phone (the line is theirs for the day, and cannot be called), or Triple T
 * @property {readonly Loss[]} lost the ways of losing a student that lose the day
 * @property {readonly string[]} sheet string-table keys of what the regular teacher's sheet says about that day in particular
 */

/** @typedef {'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday'} DayId */
/** Somebody who is coming whether they are sent for or not. @typedef {{at: number, line: number} | {at: number, who: 'tripleT'}} Booked */

/** The week, in order. @type {readonly DayId[]} */
export const DAY_IDS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

/**
 * The days that can be played. (A day with no entry here is shown, and cannot be started.)
 * What is in the room accumulates through the week (the phone from Tuesday, the class pet from
 * Wednesday, the protest from Thursday); what is on the plan is the day's own (the solo on
 * Monday, hangman on Wednesday and Friday); and each day is more restless than the last.
 *
 * Monday: the class is restless, and that is all there is to it. Somebody starts something
 * every twenty-odd seconds, and one who is left to it is out of the room within the minute.
 * Tuesday: more restless again, and lunch has been ordered in: the band and the buffet arrive a
 * third of the way through (9:20), whatever the teacher thinks of it. The food does what it
 * does, and while the room stinks of it everybody who is acting up gets worse up to two and a
 * half times as fast: the windows want opening.
 *
 * Wednesday: hangman is on the plan, and it keeps hands up and bodies in seats: a right letter
 * calms the room and a wrong one winds it up, and whoever has a hand up starts nothing. The class
 * pet is in its tank: every feed stops the class to watch, and one too many lets it out. A note
 * can be read out and a student called up to the desk, where they cannot bolt. Food can be
 * ordered, and is no better for them than it was on Tuesday.
 * Thursday: there is a protest outside, and it drowns the teacher's voice (worse with a window
 * open, less with fewer of them standing). The man with the pistol jolts the class with every
 * burst until he hands it in: six rounds, and no more. Lightning is on the menu. A speaker is
 * booked: he flattens the class, and his car leaves a hole in the back wall (taped off: nobody leaves by it).
 * Friday: everything. All four lines of the phone, the principal and his pit, the emergency
 * button (which ends the day, and not well), and hangman (the solo is Monday's alone); and Triple T comes at 9:32
 * whether or not anybody says his name, goes round the class for a quarter of a minute and
 * leaves whoever he was near acting up, after a moment in which nobody moves.
 *
 * The numbers are set by the simulated players in test/unit/week.test.js, who do nothing but
 * take the roll and calm whoever is acting up (none of them uses the phone, the corner, a yell,
 * the pet or the pistol). The first-timer of the balance tests passes every day about nine times
 * in ten or better; a middling player passes Monday about six times in seven, Tuesday six in
 * ten, Wednesday and Thursday about half the time, and Friday about one time in four. A teacher
 * who does nothing loses any of them within eighty seconds, and one who leaves Tuesday's windows
 * shut loses it more often than not.
 * @type {Partial<Record<DayId, Day>>}
 */
export const DAYS = {
  monday: {
    id: 'monday',
    tuning: { period: 180, firstSpawnDelay: 9, spawnIntervalStart: 28, spawnIntervalShrink: 8, rateScale: 0.85, boltForOpen: true },
    features: ['solo'],
    lines: [],
    scheduled: [],
    lost: ['escaped'],
    sheet: [],
  },
  tuesday: {
    id: 'tuesday',
    tuning: { period: 180, firstSpawnDelay: 8, spawnIntervalStart: 24, spawnIntervalShrink: 8, rateScale: 0.95, hazeRate: 1.5, boltForOpen: true },
    features: ['phone'],
    lines: [2],
    scheduled: [{ at: 60, line: 2 }],
    lost: ['escaped'],
    sheet: ['week.sheet.lunch'],
  },
  wednesday: {
    id: 'wednesday',
    tuning: {
      period: 180, firstSpawnDelay: 8, spawnIntervalStart: 22, spawnIntervalShrink: 8, rateScale: 1, hazeRate: 1.5, boltForOpen: true,
      hangmanRight: 12, hangmanWrong: 6, handsHold: true, petHush: 6,
    },
    features: ['phone', 'pet', 'hangman', 'notes', 'desk'],
    lines: [2],
    scheduled: [],
    lost: ['escaped'],
    sheet: ['week.sheet.hangman', 'week.sheet.pet'],
  },
  thursday: {
    id: 'thursday',
    tuning: {
      period: 180, firstSpawnDelay: 7, spawnIntervalStart: 21, spawnIntervalShrink: 8, rateScale: 1, hazeRate: 1.5, boltForOpen: true,
      petHush: 6, dinDeafens: 0.35, volleyBump: 6,
    },
    features: ['phone', 'pet', 'notes', 'desk', 'protest', 'gun', 'lightning'],
    lines: [1, 2],
    scheduled: [{ at: 80, line: 1 }],
    lost: ['escaped'],
    sheet: ['week.sheet.speaker', 'week.sheet.pet'],
  },
  friday: {
    id: 'friday',
    tuning: {
      period: 210, firstSpawnDelay: 7, spawnIntervalStart: 20, spawnIntervalShrink: 6, rateScale: 1.05, hazeRate: 1.5, boltForOpen: true,
      hangmanRight: 12, hangmanWrong: 6, handsHold: true, petHush: 6, dinDeafens: 0.35, volleyBump: 6,
      tripleTStays: 14, rattleRate: 5, rattleMost: 30, rattleBreath: 5,
    },
    features: ['hangman', 'phone', 'pet', 'notes', 'desk', 'protest', 'gun', 'lightning', 'pit', 'alarm', 'tripleT'],
    lines: [1, 2, 3, 4],
    scheduled: [{ at: 130, who: 'tripleT' }],
    lost: ['escaped'],
    sheet: ['week.sheet.pet'],
  },
};

/** The day of that name, if it can be played. @param {unknown} id @returns {Day | null} */
export function dayOf(id) {
  return typeof id === 'string' && Object.hasOwn(DAYS, id) ? DAYS[/** @type {DayId} */ (id)] || null : null;
}

/* ---------------- how far the player has got ---------------- */

/**
 * The days passed, each with the best grade it was passed with; and the days that have their
 * gold star, which is for a day passed with the whole class still in the room and unharmed
 * (rules.js: wholeClass). A star once earned is kept.
 * @typedef {{grades: Partial<Record<DayId, string>>, stars: Partial<Record<DayId, true>>}} Progress
 */

const GRADES = ['A', 'B', 'C', 'D'];

/** @returns {Progress} */
function noProgress() {
  return { grades: {}, stars: {} };
}

/**
 * Reads what was saved, and keeps only what makes sense: a day, with a grade, that every day
 * before it has been passed too.
 * @param {string | null | undefined} saved
 * @returns {Progress}
 */
export function readProgress(saved) {
  const progress = noProgress();
  let data;
  try { data = JSON.parse(saved || 'null'); } catch { return progress; }
  const grades = data && typeof data === 'object' && data.grades && typeof data.grades === 'object' ? data.grades : {};
  const stars = data && typeof data === 'object' && data.stars && typeof data.stars === 'object' ? data.stars : {};
  for (const id of DAY_IDS) {
    if (!GRADES.includes(grades[id])) break;
    progress.grades[id] = grades[id];
    if (stars[id] === true) progress.stars[id] = true;
  }
  return progress;
}

/**
 * A day has been passed: it is marked, with the better of this grade and the one it had.
 * @param {Progress} progress
 * @param {DayId} id
 * @param {string} grade
 * @param {boolean} [star] whether it was passed with the whole class in the room and unharmed
 * @returns {Progress} the progress after it (the one given is left alone)
 */
export function passDay(progress, id, grade, star = false) {
  const had = progress.grades[id];
  const best = had && GRADES.indexOf(had) <= GRADES.indexOf(grade) ? had : grade;
  const stars = { ...progress.stars };
  if (star) stars[id] = true;
  return { grades: { ...progress.grades, [id]: best }, stars };
}

/**
 * How a day stands: 'passed'; 'open' (it can be played, and has not been passed); 'locked' (the
 * day before it has still to be passed); or 'soon' (every day there is has been passed, and
 * this one is still to come).
 * @typedef {'passed' | 'open' | 'locked' | 'soon'} DayState
 */

/**
 * The week as the menu shows it.
 * @param {Progress} progress
 * @returns {{id: DayId, state: DayState, grade: string | null, star: boolean}[]}
 */
export function weekNow(progress) {
  const through = DAY_IDS.filter((id) => dayOf(id)).every((id) => progress.grades[id]);
  return DAY_IDS.map((id, i) => {
    const grade = progress.grades[id] || null;
    if (grade) return { id, state: 'passed', grade, star: !!progress.stars[id] };
    if (!dayOf(id)) return { id, state: through ? 'soon' : 'locked', grade, star: false };
    return { id, state: i === 0 || progress.grades[DAY_IDS[i - 1]] ? 'open' : 'locked', grade, star: false };
  });
}

/**
 * The day to go on with: the first that is open, or (the whole of what there is being passed)
 * the last that can be played.
 * @param {Progress} progress
 * @returns {DayId}
 */
export function dayToPlay(progress) {
  const week = weekNow(progress);
  const open = week.find((d) => d.state === 'open');
  if (open) return open.id;
  const played = week.filter((d) => d.state === 'passed');
  return played.length ? played[played.length - 1].id : DAY_IDS[0];
}

/**
 * Whether a day can be started: it is there to be played, and open or already passed.
 * @param {Progress} progress
 * @param {unknown} id
 */
export function canPlay(progress, id) {
  const day = weekNow(progress).find((d) => d.id === id);
  return !!day && (day.state === 'open' || day.state === 'passed');
}

/**
 * The time on the classroom clock, a given number of seconds into a period: the period runs
 * from 9:05 to 9:50 whatever its length in seconds.
 * @param {number} at seconds into the period
 * @param {number} period its length, in seconds
 * @returns {{hours: number, minutes: number}}
 */
export function clockAt(at, period) {
  const minutes = 5 + Math.floor(45 * Math.max(0, Math.min(1, at / period)));
  return { hours: 9, minutes };
}

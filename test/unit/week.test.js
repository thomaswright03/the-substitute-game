// The school week: what a day is (week.js), what the rules make of one (rules.js), and whether
// the days that can be played are the right amount of trouble (the simulated players of bot.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  callName, createGame, discipline, disciplineMenu, eat, eatStudent, escalationRate, feedPet, fire, guessed, handOutGun, has, hushed, jolt,
  noteLaidOut, noteVisitor, openBuffet, petFed, petFood, phoneCall, phoneLine, rattle, reloadGun, removedStudents, runClock, setHands, takeGun, thrownStudents, throwOut, tick, visitOver, wholeClass,
} from '../../src/rules.js';
import { DAYS, DAY_IDS, canPlay, clockAt, dayOf, dayToPlay, passDay, readProgress, weekNow } from '../../src/week.js';
import { TUNING } from '../../src/data.js';
import { eventsOf, finishAttendance, run, seeded } from './helpers.js';
import { playWell } from './bot.js';
import { dayRoom, fiestaRoom } from './room.js';

const monday = () => /** @type {import('../../src/week.js').Day} */ (DAYS.monday);
const tuesday = () => /** @type {import('../../src/week.js').Day} */ (DAYS.tuesday);
const wednesday = () => /** @type {import('../../src/week.js').Day} */ (DAYS.wednesday);
const thursday = () => /** @type {import('../../src/week.js').Day} */ (DAYS.thursday);
const friday = () => /** @type {import('../../src/week.js').Day} */ (DAYS.friday);
/** A day like Monday with something changed: for the rules that only later days will use. */
const dayWith = (changes) => ({ ...monday(), ...changes });
const newDay = (day, opts = {}) => createGame({ rng: seeded(opts.seed ?? 1), day, ...opts });
/** A class that starts nothing by itself: for tests that are about something else. */
const QUIET = { firstSpawnDelay: Infinity, spawnIntervalStart: Infinity, throwChanceAttendance: 0, throwChanceLesson: 0 };

/** Somebody is acting up, and this far gone. */
function actUp(game, id, escalation) {
  const st = game.students[id];
  st.active = true;
  st.escalation = escalation;
  st.activatedAt = game.elapsed;
}

describe('the week', () => {
  test('is Monday to Friday, and the days that can be played come first, in order', () => {
    assert.deepEqual(DAY_IDS, ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']);
    const made = DAY_IDS.filter((id) => dayOf(id));
    assert.deepEqual(made, DAY_IDS.slice(0, made.length));
    assert.ok(made.length >= 2);
    for (const id of made) assert.equal(dayOf(id).id, id);
    assert.equal(dayOf('someday'), null);
    assert.equal(dayOf(null), null);
  });

  test('every day is lost by a student getting out, and its numbers are numbers the game has', () => {
    for (const id of DAY_IDS) {
      const day = dayOf(id);
      if (!day) continue;
      assert.ok(day.lost.includes('escaped'), id);
      for (const key of Object.keys(day.tuning)) assert.ok(Object.hasOwn(TUNING, key), `${id}: ${key}`);
      for (const booked of day.scheduled) {
        assert.ok(booked.at > 0 && booked.at < day.tuning.period, `${id}: booked at ${booked.at}`);
        if ('line' in booked) assert.ok(day.features.includes('phone') && day.lines.includes(booked.line), `${id}: somebody is booked on a line that is not connected`);
        else assert.ok(day.features.includes(booked.who), `${id}: ${booked.who} is coming to a day he is not in`);
      }
      assert.ok(day.lines.length === 0 || day.features.includes('phone'), `${id}: lines, and no phone`);
    }
  });

  test('each day is more restless than the one before', () => {
    const days = DAY_IDS.map(dayOf).filter(Boolean).map((day) => ({ ...TUNING, ...day.tuning }));
    for (let i = 1; i < days.length; i++) {
      assert.ok(days[i].rateScale >= days[i - 1].rateScale, `day ${i + 1} escalates more slowly`);
      assert.ok(days[i].spawnIntervalStart < days[i - 1].spawnIntervalStart, `day ${i + 1} starts things no oftener`);
    }
  });

  test('a new player has Monday open and nothing else', () => {
    const week = weekNow(readProgress(null));
    assert.deepEqual(week.map((d) => d.state), ['open', 'locked', 'locked', 'locked', 'locked']);
    assert.equal(dayToPlay(readProgress(null)), 'monday');
    assert.ok(canPlay(readProgress(null), 'monday'));
    assert.ok(!canPlay(readProgress(null), 'tuesday'));
    assert.ok(!canPlay(readProgress(null), 'someday'));
  });

  test('passing a day opens the next, and keeps the best grade it was passed with', () => {
    let progress = passDay(readProgress(null), 'monday', 'C');
    assert.deepEqual(weekNow(progress).slice(0, 2), [{ id: 'monday', state: 'passed', grade: 'C', star: false }, { id: 'tuesday', state: 'open', grade: null, star: false }]);
    assert.equal(dayToPlay(progress), 'tuesday');
    assert.ok(canPlay(progress, 'monday'), 'a day that has been passed can be played again');
    progress = passDay(progress, 'monday', 'A');
    assert.equal(progress.grades.monday, 'A');
    progress = passDay(progress, 'monday', 'D');
    assert.equal(progress.grades.monday, 'A', 'a worse grade does not replace a better one');
  });

  test('with every day there is passed, the rest of the week is coming soon', () => {
    let progress = readProgress(null);
    const made = DAY_IDS.filter((id) => dayOf(id));
    for (const id of made) progress = passDay(progress, id, 'B');
    const week = weekNow(progress);
    for (const day of week) assert.equal(day.state, dayOf(day.id) ? 'passed' : 'soon', day.id);
    assert.equal(dayToPlay(progress), made[made.length - 1]);
    const next = DAY_IDS[made.length];
    if (next) assert.ok(!canPlay(progress, next));
  });

  test('what was saved is read back, and nonsense is not', () => {
    const progress = passDay(passDay(readProgress(null), 'monday', 'B', true), 'tuesday', 'A');
    assert.deepEqual(readProgress(JSON.stringify(progress)), progress);
    const nothing = { grades: {}, stars: {} };
    assert.deepEqual(readProgress('not json'), nothing);
    assert.deepEqual(readProgress('[1,2]'), nothing);
    assert.deepEqual(readProgress('{"grades":7}'), nothing);
    // a day cannot have been passed before the one before it
    assert.deepEqual(readProgress('{"grades":{"tuesday":"A"}}'), nothing);
    assert.deepEqual(readProgress('{"grades":{"monday":"Z","tuesday":"A"}}'), nothing);
    // progress saved before there were gold stars has none; and a star is only a day's that has been passed
    assert.deepEqual(readProgress('{"grades":{"monday":"B"}}'), { grades: { monday: 'B' }, stars: {} });
    assert.deepEqual(readProgress('{"grades":{"monday":"B"},"stars":{"monday":1,"tuesday":true}}'), { grades: { monday: 'B' }, stars: {} });
    assert.deepEqual(readProgress('{"grades":{"monday":"B"},"stars":7}'), { grades: { monday: 'B' }, stars: {} });
  });

  test('a gold star is kept with the day, and is not lost by passing it again without one', () => {
    let progress = passDay(readProgress(null), 'monday', 'B');
    assert.deepEqual(weekNow(progress)[0], { id: 'monday', state: 'passed', grade: 'B', star: false });
    progress = passDay(progress, 'monday', 'C', true);
    assert.deepEqual(weekNow(progress)[0], { id: 'monday', state: 'passed', grade: 'B', star: true });
    progress = passDay(progress, 'monday', 'A', false);
    assert.deepEqual(weekNow(progress)[0], { id: 'monday', state: 'passed', grade: 'A', star: true });
    assert.equal(weekNow(progress)[1].star, false);
  });

  test('the classroom clock runs from 9:05 to 9:50 whatever the length of the day', () => {
    assert.deepEqual(clockAt(0, 180), { hours: 9, minutes: 5 });
    assert.deepEqual(clockAt(60, 180), { hours: 9, minutes: 20 });
    assert.deepEqual(clockAt(999, 180), { hours: 9, minutes: 50 });
  });
});

describe('a day of the week, by the rules', () => {
  test('Free Play has everything in it, and is no day at all', () => {
    const game = createGame({ rng: seeded(1) });
    assert.equal(game.day, null);
    for (const feature of ['solo', 'hangman', 'phone', 'pet', 'protest', 'gun', 'lightning', 'pit', 'alarm', 'tripleT']) assert.ok(has(game, feature), feature);
  });

  test('a day has its own numbers, whatever difficulty is chosen for Free Play', () => {
    const game = newDay(monday(), { difficulty: 'relaxed' });
    assert.equal(game.difficulty, 'standard');
    assert.equal(game.tuning.period, monday().tuning.period);
    assert.equal(game.tuning.gentleStart, false);
    assert.deepEqual(game.day.features, monday().features);
    assert.ok(has(game, 'solo'));
    assert.ok(!has(game, 'phone'));
  });

  test('the moment a student gets out, the day is lost, and the outcome names them', () => {
    const game = newDay(monday());
    actUp(game, 'benDover', 99.9);
    actUp(game, 'hughJass', 99);
    tick(game, 0.1);
    assert.equal(game.phase, 'over');
    assert.deepEqual(game.outcome, { won: false, reason: 'lost', id: 'benDover', how: 'escaped' });
    assert.equal(eventsOf(game, 'escaped').length, 1, 'nobody else goes after the day is lost');
    assert.ok(game.events.findIndex((e) => e.type === 'escaped') < game.events.findIndex((e) => e.type === 'over'));
  });

  test('in Free Play a student who gets out costs points, and the period goes on', () => {
    const game = createGame({ rng: seeded(1) });
    actUp(game, 'benDover', 99.9);
    tick(game, 0.1);
    assert.equal(game.students.benDover.escaped, true);
    assert.equal(game.phase, 'attendance');
  });

  test('the timeout corner is not losing a student', () => {
    const game = newDay(monday());
    actUp(game, 'benDover', 60);
    assert.ok(discipline(game, 'benDover', 'detention'));
    tick(game, 1);
    assert.notEqual(game.phase, 'over');
  });

  test('a day is passed at the bell with the roll taken, and there is no staying on', () => {
    const game = newDay(monday(), { tuning: QUIET });
    finishAttendance(game);
    for (let t = 0; t < game.tuning.period + 1 && game.phase !== 'over'; t += 0.5) tick(game, 0.5);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
    assert.equal(game.bell, null);
    assert.equal(eventsOf(game, 'bell').length, 0);
  });

  test('with only the clock running (Triple T has the room) the day still ends at its bell, passed if nobody got out', () => {
    const game = newDay(friday(), { tuning: QUIET });
    finishAttendance(game);
    // (he has laid somebody out: they are still in the room, which is what the day asks)
    noteLaidOut(game);
    for (let t = 0; t < game.tuning.period + 1 && game.phase !== 'over'; t += 0.5) runClock(game, 0.5);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
    assert.equal(wholeClass(game), false, 'no gold star for it');
    // (nobody who was booked for the day turned up while he had it)
    assert.equal(eventsOf(game, 'uninvited').length, 0);
  });

  test('a student a visitor throws out of a window is gone for the period: not an escape, so the day goes on, without its gold star', () => {
    const game = newDay(thursday(), { tuning: QUIET });
    finishAttendance(game);
    actUp(game, 'benDover', 40);
    assert.equal(throwOut(game, 'benDover'), true);
    const st = game.students.benDover;
    assert.deepEqual([st.removed, st.thrown, st.escaped, st.active], [true, true, false, false]);
    assert.deepEqual(eventsOf(game, 'thrownOut').map((e) => e.id), ['benDover']);
    assert.equal(eventsOf(game, 'escaped').length, 0);
    assert.notEqual(game.phase, 'over', 'the day is not lost by it');
    assert.deepEqual(thrownStudents(game), ['benDover']);
    assert.deepEqual(removedStudents(game), [], 'and he is not counted as sent to the office');
    assert.equal(wholeClass(game), false);
    // (nobody is thrown out twice, and nobody after the bell)
    assert.equal(throwOut(game, 'benDover'), false);
    for (let t = 0; t < game.tuning.period + 1 && game.phase !== 'over'; t += 0.5) tick(game, 0.5);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
    assert.equal(throwOut(game, 'steve'), false);
  });

  test('...and lost at the bell with the roll untaken', () => {
    const game = newDay(monday(), { tuning: QUIET });
    for (let t = 0; t < game.tuning.period + 1 && game.phase !== 'over'; t += 0.5) tick(game, 0.5);
    assert.equal(game.outcome.reason, 'attendance');
  });

  test('what a day does not have cannot be done that day', () => {
    const game = newDay(monday());
    assert.deepEqual(phoneLine(game, 1), { ok: false, reason: 'noLine' });
    assert.equal(phoneCall(game, 1), false);
    assert.equal(takeGun(game), false);
    game.stash.push('apple');
    assert.equal(petFood(game), null);
    assert.equal(feedPet(game), false);
    assert.equal(petFed(game, 'apple'), false);
    actUp(game, 'benDover', 50);
    const menu = disciplineMenu(game, 'benDover');
    assert.deepEqual([menu.principal.available, menu.principal.absent, menu.zap.available, menu.zap.absent], [false, true, false, true]);
    assert.equal(discipline(game, 'benDover', 'zap'), false);
    assert.equal(discipline(game, 'benDover', 'principal'), false);
    assert.ok(menu.talk.available && menu.detention.available);
  });

  test('in Free Play nothing is absent from the menu', () => {
    const game = createGame({ rng: seeded(1) });
    actUp(game, 'benDover', 50);
    const menu = disciplineMenu(game, 'benDover');
    assert.deepEqual([menu.principal.available, menu.principal.absent, menu.zap.available, menu.zap.absent], [true, false, true, false]);
  });

  test('a day can be lost by other ways of losing a student, when the day says so', () => {
    const everything = ['solo', 'hangman', 'phone', 'pet', 'protest', 'gun', 'lightning', 'pit', 'alarm', 'tripleT'];
    const strict = dayWith({ features: everything, lost: ['escaped', 'shot', 'eaten', 'sacrificed'] });

    let game = newDay(strict);
    assert.ok(takeGun(game));
    assert.equal(fire(game, 'benDover'), 'hit');
    assert.deepEqual(game.outcome, { won: false, reason: 'lost', id: 'benDover', how: 'shot' });

    game = newDay(strict);
    actUp(game, 'steve', 50);
    assert.ok(discipline(game, 'steve', 'principal'));
    assert.deepEqual(game.outcome, { won: false, reason: 'lost', id: 'steve', how: 'sacrificed' });

    game = newDay(strict);
    for (let i = 0; i < game.tuning.petFeeds; i++) petFed(game, 'apple');
    assert.ok(eatStudent(game, 'hughJass'));
    assert.deepEqual(game.outcome, { won: false, reason: 'lost', id: 'hughJass', how: 'eaten' });

    // ...and not when it does not: only the one who got out loses this day
    game = newDay(dayWith({ features: everything }));
    takeGun(game);
    fire(game, 'benDover');
    assert.notEqual(game.phase, 'over');
  });
});

describe('the owner’s ruling: only getting out loses a day', () => {
  const everything = ['solo', 'hangman', 'phone', 'pet', 'protest', 'gun', 'lightning', 'pit', 'alarm', 'tripleT'];

  test('every day there is, is lost by a student getting out and by nothing else', () => {
    for (const id of DAY_IDS) if (dayOf(id)) assert.deepEqual(dayOf(id).lost, ['escaped'], id);
  });

  test('no day of the week has the pistol reloaded: Free Play does', () => {
    for (const id of DAY_IDS) if (dayOf(id)) assert.ok(!dayOf(id).features.includes('reload'), id);
    const free = createGame({ rng: seeded(1) });
    assert.ok(has(free, 'reload'));
    takeGun(free);
    fire(free, null);
    assert.equal(handOutGun(free), true);
    assert.equal(reloadGun(free), true);
    assert.equal(free.gun.rounds, free.tuning.gunRounds);
  });

  test('on a day the pistol has six rounds for the day, and the man outside does not reload it', () => {
    const game = newDay(dayWith({ features: everything }), { tuning: QUIET });
    assert.ok(takeGun(game));
    assert.equal(game.gun.rounds, 6);
    for (let i = 0; i < 6; i++) assert.equal(fire(game, null), 'missed');
    assert.equal(handOutGun(game), false, 'it is not handed out to be reloaded');
    assert.equal(game.gunAway, false);
    assert.equal(fire(game, null), 'empty');
    assert.equal(game.gun.rounds, 0);
    assert.notEqual(game.phase, 'over');
  });

  test('a student shot, eaten or sent to the principal does not lose the day: they cost it its gold star', () => {
    const day = dayWith({ features: everything });
    let game = newDay(day, { tuning: QUIET });
    assert.equal(wholeClass(game), true);
    takeGun(game);
    assert.equal(fire(game, 'benDover'), 'hit');
    assert.notEqual(game.phase, 'over');
    assert.equal(wholeClass(game), false);

    game = newDay(day, { tuning: QUIET });
    actUp(game, 'steve', 50);
    discipline(game, 'steve', 'principal');
    assert.notEqual(game.phase, 'over');
    assert.equal(wholeClass(game), false);

    game = newDay(day, { tuning: QUIET });
    for (let i = 0; i < game.tuning.petFeeds; i++) petFed(game, 'apple');
    eatStudent(game, 'hughJass');
    assert.notEqual(game.phase, 'over');
    assert.equal(wholeClass(game), false);
  });

  test('...and so does one laid out by Triple T, or a class taken up by a saucer; the timeout corner does not', () => {
    let game = newDay(monday(), { tuning: QUIET });
    noteLaidOut(game);
    assert.equal(wholeClass(game), false);

    game = newDay(monday(), { tuning: QUIET });
    noteVisitor(game, 'aliens');
    assert.equal(wholeClass(game), false);

    game = newDay(monday(), { tuning: QUIET });
    actUp(game, 'benDover', 60);
    discipline(game, 'benDover', 'detention');
    assert.equal(wholeClass(game), true);
  });

  test('a day passed by a careful player has its star', () => {
    const game = newDay(monday(), { tuning: QUIET });
    finishAttendance(game);
    for (let t = 0; t < game.tuning.period + 1 && game.phase !== 'over'; t += 0.5) tick(game, 0.5);
    assert.deepEqual([game.outcome.won, wholeClass(game)], [true, true]);
  });
});

describe('what is in each day', () => {
  const dayHas = (feature) => DAY_IDS.filter((id) => dayOf(id).features.includes(feature));

  test('the whole week can be played', () => {
    for (const id of DAY_IDS) assert.ok(dayOf(id), id);
  });

  test('what is in the room stays in it for the rest of the week; what is on the plan is the day’s own', () => {
    assert.deepEqual(dayHas('phone'), ['tuesday', 'wednesday', 'thursday', 'friday']);
    assert.deepEqual(dayHas('pet'), ['wednesday', 'thursday', 'friday']);
    assert.deepEqual(dayHas('notes'), ['wednesday', 'thursday', 'friday']);
    assert.deepEqual(dayHas('desk'), ['wednesday', 'thursday', 'friday']);
    assert.deepEqual(dayHas('protest'), ['thursday', 'friday']);
    assert.deepEqual(dayHas('gun'), ['thursday', 'friday']);
    assert.deepEqual(dayHas('lightning'), ['thursday', 'friday']);
    for (const only of ['pit', 'alarm', 'tripleT']) assert.deepEqual(dayHas(only), ['friday'], only);
    assert.deepEqual(dayHas('solo'), ['monday']);
    assert.deepEqual(dayHas('hangman'), ['wednesday', 'friday']);
  });

  test('the phone has the lines the day has: food from Tuesday, the speaker from Thursday, all four on Friday', () => {
    const lines = (day) => [1, 2, 3, 4, 5, 6].map((line) => { const r = phoneLine(newDay(day), line); return r.ok ? 'ok' : r.reason; });
    assert.deepEqual(lines(monday()), ['noLine', 'noLine', 'noLine', 'noLine', 'noLine', 'noLine']);
    assert.deepEqual(lines(tuesday()), ['noLine', 'booked', 'noLine', 'noLine', 'noLine', 'noLine']);
    assert.deepEqual(lines(wednesday()), ['noLine', 'ok', 'noLine', 'noLine', 'noLine', 'noLine']);
    assert.deepEqual(lines(thursday()), ['booked', 'ok', 'noLine', 'noLine', 'noLine', 'noLine']);
    assert.deepEqual(lines(friday()), ['ok', 'ok', 'ok', 'ok', 'noLine', 'noLine']);
    // (in Free Play all six answer to the rules; which of them anybody is at the other end of is the phone's business)
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((line) => phoneLine(createGame({ rng: seeded(1) }), line).ok), [true, true, true, true, true, true]);
  });

  test('a note is read out, and a student called to the desk, from Wednesday', () => {
    for (const [day, there] of [[monday(), false], [tuesday(), false], [wednesday(), true]]) {
      const game = newDay(day, { tuning: QUIET });
      actUp(game, 'dixieNormous', 40); // (she is the one who passes notes)
      const menu = disciplineMenu(game, 'dixieNormous');
      assert.deepEqual([menu.read.available, menu.read.absent], [there, !there], day.id);
      assert.equal(discipline(game, 'dixieNormous', 'read'), there, day.id);
      assert.equal(has(game, 'desk'), there, day.id);
    }
    const free = createGame({ rng: seeded(1) });
    actUp(free, 'dixieNormous', 40);
    assert.deepEqual([disciplineMenu(free, 'dixieNormous').read.available, disciplineMenu(free, 'dixieNormous').read.absent], [true, false]);
  });
});

describe('Wednesday, by the rules', () => {
  test('a right letter at hangman calms the room, and a wrong one winds it up', () => {
    const game = newDay(wednesday(), { tuning: QUIET });
    finishAttendance(game);
    actUp(game, 'benDover', 50);
    actUp(game, 'steve', 8);
    guessed(game, true);
    assert.equal(game.students.benDover.escalation, 50 - game.tuning.hangmanRight);
    assert.equal(game.students.steve.active, false, 'one who had less in them than that has stopped');
    guessed(game, false);
    assert.equal(game.students.benDover.escalation, 50 - game.tuning.hangmanRight + game.tuning.hangmanWrong);
    assert.equal(game.students.mikeHunt.active, false, 'a wrong letter sets nobody off who was behaving');
  });

  test('in Free Play a letter is only a letter', () => {
    const game = createGame({ rng: seeded(1), tuning: QUIET });
    finishAttendance(game);
    actUp(game, 'benDover', 50);
    guessed(game, true);
    guessed(game, false);
    assert.equal(game.students.benDover.escalation, 50);
  });

  test('nothing sets off a student with a hand up for a guess', () => {
    const hands = ['dixieNormous', 'benDover', 'moeLester', 'steve', 'hughJass', 'mikeHunt'];
    // (nobody gets any worse in this one: it is about who starts)
    const game = newDay(wednesday(), { tuning: { throwChanceAttendance: 0, throwChanceLesson: 0, rateScale: 0 } });
    finishAttendance(game);
    setHands(game, hands);
    run(game, 90);
    const started = eventsOf(game, 'activate').map((e) => e.id);
    assert.ok(started.length >= 2, `only ${started.length} started anything`);
    for (const id of started) assert.ok(!hands.includes(id), `${id} started something with a hand up`);
    // ...and in Free Play a hand in the air is no protection
    const free = createGame({ rng: seeded(1), tuning: { throwChanceAttendance: 0, throwChanceLesson: 0 } });
    finishAttendance(free);
    setHands(free, hands);
    run(free, 115);
    assert.ok(eventsOf(free, 'activate').some((e) => hands.includes(e.id)));
  });

  test('the class stops to watch the pet eat; one feed too many and it is out', () => {
    const game = newDay(wednesday(), { tuning: QUIET });
    finishAttendance(game);
    actUp(game, 'benDover', 30);
    assert.ok(petFed(game, 'apple'));
    assert.ok(hushed(game));
    run(game, game.tuning.petHush - 1);
    assert.equal(game.students.benDover.escalation, 30, 'nobody gets worse while it eats');
    run(game, 2);
    assert.ok(!hushed(game));
    assert.ok(game.students.benDover.escalation > 30);
    for (let i = 1; i < game.tuning.petFeeds; i++) petFed(game, 'apple');
    assert.equal(game.pet.state, 'loose');
    // an eaten student is not a lost day
    assert.ok(eatStudent(game, 'hughJass'));
    assert.notEqual(game.phase, 'over');
    // in Free Play nobody stops for it
    const free = createGame({ rng: seeded(1), tuning: QUIET });
    petFed(free, 'apple');
    assert.ok(!hushed(free));
  });

  test('a student at the teacher’s desk gets no worse, and so cannot bolt', async () => {
    const { summon } = await import('../../src/rules.js');
    const game = newDay(wednesday(), { tuning: QUIET });
    finishAttendance(game);
    actUp(game, 'benDover', 95);
    assert.ok(summon(game, 'benDover'));
    run(game, 30);
    assert.equal(game.students.benDover.escaped, false);
    assert.notEqual(game.phase, 'over');
  });

  test('food can be sent for on Wednesday, and nobody is booked', () => {
    const game = newDay(wednesday(), { tuning: QUIET });
    assert.ok(phoneCall(game, 2));
    run(game, game.tuning.phoneArrives + 0.5);
    assert.deepEqual(eventsOf(game, 'visitArrived').map((e) => [e.line, !!e.booked]), [[2, false]]);
  });
});

describe('Thursday, by the rules', () => {
  test('the crowd drowns the teacher’s voice: a name carries less far the more of it is in the room', () => {
    const far = TUNING.hearQuiet - 0.3;
    const heard = (day, din) => {
      const game = day ? newDay(day, { tuning: QUIET }) : createGame({ rng: seeded(1), tuning: QUIET });
      tick(game, 0.1, { din });
      game.attendance.callReadyAt = 0;
      return callName(game, 'mikeHunt', far);
    };
    assert.equal(heard(thursday(), 0), 'present');
    assert.equal(heard(thursday(), 0.4), 'unheard');
    assert.equal(heard(thursday(), 1), 'unheard');
    // nearer, she hears it over shut windows, and not over an open one
    const near = TUNING.hearQuiet * (1 - thursday().tuning.dinDeafens * 0.7);
    const at = (din) => { const game = newDay(thursday(), { tuning: QUIET }); tick(game, 0.1, { din }); game.attendance.callReadyAt = 0; return callName(game, 'mikeHunt', near); };
    assert.deepEqual([at(0.4), at(1)], ['present', 'unheard']);
    // in Free Play the crowd is only a noise
    assert.equal(heard(null, 1), 'present');
    assert.equal(heard(monday(), 1), 'present');
  });

  test('each burst of gunfire outside jolts whoever is acting up', () => {
    const game = newDay(thursday(), { tuning: QUIET });
    finishAttendance(game);
    actUp(game, 'benDover', 40);
    jolt(game);
    assert.equal(game.students.benDover.escalation, 40 + game.tuning.volleyBump);
    assert.equal(game.students.steve.active, false);
    assert.equal(eventsOf(game, 'jolt').length, 1);
    const free = createGame({ rng: seeded(1), tuning: QUIET });
    actUp(free, 'benDover', 40);
    jolt(free);
    assert.deepEqual([free.students.benDover.escalation, eventsOf(free, 'jolt').length], [40, 0]);
  });

  test('the speaker is booked, and comes by himself; lightning is on the menu and the principal is not', () => {
    const game = newDay(thursday(), { tuning: QUIET });
    const [booked] = thursday().scheduled;
    run(game, booked.at + 0.5);
    assert.deepEqual(eventsOf(game, 'visitArrived').map((e) => [e.line, e.booked]), [[1, true]]);
    actUp(game, 'benDover', 50);
    const menu = disciplineMenu(game, 'benDover');
    assert.deepEqual([menu.zap.available, menu.zap.absent, menu.principal.absent], [true, false, true]);
    assert.ok(takeGun(game));
  });
});

describe('Friday, by the rules', () => {
  test('Triple T is coming, whoever does or does not say his name: once, at his time, whatever the phone is doing', () => {
    const game = newDay(friday(), { tuning: QUIET });
    const [due] = friday().scheduled;
    assert.ok('who' in due && due.who === 'tripleT');
    run(game, due.at - 4);
    assert.ok(phoneCall(game, 3));
    run(game, 3);
    assert.equal(eventsOf(game, 'uninvited').length, 0);
    run(game, 2);
    assert.deepEqual(eventsOf(game, 'uninvited').map((e) => e.who), ['tripleT']);
    run(game, 30);
    assert.equal(eventsOf(game, 'uninvited').length, 1);
    // (no other day has him)
    for (const day of [monday(), tuesday(), wednesday(), thursday()]) assert.ok(!day.scheduled.some((b) => 'who' in b), day.id);
  });

  test('he leaves whoever he was near acting up, short of walking out, after a moment in which nobody moves', () => {
    const game = newDay(friday(), { tuning: QUIET });
    finishAttendance(game);
    const t = game.tuning;
    actUp(game, 'gabeIches', 5);
    discipline(game, 'gabeIches', 'detention');
    actUp(game, 'hughJass', 90);
    rattle(game, { benDover: 2, steve: 60, hughJass: 3, gabeIches: 10, mikeHunt: 0 });
    assert.deepEqual([game.students.benDover.active, game.students.benDover.escalation], [true, 2 * t.rattleRate]);
    assert.deepEqual([game.students.steve.active, game.students.steve.escalation], [true, t.rattleMost]);
    assert.ok(t.rattleMost < t.warnAt, 'nobody is sent straight for an exit');
    assert.equal(game.students.hughJass.escalation, 90, 'one who was further gone than that is no better for it');
    assert.equal(game.students.gabeIches.active, false, 'the timeout corner is out of it');
    assert.equal(game.students.mikeHunt.active, false);
    assert.equal(game.phase, 'lesson');
    assert.ok(hushed(game));
    run(game, t.rattleBreath - 0.5);
    assert.equal(game.students.benDover.escalation, 2 * t.rattleRate);
    run(game, 3);
    assert.ok(game.students.benDover.escalation > 2 * t.rattleRate);
  });

  test('in Free Play he leaves nothing behind him that he did not before', () => {
    const game = createGame({ rng: seeded(1), tuning: QUIET });
    finishAttendance(game);
    rattle(game, { benDover: 5 });
    assert.equal(game.students.benDover.active, false);
    assert.ok(!hushed(game));
    assert.equal(game.tuning.tripleTStays, 0);
  });

  test('everything is on the menu, and neither the pit nor the pistol loses the day', () => {
    const game = newDay(friday(), { tuning: QUIET });
    finishAttendance(game);
    actUp(game, 'benDover', 50);
    const menu = disciplineMenu(game, 'benDover');
    assert.deepEqual([menu.principal.available, menu.zap.available], [true, true]);
    assert.ok(discipline(game, 'benDover', 'principal'));
    assert.ok(takeGun(game));
    assert.equal(fire(game, 'steve'), 'hit');
    assert.equal(handOutGun(game), false);
    assert.equal(game.phase, 'lesson');
    assert.equal(wholeClass(game), false);
  });
});

describe('Tuesday, by the rules', () => {
  test('lunch is booked: it turns up on time, without a call, and cannot be sent for', () => {
    const game = newDay(tuesday(), { tuning: QUIET });
    const [booked] = tuesday().scheduled;
    assert.deepEqual(phoneLine(game, booked.line), { ok: false, reason: 'booked' });
    // (the other lines are not connected on a Tuesday)
    for (const line of [1, 3, 4]) assert.deepEqual(phoneLine(game, line), { ok: false, reason: 'noLine' });
    run(game, booked.at - 1);
    assert.equal(game.phone.visit, null);
    run(game, 1.5);
    assert.equal(game.phone.visit, booked.line);
    assert.deepEqual(eventsOf(game, 'visitArrived').map((e) => [e.line, e.booked]), [[booked.line, true]]);
    assert.equal(eventsOf(game, 'phoneCalled').length, 0);
    // once it has been, it has been: the line is used, like one that was called
    visitOver(game);
    assert.deepEqual(phoneLine(game, booked.line), { ok: false, reason: 'used' });
    run(game, 20);
    assert.equal(eventsOf(game, 'visitArrived').length, 1);
  });

  test('whoever is booked waits for whoever the phone has already brought', () => {
    // (Thursday: the speaker is booked, and food can be sent for)
    const game = newDay(thursday(), { tuning: QUIET });
    const [booked] = thursday().scheduled;
    run(game, booked.at - 3);
    assert.ok(phoneCall(game, 2));
    run(game, 10);
    assert.equal(game.phone.visit, 2);
    assert.equal(eventsOf(game, 'visitArrived').length, 1);
    visitOver(game);
    run(game, 0.2);
    assert.equal(game.phone.visit, booked.line);
  });

  test('the room stinks, and nobody can sit still: shut windows keep it in, an open one clears it', () => {
    const game = newDay(tuesday(), { tuning: { ...QUIET, gasDelay: 0.5 } });
    finishAttendance(game);
    openBuffet(game);
    for (const id of ['dixieNormous', 'benDover', 'moeLester', 'mikeHunt', 'hughJass']) eat(game, id);
    const before = escalationRate(game, 'steve');
    run(game, 20);
    assert.ok(game.haze > 0.5, `haze ${game.haze.toFixed(2)}`);
    const thick = escalationRate(game, 'steve');
    assert.ok(thick > before * 1.5, `${before} to ${thick}`);
    run(game, 6, { open: 1 });
    assert.ok(game.haze < 0.25, `haze ${game.haze.toFixed(2)} after airing`);
    assert.ok(escalationRate(game, 'steve') < thick * 0.7);
  });

  test('in Free Play the same food makes nobody any more restless than it did', () => {
    const game = createGame({ rng: seeded(1), tuning: { firstSpawnDelay: Infinity, gasDelay: 0.5 } });
    finishAttendance(game);
    for (const id of ['dixieNormous', 'benDover', 'moeLester', 'mikeHunt', 'hughJass']) eat(game, id);
    const before = escalationRate(game, 'steve');
    run(game, 20);
    assert.equal(game.haze, 0);
    assert.equal(escalationRate(game, 'steve'), before);
  });
});

// Balance. Three players: the first-timer of the balance tests; a middling one, slower at
// everything; and one who does nothing at all.
//  - Monday: the first-timer passes it nearly every time, the middling player about six times in
//    seven; doing nothing loses it, every time, long before the bell.
//  - Tuesday: harder than Monday for both, and still passed more often than not by the middling
//    player, provided the windows are opened: with them shut, even the first-timer loses it more
//    often than not.
describe('the days are the right amount of trouble', () => {
  const SEEDS = 60;
  const MIDDLING = { reaction: 3.5, aim: 1.2, pathFactor: 1.4, sayName: 3, misheard: 0.25, takeIn: 2 };

  function passRate(day, bot = {}, room = null) {
    let passed = 0;
    const losses = {};
    for (let seed = 1; seed <= SEEDS; seed++) {
      const game = newDay(day, { seed });
      const outcome = playWell(game, { botSeed: seed, ...bot, ...(room ? { room: room(seed) } : {}) });
      if (outcome.won) passed++;
      else losses[outcome.reason] = (losses[outcome.reason] || 0) + 1;
    }
    return { rate: passed / SEEDS, losses };
  }
  const pct = (rate) => Math.round(rate * 100) + '%';

  test('Monday: an attentive player passes it, a middling one mostly does', () => {
    const first = passRate(monday()), middling = passRate(monday(), MIDDLING);
    assert.ok(first.rate >= 0.95, `the first-timer passed ${pct(first.rate)}, lost ${JSON.stringify(first.losses)}`);
    assert.ok(middling.rate >= 0.7 && middling.rate <= 0.95, `the middling player passed ${pct(middling.rate)}, lost ${JSON.stringify(middling.losses)}`);
  });

  test('Monday: doing nothing loses it every time, well before the bell', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const game = newDay(monday(), { seed });
      run(game, game.tuning.period + 5);
      assert.equal(game.outcome && game.outcome.reason, 'lost', `seed ${seed}`);
      assert.ok(game.elapsed <= game.tuning.period / 2, `seed ${seed}: nobody had gone until ${game.elapsed.toFixed(0)} s`);
    }
  });

  test('Tuesday: harder than Monday, and still passed by a player who opens a window', () => {
    const first = passRate(tuesday(), {}, () => fiestaRoom()), middling = passRate(tuesday(), MIDDLING, () => fiestaRoom());
    const monMiddling = passRate(monday(), MIDDLING);
    assert.ok(first.rate >= 0.85, `the first-timer passed ${pct(first.rate)}, lost ${JSON.stringify(first.losses)}`);
    assert.ok(middling.rate >= 0.4 && middling.rate <= 0.8, `the middling player passed ${pct(middling.rate)}, lost ${JSON.stringify(middling.losses)}`);
    assert.ok(middling.rate < monMiddling.rate, `Tuesday ${pct(middling.rate)}, Monday ${pct(monMiddling.rate)}`);
  });

  test('Tuesday: with the windows left shut, the room wins', () => {
    const shut = passRate(tuesday(), {}, () => fiestaRoom({ airs: false }));
    const aired = passRate(tuesday(), {}, () => fiestaRoom());
    assert.ok(shut.rate <= 0.6, `passed ${pct(shut.rate)} with the windows shut`);
    assert.ok(shut.rate <= aired.rate - 0.3, `shut ${pct(shut.rate)}, aired ${pct(aired.rate)}`);
  });

  test('Wednesday, Thursday and Friday: each passed by an attentive player, and each harder on a middling one than Monday', () => {
    const monMiddling = passRate(monday(), MIDDLING).rate;
    /** @type {[string, import('../../src/week.js').Day, number, number, number][]} the day, and the least the first-timer and the least and most the middling player should pass */
    const wanted = [['Wednesday', wednesday(), 0.85, 0.3, 0.7], ['Thursday', thursday(), 0.8, 0.25, 0.65], ['Friday', friday(), 0.75, 0.08, 0.45]];
    for (const [name, day, least, low, high] of wanted) {
      const first = passRate(day, {}, (seed) => dayRoom({ seed })), middling = passRate(day, MIDDLING, (seed) => dayRoom({ seed }));
      assert.ok(first.rate >= least, `${name}: the first-timer passed ${pct(first.rate)}, lost ${JSON.stringify(first.losses)}`);
      assert.ok(middling.rate >= low && middling.rate <= high, `${name}: the middling player passed ${pct(middling.rate)}, lost ${JSON.stringify(middling.losses)}`);
      assert.ok(middling.rate < monMiddling, `${name} ${pct(middling.rate)}, Monday ${pct(monMiddling)}`);
    }
  });

  test('Friday is the hardest day of the week for a middling player', () => {
    const rates = [wednesday(), thursday(), friday()].map((day) => passRate(day, MIDDLING, (seed) => dayRoom({ seed })).rate);
    assert.ok(rates[2] < rates[0] && rates[2] < rates[1], rates.map(pct).join(', '));
  });

  test('doing nothing loses every day of the week, well before its bell', () => {
    for (const day of [tuesday(), wednesday(), thursday(), friday()]) {
      for (let seed = 1; seed <= 20; seed++) {
        const game = newDay(day, { seed });
        const room = dayRoom({ seed });
        for (let t = 0; t < day.tuning.period + 5 && game.phase !== 'over'; t += 0.1) run(game, 0.1, room(game, 0.1));
        assert.equal(game.outcome && game.outcome.reason, 'lost', `${day.id}, seed ${seed}`);
        assert.ok(game.elapsed <= day.tuning.period / 2, `${day.id}, seed ${seed}: nobody had gone until ${game.elapsed.toFixed(0)} s`);
      }
    }
  });

  test('Friday: Triple T comes in every one of those days that lasts long enough, and somebody is the worse for it', () => {
    let came = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const game = newDay(friday(), { seed });
      playWell(game, { botSeed: seed, room: dayRoom({ seed }) });
      const due = friday().scheduled[0].at;
      if (game.elapsed <= due + 1) continue;
      came++;
      assert.equal(eventsOf(game, 'uninvited').length, 1, `seed ${seed}`);
      assert.equal(wholeClass(game), false, `seed ${seed}: a gold star, with two of them laid out`);
    }
    assert.ok(came >= 10, `he came in only ${came} of 20`);
  });

  test('Tuesday: lunch arrives in every one of those days that lasts long enough to see it', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const game = newDay(tuesday(), { seed });
      playWell(game, { botSeed: seed, room: fiestaRoom() });
      if (game.elapsed > tuesday().scheduled[0].at + 1) assert.equal(eventsOf(game, 'visitArrived').length, 1, `seed ${seed}`);
    }
  });
});

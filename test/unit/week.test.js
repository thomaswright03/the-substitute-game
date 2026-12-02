// The school week: what a day is (week.js), what the rules make of one (rules.js), and whether
// the days that can be played are the right amount of trouble (the simulated players of bot.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, discipline, disciplineMenu, eat, eatStudent, escalationRate, feedPet, fire, handOutGun, has, noteLaidOut, noteVisitor,
  openBuffet, petFed, petFood, phoneCall, phoneLine, reloadGun, takeGun, tick, visitOver, wholeClass,
} from '../../src/rules.js';
import { DAYS, DAY_IDS, canPlay, clockAt, dayOf, dayToPlay, passDay, readProgress, weekNow } from '../../src/week.js';
import { TUNING } from '../../src/data.js';
import { eventsOf, finishAttendance, run, seeded } from './helpers.js';
import { playWell } from './bot.js';
import { fiestaRoom } from './room.js';

const monday = () => /** @type {import('../../src/week.js').Day} */ (DAYS.monday);
const tuesday = () => /** @type {import('../../src/week.js').Day} */ (DAYS.tuesday);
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
        assert.ok(day.features.includes('phone'), `${id}: somebody is booked on a line of a phone that is not there`);
      }
    }
  });

  test('each day is more restless than the one before', () => {
    const days = DAY_IDS.map(dayOf).filter(Boolean).map((day) => ({ ...TUNING, ...day.tuning }));
    for (let i = 1; i < days.length; i++) {
      assert.ok(days[i].rateScale > days[i - 1].rateScale, `day ${i + 1} escalates no faster`);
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

describe('Tuesday, by the rules', () => {
  test('lunch is booked: it turns up on time, without a call, and cannot be sent for', () => {
    const game = newDay(tuesday(), { tuning: QUIET });
    const [booked] = tuesday().scheduled;
    assert.deepEqual(phoneLine(game, booked.line), { ok: false, reason: 'booked' });
    assert.deepEqual(phoneLine(game, 1), { ok: true });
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
    const game = newDay(tuesday(), { tuning: QUIET });
    const [booked] = tuesday().scheduled;
    run(game, booked.at - 3);
    assert.ok(phoneCall(game, 1));
    run(game, 10);
    assert.equal(game.phone.visit, 1);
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
      const outcome = playWell(game, { botSeed: seed, ...bot, ...(room ? { room: room() } : {}) });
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

  test('Tuesday: lunch arrives in every one of those days that lasts long enough to see it', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const game = newDay(tuesday(), { seed });
      playWell(game, { botSeed: seed, room: fiestaRoom() });
      if (game.elapsed > tuesday().scheduled[0].at + 1) assert.equal(eventsOf(game, 'visitArrived').length, 1, `seed ${seed}`);
    }
  });
});

// The school week: the start menu's two ways in, a day lost the moment a student gets out, a
// day passed opening the next, and what is (and is not) in the room on each day.
import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, hooks, noShippedVoices, openGame, startRound, watchPage } from './helpers.js';

// The menu on the School Week, as a first visit finds it (the other specs open it on Free Play).
async function openWeek(page) {
  await page.addInitScript(() => { if (localStorage.getItem('substitute.mode') === null) localStorage.setItem('substitute.mode', 'week'); });
  await openGame(page);
}

async function startDay(page, day) {
  await expect(page.locator('#weekStartBtn')).toContainText(day);
  await page.locator('#weekStartBtn').click();
  await expect(page.locator('#startOverlay')).toBeHidden();
  await page.waitForFunction(() => window.__substitute && window.__substitute.running);
}

// Everybody answers their name, and nobody starts anything: the day is the test's to run.
function settle(page) {
  return hooks(page, (s) => {
    s.game.spawnTimer = Infinity;
    s.game.tuning.spawnIntervalStart = Infinity;
    s.game.tuning.throwChanceAttendance = 0;
    s.game.tuning.throwChanceLesson = 0;
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
  });
}

const days = (page) => page.locator('#weekDays .weekDay').evaluateAll((tiles) => tiles.map((t) => t.className.replace('weekDay ', '') + ':' + t.textContent));

test('a first visit opens on the School Week, with Monday open and the rest of it locked', async ({ page }) => {
  const problems = watchPage(page);
  await page.addInitScript(() => localStorage.setItem('substitute.quality', 'minimum'));
  await page.goto('/?test');
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('#modeWeek')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#weekPane')).toBeVisible();
  await expect(page.locator('#freePane')).toBeHidden();
  await expect(page.locator('#startBtn')).toBeHidden();
  await expect(page.locator('#weekStartBtn')).toBeFocused();
  await expect(page.locator('#weekStartBtn')).toHaveText(/Start Monday/);
  expect(await days(page)).toEqual(['open:MonOpen', 'locked:TueLocked', 'locked:WedLocked', 'locked:ThuLocked', 'locked:FriLocked']);

  // a locked day says what it is waiting for, and cannot be started
  await page.locator('#weekDays [data-day="tuesday"]').click();
  await expect(page.locator('#weekBlurb')).toHaveText('Get through Monday first.');
  await expect(page.locator('#weekStartBtn')).toBeDisabled();
  expect(problems.errors).toEqual([]);
});

test('Free Play is one click away whatever the week has got to, and is the game as it was', async ({ page }) => {
  await openWeek(page);
  await page.locator('#modeFree').click();
  await expect(page.locator('#freePane')).toBeVisible();
  await expect(page.locator('#weekPane')).toBeHidden();
  await expect(page.locator('#weekStartBtn')).toBeHidden();
  await expect(page.locator('input[name="difficulty"][value="relaxed"]')).toBeChecked();
  await startRound(page);
  const room = await hooks(page, (s) => ({
    day: s.game.day,
    period: s.game.tuning.period,
    phone: s.scene.getObjectByName('deskPhone').visible,
    crowd: s.scene.getObjectByName('protest').children.filter((c) => c.type === 'Group').every((c) => c.visible),
    lines: s.phone().lines.filter((l) => l.can).length,
  }));
  expect(room).toEqual({ day: null, period: 240, phone: true, crowd: true, lines: 4 });
  // a student who gets out costs points, and the period goes on
  await hooks(page, (s) => { s.game.spawnTimer = Infinity; });
  await activate(page, 'benDover', 99.9);
  await page.waitForFunction(() => window.__substitute.game.students.benDover.escaped);
  expect(await hooks(page, (s) => s.game.phase)).toBe('attendance');
  // ...and the menu comes back to Free Play, since that is what was chosen
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('#modeFree')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#startBtn')).toBeFocused();
});

test('Monday: only what Monday has is in the room, and the day is lost the moment a student gets out', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchPage(page);
  await openWeek(page);
  await startDay(page, 'Monday');
  const room = await hooks(page, (s) => ({
    day: s.game.day.id,
    period: s.game.tuning.period,
    phone: s.scene.getObjectByName('deskPhone').visible,
    crowd: s.scene.getObjectByName('protest').children.filter((c) => c.type === 'Group').some((c) => c.visible),
    crowdHeard: s.crowd().gain,
  }));
  expect(room).toEqual({ day: 'monday', period: 180, phone: false, crowd: false, crowdHeard: 0 });

  // the regular teacher's checklist says what there is today, and what the week is about
  await page.keyboard.press('c');
  await expect(page.locator('#checklist')).toHaveClass(/\bup\b/);
  await expect(page.locator('#checklistList')).toContainText('Let Steve perform his flute solo');
  await expect(page.locator('#checklistList')).toContainText('Nobody leaves the room before the bell. Nobody.');
  await expect(page.locator('#checklistList')).not.toContainText('lightning');
  await expect(page.locator('#checklistList')).not.toContainText('protesters');
  await expect(page.locator('#checklistList')).not.toContainText('hangman');
  await expect(page.locator('#checklistList')).not.toContainText('Emergency code');
  await expect(page.locator('#checklistLoud')).toHaveText('DO NOT LET ANYONE LEAVE');
  await page.keyboard.press('c');
  await expect(page.locator('#checklist')).not.toHaveClass(/\bup\b/);

  // what Monday has no use for is not on the menu
  await activate(page, 'steve', 30);
  await hooks(page, (s) => { s.game.spawnTimer = Infinity; s.game.tuning.rateScale = 0; });
  expect(await hooks(page, (s) => { const m = s.rules.disciplineMenu(s.game, 'steve'); return [m.talk.available, m.detention.available, m.principal.absent, m.zap.absent]; })).toEqual([true, true, true, true]);

  // somebody gets out: the class watches them go, and then the day is over
  await activate(page, 'benDover', 99.9);
  await hooks(page, (s) => { s.game.tuning.rateScale = 1; });
  await page.waitForFunction(() => window.__substitute.game.phase === 'over');
  expect(await hooks(page, (s) => s.game.outcome)).toEqual({ won: false, reason: 'lost', id: 'benDover', how: 'escaped' });
  await expect(page.locator('#log')).toContainText('Ben Dover is out of the room. That is the day gone.');
  await expect(page.locator('#endOverlay')).toBeHidden();
  await expect(page.locator('#endOverlay')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#endKicker')).toHaveText('Monday · Day Lost');
  await expect(page.locator('#endTitle')).toHaveText('Ben Dover Got Out');
  await expect(page.locator('#reportCard')).toBeHidden();
  await expect(page.locator('#endNextBtn')).toBeHidden();
  await expect(page.locator('#endStar')).toBeHidden();
  await expect(page.locator('#restartBtn')).toHaveText(/Try Monday again/);
  expect(await page.evaluate(() => localStorage.getItem('substitute.week'))).toBe(null);

  // "Try Monday again" is Monday again, from the first bell
  await page.locator('#breakdown').press('Escape');
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running && window.__substitute.game.phase === 'attendance');
  expect(await hooks(page, (s) => [s.game.day.id, s.game.students.benDover.escaped, Math.round(s.game.elapsed)])).toEqual(['monday', false, 0]);
  expect(problems.errors).toEqual([]);
});

test('a day passed opens the next: Monday to Tuesday, where lunch is booked and the phone is on the desk', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchPage(page);
  await openWeek(page);
  await startDay(page, 'Monday');
  await settle(page);
  // the bell ends the day: nobody is asked whether they are staying
  await hooks(page, (s) => s.fastForward(200));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#bellOverlay')).toBeHidden();
  await expect(page.locator('#endKicker')).toHaveText('Monday · Bell Rings · 9:50');
  await expect(page.locator('#reportCard')).toBeVisible();
  await expect(page.locator('#endBest')).toContainText('Best on Monday: A');
  await expect(page.locator('#endNextBtn')).toHaveText(/On to Tuesday/);
  await expect(page.locator('#restartBtn')).toHaveText(/Play Monday again/);
  // nobody left, and nobody was hurt: the day has its gold star
  await expect(page.locator('#endStar')).toHaveText('★ Gold star: all eight still in the room, and not a mark on any of them.');
  expect(await page.evaluate(() => localStorage.getItem('substitute.week'))).toBe('{"grades":{"monday":"A"},"stars":{"monday":true}}');
  // (Free Play's best grade is its own)
  expect(await page.evaluate(() => [localStorage.getItem('substitute_best_grade'), localStorage.getItem('substitute_best_grade_relaxed')])).toEqual([null, null]);

  await page.locator('#breakdown').press('Escape');
  await expect(page.locator('#endNextBtn')).toBeFocused();
  await page.locator('#endNextBtn').click();
  await page.waitForFunction(() => window.__substitute.running && window.__substitute.game.day.id === 'tuesday');
  const room = await hooks(page, (s) => ({
    phone: s.scene.getObjectByName('deskPhone').visible,
    lines: s.phone().lines.map((l) => l.note),
    hazeRate: s.game.tuning.hazeRate,
  }));
  expect(room.phone).toBe(true);
  // (only the one line is connected on a Tuesday, and it is spoken for)
  expect(room.lines.slice(0, 4)).toEqual(['', 'Booked for today. It is on its way.', '', '']);
  expect(await hooks(page, (s) => s.phone().lines.map((l) => l.label + (l.can ? '+' : '-')))).toEqual(['Not connected-', 'Order food-', 'Not connected-', 'Not connected-', 'Out of order-', 'Out of order-']);
  expect(room.hazeRate).toBeGreaterThan(0);

  // the checklist says when; and at 9:20 it comes, though nobody rang
  await page.keyboard.press('c');
  await expect(page.locator('#checklistList')).toContainText('I’ve ordered lunch in for the class. It comes at 9:20.');
  await expect(page.locator('#checklistList')).not.toContainText('flute solo');
  expect(await hooks(page, (s) => s.checklist().lines.find((l) => l.id === 'lunch'))).toMatchObject({ kind: 'task', done: false });
  await page.keyboard.press('c');
  await settle(page);
  // (the class did not wait while the checklist was read: the day is wound on to a time, not by an amount)
  await hooks(page, (s) => s.fastForward(59 - s.game.elapsed));
  expect(await hooks(page, (s) => s.game.phone.visit)).toBe(null);
  await hooks(page, (s) => s.fastForward(2));
  expect(await hooks(page, (s) => [s.game.phone.visit, s.game.phone.called])).toEqual([2, [2]]);
  await expect(page.locator('#log')).toContainText('Nobody rang for this. It was booked: Order food.');
  await page.waitForFunction(() => window.__substitute.fiesta().t !== null);

  // back at the menu the week shows how far it has got, and comes back so after a reload
  await page.keyboard.press('Escape');
  await page.locator('#pauseMenuBtn').click();
  await page.locator('#confirmYes').click();
  await expect(page.locator('#startOverlay')).toBeVisible();
  expect((await days(page)).slice(0, 3)).toEqual(['passed:MonA★', 'open:TueOpen', 'locked:WedLocked']);
  await expect(page.locator('#weekDays [data-day="monday"]')).toHaveAttribute('aria-label', 'Monday: passed, grade A, with a gold star');
  await expect(page.locator('#weekStartBtn')).toHaveText(/Start Tuesday/);
  await page.locator('#weekDays [data-day="monday"]').click();
  await expect(page.locator('#weekStartBtn')).toHaveText(/Play Monday again/);
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  expect((await days(page)).slice(0, 2)).toEqual(['passed:MonA★', 'open:TueOpen']);
  expect(problems.errors).toEqual([]);
});

test('with Tuesday passed Wednesday is open, and the week reads in the other languages too', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('substitute.week', '{"grades":{"monday":"B","tuesday":"C"}}'));
  await openWeek(page);
  expect(await days(page)).toEqual(['passed:MonB', 'passed:TueC', 'open:WedOpen', 'locked:ThuLocked', 'locked:FriLocked']);
  await expect(page.locator('#weekStartBtn')).toHaveText(/Start Wednesday/);
  await page.locator('#weekDays [data-day="friday"]').click();
  await expect(page.locator('#weekBlurb')).toHaveText('Get through Thursday first.');
  await expect(page.locator('#weekStartBtn')).toBeDisabled();
  await page.locator('#startOverlay [data-language]').selectOption('es');
  await expect(page.locator('#modeWeek')).toHaveText('Semana de clase');
  await expect(page.locator('#weekDays [data-day="monday"] strong')).toHaveText('Lun');
});

// The menu with every day before `day` passed, and `day` started.
async function openDay(page, day) {
  const order = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const grades = Object.fromEntries(order.slice(0, order.indexOf(day)).map((d) => [d.toLowerCase(), 'B']));
  await page.addInitScript((saved) => { if (localStorage.getItem('substitute.week') === null) localStorage.setItem('substitute.week', saved); }, JSON.stringify({ grades }));
  await openWeek(page);
  await startDay(page, day);
}

// What the regular teacher's checklist says today (pulled up, read, and put away again).
async function readSheet(page) {
  await page.keyboard.press('c');
  await expect(page.locator('#checklist')).toHaveClass(/\bup\b/);
  const text = await hooks(page, (s) => s.checklist().lines.flatMap((l) => [l.text, ...l.options]).join('\n'));
  // (what is on the paper is what the game says is on it)
  await expect(page.locator('#checklistLoud')).toHaveText(text.split('\n').pop());
  await page.keyboard.press('c');
  await expect(page.locator('#checklist')).not.toHaveClass(/\bup\b/);
  return text;
}

// Somebody gets out, and the day is lost with them: the screen that says so, and which way they went.
async function loseTheDay(page, day, id, name) {
  await activate(page, id, 99.9);
  await page.waitForFunction(() => window.__substitute.game.phase === 'over');
  await expect(page.locator('#endOverlay')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#endKicker')).toHaveText(day + ' · Day Lost');
  await expect(page.locator('#endTitle')).toHaveText(name + ' Got Out');
  await expect(page.locator('#restartBtn')).toHaveText(new RegExp('Try ' + day + ' again'));
}

const phoneFace = (page) => hooks(page, (s) => s.phone().lines.map((l) => l.label + (l.can ? '+' : '-')));
const inRoom = (page) => hooks(page, (s) => ({
  phone: s.scene.getObjectByName('deskPhone').visible,
  pet: s.scene.getObjectByName('petTank').visible,
  crowd: s.scene.getObjectByName('protest').children.filter((c) => c.type === 'Group').every((c) => c.visible),
  panel: s.rules.has(s.game, 'alarm'),
}));

test('Wednesday: hangman without a solo, a class pet, food on the phone and nothing else; and the day can be lost', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchPage(page);
  await openDay(page, 'Wednesday');
  expect(await inRoom(page)).toEqual({ phone: true, pet: true, crowd: false, panel: false });
  expect(await phoneFace(page)).toEqual(['Not connected-', 'Order food+', 'Not connected-', 'Not connected-', 'Out of order-', 'Out of order-']);
  const sheet = await readSheet(page);
  expect(sheet).toContain('Play hangman with them');
  expect(sheet).toContain('The class pet has been fed. It does NOT need feeding');
  expect(sheet).not.toContain('flute solo');
  expect(sheet).toContain('DO NOT LET ANYONE LEAVE');

  // the roll taken, the plan goes straight on to hangman: there is no solo today
  await settle(page);
  await page.waitForFunction(() => window.__substitute.hangman().stage === 'ask', null, { timeout: 60_000 });
  expect(await hooks(page, (s) => s.solo().stage)).toBe('off');

  // the class stops to watch the pet eat, and a note can be read out
  expect(await hooks(page, (s) => { s.rules.petFed(s.game, 'apple'); return [s.rules.hushed(s.game), s.game.pet.fed]; })).toEqual([true, 1]);
  await activate(page, 'dixieNormous', 20);
  expect(await hooks(page, (s) => { const m = s.rules.disciplineMenu(s.game, 'dixieNormous'); return [m.read.available, m.zap.absent, m.principal.absent]; })).toEqual([true, true, true]);

  await loseTheDay(page, 'Wednesday', 'benDover', 'Ben Dover');
  expect(problems.errors).toEqual([]);
});

test('Thursday: a protest that drowns the voice, lightning, a speaker who comes by himself, and the hole he leaves is taped off and no way out', async ({ page }) => {
  test.setTimeout(300_000);
  const problems = watchPage(page);
  // (his visit is wound on here faster than he can talk, and he waits for his own voice to
  // finish a line before the next: so, no recordings, and a voice that takes no time)
  await fakeSpeech(page);
  await noShippedVoices(page);
  await openDay(page, 'Thursday');
  expect(await inRoom(page)).toEqual({ phone: true, pet: true, crowd: true, panel: false });
  expect(await phoneFace(page)).toEqual(['Motivational speaker-', 'Order food+', 'Not connected-', 'Not connected-', 'Out of order-', 'Out of order-']);
  const sheet = await readSheet(page);
  expect(sheet).toContain('A motivational speaker is coming at 9:25. He does not use the door');
  expect(sheet).toContain('Ignore the protesters outside');
  expect(sheet).toContain('lightning');
  expect(sheet).not.toContain('the principal');
  // the crowd is in the room, through shut windows, and a name carries less far for it
  await page.waitForFunction(() => window.__substitute.game.din > 0.3);
  expect(await hooks(page, (s) => s.game.din)).toBeLessThan(0.5);

  await settle(page);
  await activate(page, 'steve', 20);
  expect(await hooks(page, (s) => { const m = s.rules.disciplineMenu(s.game, 'steve'); return [m.zap.available, m.principal.absent]; })).toEqual([true, true]);
  await hooks(page, (s) => { s.game.students.steve.active = false; s.game.students.steve.escalation = 0; });

  // 9:25: he comes, though nobody rang, and when he has gone there is a hole in the back wall
  await hooks(page, (s) => s.fastForward(79 - s.game.elapsed));
  expect(await hooks(page, (s) => s.breach().open)).toBe(false);
  // (he takes three questions: the dice are loaded here so that the one he answers with a window
  // is not among them, and the class is still all there for what this test goes on to. The
  // window is guru.spec.js's business, and the rule's own test is in test/unit/week.test.js)
  await hooks(page, (s) => { let n = 0; s.guruLuck(() => [0.99, 0.99, 0][n++ % 3]); });
  await hooks(page, (s) => s.fastForward(2));
  await expect(page.locator('#log')).toContainText('Nobody rang for this. It was booked: Motivational speaker.');
  await hooks(page, (s) => s.runVisit());
  expect(await hooks(page, (s) => ({ asked: s.guru().script.filter((b) => b.by === 'student').map((b) => b.question), thrown: s.guru().thrown, said: s.guru().said, here: s.game.roster.every((r) => !s.game.students[r.id].removed) })))
    .toEqual({ asked: [4, 3, 0], thrown: null, said: 5, here: true });
  expect(await hooks(page, (s) => [s.game.phone.visit, s.breach().open, s.breach().tapeShown])).toEqual([null, true, true]);

  // whoever bolts now does not go out through it: it is taped off, and they leave as they would
  // from any room with no window open (by a window, the door, or a hole of their own making)
  await activate(page, 'hughJass', 99.9);
  await page.waitForFunction(() => window.__substitute.game.phase === 'over');
  await expect(page.locator('#log')).not.toContainText('through the hole in the wall');
  const left = await hooks(page, (s) => s.getaways().leaving.map((g) => [g.id, g.kind]));
  expect(left.map((g) => g[0])).toEqual(['hughJass']);
  expect(['window', 'door', 'portal']).toContain(left[0][1]);
  await expect(page.locator('#endOverlay')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#endKicker')).toHaveText('Thursday · Day Lost');
  await expect(page.locator('#endTitle')).toHaveText('Hugh Jass Got Out');
  expect(problems.errors).toEqual([]);
});

test('Friday: everything is in the room, Triple T comes uninvited and goes again, and the emergency button ends the day', async ({ page }) => {
  test.setTimeout(420_000);
  const problems = watchPage(page);
  await openDay(page, 'Friday');
  expect(await inRoom(page)).toEqual({ phone: true, pet: true, crowd: true, panel: true });
  expect(await phoneFace(page)).toEqual(['Motivational speaker+', 'Order food+', 'Chief Sunfire+', 'Hypnotist+', 'Out of order-', 'Out of order-']);
  const sheet = await readSheet(page);
  expect(sheet).not.toContain('flute solo');
  expect(sheet).toContain('the principal');
  expect(sheet).toContain('Emergency code');
  expect(sheet).toContain('Nobody leaves the room before the bell. Nobody.');
  expect(sheet).toContain('DO NOT MENTION TRIPLE T');

  // 9:32: nobody said his name. He goes round the class for a while, and leaves by himself
  await settle(page);
  await hooks(page, (s) => s.fastForward(129 - s.game.elapsed));
  expect(await hooks(page, (s) => s.tripleT())).toBe(null);
  await hooks(page, (s) => s.fastForward(2));
  await page.waitForFunction(() => window.__substitute.tripleT() !== null);
  await page.waitForFunction(() => { const v = window.__substitute.tripleT(); return v && v.act === 'hunting'; }, null, { timeout: 120_000 });
  await page.waitForFunction(() => window.__substitute.tripleT() === null, null, { timeout: 180_000 });
  await expect(page.locator('#log')).toContainText('He is gone, and the lights come back.');
  const after = await hooks(page, (s) => ({ phase: s.game.phase, came: s.game.tally.tripleT, floored: [...s.tripleT() ? ['still here'] : []], breath: s.game.hushUntil > 0, whole: s.rules.wholeClass(s.game), laidOut: s.game.tally.laidOut }));
  expect(after).toMatchObject({ phase: 'lesson', came: 1, floored: [], breath: true });
  // (whoever he laid out is up again, and has cost the day its star and nothing else)
  expect(after.whole).toBe(after.laidOut === 0);

  // the emergency button is the joke ending: the day is over, and not passed
  await hooks(page, (s) => s.rules.endSpecial(s.game, 'abducted'));
  await expect(page.locator('#endOverlay')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#endKicker')).toHaveText('Friday · Day Lost');
  await expect(page.locator('#endTitle')).toHaveText('You Wake Up on an Alien Starship');
  await expect(page.locator('#endText')).toContainText('Not one of them escaped: they were taken. The office does not see the difference. Friday starts again.');
  await expect(page.locator('#endStar')).toBeHidden();
  await expect(page.locator('#restartBtn')).toHaveText(/Try Friday again/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('substitute.week')).grades.friday)).toBe(undefined);
  expect(problems.errors).toEqual([]);
});

test('Friday: on his own visit the game can be paused and he leaves; named while he is there he stays for the teacher, nothing pauses it, the clock runs, and the bell passes the day', async ({ page }) => {
  test.setTimeout(420_000);
  await openDay(page, 'Friday');
  await settle(page);
  // (the class has just fallen silent for something, and one of them has just been shouted at:
  // neither keeps anybody standing still once he is in the room)
  await hooks(page, (s) => { s.fastForward(131); s.holdTime(); s.rules.hush(s.game, 30); s.game.students.benDover.frozenUntil = s.game.elapsed + 30; });
  const frames = (ms, n = 1) => hooks(page, async (s, [each, times]) => { for (let i = 0; i < times; i++) await s.advance(each); }, [ms, n]);
  await frames(100, 2);
  expect(await hooks(page, (s) => s.tripleT())).toMatchObject({ act: 'knock', named: false, holds: false });
  // he came by himself: the clock waits for him, and the game pauses like any other
  const stopped = await hooks(page, (s) => s.game.elapsed);
  await hooks(page, async (s) => { for (let i = 0; i < 120 && s.tripleT().act === 'knock'; i++) await s.advance(250); });
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('hunting');
  expect(await hooks(page, (s) => s.game.elapsed)).toBe(stopped);
  // the class runs from him, all of it, for as long as he is in the room: nobody stands by their
  // desk and watches (how far each of them goes in six seconds of it; the ones he lays out go no further)
  const ran = await hooks(page, async (s) => {
    const ids = s.game.roster.map((r) => r.id);
    const was = Object.fromEntries(ids.map((id) => [id, { x: s.world.students[id].position.x, z: s.world.students[id].position.z }]));
    const far = Object.fromEntries(ids.map((id) => [id, 0]));
    for (let i = 0; i < 24; i++) {
      await s.advance(250);
      for (const id of ids) {
        const p = s.world.students[id].position;
        far[id] += Math.hypot(p.x - was[id].x, p.z - was[id].z);
        was[id] = { x: p.x, z: p.z };
      }
    }
    return { far, floored: s.tripleT().floored, hushed: s.rules.hushed(s.game), inRoom: ids.every((id) => !s.game.students[id].removed) };
  });
  expect(ran.hushed).toBe(true);
  expect(ran.inRoom).toBe(true);
  const runners = Object.entries(ran.far).filter(([id]) => !ran.floored.includes(id));
  expect(runners.length).toBeGreaterThanOrEqual(6);
  // (one already in the far corner has nowhere further to go: most of them cover real ground)
  expect(runners.filter(([, far]) => far > 2).length, JSON.stringify(ran.far)).toBeGreaterThanOrEqual(5);
  expect(runners.reduce((sum, [, far]) => sum + far, 0), JSON.stringify(ran.far)).toBeGreaterThan(20);
  // (the one who had just been shouted at ran too)
  if (!ran.floored.includes('benDover')) expect(ran.far.benDover).toBeGreaterThan(0.5);
  await page.keyboard.press('p');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.locator('#pauseOverlay')).toBeHidden();

  // his name, drummed out on the keys while he is in the room
  await page.keyboard.type('tung');
  expect(await hooks(page, (s) => s.tripleT())).toMatchObject({ act: 'hunting', named: true, holds: true });
  await expect(page.locator('#log')).toContainText('You said his name. He is not leaving now.');
  await page.keyboard.press('p');
  await page.keyboard.press('Escape');
  await frames(100, 2);
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await expect(page.locator('#log')).toContainText('There is no pausing this, and no starting again.');
  // a quarter of a minute was all he was staying for: he is still here after it, and the clock has run
  await frames(250, 72);
  const later = await hooks(page, (s) => ({ v: s.tripleT(), elapsed: s.game.elapsed, phase: s.game.phase }));
  expect(later.v).not.toBe(null);
  expect(['hunting', 'teacher']).toContain(later.v.act);
  expect(later.elapsed - stopped).toBeGreaterThan(15);
  await expect(page.locator('#log')).not.toContainText('He is gone, and the lights come back.');

  // the bell, before he has got to the teacher: nobody left the room, so the day is passed
  // (without its gold star, if he laid anybody out on the way)
  await hooks(page, (s) => { s.game.elapsed = s.game.tuning.period - 0.6; });
  await frames(250, 4);
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#endKicker')).toHaveText('Friday · Bell Rings · 9:50');
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  expect(await hooks(page, (s) => s.game.outcome)).toEqual({ won: true, reason: 'bell' });
});

test('Wednesday, Thursday and Friday are each passed at the bell, and Friday finishes the week', async ({ page }) => {
  test.setTimeout(300_000);
  await openDay(page, 'Wednesday');
  for (const [day, next] of [['Wednesday', 'Thursday'], ['Thursday', 'Friday'], ['Friday', null]]) {
    await page.waitForFunction((d) => window.__substitute.running && window.__substitute.game.day.id === d, day.toLowerCase());
    await settle(page);
    await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
    await expect(page.locator('#endOverlay')).toBeVisible();
    await expect(page.locator('#endKicker')).toHaveText(day + ' · Bell Rings · 9:50');
    await expect(page.locator('#endTitle')).toHaveText('You Made It');
    await expect(page.locator('#endStar')).toHaveText(/Gold star: all eight/);
    await expect(page.locator('#restartBtn')).toHaveText(new RegExp('Play ' + day + ' again'));
    if (next) {
      await expect(page.locator('#endNextBtn')).toHaveText(new RegExp('On to ' + next));
      await page.locator('#endNextBtn').click();
    } else {
      await expect(page.locator('#endNextBtn')).toBeHidden();
      await expect(page.locator('#endText')).not.toContainText('on its way');
    }
  }
  await page.locator('#endMenuBtn').click();
  expect(await days(page)).toEqual(['passed:MonB', 'passed:TueB', 'passed:WedA★', 'passed:ThuA★', 'passed:FriA★']);
  await expect(page.locator('#weekStartBtn')).toHaveText(/Play Friday again/);
});

test('a day passed with somebody the worse for it has no gold star, and one already earned is kept', async ({ page }) => {
  await page.addInitScript(() => { if (localStorage.getItem('substitute.week') === null) localStorage.setItem('substitute.week', '{"grades":{"monday":"B"}}'); });
  await openWeek(page);
  await page.locator('#weekDays [data-day="monday"]').click();
  await startDay(page, 'Monday');
  await settle(page);
  // (Triple T does not come on a Monday: this stands in for the days when he does)
  await hooks(page, (s) => { s.rules.noteLaidOut(s.game); s.fastForward(200); });
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  await expect(page.locator('#endStar')).toHaveText('No gold star: that is for a day with all eight still in the room, and unharmed.');
  expect(await page.evaluate(() => localStorage.getItem('substitute.week'))).toBe('{"grades":{"monday":"A"},"stars":{}}');

  // again, and this time nobody is touched
  await page.locator('#breakdown').press('Escape');
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running && window.__substitute.game.phase === 'attendance');
  await settle(page);
  await hooks(page, (s) => s.fastForward(200));
  await expect(page.locator('#endStar')).toHaveText(/Gold star: all eight/);
  await expect(page.locator('#endStar')).toHaveClass(/earned/);

  // ...and once more with somebody laid out: the star the day has is kept, and the screen says so
  await page.locator('#breakdown').press('Escape');
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running && window.__substitute.game.phase === 'attendance');
  await settle(page);
  await hooks(page, (s) => { s.rules.noteLaidOut(s.game); s.fastForward(200); });
  await expect(page.locator('#endStar')).toHaveText('No gold star today. You keep the one this day already has.');
  expect(await page.evaluate(() => localStorage.getItem('substitute.week'))).toBe('{"grades":{"monday":"A"},"stars":{"monday":true}}');
  // Free Play has no stars to give
  await page.locator('#endMenuBtn').click();
  await page.locator('#modeFree').click();
  await startRound(page);
  await settle(page);
  await hooks(page, (s) => s.fastForward(300));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#endStar')).toBeHidden();
  await expect(page.locator('#restartBtn')).toHaveText(/Sub again/);
});

for (const size of [{ width: 375, height: 667 }, { width: 320, height: 568 }, { width: 667, height: 375 }]) {
  test(`the week fits a phone at ${size.width}×${size.height}, in each language`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem('substitute.week', '{"grades":{"monday":"A"},"stars":{"monday":true}}'));
    await openWeek(page);
    for (const code of ['en', 'es', 'fr']) {
      await page.locator('#startOverlay [data-language]').selectOption(code);
      // nothing spills sideways, and no word is cut off inside its tab, its tile or its button
      expect(await page.locator('#startOverlay').evaluate((o) => o.scrollWidth <= o.clientWidth), code).toBe(true);
      const clipped = await page.locator('#startOverlay :is(.modeTab, .weekDay, .weekDay strong, .weekDay small, #weekStartBtn, .weekRule)').evaluateAll((nodes) => nodes
        .filter((n) => n.offsetParent !== null && (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1))
        .map((n) => n.className + ':' + n.textContent));
      expect(clipped, code).toEqual([]);
      const small = await page.locator('#startOverlay :is(.modeTab, .weekDay strong, .weekDay small, .weekRule, #weekStartLabel)').evaluateAll((nodes) => nodes
        .filter((n) => n.offsetParent !== null && parseFloat(getComputedStyle(n).fontSize) < 12).map((n) => n.textContent));
      expect(small, code).toEqual([]);
      // the tabs and the day tiles are big enough to tap, and the way in can be reached
      const targets = await page.locator('#startOverlay :is(.modeTab, .weekDay)').evaluateAll((nodes) => nodes.map((n) => Math.round(n.getBoundingClientRect().height)));
      expect(Math.min(...targets), code).toBeGreaterThanOrEqual(size.height < 440 ? 36 : 44);
      await page.locator('#weekStartBtn').scrollIntoViewIfNeeded();
      await expect(page.locator('#weekStartBtn')).toBeInViewport();
    }
  });
}

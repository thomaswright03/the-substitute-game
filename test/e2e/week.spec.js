// The school week: the start menu's two ways in, a day lost the moment a student gets out, a
// day passed opening the next, and what is (and is not) in the room on each day.
import { test, expect } from '@playwright/test';
import { activate, hooks, openGame, startRound, watchPage } from './helpers.js';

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

  // the regular teacher's sheet says what there is today, and what the week is about
  await hooks(page, (s) => s.lookAt(-3.13, 0.765, -4.65, -3.13, -3.7));
  await expect(page.locator('#prompt')).toContainText('Read');
  await page.keyboard.press('r');
  await expect(page.locator('#sheetOverlay')).toBeVisible();
  await expect(page.locator('#sheetList')).toContainText('Let Steve perform his flute solo');
  await expect(page.locator('#sheetList')).not.toContainText('lightning');
  await expect(page.locator('#sheetList')).not.toContainText('protesters');
  await expect(page.locator('#sheetList')).not.toContainText('Emergency code');
  await expect(page.locator('#sheetLoud')).toHaveText('DO NOT LET ANYONE LEAVE');
  await page.locator('#sheetClose').click();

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
  expect(room.lines.slice(0, 4)).toEqual(['One call a period.', 'Booked for today. It is on its way.', 'One call a period.', 'One call a period.']);
  expect(room.hazeRate).toBeGreaterThan(0);

  // the sheet says when; and at 9:20 it comes, though nobody rang
  await hooks(page, (s) => s.lookAt(-3.13, 0.765, -4.65, -3.13, -3.7));
  await expect(page.locator('#prompt')).toContainText('Read');
  await page.keyboard.press('r');
  await expect(page.locator('#sheetList')).toContainText('I’ve ordered lunch in for the class. It comes at 9:20.');
  await expect(page.locator('#sheetList')).not.toContainText('flute solo');
  await page.locator('#sheetClose').click();
  await settle(page);
  await hooks(page, (s) => s.fastForward(59));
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

test('with Tuesday passed, the rest of the week is marked as coming soon', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('substitute.week', '{"grades":{"monday":"B","tuesday":"C"}}'));
  await openWeek(page);
  expect(await days(page)).toEqual(['passed:MonB', 'passed:TueC', 'soon:WedSoon', 'soon:ThuSoon', 'soon:FriSoon']);
  await expect(page.locator('#weekStartBtn')).toHaveText(/Play Tuesday again/);
  await page.locator('#weekDays [data-day="wednesday"]').click();
  await expect(page.locator('#weekBlurb')).toHaveText('The rest of the week is still to come.');
  await expect(page.locator('#weekStartBtn')).toBeDisabled();
  // the week reads in the other languages too
  await page.locator('#startOverlay [data-language]').selectOption('es');
  await expect(page.locator('#modeWeek')).toHaveText('Semana de clase');
  await expect(page.locator('#weekDays [data-day="monday"] strong')).toHaveText('Lun');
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

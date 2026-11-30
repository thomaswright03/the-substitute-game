import { test, expect } from '@playwright/test';
import { activate, freezeRandomness, hooks, openGame, seeSummary, startRound } from './helpers.js';

// The bell (src/round.js): when the period's time is up the game asks, "Class finished!", and
// the teacher says whether they stay on (with no time limit) or see how the period went.

async function everyonePresent(page) {
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.spawnTimer = Infinity; // (the lesson would start its own timer)
  });
}

// Plays the last moments of the period as frames, so the bell rings the way it does for a player.
async function untilTheBell(page) {
  await hooks(page, (s) => { s.game.elapsed = s.game.tuning.period - 0.3; });
  await expect(page.locator('#bellOverlay')).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
});

test('at the bell the game stops and asks: keep going, or see the period summary', async ({ page }) => {
  await everyonePresent(page);
  // (before the bell, the pause menu has no summary to offer)
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await expect(page.locator('#pauseSummaryBtn')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeHidden();

  await untilTheBell(page);
  await expect(page.locator('#bellTitle')).toHaveText('Class finished!');
  await expect(page.locator('#bellStayBtn')).toHaveText('Keep going');
  await expect(page.locator('#bellSummaryBtn')).toHaveText('See period summary');
  await expect(page.locator('#endOverlay')).toBeHidden();
  expect(await hooks(page, (s) => s.audio.cues())).toContain('bell');
  // the period is neither over nor running on: it waits behind the question
  const held = await hooks(page, (s) => ({ running: s.running, paused: s.paused, phase: s.game.phase, bell: s.game.bell, elapsed: s.game.elapsed, period: s.game.tuning.period }));
  expect(held).toMatchObject({ running: true, paused: true, phase: 'lesson', bell: 'ringing' });
  expect(held.elapsed).toBe(held.period);
  await activate(page, 'steve', 40);
  await page.waitForTimeout(600);
  expect(await hooks(page, (s) => ({ elapsed: s.game.elapsed, steve: s.game.students.steve.escalation }))).toEqual({ elapsed: held.period, steve: 40 });

  // neither Escape nor the pause key answers for the teacher, and a stray Space or Enter picks nothing
  for (const key of ['Escape', 'p', 'Space', 'Enter']) await page.keyboard.press(key);
  await expect(page.locator('#bellOverlay')).toBeVisible();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  expect(await hooks(page, (s) => ({ paused: s.paused, bell: s.game.bell }))).toEqual({ paused: true, bell: 'ringing' });
  // Tab reaches the two answers, and nothing else
  await page.keyboard.press('Tab');
  await expect(page.locator('#bellStayBtn')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#bellSummaryBtn')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#bellStayBtn')).toBeFocused();

  await page.locator('#bellSummaryBtn').click();
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#bellOverlay')).toBeHidden();
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  await expect(page.locator('#reportCard')).toBeVisible();
  expect(await hooks(page, (s) => ({ running: s.running, paused: s.paused, outcome: s.game.outcome }))).toEqual({ running: false, paused: false, outcome: { won: true, reason: 'bell' } });
});

test('keep going: the same period with no time limit, and the summary whenever the teacher likes', async ({ page }) => {
  await everyonePresent(page);
  await hooks(page, (s) => { s.game.counters.zaps = 1; });
  await untilTheBell(page);
  await page.locator('#bellStayBtn').click();
  await expect(page.locator('#bellOverlay')).toBeHidden();
  expect(await hooks(page, (s) => ({ running: s.running, paused: s.paused, phase: s.game.phase, bell: s.game.bell, zaps: s.game.counters.zaps })))
    .toEqual({ running: true, paused: false, phase: 'lesson', bell: 'overtime', zaps: 1 });
  await expect(page.locator('#log')).toContainText('The bell has gone and you carry on');

  // the clock runs on past 9:50 and says so; nothing ends, however long it goes on
  await hooks(page, (s) => s.fastForward(s.game.tuning.period / 3 + 2));
  await expect(page.locator('#clockLabel')).toHaveText('Past the Bell');
  await expect(page.locator('#clockValue')).toHaveText('10:05');
  await hooks(page, (s) => s.fastForward(s.game.tuning.period * 2));
  expect(await hooks(page, (s) => ({ running: s.running, phase: s.game.phase, late: s.game.elapsed > s.game.tuning.period * 3 }))).toEqual({ running: true, phase: 'lesson', late: true });
  await expect(page.locator('#endOverlay')).toBeHidden();
  await expect(page.locator('#bellOverlay')).toBeHidden();

  // the class is still a class: someone acts up, gets worse, and is slapped for it
  await activate(page, 'steve', 30);
  await hooks(page, (s) => s.fastForward(3));
  expect(await hooks(page, (s) => s.game.students.steve.escalation)).toBeGreaterThan(30);
  expect(await hooks(page, (s) => s.rules.slap(s.game, 'steve'))).toBe(true);

  // the pause menu has the way out now
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await expect(page.locator('#pauseSummaryBtn')).toBeVisible();
  await expect(page.locator('#pauseSummaryBtn')).toHaveText('See period summary');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  expect(await hooks(page, (s) => s.running)).toBe(true);
  await page.keyboard.press('Escape');
  await page.locator('#pauseSummaryBtn').click();
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  // the grade is the state of things at this moment: the zap from before the bell, the slap from after
  await expect(page.locator('#gradeNotes')).toContainText('zaps ×1');
  await expect(page.locator('#gradeNotes')).toContainText('slaps ×1');
  await page.locator('#endTitle').click();
  await expect(page.locator('#statSlaps')).toHaveText('1');

  // the next period starts from the top: a bell still to come, and no summary in the pause menu
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  expect(await hooks(page, (s) => ({ bell: s.game.bell, elapsed: s.game.elapsed < 5 }))).toEqual({ bell: null, elapsed: true });
  await expect(page.locator('#clockLabel')).toHaveText('Bell Schedule');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await expect(page.locator('#pauseSummaryBtn')).toBeHidden();
});

test('the bell with the roll untaken asks all the same, and the summary judges what it finds', async ({ page }) => {
  await untilTheBell(page);
  expect(await hooks(page, (s) => s.game.phase)).toBe('attendance');
  await page.locator('#bellSummaryBtn').click();
  await expect(page.locator('#endTitle')).toHaveText('Attendance Not Taken');
  await expect(page.locator('#endText')).toContainText('8 students still unmarked');
  await expect(page.locator('#reportCard')).toBeHidden();
  expect(await hooks(page, (s) => s.game.outcome)).toEqual({ won: false, reason: 'attendance', unmarked: 8 });

  // again, and this time the teacher stays on and finishes the roll: the summary finds it taken
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await freezeRandomness(page);
  await untilTheBell(page);
  await page.locator('#bellStayBtn').click();
  await expect(page.locator('#attQuestion')).toHaveText('8 names left to call');
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining].slice(0, 5)) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.fastForward(1);
  });
  // (three still to call: seen now, the summary would still say so)
  expect(await hooks(page, (s) => s.rules.verdict(s.game))).toEqual({ won: false, reason: 'attendance', unmarked: 3 });
  await everyonePresent(page);
  await hooks(page, (s) => s.fastForward(1));
  await page.keyboard.press('Escape');
  await page.locator('#pauseSummaryBtn').click();
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
});

test('a period fast-forwarded past its bell by a test goes on to the summary, unless the test asks to be asked', async ({ page }) => {
  await everyonePresent(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5, {}, 'ask'));
  await expect(page.locator('#bellOverlay')).toBeVisible();
  await expect(page.locator('#endOverlay')).toBeHidden();
  await seeSummary(page);
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#bellOverlay')).toBeHidden();
});

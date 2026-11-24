import { test, expect } from '@playwright/test';
import { fakeMicrophone, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// The regular teacher's sheet of instructions (src/alarm.js): reading it is the first job of the period.

test('the first thing to do is check the desk for the class instructions, and they can be read close up', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('#startOverlay')).toContainText('Check your desk for the class instructions');
  await startRound(page);
  await freezeRandomness(page);
  // (the browser tests start a period with the sheet already read: this one wants it unread)
  await hooks(page, (s) => s.unreadInstructions());
  await expect(page.locator('#attKicker')).toHaveText('First things first');
  await expect(page.locator('#attQuestion')).toHaveText('Check your desk for the class instructions');
  await expect(page.locator('#attHint')).toContainText('Look at it and press R to read it.');

  await hooks(page, (s) => s.lookAt(-3.13, 0.765, -4.65, -3.13, -3.7));
  await expect(page.locator('#prompt')).toHaveText(/R\s*Read the instructions/);
  await page.keyboard.press('r');
  await expect(page.locator('#sheetOverlay')).toBeVisible();
  await expect(page.locator('#seatChart')).toBeHidden(); // R did not open the seating chart instead
  await expect(page.locator('#sheetTitle')).toHaveText('While I’m out:');
  const lines = await page.locator('#sheetList > li').allTextContents();
  expect(lines.map((l) => l.split('the principal')[0])).toEqual([
    'Take attendance', 'Let Steve perform his flute solo', 'Feel free to take disciplinary action:',
    'Try to keep the peace', 'Answer the students’ questions', 'Ignore the protesters outside',
    'Emergency code: ' + await hooks(page, (s) => s.alarm().code),
  ]);
  await expect(page.locator('#sheetList ul li')).toHaveText(['the principal', 'lightning', 'a stern talking-to (preferred)', 'etc.']);
  await expect(page.locator('#sheetLoud')).toHaveText('DO NOT MENTION TRIPLE T');
  await expect(page.locator('#sheetClose')).toBeFocused();
  // the class waits while the teacher reads
  const t0 = await hooks(page, (s) => s.game.elapsed);
  await page.waitForTimeout(1200);
  expect(await hooks(page, (s) => s.game.elapsed)).toBe(t0);

  // put down again (Esc, E, R or the button), and attendance is the job in hand
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheetOverlay')).toBeHidden();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await expect(page.locator('#attKicker')).toHaveText('Taking Attendance');
  await expect(page.locator('#attQuestion')).toHaveText('8 names left to call');
  // E reads it too
  await page.keyboard.press('e');
  await expect(page.locator('#sheetOverlay')).toBeVisible();
  await page.locator('#sheetClose').click();
  await expect(page.locator('#sheetOverlay')).toBeHidden();
});

test('a teacher who goes straight to the names is not held up by the sheet', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.unreadInstructions();
    s.game.tuning.hearQuiet = 30; // (heard from the back of the room, where the teacher starts)
  });
  await expect(page.locator('#attKicker')).toHaveText('First things first');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('Dixie Normous'));
  await expect(page.locator('#log')).toContainText('Dixie Normous answered from');
  await expect(page.locator('#attKicker')).toHaveText('Taking Attendance');
  await expect(page.locator('#attQuestion')).toHaveText('7 names left to call');
});

test('reading the sheet out loud says the one name on it that should never be said', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await hooks(page, (s) => s.lookAt(-3.13, 0.765, -4.65, -3.13, -3.7));
  await expect(page.locator('#prompt')).toHaveText(/R\s*Read the instructions/);
  await page.keyboard.press('r');
  await expect(page.locator('#sheetOverlay')).toBeVisible();
  // the class is waiting while the teacher reads, but it is listening all the same
  expect(await page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('do not mention Triple T'));
  expect(await hooks(page, (s) => s.tripleT())).toBe(null);
  // ...and he comes as soon as the sheet is put down
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheetOverlay')).toBeHidden();
  await expect.poll(() => hooks(page, (s) => s.tripleT()?.act)).toBe('knock');
});

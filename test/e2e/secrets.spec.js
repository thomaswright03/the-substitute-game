import { test, expect } from '@playwright/test';
import { fakeMicrophone, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// Two things the period can turn into that no lesson plan covers.

// Plays the game forward in steps the frame loop takes whole, until the period is over.
function playToTheEnd(page) {
  return hooks(page, async (s) => {
    for (let i = 0; i < 400 && s.game.phase !== 'over'; i++) await s.advance(250);
  });
}

test('the code on the desk opens the emergency panel, and the button ends the period on a starship', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);

  // the sticky note on the teacher's desk has this period's code on it
  await hooks(page, async (s) => {
    s.holdTime();
    s.lookAt(-2.83, 0.765, -4.63, -2.83, -3.7);
    await s.advance(100);
  });
  const code = await hooks(page, (s) => s.alarm().code);
  expect(code).toMatch(/^\d{4}$/);
  await expect(page.locator('#prompt')).toContainText(code);

  // the panel on the back wall wants it
  await hooks(page, async (s) => {
    s.lookAt(-1.25, 1.3, 6.13, -1.25, 4.7);
    await s.advance(100);
  });
  await expect(page.locator('#prompt')).toContainText('Enter the code');
  await page.keyboard.press('e');
  await expect(page.locator('#keypadOverlay')).toBeVisible();

  // a wrong code is refused...
  await page.keyboard.type(code === '1234' ? '4321' : '1234');
  await page.keyboard.press('Enter');
  await expect(page.locator('#keypadDisplay')).toHaveText('WRONG CODE');
  expect(await hooks(page, (s) => s.alarm().unlocked)).toBe(false);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('buzz');

  // ...and the right one, on the keypad's own buttons, lifts the cover
  for (const digit of code) await page.locator(`#keypadOverlay [data-key="${digit}"]`).click();
  await page.locator('#keypadOverlay [data-key="enter"]').click();
  await expect(page.locator('#keypadOverlay')).toBeHidden();
  expect(await hooks(page, (s) => s.alarm().unlocked)).toBe(true);
  await hooks(page, (s) => s.advance(100));
  await expect(page.locator('#prompt')).toContainText('Press the emergency button');

  // the button
  await page.keyboard.press('e');
  expect(await hooks(page, (s) => s.aliens().act)).toBe('alarm');
  expect(await hooks(page, (s) => s.audio.cues())).toContain('alarm');
  // the roof goes, and the class with it, one at a time
  await hooks(page, async (s) => {
    for (let i = 0; i < 200 && s.aliens().act !== 'teacher'; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => ({
    roof: s.scene.getObjectByName('ceiling').visible,
    taken: s.aliens().taken.length,
    inSight: Object.values(s.world.students).filter((g) => g.visible).length,
  }))).toEqual({ roof: false, taken: 8, inSight: 0 });

  // then the teacher
  await playToTheEnd(page);
  await expect(page.locator('#endTitle')).toHaveText('You Wake Up on an Alien Starship');
  expect(await hooks(page, (s) => s.game.outcome.reason)).toBe('abducted');
  await expect(page.locator('#reportCard')).toBeHidden();

  // next period the school is back in one piece, with a new code and the cover shut
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => ({
    aliens: s.aliens(),
    unlocked: s.alarm().unlocked,
    roof: s.scene.getObjectByName('ceiling').visible,
    inSight: Object.values(s.world.students).filter((g) => g.visible).length,
  }))).toEqual({ aliens: null, unlocked: false, roof: true, inSight: 8 });
});

test('the keypad closes on Escape and leaves the panel locked', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, async (s) => {
    s.holdTime();
    s.lookAt(-1.25, 1.3, 6.13, -1.25, 4.7);
    await s.advance(100);
  });
  await page.keyboard.press('e');
  await expect(page.locator('#keypadOverlay')).toBeVisible();
  await page.keyboard.type('12');
  await expect(page.locator('#keypadDisplay')).toHaveText('1 2 · ·');
  await page.keyboard.press('Backspace');
  await expect(page.locator('#keypadDisplay')).toHaveText('1 · · ·');
  await page.keyboard.press('Escape');
  await expect(page.locator('#keypadOverlay')).toBeHidden();
  expect(await hooks(page, (s) => ({ unlocked: s.alarm().unlocked, paused: s.paused, running: s.running }))).toEqual({ unlocked: false, paused: false, running: true });
});

test('saying the words brings Triple T through the door, and nobody is left standing', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());

  await page.keyboard.down('q');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.hear('triple tea is in the house'));
  await page.keyboard.up('q');
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');

  await playToTheEnd(page);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('crash');
  await expect(page.locator('#endTitle')).toHaveText('Triple T Was in the House');
  expect(await hooks(page, (s) => ({ reason: s.game.outcome.reason, floored: s.tripleT().floored.length }))).toEqual({ reason: 'tripleT', floored: 8 });

  // he has gone home by the next period
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  expect(await hooks(page, (s) => s.tripleT())).toBe(null);
});

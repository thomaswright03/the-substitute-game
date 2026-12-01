import { test, expect } from '@playwright/test';
import { closeSheet, freezeRandomness, hooks, openGame, openSettings, startRound } from './helpers.js';

// Makes every frame take at least `ms` milliseconds, like a device that can't keep up.
function slowEveryFrame(page, ms) {
  return page.evaluate((ms) => {
    const spin = () => {
      const t0 = performance.now();
      while (performance.now() - t0 < ms) { /* busy */ }
      requestAnimationFrame(spin);
    };
    requestAnimationFrame(spin);
  }, ms);
}

// these tests are about the graphics setting itself: they start from the game's own default
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('substitute.quality') === null) localStorage.setItem('substitute.quality', 'auto');
  });
});

test('Automatic steps the graphics down, one thing at a time, while frames stay slow', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 800, height: 500 });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await slowEveryFrame(page, 80);
  const quality = () => hooks(page, (s) => s.quality());
  // each step waits for a few seconds of slow frames: pixel ratio 1, then no glow, then no
  // shadows, then a lower resolution
  const expected = [
    { level: 1, bloom: true, shadows: true },
    { level: 2, bloom: false, shadows: true },
    { level: 3, bloom: false, shadows: false },
    { level: 4, bloom: false, shadows: false },
  ];
  await page.waitForFunction(() => window.__substitute.quality().level >= 4, null, { timeout: 200_000 });
  // every step was taken, in order, from Automatic
  const changes = await hooks(page, (s) => s.qualityChanges());
  expect(changes).toHaveLength(expected.length);
  expected.forEach((step, i) => {
    expect(changes[i]).toMatchObject({ setting: 'auto', ...step });
    expect(changes[i].pixelRatio).toBeLessThanOrEqual(1);
  });
  expect((await quality()).pixelRatio).toBeLessThan(1);
  // (from the level with no shadows down, whatever has extras of its own draws fewer of them)
  expect(changes.map((c) => c.lean)).toEqual([false, false, true, true]);
  // the player was told, once (at the first step, not at every one), where a period's news is read
  await expect(page.locator('#log div', { hasText: 'running slowly' })).toHaveCount(1);
  await expect(page.locator('#log div', { hasText: 'running slowly' })).toHaveText('The game was running slowly, so the graphics have been turned down (Medium). You can choose for yourself in Settings.');
  // the pause screen says where Automatic has got to
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.locator('#settingsOverlay select[data-quality] option:checked')).toHaveText('Automatic · Minimum');
  // (it got there by itself: that is not the player's "Low graphics mode", and the box says so)
  await expect(page.locator('#settingsOverlay [data-lowgraphics]')).not.toBeChecked();
});

test('Low graphics mode is the cheapest level by a plain name: ticked, kept, and given back to Automatic when unticked', async ({ page }) => {
  test.setTimeout(180_000);
  const box = page.locator('#settingsOverlay [data-lowgraphics]'), select = page.locator('#settingsOverlay select[data-quality]');
  await openGame(page);
  await openSettings(page);
  await expect(page.locator('#settingsOverlay')).toContainText('Low graphics mode');
  await expect(page.locator('#settingsOverlay')).toContainText('For a slower computer: no shadows or glow, fewer particles and a softer picture.');
  await expect(box).not.toBeChecked();
  // (left to itself the game finds its own level: on a slow machine, such as one running these tests, not the top one)
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'auto' });

  await box.check();
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'minimum', level: 4, bloom: false, shadows: false, lean: true });
  expect((await hooks(page, (s) => s.quality())).pixelRatio).toBeLessThan(1);
  await expect(select).toHaveValue('minimum');
  expect(await page.evaluate(() => localStorage.getItem('substitute.quality'))).toBe('minimum');

  // kept for the next visit
  await openGame(page);
  await openSettings(page);
  await expect(box).toBeChecked();
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'minimum', level: 4, lean: true });

  // unticked, the game finds its own level again, from the full look
  await box.uncheck();
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'auto' });
  // (it starts again from the full look, whatever it comes down to after)
  const changes = await hooks(page, (s) => s.qualityChanges());
  expect(changes[changes.findLastIndex((c) => c.setting === 'minimum') + 1]).toMatchObject({ setting: 'auto', level: 0, bloom: true, shadows: true, lean: false });
  await expect(select).toHaveValue('auto');
  expect(await page.evaluate(() => localStorage.getItem('substitute.quality'))).toBe('auto');
  // a level picked from the list is the list's business: the box is ticked for the cheapest one only
  await select.selectOption('veryLow');
  await expect(box).not.toBeChecked();
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'veryLow', level: 3, shadows: false, lean: true });
  await select.selectOption('minimum');
  await expect(box).toBeChecked();
  // (nobody is told the graphics were turned down for them: it was their own choice)
  await closeSheet(page);
  await startRound(page);
  await hooks(page, async (s) => { await s.advance(100); await s.advance(100); });
  await expect(page.locator('#log div', { hasText: 'running slowly' })).toHaveCount(0);
});

test('a chosen graphics level is used, kept after a reload, and never changed for you', async ({ page }) => {
  test.setTimeout(180_000);
  await openGame(page);
  await startRound(page);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.locator('#settingsOverlay select[data-quality]').selectOption('low');
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'low', level: 2, pixelRatio: 1, bloom: false, shadows: true });

  await openGame(page);
  await openSettings(page);
  await expect(page.locator('#settingsOverlay select[data-quality]')).toHaveValue('low');
  await closeSheet(page);
  await startRound(page);
  await freezeRandomness(page);
  await slowEveryFrame(page, 80);
  await page.waitForTimeout(8000);
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'low', level: 2, bloom: false, shadows: true });

  // High is the full look: glow and shadows on
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.locator('#settingsOverlay select[data-quality]').selectOption('high');
  expect(await hooks(page, (s) => s.quality())).toMatchObject({ setting: 'high', level: 0, bloom: true, shadows: true });
});

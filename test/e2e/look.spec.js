import { test, expect } from '@playwright/test';
import { closeSheet, freezeRandomness, hooks, openGame, openSettings, startRound } from './helpers.js';

// How fast the view turns (src/looking.js): one slider in Settings for the mouse and one for the
// keys that turn. Each takes effect at once, and is remembered.

const slider = (page, kind) => page.locator(`#settingsOverlay [data-look="${kind}"]`);
const shown = (page, kind) => page.locator(`#settingsOverlay [data-look-value="${kind}"]`);
const yaw = (page) => hooks(page, (s) => s.player.yaw);

// How far the view turns for half a second of the turn-left key.
async function keyTurn(page) {
  await hooks(page, (s) => s.advance(0));
  const from = await yaw(page);
  await page.keyboard.down('ArrowLeft');
  await hooks(page, async (s) => { for (let i = 0; i < 5; i++) await s.advance(100); });
  await page.keyboard.up('ArrowLeft');
  await hooks(page, (s) => s.advance(0));
  return (await yaw(page)) - from;
}

// How far the view turns for the mouse moved 120 pixels to the right over the classroom (well
// inside it: near its edges the view turns by itself).
async function mouseTurn(page) {
  const canvas = await page.locator('#gl').boundingBox();
  const x = canvas.x + canvas.width / 2 - 60, y = canvas.y + canvas.height / 2;
  await page.mouse.move(x, y);
  const from = await yaw(page);
  await page.mouse.move(x + 120, y, { steps: 6 });
  return (await yaw(page)) - from;
}

async function pauseAndOpenSettings(page) {
  await page.keyboard.press('Escape');
  await openSettings(page);
}

async function backToTheClass(page) {
  await closeSheet(page);
  await page.locator('#resumeBtn').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused);
  await hooks(page, (s) => s.advance(0));
}

test.beforeEach(async ({ page }) => {
  // (the mouse turns the view as it moves over the classroom: as where the browser will not capture it)
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      return Promise.reject(new Error('denied'));
    };
  });
});

test('the two sliders change how fast the mouse and the keys turn the view, at once, each on its own', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // (the game's clock is the test's from here; one frame plays out whatever real time had passed)
  await hooks(page, async (s) => { s.holdTime(); await s.advance(0); await s.advance(0); });

  // as the game always was: 2.4 radians a second for the keys, 0.0034 for each pixel of the mouse
  const keysBefore = await keyTurn(page);
  expect(keysBefore).toBeCloseTo(1.2, 1);
  const mouseBefore = await mouseTurn(page);
  expect(mouseBefore).toBeCloseTo(-120 * 0.0034, 2);

  await pauseAndOpenSettings(page);
  await expect(page.locator('#settingsOverlay')).toContainText('Looking around');
  await expect(page.locator('#settingsOverlay')).toContainText('Mouse sensitivity');
  await expect(page.locator('#settingsOverlay')).toContainText('Turning with the keys');
  await expect(slider(page, 'mouse')).toHaveValue('50');
  await expect(slider(page, 'keys')).toHaveValue('50');
  await expect(shown(page, 'mouse')).toHaveText('1×');
  await expect(shown(page, 'keys')).toHaveText('1×');

  // the keys four times as fast (the far end of the slider, by the keyboard), the mouse left alone
  await slider(page, 'keys').focus();
  await page.keyboard.press('End');
  await expect(slider(page, 'keys')).toHaveValue('100');
  await expect(shown(page, 'keys')).toHaveText('4×');
  await expect(slider(page, 'keys')).toHaveAttribute('aria-valuetext', '4×');
  await expect(shown(page, 'mouse')).toHaveText('1×');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('substitute.look')))).toEqual({ mouse: 50, keys: 100 });
  await backToTheClass(page);
  expect((await keyTurn(page)) / keysBefore).toBeCloseTo(4, 1);
  expect((await mouseTurn(page)) / mouseBefore).toBeCloseTo(1, 1);

  // the mouse at half speed, and the keys back down to a quarter
  await pauseAndOpenSettings(page);
  await slider(page, 'mouse').fill('25');
  await expect(shown(page, 'mouse')).toHaveText('0.5×');
  await slider(page, 'keys').fill('0');
  await expect(shown(page, 'keys')).toHaveText('0.25×');
  await backToTheClass(page);
  expect((await mouseTurn(page)) / mouseBefore).toBeCloseTo(0.5, 1);
  expect((await keyTurn(page)) / keysBefore).toBeCloseTo(0.25, 1);
  // (walking is as fast as ever: it is only the turning)
  await hooks(page, (s) => { s.player.yaw = 0; s.player.x = 0; s.player.z = 2; });
  await page.keyboard.down('KeyW');
  await hooks(page, async (s) => { for (let i = 0; i < 5; i++) await s.advance(100); });
  await page.keyboard.up('KeyW');
  expect(await hooks(page, (s) => 2 - s.player.z)).toBeGreaterThan(0.5);
});

test('the speeds are remembered, and one that was saved wrong is the usual one', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('substitute.look') === null) localStorage.setItem('substitute.look', '{"mouse":80,"keys":"sideways"}');
  });
  await openGame(page);
  await openSettings(page);
  await expect(slider(page, 'mouse')).toHaveValue('80');
  await expect(shown(page, 'mouse')).toHaveText('2.3×');
  await expect(slider(page, 'keys')).toHaveValue('50');
  await expect(shown(page, 'keys')).toHaveText('1×');
  await slider(page, 'keys').fill('75');
  await expect(shown(page, 'keys')).toHaveText('2×');

  await openGame(page);
  await openSettings(page);
  await expect(slider(page, 'mouse')).toHaveValue('80');
  await expect(slider(page, 'keys')).toHaveValue('75');
  await expect(shown(page, 'keys')).toHaveText('2×');
  // in the other languages too
  await page.locator('#settingsOverlay [data-language]').selectOption('es');
  await expect(page.locator('#settingsOverlay')).toContainText('Sensibilidad del ratón');
  await page.locator('#settingsOverlay [data-language]').selectOption('fr');
  await expect(page.locator('#settingsOverlay')).toContainText('Sensibilité de la souris');
});

import { test, expect } from '@playwright/test';
import { closeSheet, freezeRandomness, hooks, openGame, openSettings, startRound } from './helpers.js';

// The menu's music (src/music.js): "Bossa Antigua", going round on the start menu and nowhere else.

const music = (page) => hooks(page, (s) => s.music());
const playing = (page) => expect.poll(async () => (await music(page)).playing);

// A browser that allows no sound until the player has done something on the page (as the ones
// people use do): asked to play before that, it refuses, as they refuse.
const strictBrowser = (page) => page.addInitScript(() => {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (!navigator.userActivation.hasBeenActive) return Promise.reject(new DOMException('play() failed because the user didn\'t interact with the document first.', 'NotAllowedError'));
    return play.call(this);
  };
});

test('the menu’s music is asked to play the moment the page is up, with nothing clicked or pressed: a browser that allows it plays it then', async ({ page }) => {
  // (a browser that says yes to whatever it is asked, and keeps a note of the asking: the one
  // the tests run in refuses sound before a gesture, as the ones people use do)
  await page.addInitScript(() => {
    window.__asked = [];
    HTMLMediaElement.prototype.play = function () {
      window.__asked.push({ src: this.currentSrc || this.src, gesture: navigator.userActivation.hasBeenActive });
      return Promise.resolve();
    };
  });
  await openGame(page);
  const asked = await page.evaluate(() => window.__asked);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked[0].src).toContain('assets/music/bossa-antigua.mp3');
  // (asked before anything had been done on the page)
  expect(asked[0].gesture).toBe(false);
});

test('in a browser that wants a gesture first, a key starts it; and a press on a button waits for the click', async ({ page }) => {
  await strictBrowser(page);
  await openGame(page);
  await page.waitForTimeout(500);
  expect((await music(page)).playing).toBe(false);
  // pressing down on the button that starts class does not let half a note out before the click
  const box = await page.locator('#helpBtn').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  expect((await music(page)).playing).toBe(false);
  // (...the click that follows is what counts)
  await page.mouse.up();
  await playing(page).toBe(true);
  await closeSheet(page);
  await page.reload();
  await page.waitForFunction(() => window.__substitute && window.__substitute.music());
  await page.waitForTimeout(300);
  expect((await music(page)).playing).toBe(false);
  // any key at all
  await page.keyboard.press('Shift');
  await playing(page).toBe(true);
});

test('the menu has music from the first thing the player does, anywhere on the page, and it stops dead when class starts', async ({ page }) => {
  test.slow();
  await strictBrowser(page);
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/assets/music/')) asked.push(r.url()); });
  await openGame(page);
  // it was asked to play as the page came up, and this browser said no: nothing is playing, and
  // the file has not even been asked for
  await page.waitForTimeout(500);
  expect(await music(page)).toMatchObject({ playing: false, loaded: false, loop: true, time: 0, file: 'assets/music/bossa-antigua.mp3' });
  expect(asked).toEqual([]);

  // the first press anywhere starts it, before the button is even let go (on the title, which
  // is nothing that can be clicked): streamed, quiet, and really playing
  const title = await page.locator('#startTitle').boundingBox();
  await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2);
  await page.mouse.down();
  await playing(page).toBe(true);
  await page.mouse.up();
  await expect.poll(async () => (await music(page)).time, { timeout: 60_000 }).toBeGreaterThan(0.2);
  expect(asked.length).toBeGreaterThan(0);
  const quiet = await music(page);
  expect(quiet.muted).toBe(false);
  expect(quiet.volume).toBeCloseTo(0.7 * 0.35, 5);

  // Settings, open over the menu: it plays on, and has a slider of its own under the main volume
  await openSettings(page);
  expect((await music(page)).playing).toBe(true);
  const slider = page.locator('#settingsOverlay [data-music]');
  await expect(slider).toHaveValue('35');
  await slider.fill('80');
  expect((await music(page)).volume).toBeCloseTo(0.7 * 0.8, 5);
  await page.locator('#settingsOverlay [data-volume]').fill('50');
  expect((await music(page)).volume).toBeCloseTo(0.5 * 0.8, 5);
  // the mute switch silences it with everything else
  await page.locator('#settingsOverlay [data-sound]').uncheck();
  expect(await music(page)).toMatchObject({ muted: true, playing: true });
  await expect(slider).toBeDisabled();
  await page.locator('#settingsOverlay [data-sound]').check();
  expect((await music(page)).muted).toBe(false);
  await expect(slider).toBeEnabled();
  await closeSheet(page);

  // How to play, over the menu: still playing, and the credit its licence asks for is there to read
  await page.locator('#helpBtn').click();
  await expect(page.locator('#helpOverlay')).toBeVisible();
  expect((await music(page)).playing).toBe(true);
  await expect(page.locator('#musicCredit')).toHaveText('"Bossa Antigua" Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License. http://creativecommons.org/licenses/by/4.0/');
  await closeSheet(page);

  // the Voice studio plays voices back: the music waits while it is open, and picks up where it was
  await page.locator('#studioBtn').click();
  await expect(page.locator('#studioOverlay')).toBeVisible();
  await playing(page).toBe(false);
  const held = (await music(page)).time;
  expect(held).toBeGreaterThan(0.2);
  await closeSheet(page);
  await playing(page).toBe(true);
  expect((await music(page)).time).toBeGreaterThanOrEqual(held);

  // class starts: it has stopped by the time the click that started it has been dealt with
  expect(await page.evaluate(() => {
    document.getElementById('startBtn').click();
    return { running: window.__substitute.running, playing: window.__substitute.music().playing };
  })).toEqual({ running: true, playing: false });
  await freezeRandomness(page);
  const stopped = (await music(page)).time;
  await page.waitForTimeout(500);
  // not during the period, and no further on than where it was cut off
  expect(await music(page)).toMatchObject({ playing: false, time: stopped });

  // nor on the pause menu, with or without its Settings open
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  expect((await music(page)).playing).toBe(false);
  await openSettings(page);
  await expect(page.locator('#settingsOverlay [data-music]')).toHaveValue('80');
  expect((await music(page)).playing).toBe(false);
  await closeSheet(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  expect((await music(page)).playing).toBe(false);

  // nor on the end screen
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 1));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await page.waitForTimeout(300);
  expect((await music(page)).playing).toBe(false);

  // back at the menu it starts again, from the top
  expect(await page.evaluate(() => {
    document.getElementById('endMenuBtn').click();
    const m = window.__substitute.music();
    return { playing: m.playing, time: m.time };
  })).toEqual({ playing: true, time: 0 });
  await expect(page.locator('#startOverlay')).toBeVisible();
  await expect.poll(async () => (await music(page)).time, { timeout: 60_000 }).toBeGreaterThan(0.1);

  // ...and from the pause menu's "Back to menu" as well
  await startRound(page);
  expect((await music(page)).playing).toBe(false);
  await page.keyboard.press('Escape');
  await page.locator('#pauseMenuBtn').click();
  await page.locator('#confirmYes').click();
  await expect(page.locator('#startOverlay')).toBeVisible();
  await playing(page).toBe(true);

  // the slider's setting is kept between visits
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await openSettings(page);
  await expect(page.locator('#settingsOverlay [data-music]')).toHaveValue('80');
});

test('in a browser that wants a gesture first, when the first click of the visit is the one that starts class, none of the music is heard', async ({ page }) => {
  await strictBrowser(page);
  await openGame(page);
  await startRound(page);
  expect(await music(page)).toMatchObject({ playing: false, time: 0 });
  await page.waitForTimeout(500);
  expect(await music(page)).toMatchObject({ playing: false, time: 0 });
});

test('a key press on the menu starts it too, and a tab put in the background goes quiet', async ({ page }) => {
  await strictBrowser(page);
  await openGame(page);
  await page.keyboard.press('Tab');
  await playing(page).toBe(true);
  // (the tab is hidden, as far as the page can tell)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect((await music(page)).playing).toBe(false);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await playing(page).toBe(true);
});

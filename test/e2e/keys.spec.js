import { test, expect } from '@playwright/test';
import { closeSheet, faceStudent, fakeMicrophone, freezeRandomness, hooks, openGame, openSettings, startRound } from './helpers.js';

// The keys can be changed in the settings (keys.js, settings.js): click an action, press the key
// it should have. A key that another action had is swapped with it; one the game keeps for itself
// is refused; the choice is remembered; and everything on screen that names a key follows it.

const keyButton = (page, action) => page.locator(`#keyList [data-action="${action}"]`);
const bindings = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('substitute.keys') || '{}'));
// (a few frames, so that what was done is drawn)
const frames = (page) => hooks(page, async (s) => { await s.advance(50); await s.advance(50); });

async function give(page, action, key) {
  await keyButton(page, action).click();
  await expect(keyButton(page, action)).toHaveText('Press a key…');
  await page.keyboard.press(key);
}

test('the settings list every action with its key; a click and a key press changes one', async ({ page }) => {
  test.slow();
  await openGame(page);
  await openSettings(page);
  await expect(page.locator('#keyList [data-action]')).toHaveCount(16);
  await expect(keyButton(page, 'forward')).toHaveText('W');
  await expect(keyButton(page, 'turnLeft')).toHaveText('←');
  await expect(keyButton(page, 'pelt')).toHaveText('T');
  await expect(page.locator('#keyList')).toContainText('Throw');
  await expect(page.locator('#keyReset')).toBeDisabled();

  // the space bar throws
  await give(page, 'pelt', 'Space');
  await expect(keyButton(page, 'pelt')).toHaveText('Space');
  await expect(page.locator('#keyStatus')).toHaveText('Throw is now Space.');
  await expect(page.locator('#settingsOverlay')).toBeVisible();
  await expect(keyButton(page, 'pelt')).toBeFocused();
  expect(await bindings(page)).toEqual({ pelt: 'Space' });
  await expect(page.locator('#keyReset')).toBeEnabled();

  // Esc while it is waiting changes nothing, and does not close the settings
  await keyButton(page, 'help').click();
  await expect(keyButton(page, 'help')).toHaveText('Press a key…');
  await page.keyboard.press('Escape');
  await expect(keyButton(page, 'help')).toHaveText('E');
  await expect(page.locator('#settingsOverlay')).toBeVisible();

  // a key the game keeps is refused, and it goes on waiting for another
  await keyButton(page, 'help').click();
  await page.keyboard.press('1');
  await expect(page.locator('#keyStatus')).toContainText('1 can’t be used');
  await expect(keyButton(page, 'help')).toHaveText('Press a key…');
  // a key another action has: the two swap, and the settings say so
  await page.keyboard.press('f');
  await expect(page.locator('#keyStatus')).toHaveText('Help / use is now F. Discipline had that key, so it is now E.');
  await expect(keyButton(page, 'help')).toHaveText('F');
  await expect(keyButton(page, 'discipline')).toHaveText('E');
  expect(await bindings(page)).toEqual({ pelt: 'Space', help: 'KeyF', discipline: 'KeyE' });

  // the controls list in "How to play" and the hint bar follow
  await closeSheet(page);
  await page.locator('#startOverlay [data-open="helpOverlay"]').click();
  const rows = await page.locator('#helpOverlay [data-controls] > div').evaluateAll((items) => items.map((item) => item.textContent));
  expect(rows).toContain('Spacethrow what you are carrying');
  expect(rows).toContain('Fhelp');
  expect(rows).toContain('Ediscipline');
  await closeSheet(page);

  // it is remembered
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await openSettings(page);
  await expect(keyButton(page, 'pelt')).toHaveText('Space');
  await expect(keyButton(page, 'help')).toHaveText('F');

  // and "Reset to defaults" puts every key back
  await page.locator('#keyReset').click();
  await expect(page.locator('#keyStatus')).toHaveText('All keys are back to their defaults.');
  await expect(keyButton(page, 'pelt')).toHaveText('T');
  await expect(keyButton(page, 'help')).toHaveText('E');
  await expect(keyButton(page, 'discipline')).toHaveText('F');
  await expect(page.locator('#keyReset')).toBeDisabled();
  expect(await bindings(page)).toEqual({});
});

test('in the game the new keys do the work, the old ones do nothing, and the screen names the new ones', async ({ page }) => {
  test.slow();
  await openGame(page);
  await openSettings(page);
  // walking on O K L ; turning on U and I, throwing on the space bar, the seating chart on B
  await give(page, 'forward', 'o');
  await give(page, 'left', 'k');
  await give(page, 'back', 'l');
  await give(page, 'right', ';');
  await give(page, 'turnLeft', 'u');
  await give(page, 'turnRight', 'i');
  await give(page, 'pelt', 'Space');
  await give(page, 'seats', 'b');
  await expect(keyButton(page, 'right')).toHaveText(';');
  await closeSheet(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await frames(page);
  // (the list of keys is in the pause menu these days: it is looked at there, further down)
  await expect(page.locator('#actSeats')).toHaveText('BSeats');

  const at = () => hooks(page, (s) => ({ x: s.player.x, z: s.player.z, yaw: s.player.yaw }));
  const hold = async (key, ms = 400) => {
    await page.keyboard.down(key);
    await hooks(page, (s, t) => s.advance(t), ms);
    await page.keyboard.up(key);
    await frames(page);
  };
  // (the teacher starts at the front, facing the class: forward is +z... whichever way, O moves and W does not)
  const start = await at();
  await hold('w');
  expect(await at()).toEqual(start);
  await hold('o');
  const walked = await at();
  expect(Math.hypot(walked.x - start.x, walked.z - start.z)).toBeGreaterThan(0.3);
  await hold('l');
  const back = await at();
  expect(Math.hypot(back.x - start.x, back.z - start.z)).toBeLessThan(0.1);
  await hold('k');
  const left = await at();
  await hold(';');
  const right = await at();
  expect(Math.hypot(left.x - back.x, left.z - back.z)).toBeGreaterThan(0.3);
  expect(Math.hypot(right.x - back.x, right.z - back.z)).toBeLessThan(0.1);
  // turning: U one way, I back again; the arrows no longer turn
  await hold('ArrowLeft');
  expect((await at()).yaw).toBeCloseTo(start.yaw, 5);
  await hold('u');
  expect((await at()).yaw).toBeGreaterThan(start.yaw + 0.3);
  await hold('i');
  expect((await at()).yaw).toBeCloseTo(start.yaw, 2);

  // the space bar throws what is carried, and T does not: the hand that holds it says so, and so
  // does the prompt under the crosshair when somebody is in it
  await hooks(page, (s) => { s.game.stash.push('apple'); });
  await faceStudent(page, 'steve');
  await expect(page.locator('#handRight')).toHaveText('SpaceApple');
  await expect(page.locator('#prompt')).toHaveText(/Space\s*Throw an apple at Steve/);
  await hooks(page, (s) => s.lookAt(0, 0, -1.6, 0, -5));
  await frames(page);
  await expect(page.locator('#actPelt')).toHaveText('SpaceThrow an apple');
  await page.keyboard.press('t');
  await frames(page);
  expect(await hooks(page, (s) => s.game.stash)).toEqual(['apple']);
  await page.keyboard.press('Space');
  await frames(page);
  expect(await hooks(page, (s) => ({ stash: s.game.stash, flying: s.thrown().flying.length + s.thrown().lying.length }))).toEqual({ stash: [], flying: 1 });

  // B opens the seating chart, and R does not
  await page.keyboard.press('r');
  await frames(page);
  await expect(page.locator('#seatChart')).toBeHidden();
  await page.keyboard.press('b');
  await expect(page.locator('#seatChart')).toBeVisible();
  await expect(page.locator('#seatClose')).toHaveText('Done (B)');
  await page.keyboard.press('b');
  await expect(page.locator('#seatChart')).toBeHidden();

  // changed from the pause screen in the middle of a period, a key takes effect at once
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await openSettings(page);
  await give(page, 'pause', 'h');
  await closeSheet(page);
  await page.keyboard.press('h');
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await page.keyboard.press('p');
  await frames(page);
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await page.keyboard.press('h');
  await expect(page.locator('#pauseOverlay')).toBeVisible();

  // the list of keys in the pause menu names the new ones
  await expect(page.locator('#pauseOverlay #hint')).toBeVisible();
  await expect(page.locator('#hint')).toContainText('OKL; move · U/I or mouse turn');
  await expect(page.locator('#hint')).toContainText('Space throw');
  await expect(page.locator('#hint')).toContainText('B seats');
  // and so does the job in hand at the top of the screen (reading the instructions is on the seats key)
  await hooks(page, (s) => s.unreadInstructions());
  await expect(page.locator('#attQuestion')).toHaveText('BRead the instructions on your desk');
});

test('the microphone pill names the key that mutes it, whichever key that is', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await openSettings(page);
  await give(page, 'rollCall', 'v');
  await expect(keyButton(page, 'rollCall')).toHaveText('V');
  await closeSheet(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await expect(page.locator('#heardPill')).toHaveText('Mic on · hold V to mute');
  // Q is nothing now; V, held, mutes
  await page.keyboard.down('q');
  await frames(page);
  expect(await hooks(page, (s) => s.calling().muted)).toBe(false);
  await page.keyboard.up('q');
  await page.keyboard.down('v');
  await expect.poll(() => hooks(page, (s) => s.calling().muted)).toBe(true);
  await page.keyboard.up('v');
  await expect.poll(() => hooks(page, (s) => s.calling().muted)).toBe(false);
});

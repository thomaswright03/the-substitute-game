import { test, expect } from '@playwright/test';
import { closeSheet, freezeRandomness, openGame, openSettings, startRound } from './helpers.js';

// The lightning (src/lightning.js), for anyone who would rather it didn't flash, and when it
// comes with no warning. (The strike itself, act by act, is in voice.spec.js.)

// Zaps Gabe, and plays the strike through on the test's own clock, a fiftieth of a second at a
// time, until the clouds have gone again. Says what was seen on the way.
function strikeThrough(page, how) {
  return page.evaluate(async (how) => {
    const s = window.__substitute;
    s.holdTime();
    await s.advance(1);
    const st = s.game.students.gabeIches;
    if (how === 'zap') {
      Object.assign(st, { active: true, escalation: 50, activatedAt: s.game.elapsed });
      s.rules.discipline(s.game, 'gabeIches', 'zap');
    } else {
      // (the bolt with no build-up before it: the rules' strike, and nothing else)
      s.game.events.push({ type: 'zapStrike', id: 'gabeIches', setOffId: null, t: s.game.elapsed });
    }
    const flash = document.getElementById('flash');
    const seen = { acts: [], level: 0, light: 0, jump: 0, flashed: false, shook: false, bones: false, cover: 0, reached: false, hopped: 0, seconds: 0, gentle: null, lit: 0 };
    let last = 0;
    for (let i = 0; i < 600; i++) {
      await s.advance(20);
      const l = s.lightning(), storm = s.storms()[0];
      if (storm && seen.acts.at(-1) !== storm.act) seen.acts.push(storm.act);
      seen.gentle = l.gentle;
      seen.level = Math.max(seen.level, l.level);
      seen.light = Math.max(seen.light, l.light);
      if (l.light > 0) seen.lit++; // (frames on which the bolt's light was shining)
      seen.cover = Math.max(seen.cover, l.cover);
      seen.jump = Math.max(seen.jump, l.level - last);
      last = l.level;
      seen.flashed = seen.flashed || flash.classList.contains('zap');
      seen.shook = seen.shook || document.getElementById('stage').classList.contains('hit');
      seen.bones = seen.bones || !!(s.world.students.gabeIches.userData.struck && s.world.students.gabeIches.userData.struck.bones.some((b) => b.visible));
      if (l.bolts[0] && l.bolts[0].since >= 0 && l.bolts[0].shown === l.bolts[0].pieces) seen.reached = true;
      seen.hopped = Math.max(seen.hopped, l.hopping);
      seen.seconds += 0.02;
      if (seen.acts.includes('smoking') && !l.clouds) break;
    }
    const struck = s.world.students.gabeIches.userData.struck;
    return { ...seen, sooty: struck.body.filter((m) => m.material.color.getHex() === 0x1b1a19).length, cues: s.audio.cues(), clouds: s.lightning().clouds };
  }, how);
}

test('with Flashing lights switched off the strike comes gently: no flash, no flicker, one slow swell of light', async ({ page }) => {
  test.slow();
  await openGame(page);
  await openSettings(page);
  const flashes = page.locator('#settingsOverlay [data-flashes]');
  await expect(flashes).toBeChecked();
  await expect(page.locator('#settingsOverlay')).toContainText('Flashing lights');
  await flashes.uncheck();
  await closeSheet(page);
  await startRound(page);
  await freezeRandomness(page);

  const seen = await strikeThrough(page, 'zap');
  expect(seen.gentle).toBe(true);
  // the whole show is still there: the clouds over the whole ceiling, the bolt all the way down, bones, soot, thunder
  expect(seen.acts).toEqual(['gathering', 'leader', 'striking', 'smoking']);
  expect(seen.cover).toBeGreaterThan(0.99);
  expect(seen.reached).toBe(true);
  expect(seen.bones).toBe(true);
  expect(seen.sooty).toBeGreaterThan(5);
  expect(seen.cues).toEqual(expect.arrayContaining(['zapCharge', 'thunder']));
  // ...but nothing flashes: the light swells to well under a stroke's brightness, never by much
  // from one moment to the next, and the screen neither whites out nor shakes
  expect(seen.level).toBeGreaterThan(0.3);
  expect(seen.level).toBeLessThanOrEqual(0.41);
  expect(seen.jump).toBeLessThan(0.05);
  expect(seen.light).toBeLessThan(6);
  expect(seen.flashed).toBe(false);
  expect(seen.shook).toBe(false);
  expect(seen.clouds).toBe(false);

  // the switch is remembered, and is the same on the pause menu
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.locator('#settingsOverlay [data-flashes]')).not.toBeChecked();
  await closeSheet(page);
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await openSettings(page);
  await expect(page.locator('#settingsOverlay [data-flashes]')).not.toBeChecked();
  // ...and in the other languages
  await page.locator('#settingsOverlay [data-language]').selectOption('es');
  await expect(page.locator('#settingsOverlay')).toContainText('Luces intermitentes');
  await page.locator('#settingsOverlay [data-language]').selectOption('fr');
  await expect(page.locator('#settingsOverlay')).toContainText('Lumières clignotantes');
});

test('a device that asks for less motion gets the gentle strike without being told to ask', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  await openSettings(page);
  await expect(page.locator('#settingsOverlay [data-flashes]')).toBeChecked();
  await closeSheet(page);
  await startRound(page);
  await freezeRandomness(page);
  const seen = await strikeThrough(page, 'zap');
  expect(seen.gentle).toBe(true);
  expect(seen.acts).toEqual(['gathering', 'leader', 'striking', 'smoking']);
  expect(seen.jump).toBeLessThan(0.05);
  expect(seen.flashed).toBe(false);
  expect(seen.reached).toBe(true);
});

test('as it comes by default the strike is a real flash of light, and things on the desks jump', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const seen = await strikeThrough(page, 'zap');
  expect(seen.gentle).toBe(false);
  expect(seen.acts).toEqual(['gathering', 'leader', 'striking', 'smoking']);
  expect(seen.level).toBeGreaterThan(0.7);
  expect(seen.jump).toBeGreaterThan(0.5);
  expect(seen.light).toBeGreaterThan(10);
  expect(seen.flashed).toBe(true);
  expect(seen.hopped).toBeGreaterThanOrEqual(1);
  // from the first cloud to the last of them gone: a few seconds, not a cutscene
  expect(seen.seconds).toBeGreaterThan(3);
  expect(seen.seconds).toBeLessThan(6);
  expect(seen.clouds).toBe(false);
});

test('a bolt out of a clear sky still comes down from clouds: they are over in a moment, and the leader with them', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const seen = await strikeThrough(page, 'strike');
  expect(seen.acts).toEqual(['leader', 'striking', 'smoking']);
  expect(seen.cover).toBeGreaterThan(0.99);
  expect(seen.reached).toBe(true);
  expect(seen.bones).toBe(true);
  expect(seen.sooty).toBeGreaterThan(5);
  expect(seen.cues).toContain('thunder');
  expect(seen.clouds).toBe(false);
});

test('choosing lightning builds no shaders at that moment (the storm was made ready behind the start screen), its shadows are drawn a few times and not every frame, and the thunder is turned up', async ({ page }) => {
  test.slow();
  // (at a graphics level that has shadows: the storm's light throws its own)
  await page.addInitScript(() => localStorage.setItem('substitute.quality', 'low'));
  await openGame(page);
  // the storm has been up once already, with nothing of it showing, and has come down again
  await expect.poll(() => page.evaluate(() => {
    const l = window.__substitute.lightning();
    return [l.warming, l.clouds, l.shadows].join();
  }), { timeout: 60_000 }).toBe('false,false,1');
  expect(await page.evaluate(() => window.__substitute.quality().shadows)).toBe(true);
  await startRound(page);
  await freezeRandomness(page);
  await page.evaluate(async () => { const s = window.__substitute; await s.advance(50); await s.advance(50); });
  const before = await page.evaluate(() => ({ shaders: window.__substitute.shaders(), shadows: window.__substitute.lightning().shadows }));
  expect(before.shaders).toBeGreaterThan(5);

  const seen = await strikeThrough(page, 'zap');
  expect(seen.acts).toEqual(['gathering', 'leader', 'striking', 'smoking']);
  expect(seen.light).toBeGreaterThan(10);
  expect(seen.bones).toBe(true);
  const after = await page.evaluate(() => ({ shaders: window.__substitute.shaders(), shadows: window.__substitute.lightning().shadows, thunder: window.__substitute.audio.level('thunder') }));
  // every shader the strike was drawn with had been built before lightning was chosen
  expect(after.shaders).toBe(before.shaders);
  // the light shone on a good many frames, and its shadows were drawn on a few of them: when it
  // came on, and when it moved
  const drawn = after.shadows - before.shadows;
  expect(seen.lit).toBeGreaterThan(8);
  expect(drawn).toBeGreaterThanOrEqual(2);
  expect(drawn).toBeLessThan(seen.lit / 2);
  expect(drawn).toBeLessThanOrEqual(10);
  // (the owner asked for more of it)
  expect(after.thunder).toBe(1.7);
});

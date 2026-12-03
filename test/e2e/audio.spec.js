import { test, expect } from '@playwright/test';
import { openSettings, closeSheet, fakeSpeech, freezeRandomness, hooks, openGame, seeSummary, startRound } from './helpers.js';

test('sound starts only after the first interaction, and each event has its cue', async ({ page }) => {
  await openGame(page);
  expect(await hooks(page, (s) => s.audio.started())).toBe(false);
  await startRound(page);
  expect(await hooks(page, (s) => s.audio.started())).toBe(true);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('bell');

  // someone throws while the teacher faces the board: a wind-up, then the hit
  await freezeRandomness(page);
  await hooks(page, (s) => s.lookAt(0, 1.9, -6.2, 0, -4.5));
  await page.waitForFunction(() => window.__substitute.camera.position.z < -4);
  await hooks(page, (s) => { s.game.tuning.gentleStart = false; s.game.tuning.throwChanceAttendance = 1000; });
  await page.waitForFunction(() => {
    const cues = window.__substitute.audio.cues();
    return cues.includes('windup') && cues.indexOf('hit') > cues.indexOf('windup');
  });
  await hooks(page, (s) => { s.game.tuning.throwChanceAttendance = 0; });

  // the last ten seconds tick, and the final bell rings
  await hooks(page, (s) => { s.game.elapsed = s.game.tuning.period - 9; });
  await page.waitForFunction(() => window.__substitute.audio.cues().includes('tick'));
  await expect(page.locator('#bellOverlay')).toBeVisible({ timeout: 30_000 });
  const cues = await hooks(page, (s) => s.audio.cues());
  expect(cues[cues.length - 1]).toBe('bell');
  // ...once: the summary that follows doesn't ring it again (its own sounds come a moment later)
  const bells = cues.filter((cue) => cue === 'bell').length;
  await seeSummary(page);
  expect((await hooks(page, (s) => s.audio.cues())).filter((cue) => cue === 'bell')).toHaveLength(bells);
});

test('mute and volume are remembered between visits', async ({ page }) => {
  await openGame(page);
  await openSettings(page);
  const sound = page.locator('#settingsOverlay [data-sound]');
  const volume = page.locator('#settingsOverlay [data-volume]');
  await expect(sound).toBeChecked();
  await volume.fill('40');
  await sound.uncheck();
  await expect(page.locator('#muteBtn')).toHaveAttribute('aria-pressed', 'true');
  await expect(volume).toBeDisabled();

  await closeSheet(page);
  await openGame(page);
  await expect(page.locator('#startOverlay [data-sound]')).not.toBeChecked();
  await openSettings(page);
  await expect(page.locator('#settingsOverlay [data-volume]')).toHaveValue('40');
  await closeSheet(page);
  await expect(page.locator('#muteBtn')).toHaveAttribute('aria-pressed', 'true');

  // the HUD button and the pause screen show the same setting
  await startRound(page);
  await freezeRandomness(page);
  await page.keyboard.press('m');
  await expect(page.locator('#muteBtn')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.locator('#settingsOverlay [data-sound]')).toBeChecked();
});

// How the sound itself stands: its clock, whether a pause is holding it, which period it is on.
const sound = (page) => hooks(page, (s) => s.audio.state());

test('pausing stops every sound of the period where it is, and resuming carries them on', async ({ page }) => {
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  expect(await sound(page)).toMatchObject({ context: 'running', held: false, interface: 'running' });
  await expect.poll(async () => (await sound(page)).loops).toContain('crowd'); // (the protest outside, going round and round)
  // (a line is being said by the browser's voice when the pause comes)
  await page.evaluate(() => { window.speechSynthesis.speaking = true; window.__speech.length = 0; });

  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await expect.poll(async () => (await sound(page)).context).toBe('suspended');
  const paused = await sound(page);
  expect(paused).toMatchObject({ held: true, interface: 'running' });
  expect(paused.loops).toContain('crowd'); // still there, to carry on
  // the line was stopped mid-word, not thrown away
  expect(await page.evaluate(() => window.__speech)).toEqual(['pause']);
  // the sound's clock stands still for as long as the pause lasts, whatever is clicked meanwhile
  await page.locator('#pauseHelpBtn').click();
  await expect(page.locator('#helpOverlay')).toBeVisible();
  await closeSheet(page);
  await page.waitForTimeout(600);
  expect(await sound(page)).toMatchObject({ context: 'suspended', time: paused.time, held: true });
  // and nothing of the period's starts up behind the menu
  // (a slap: its sound is one of the period's, and so is what the student says to it)
  await hooks(page, (s) => {
    s.game.events.push({ type: 'teacherHit', how: 'slap', id: 'steve', t: s.game.elapsed });
    s.fastForward(0);
  });
  const during = await sound(page);
  expect(during.refused).toBeGreaterThan(paused.refused);
  expect(during.time).toBe(paused.time);
  expect(await page.evaluate(() => window.__speech)).toEqual(['pause']);

  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  expect(await sound(page)).toMatchObject({ held: false, period: paused.period });
  await expect.poll(async () => (await sound(page)).time).toBeGreaterThan(paused.time);
  expect(await page.evaluate(() => window.__speech)).toEqual(['pause', 'resume']);
});

test('the Voice studio still plays a line back while the period behind it is paused', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await sound(page)).context).toBe('suspended');
  await openSettings(page);
  await page.locator('#settingsOverlay [data-open="studioOverlay"]').click();
  await expect(page.locator('#studioOverlay')).toBeVisible();
  await page.locator('#studioTabs .studioTab', { hasText: 'Steve' }).click();
  const before = await hooks(page, (s) => s.voice.clips().length);
  await page.locator('#studioLines [data-slot="talk.0"][data-tool="play"]').click();
  // (a recording is counted as played only once it is sounding: on the interface's own graph)
  await expect.poll(() => hooks(page, (s) => s.voice.clips().length)).toBe(before + 1);
  expect(await hooks(page, (s) => s.voice.clips().at(-1))).toBe('en/steve/talk.0');
  expect(await sound(page)).toMatchObject({ context: 'suspended', held: true, interface: 'running' });
});

test('restarting the period or going back to the menu leaves none of the old period’s sound behind', async ({ page }) => {
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const first = (await sound(page)).period;
  await expect.poll(async () => (await sound(page)).loops).toContain('crowd');

  // restart, from the pause menu, with a line half said
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await sound(page)).context).toBe('suspended');
  await page.evaluate(() => { window.speechSynthesis.speaking = true; window.__speech.length = 0; });
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused);
  expect(await sound(page)).toMatchObject({ held: false, period: first + 1 });
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  // the half-said line was cut off, and the voice is free for the new period
  const asked = await page.evaluate(() => window.__speech);
  expect(asked[0]).toBe('cancel');
  expect(asked.at(-1)).toBe('resume');
  expect(asked).not.toContain('speak');
  // the new period begins with its own bell
  expect((await hooks(page, (s) => s.audio.cues())).at(-1)).toBe('bell');

  // back to the menu, from the pause menu: nothing goes round behind it
  await freezeRandomness(page);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await sound(page)).context).toBe('suspended');
  await page.locator('#pauseMenuBtn').click();
  await page.locator('#confirmYes').click();
  await expect(page.locator('#startOverlay')).toBeVisible();
  expect(await sound(page)).toMatchObject({ held: false, period: first + 2 });
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  await page.waitForTimeout(400);
  expect((await sound(page)).loops).toEqual([]);

  // and from the end of a period: "Back to menu", and "Sub again"
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 1));
  await expect(page.locator('#endOverlay')).toBeVisible();
  const ended = (await sound(page)).period;
  await page.locator('#endMenuBtn').click();
  await expect(page.locator('#startOverlay')).toBeVisible();
  expect((await sound(page)).period).toBe(ended + 1);
  await startRound(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 1));
  await expect(page.locator('#endOverlay')).toBeVisible();
  const again = (await sound(page)).period;
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  expect(await sound(page)).toMatchObject({ held: false, period: again + 1 });
});

test('the bell’s question holds the period’s sound too, and rings over it', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const before = await sound(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 1, {}, 'ask'));
  await expect(page.locator('#bellOverlay')).toBeVisible();
  await expect.poll(async () => (await sound(page)).context).toBe('suspended');
  // (the bell was the interface's to ring: it was not one of the sounds the pause turned away)
  expect(await sound(page)).toMatchObject({ held: true, interface: 'running', refused: before.refused, period: before.period });
  expect((await hooks(page, (s) => s.audio.cues())).at(-1)).toBe('bell');

  // "Keep going": the same sounds carry on
  await page.locator('#bellStayBtn').click();
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  expect(await sound(page)).toMatchObject({ held: false, period: before.period });

  // the summary, from the pause menu: what the pause was holding does not play on over it
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await sound(page)).context).toBe('suspended');
  await page.locator('#pauseSummaryBtn').click();
  await expect(page.locator('#endOverlay')).toBeVisible();
  expect(await sound(page)).toMatchObject({ held: false, period: before.period + 1 });
  await expect.poll(async () => (await sound(page)).context).toBe('running');
});

import { test, expect } from '@playwright/test';
import { fakeMicrophone, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, shippedVoices, startRound } from './helpers.js';

// The protest outside can be heard: louder toward the windows, much louder (and clearer) through
// an open one, where every few seconds somebody reads his sign out: from his recording of it
// when he has made one, and until then in the browser's voice.

const SIGNS = ['STOP PERIOD CRAMPS', 'MEN AGAINST CRAMPS', 'CRAMPS: NOT ON OUR WATCH', 'DADS FOR HEATING PADS', 'HONK IF YOU HATE CRAMPS', 'WE DON’T GET IT BUT WE’RE MAD',
  'MY WIFE SENT ME', 'END THE CRAMPS NOW', 'BROS BEFORE CRAMPS', 'HOT WATER BOTTLES FOR ALL', 'WHAT DO WE WANT? NO CRAMPS!', 'I’M JUST HERE FOR THE SNACKS'];

// Stands the teacher at (x, z), looking at a point on the window wall, and plays a moment.
function standAt(page, x, z, lookZ = z, lookY = 1.5) {
  return hooks(page, async (s, a) => {
    s.lookAt(4.76, a.lookY, a.lookZ, a.x, a.z);
    await s.advance(100);
    await s.advance(100);
    return s.crowd();
  }, { x, z, lookZ, lookY });
}

// Lets `seconds` of play pass, half a second to a frame (frames are slow to draw in the tests).
function play(page, seconds) {
  return hooks(page, async (s, n) => {
    for (let i = 0; i < n; i++) await s.advance(500);
  }, Math.round(seconds * 2));
}

test.beforeEach(async ({ page }) => {
  // (nobody has recorded anything, unless a test says so: the placeholder voice reads the signs)
  await noShippedVoices(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
});

test('the crowd outside is a murmur from across the room and louder with every step toward the windows', async ({ page }) => {
  test.slow();
  // (the third window, at z = 1: the aisle beside it is clear of desks)
  const far = await standAt(page, -4.2, 1);
  const middle = await standAt(page, 0, 1);
  const near = await standAt(page, 3.6, 1);
  expect(far.gain).toBeGreaterThan(0);
  expect(middle.gain).toBeGreaterThan(far.gain * 1.3);
  expect(near.gain).toBeGreaterThan(middle.gain * 1.5);
  expect(near.gain).toBeGreaterThan(far.gain * 4);
  // through shut windows it is muffled, wherever it is heard from
  for (const heard of [far, middle, near]) expect(heard.cutoff).toBeLessThan(800);
  expect(near.open).toEqual([false, false, false, false]);
  // it is a sound that goes round: asked for all period, and sounding once sound has started
  expect(near.loop).toMatchObject({ sounding: true });
  expect(near.loop.gain).toBeCloseTo(near.gain, 5);

  // it comes from the side the windows are on: with the board ahead, that is the teacher's right
  const board = await hooks(page, async (s) => {
    s.lookAt(0, 1.6, -6.2, 0, 1);
    await s.advance(100);
    return s.crowd();
  });
  expect(board.pan).toBeGreaterThan(0.3);
  // ...and with their back to it they hear less of it than facing it
  const away = await hooks(page, async (s) => {
    s.lookAt(-4.6, 1.6, 1, 3.6, 1);
    await s.advance(100);
    return s.crowd();
  });
  expect(away.gain).toBeLessThan(near.gain * 0.7);

  // a pause silences it, and it comes back; the end of the period stops it
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await hooks(page, (s) => s.advance(100));
  expect((await hooks(page, (s) => s.crowd())).gain).toBe(0);
  await page.locator('#resumeBtn').click();
  await hooks(page, (s) => s.advance(100));
  expect((await hooks(page, (s) => s.crowd())).gain).toBeGreaterThan(0);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => s.crowd())).toMatchObject({ gain: 0, loop: null });
});

test('a window can be opened: the crowd comes in, and every few seconds somebody reads his sign out', async ({ page }) => {
  test.slow();
  // from across the room there is nothing to open
  await standAt(page, 0, 1);
  expect(await hooks(page, (s) => s.context()?.kind)).not.toBe('window');
  // up close, looking at the sash, there is
  const shut = await standAt(page, 3.5, 1);
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'window', id: '2' });
  await expect(page.locator('#prompt')).toHaveText('EOpen the window');
  await expect(page.locator('#actPrimary')).toHaveText('EOpen window');

  await page.keyboard.press('e');
  await play(page, 1);
  const open = await hooks(page, (s) => s.crowd());
  expect(open.open).toEqual([false, false, true, false]);
  expect(open.lift[2]).toBe(1);
  expect(open.gain).toBeGreaterThan(shut.gain * 2);
  expect(open.cutoff).toBeGreaterThan(5000);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('windowOpen');
  await expect(page.locator('#log')).toContainText('You push the window up.');
  // (and, with no microphone, the key that asks the man outside for what he is holding)
  await expect(page.locator('#prompt')).toHaveText('EClose the windowQAsk for his gun');
  // nobody has read anything yet; a few seconds on, somebody has
  expect(open.readings).toEqual([]);
  await play(page, 4);
  const first = await hooks(page, (s) => s.crowd().readings);
  expect(first).toHaveLength(1);
  expect(SIGNS).toContain(first[0].text);
  expect(first[0].window).toBe(2);
  await expect(page.locator('#log')).toContainText(`A man outside reads his sign: “${first[0].text}”`);
  // ...out loud, in a voice of his own, not in capitals
  const said = await page.evaluate(() => window.__said);
  expect(said).toHaveLength(1);
  expect(said[0].text.toUpperCase()).toBe(first[0].text);
  expect(said[0].text).not.toBe(first[0].text);
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: `protester${first[0].voice + 1}`, source: 'speech' });

  // and they keep at it: another sign, another man
  await play(page, 13);
  const more = await hooks(page, (s) => s.crowd().readings);
  expect(more.length).toBeGreaterThanOrEqual(2);
  expect(more.length).toBeLessThanOrEqual(3);
  expect(more[1].text).not.toBe(more[0].text);
  expect(more[1].voice).not.toBe(more[0].voice);
  const voices = await page.evaluate(() => window.__said.map((u) => u.pitch));
  expect(voices[1]).not.toBe(voices[0]);

  // from the far side of the room the open window is still heard, but less
  const across = await standAt(page, -4.2, 1);
  expect(across.gain).toBeLessThan(open.gain * 0.5);
  expect(across.cutoff).toBeGreaterThan(5000);

  // shut again: the murmur is back, and nobody else is heard reading
  await standAt(page, 3.5, 1);
  await page.keyboard.press('e');
  await play(page, 1);
  const again = await hooks(page, (s) => s.crowd());
  expect(again.open).toEqual([false, false, false, false]);
  expect(again.lift[2]).toBe(0);
  expect(again.cutoff).toBeLessThan(800);
  expect(again.gain).toBeCloseTo(shut.gain, 2);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('windowShut');
  await expect(lastLog(page)).toHaveText('You pull the window down.');
  const count = again.readings.length;
  await play(page, 15);
  expect((await hooks(page, (s) => s.crowd().readings)).length).toBe(count);
  expect(await page.evaluate(() => window.__said.length)).toBe(count);
});

test('a new period starts with every window shut, and a window somebody went through lets the crowd in', async ({ page }) => {
  test.slow();
  await standAt(page, 3.5, -1.7);
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'window', id: '1' });
  await page.keyboard.press('e');
  await play(page, 1);
  expect((await hooks(page, (s) => s.crowd())).open).toEqual([false, true, false, false]);

  // the next period
  await page.keyboard.press('Escape');
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused);
  await freezeRandomness(page);
  const fresh = await standAt(page, 3.5, -1.7);
  expect(fresh.open).toEqual([false, false, false, false]);
  expect(fresh.lift).toEqual([0, 0, 0, 0]);
  expect(fresh.readings).toEqual([]);
  expect(fresh.cutoff).toBeLessThan(800);
  await expect(page.locator('#prompt')).toHaveText('EOpen the window');

  // Steve loses it and goes out through the glass (a roll under 0.4 is a window: getaway.spec.js)
  await hooks(page, async (s) => {
    const random = Math.random;
    Math.random = () => 0.1;
    const st = s.game.students.steve;
    st.active = true;
    st.escalation = 100;
    st.activatedAt = s.game.elapsed;
    await s.advance(50);
    Math.random = random;
    for (let i = 0; i < 400 && s.getaways().leaving.some((g) => g.id === 'steve'); i++) await s.advance(50);
  });
  const broken = await hooks(page, (s) => s.getaways().brokenWindows);
  expect(broken).toHaveLength(1);
  // that window is open now, whatever its sash says: the crowd comes through it clearly
  const z = [-4.4, -1.7, 1.0, 3.7][broken[0]];
  const through = await standAt(page, 3.5, z);
  expect(through.open).toEqual([false, false, false, false]);
  expect(through.cutoff).toBeGreaterThan(5000);
  expect(through.gain).toBeGreaterThan(fresh.gain * 1.5);
  // ...and it is past opening and shutting: nothing offers to
  await expect(page.locator('#prompt')).not.toContainText('the window');
  await expect(page.locator('#actPrimary')).toBeHidden();
  // somebody out there has something to read to the class
  await play(page, 5);
  const readings = await hooks(page, (s) => s.crowd().readings);
  expect(readings.length).toBeGreaterThanOrEqual(1);
  expect(readings[0].window).toBe(broken[0]);
});

test('a sign somebody has recorded is played from his recording; one whose file can’t be read is left to the placeholder voice', async ({ page }) => {
  test.slow();
  // the first man's recording of the first sign is there (the file is a student's: any sound
  // will do), and the second man's of the second sign is listed but missing
  await shippedVoices(page, { 'en/protester1/sign.0': 'en/steve/talk.0.mp3', 'en/protester2/sign.1': 'en/protester2/nothing-here.mp3' });
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await standAt(page, 3.5, 1);
  // Lets play pass with every roll of the dice a zero: the soonest a sign can be read, the first
  // sign and the first man, and then (never the same twice running) the second of each.
  const rigged = (seconds) => hooks(page, async (s, n) => {
    const random = Math.random;
    Math.random = () => 0;
    for (let i = 0; i < n; i++) await s.advance(500);
    Math.random = random;
  }, Math.round(seconds * 2));
  await page.keyboard.press('e');
  await rigged(4);
  expect(await hooks(page, (s) => s.crowd().readings)).toEqual([{ text: SIGNS[0], voice: 0, window: 2 }]);
  await expect(page.locator('#log')).toContainText(`A man outside reads his sign: “${SIGNS[0]}”`);
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toEqual({ id: 'protester1', text: 'Stop period cramps', source: 'file' });
  // (a recording is counted as played once it is sounding)
  await expect.poll(() => hooks(page, (s) => s.voice.clips())).toEqual(['en/protester1/sign.0']);
  // ...and the browser's voice had nothing to say about it
  expect(await page.evaluate(() => window.__said)).toEqual([]);

  // (the recording has had its say, well before the next man starts)
  await page.waitForTimeout(3000);
  await rigged(8);
  expect((await hooks(page, (s) => s.crowd().readings)).slice(1)).toEqual([{ text: SIGNS[1], voice: 1, window: 2 }]);
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: 'protester2', text: 'Men against cramps' });
  // his file is not there: the placeholder voice shouts it, as the second man
  await expect.poll(() => page.evaluate(() => window.__said.map((u) => u.text))).toEqual(['Men against cramps']);
  const shouted = await page.evaluate(() => window.__said[0]);
  expect(shouted).toMatchObject({ pitch: 1, lang: 'en-US' });
  expect(shouted.rate).toBeCloseTo(1.14, 3);
  expect(await hooks(page, (s) => s.voice.clips())).toEqual(['en/protester1/sign.0']);
});

test('the crowd is as loud as the share of it still standing: every man shot takes his part of the noise with him, and with the last of them it is silent', async ({ page }) => {
  test.slow();
  // at an open window, where the crowd is at its loudest
  await standAt(page, 3.5, 1);
  await page.keyboard.press('e');
  await play(page, 1);
  const full = await hooks(page, (s) => s.crowd());
  const all = full.men.all;
  expect(all).toBeGreaterThan(100);
  expect(full.men.standing).toBe(all);
  expect(full.left).toBe(1);
  expect(full.gain).toBeGreaterThan(0.2);
  // Shoots men `from` to `to` (without the shooting) and lets a few seconds pass.
  const drop = (from, to) => hooks(page, async (s, a) => {
    for (let i = a.from; i < a.to; i++) s.dropProtester(i);
    for (let i = 0; i < 8; i++) await s.advance(500);
    return s.crowd();
  }, { from, to });

  // one man down is one man's worth quieter
  const one = await drop(0, 1);
  expect(one.men).toEqual({ all, standing: all - 1 });
  expect(one.left).toBeCloseTo(1 - 1 / all, 6);
  expect(one.gain).toBeCloseTo(full.gain * (1 - 1 / all), 5);
  // ...half of them, half as loud: and it is still an open window's sound, only less of it
  const half = Math.floor(all / 2);
  const halved = await drop(1, half);
  expect(halved.men.standing).toBe(all - half);
  expect(halved.left).toBeCloseTo((all - half) / all, 6);
  expect(halved.gain).toBeCloseTo(full.gain * (all - half) / all, 5);
  expect(halved.cutoff).toBe(full.cutoff);
  expect(halved.loop).toMatchObject({ sounding: true });
  expect(halved.loop.gain).toBeCloseTo(halved.gain, 5);
  // through a shut window, and from across the room, it is the same share of what it was there
  await page.keyboard.press('e');
  await play(page, 1);
  const shut = await standAt(page, 0, 1);
  expect(shut.gain).toBeGreaterThan(0);
  expect(shut.gain).toBeLessThan(halved.gain * 0.5);
  expect(shut.left).toBeCloseTo((all - half) / all, 6);
  await standAt(page, 3.5, 1);
  await page.keyboard.press('e');
  await play(page, 1);

  // all but one: one man's worth of noise is left
  const last = await drop(half, all - 1);
  expect(last.men.standing).toBe(1);
  expect(last.gain).toBeCloseTo(full.gain / all, 5);
  expect(last.gain).toBeGreaterThan(0);
  // and with him, nothing: no crowd, and nobody to read a sign out however long the window is open
  const none = await drop(all - 1, all);
  expect(none.men).toEqual({ all, standing: 0 });
  expect(none.left).toBe(0);
  expect(none.gain).toBe(0);
  expect(none.loop.gain).toBe(0);
  const read = none.readings.length;
  await play(page, 16);
  const after = await hooks(page, (s) => s.crowd());
  expect(after.readings.length).toBe(read);
  expect(after.gain).toBe(0);

  // a new period: they are all back, and so is the noise
  await page.keyboard.press('Escape');
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused);
  await freezeRandomness(page);
  await standAt(page, 3.5, 1);
  await page.keyboard.press('e');
  await play(page, 1);
  const again = await hooks(page, (s) => s.crowd());
  expect(again.men).toEqual({ all, standing: all });
  expect(again.left).toBe(1);
  expect(again.gain).toBeCloseTo(full.gain, 3);
});

test('when the crowd turns into Triple T it stops chanting, open window or not', async ({ page }) => {
  test.slow();
  // (the words are said into a microphone: the page is opened again with one)
  await fakeMicrophone(page);
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await standAt(page, 3.5, 1);
  await page.keyboard.press('e');
  await play(page, 1);
  const before = await hooks(page, (s) => s.crowd());
  expect(before.open[2]).toBe(true);
  expect(before.gain).toBeGreaterThan(0.2);

  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // (the period's clock runs under his visit now: the bell is kept well out of this test's way)
  await hooks(page, (s) => { s.game.tuning.period = 1e6; });
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');
  await hooks(page, async (s) => {
    for (let i = 0; i < 60 && s.scene.getObjectByName('protest').userData.turned < 3; i++) await s.advance(250);
    await s.advance(100);
  });
  expect(await hooks(page, (s) => s.scene.getObjectByName('protest').userData.turned)).toBe(3);
  const turned = await hooks(page, (s) => s.crowd());
  expect(turned.gain).toBe(0);
  // ...and nobody out there reads anything to anybody
  const count = turned.readings.length;
  await play(page, 14);
  expect((await hooks(page, (s) => s.crowd().readings)).length).toBe(count);
});

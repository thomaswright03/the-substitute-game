import { test, expect } from '@playwright/test';
import { closeSheet, fakeMicInputs, fakeMicrophone, faceStudent, freezeRandomness, hooks, openGame, openSettings, startRound } from './helpers.js';

// The microphone in Settings (src/micsettings.js): which one, a live level meter, what was
// recognised, and the spellings a player teaches the game for the names it gets wrong
// (src/spellings.js). And, in play, the note that says a microphone looks dead (src/call.js).

const mic = (page) => hooks(page, (s) => s.micSettings());
const level = (page) => page.locator('#micMeter').getAttribute('aria-valuenow').then(Number);
const row = (page, id) => page.locator(`#micNames [data-student="${id}"]`);
const chips = (page, id) => row(page, id).locator('.chip');
const taught = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('substitute.heardAs') || '{}'));

test('Settings shows the microphone being heard: a meter that moves, what was recognised, and which microphone', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await fakeMicInputs(page);
  await openGame(page);
  await openSettings(page);
  const sheet = page.locator('#settingsOverlay'), button = page.locator('#micTest'), status = page.locator('#micStatus'), heard = page.locator('#micHeard');
  await expect(sheet).toContainText('Microphone');
  await expect(sheet).toContainText('Check here, before a period starts, that the game can hear you.');
  // it says plainly what the choice of microphone is for, and what it cannot do
  await expect(sheet).toContainText('This choice is for the level meter. To turn what you say into words your browser always listens to its own default microphone');
  // the microphones the browser offers (it keeps their names to itself until the page may listen)
  const device = page.locator('#micDevice');
  await expect(device.locator('option')).toHaveText(['The browser’s default', 'Microphone 1', 'Microphone 2']);
  await expect(device).toHaveValue('');
  await expect(button).toHaveText('Test the microphone');
  expect(await level(page)).toBe(0);
  expect(await mic(page)).toMatchObject({ testing: false, heard: null });
  expect(await page.evaluate(() => window.__mic.listening)).toBe(false);

  // the test: the microphone is opened, the bar moves, and the recogniser listens
  await button.click();
  await expect(button).toHaveText('Stop the test');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(status).toHaveText('Listening. Speak, and the bar should move.');
  await expect.poll(() => level(page)).toBeGreaterThan(60);
  expect(await page.evaluate(() => window.__input.asked)).toEqual([{ audio: true }]);
  await expect(device.locator('option')).toHaveText(['The browser’s default', 'Desk microphone', 'Headset']);
  await expect(heard).toHaveText('Say something…');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.hear('good morning'));
  await expect(heard).toHaveText('It heard: “good morning”');
  await page.evaluate(() => window.__mic.say('good morning class', 'good mourning glass'));
  await expect(heard).toHaveText('It heard: “good morning class”');
  // (a rude word in it is masked here as it is everywhere else the microphone is shown)
  await page.evaluate(() => window.__mic.say('you little shit'));
  await expect(heard.locator('.masked')).toHaveCount(1);
  await expect(heard).not.toContainText('shit');
  await expect(heard).toContainText('It heard: “you little');
  expect((await mic(page)).heard).toBe('you little shit');

  // quieter, the bar is lower; with nothing at all coming from it, it empties, and after a few seconds the section says so
  const loud = await level(page);
  await page.evaluate(() => { window.__input.level = 0.004; });
  await expect.poll(() => level(page)).toBeLessThan(loud - 25);
  expect(await level(page)).toBeGreaterThan(5);
  await page.evaluate(() => { window.__input.level = 0; });
  await expect.poll(() => level(page), { timeout: 20_000 }).toBe(0);
  await expect(status).toHaveText('Nothing at all is coming from this microphone. Is it muted, unplugged, or the wrong one?', { timeout: 30_000 });
  // ...and takes it back the moment there is sound again
  await page.evaluate(() => { window.__input.level = 0.2; });
  await expect(status).toHaveText('Listening. Speak, and the bar should move.');
  await expect.poll(() => level(page)).toBeGreaterThan(60);

  // another microphone: the test moves over to it, and the choice is remembered
  await device.selectOption('headset');
  await expect.poll(() => page.evaluate(() => window.__input.asked.length)).toBe(2);
  expect(await page.evaluate(() => window.__input.asked[1])).toEqual({ audio: { deviceId: { exact: 'headset' } } });
  await expect.poll(() => page.evaluate(() => window.__input.open)).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('substitute.micDevice'))).toBe('headset');
  await expect(button).toHaveText('Stop the test');

  // stopped: the microphone is let go of, the bar is empty, nothing is listening
  await button.click();
  await expect(button).toHaveText('Test the microphone');
  await expect(status).toHaveText('');
  await expect(heard).toHaveText('');
  expect(await level(page)).toBe(0);
  expect(await page.evaluate(() => ({ open: window.__input.open, listening: window.__mic.listening }))).toEqual({ open: 0, listening: false });

  // closing the settings stops a test that was left running
  await button.click();
  await expect.poll(() => level(page)).toBeGreaterThan(60);
  await closeSheet(page);
  expect(await mic(page)).toMatchObject({ testing: false });
  expect(await page.evaluate(() => ({ open: window.__input.open, listening: window.__mic.listening }))).toEqual({ open: 0, listening: false });

  // the next visit: the same microphone is chosen
  await openGame(page);
  await openSettings(page);
  await expect(device).toHaveValue('headset');
  // in the other languages
  await page.locator('#settingsOverlay [data-language]').selectOption('es');
  await expect(button).toHaveText('Probar el micrófono');
  await page.locator('#settingsOverlay [data-language]').selectOption('fr');
  await expect(button).toHaveText('Tester le micro');
});

test('a microphone the browser will not open, and a browser that cannot recognise speech, are said plainly', async ({ page }) => {
  await fakeMicInputs(page, { refuses: true });
  // (a browser with no speech recognition at all)
  await page.addInitScript(() => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;
  });
  await openGame(page);
  await openSettings(page);
  await expect(page.locator('#micNamesStatus')).toHaveText('This browser can’t turn speech into text, so here the game is played with the keyboard.');
  await expect(page.locator('#micNames [data-teach]').first()).toBeDisabled();
  await page.locator('#micTest').click();
  await expect(page.locator('#micStatus')).toHaveText('The microphone is switched off for this page. Allow it in the browser’s site settings (the padlock by the address) and try again.');
  await expect(page.locator('#micTest')).toHaveText('Test the microphone');
  expect(await mic(page)).toMatchObject({ testing: false });
  expect(await level(page)).toBe(0);
});

test('a spelling taught in Settings calls the right student, by typing it or by “Teach it”', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await openSettings(page);
  const status = page.locator('#micNamesStatus');
  await expect(page.locator('#settingsOverlay')).toContainText('Names it gets wrong');
  await expect(page.locator('#micNames [data-student]')).toHaveCount(8);
  await expect(row(page, 'dixieNormous')).toContainText('Dixie Normous');
  await expect(chips(page, 'dixieNormous')).toHaveCount(0);

  // typed: what this player's microphone makes of "Dixie Normous"
  const input = row(page, 'dixieNormous').locator('input');
  await input.fill('Taxi door mouse');
  // (the letters typed are a spelling, not the game's keys; Enter adds it)
  await input.press('Enter');
  await expect(chips(page, 'dixieNormous')).toHaveText(['taxi door mouse×']);
  await expect(status).toHaveText('Added: “taxi door mouse” now calls Dixie Normous.');
  await expect(input).toHaveValue('');
  await expect(page.locator('#settingsOverlay')).toBeVisible();
  expect(await taught(page)).toEqual({ dixieNormous: ['taxi door mouse'] });
  // the same again is not added twice; nothing is not added at all; and what already calls them needs no teaching
  await input.fill('taxi  DOOR mouse');
  await row(page, 'dixieNormous').locator('[data-add]').click();
  await expect(status).toHaveText('Dixie Normous has that one already.');
  await input.fill('?!');
  await row(page, 'dixieNormous').locator('[data-add]').click();
  await expect(status).toHaveText('There is nothing there to add: it needs at least one letter.');
  await input.fill('dixie enormous');
  await row(page, 'dixieNormous').locator('[data-add]').click();
  await expect(status).toHaveText('“dixie enormous” already calls Dixie Normous: nothing to add.');
  await expect(chips(page, 'dixieNormous')).toHaveCount(1);

  // "Teach it": it listens once, and adds what it heard
  const teach = row(page, 'benDover').locator('[data-teach]');
  await expect(teach).toHaveText('Teach it');
  await teach.click();
  await expect(teach).toHaveText('Listening…');
  await expect(status).toHaveText('Say “Ben Dover” now…');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  expect((await mic(page)).teaching).toBe('benDover');
  // (while it is listening for one name, the others wait their turn)
  await expect(row(page, 'steve').locator('[data-teach]')).toBeDisabled();
  await page.evaluate(() => window.__mic.hear('pen'));
  await expect(chips(page, 'benDover')).toHaveCount(0);
  await page.evaluate(() => window.__mic.say('Pen clover.', 'pen clove'));
  await expect(chips(page, 'benDover')).toHaveText(['pen clover×']);
  await expect(status).toHaveText('Added: “pen clover” now calls Ben Dover.');
  await expect(teach).toHaveText('Teach it');
  expect(await page.evaluate(() => window.__mic.listening)).toBe(false);
  expect((await mic(page)).teaching).toBe(null);
  // a rude spelling is kept as it was heard, and shown masked
  await row(page, 'hughJass').locator('[data-teach]').click();
  await page.evaluate(() => window.__mic.say('few shit'));
  await expect(chips(page, 'hughJass')).toHaveCount(1);
  await expect(chips(page, 'hughJass').locator('.masked')).toHaveCount(1);
  await expect(row(page, 'hughJass')).not.toContainText('shit');
  await expect(status).not.toContainText('shit');
  await expect(status.locator('.masked')).toHaveCount(1);
  expect(await taught(page)).toEqual({ dixieNormous: ['taxi door mouse'], benDover: ['pen clover'], hughJass: ['few shit'] });
  // one can be forgotten again
  await chips(page, 'hughJass').locator('.chipX').click();
  await expect(chips(page, 'hughJass')).toHaveCount(0);
  await expect(status).toHaveText('Forgotten: Hugh Jass has one spelling fewer.');
  // pressing "Teach it" again while it listens is changing one's mind
  await teach.click();
  await expect(teach).toHaveText('Listening…');
  await teach.click();
  await expect(teach).toHaveText('Teach it');
  await expect(chips(page, 'benDover')).toHaveCount(1);

  // in class: said the way this player's microphone hears it, the name calls that student
  await closeSheet(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await faceStudent(page, 'dixieNormous');
  await page.evaluate(() => window.__mic.say('taxi door mouse'));
  await expect(page.locator('#log')).toContainText('Dixie Normous answered from');
  expect(await hooks(page, (s) => s.game.attendance.remaining.includes('dixieNormous'))).toBe(false);
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await page.evaluate(() => window.__mic.say('is pen clover here'));
  await expect(page.locator('#log')).toContainText('Ben Dover answered from');
  // (the one that was forgotten calls nobody)
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await page.evaluate(() => window.__mic.say('few shit'));
  await hooks(page, async (s) => { await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.game.attendance.remaining.includes('hughJass'))).toBe(true);

  // the next visit: they are still taught
  await openGame(page);
  await openSettings(page);
  await expect(chips(page, 'dixieNormous')).toHaveText(['taxi door mouse×']);
  await expect(chips(page, 'benDover')).toHaveText(['pen clover×']);
});

test('in class, a microphone that is open and has never heard a word is said so, once; one that has heard anything is left alone', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const note = page.locator('#micNote');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await expect(note).toBeHidden();
  // (three quarters of a minute of an open microphone with nothing heard: the test winds the watch on)
  expect(await hooks(page, (s) => s.micWatch())).toMatchObject({ heard: false, told: false });
  await hooks(page, (s) => { s.micWatch().quiet = 10; });
  await hooks(page, async (s) => { await s.advance(50); await s.advance(50); });
  await expect(note).toBeHidden();
  await hooks(page, (s) => { s.micWatch().quiet = 44.99; });
  await expect(note).toBeVisible({ timeout: 30_000 });
  await expect(note).toHaveText('The microphone is open, but it hasn’t heard a word. If it isn’t picking you up, pause (P) and test it in Settings; or switch off “Talk to the class by voice” there and play with the keyboard.');
  expect(await hooks(page, (s) => s.calling().warning)).toBe('silent');
  // the game goes on as it was: the microphone stays open
  expect(await hooks(page, (s) => s.calling())).toMatchObject({ open: true, byVoice: true });

  // something is heard after all: the note goes at once, and the name is a name
  await faceStudent(page, 'benDover');
  await page.evaluate(() => window.__mic.say('Ben Dover'));
  await expect(note).toBeHidden();
  await expect(page.locator('#log')).toContainText('Ben Dover answered from');
  // ...and it is not said again, however long the silence after
  await hooks(page, (s) => { s.micWatch().quiet = 500; });
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(50); });
  await expect(note).toBeHidden();
  expect(await hooks(page, (s) => s.micWatch())).toMatchObject({ heard: true, told: true });
});

test('a quiet teacher whose microphone has been heard is never told it is dead', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const note = page.locator('#micNote');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('right then'));
  await hooks(page, async (s) => { await s.advance(50); await s.advance(50); });
  await hooks(page, (s) => { s.micWatch().quiet = 500; });
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(50); });
  await expect(note).toBeHidden();
  expect(await hooks(page, (s) => s.micWatch())).toMatchObject({ heard: true, told: false });
});

test('a microphone the browser refuses: the note says the keyboard has taken over, and which key', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page, { refuses: true });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const note = page.locator('#micNote');
  await expect(note).toBeVisible({ timeout: 30_000 });
  await expect(note).toHaveText('The microphone isn’t working, so the keyboard does the talking now: Q calls a name. You can test the microphone in Settings.');
  await expect(page.locator('#log')).toContainText('The microphone is switched off for this page, so press Q to call each name instead.');
  expect(await hooks(page, (s) => s.calling())).toMatchObject({ open: false, byVoice: false, warning: 'stopped' });
  // the key does call a name
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await page.keyboard.press('q');
  await expect(page.locator('#log')).toContainText('Dixie Normous');
  // the note does not stay for ever: a quarter of a minute, and it is gone for the rest of the visit
  await expect(note).toBeHidden({ timeout: 40_000 });
  await hooks(page, (s) => { s.micWatch().quiet = 500; });
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(50); });
  await expect(note).toBeHidden();
});

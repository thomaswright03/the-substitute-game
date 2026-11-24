import { test, expect } from '@playwright/test';
import { activate, faceStudent, fakeMicrophone, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// The moments the teacher has to say something out loud that isn't a name (src/asides.js).

// Attendance is behind us, and time passes only when the test says so.
function midLesson(page) {
  return hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.holdTime();
  });
}

test('a question with a catch in it: the obvious answer is what the class was waiting for', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await midLesson(page);
  await activate(page, 'steve', 30);

  expect(await hooks(page, (s) => s.startAside('question', { index: 1 }))).toBe(true);
  await expect(page.locator('#noteCard')).toBeVisible();
  await expect(page.locator('#noteKicker')).toContainText('has a question');
  await expect(page.locator('#noteText')).toHaveText('Sub! Sub! What’s under there?');
  await expect(page.locator('#noteHint')).toHaveText('Press Q to answer… if you dare.');
  const asker = await hooks(page, (s) => s.aside().id);
  expect(asker).not.toBe('steve'); // the one acting up has other things on his mind
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: asker, text: 'Sub! Sub! What’s under there?' });

  // the teacher walks into it
  const before = await hooks(page, (s) => s.game.students.steve.escalation);
  await page.keyboard.press('q');
  await expect(page.locator('#log')).toContainText('You walked right into it. The class howls.');
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: asker, text: 'You said underwear!' });
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'teacher').map((l) => l.text))).toEqual(['Under where?']);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('laughBig');
  expect(await hooks(page, (s) => s.game.students.steve.escalation)).toBeCloseTo(before + 6, 5);
  await expect(page.locator('#noteHint')).toBeHidden();

  // the next one is met with silence, and the class thinks the better of the substitute for it
  await hooks(page, async (s) => {
    for (let i = 0; i < 8; i++) await s.advance(500);
    s.game.students.steve.escalation = 30;
  });
  await expect(page.locator('#noteCard')).toBeHidden();
  expect(await hooks(page, (s) => s.startAside('question', { index: 0 }))).toBe(true);
  await expect(page.locator('#noteText')).toHaveText('Sub! How do you spell “ICUP”?');
  await hooks(page, async (s) => {
    for (let i = 0; i < 20 && s.aside(); i++) await s.advance(500);
  });
  await expect(page.locator('#log')).toContainText('looks disappointed');
  await expect(page.locator('#noteCard')).toBeHidden();
});

test('with a microphone, the teacher reads a confiscated note out word for word', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await activate(page, 'dixieNormous', 40);
  await faceStudent(page, 'dixieNormous');
  await page.keyboard.press('f');
  await page.keyboard.press('5');
  await expect(page.locator('#noteCard')).toBeVisible();
  await expect(page.locator('#noteKicker')).toHaveText('The note says');
  await expect(page.locator('#noteHint')).toHaveText('Read it out, word for word. Or N to put it away unread.');
  // nobody reads it for them
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'teacher').length)).toBe(0);

  const note = await page.locator('#noteText').textContent();
  const words = note.split(' ');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // a name called across the room meanwhile is not the note
  await page.evaluate(() => window.__mic.say('Ben Dover'));
  await expect(page.locator('#noteHint')).toHaveText('Read it out, word for word. Or N to put it away unread.');
  // the note takes two breaths: what has been read of it so far adds up
  const half = Math.floor(words.length / 3);
  await page.evaluate((first) => window.__mic.say(first), words.slice(0, half).join(' '));
  await expect(page.locator('#noteHint')).toContainText('Keep going…');
  await expect(page.locator('#noteCard')).toBeVisible();
  await page.evaluate((rest) => window.__mic.say(rest), words.slice(half).join(' '));
  await expect(lastLog(page)).toHaveText('You read every word out loud. The class is delighted.');
  await expect(page.locator('#noteHint')).toBeHidden();
  expect(await hooks(page, (s) => s.shout().id)).toBe('dixieNormous');
});

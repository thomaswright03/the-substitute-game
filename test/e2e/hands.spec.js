import { test, expect } from '@playwright/test';
import { faceStudent, fakeSpeech, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// The teacher's two hands hold one thing each (rules.js, hands.js): the attendance sheet in the
// left while attendance lasts, the pistol in the right, and what is carried to throw in what is
// free. With both full, nothing more is picked up, and the log says why.

const hands = (page) => hooks(page, (s) => ({ rules: s.rules.hands(s.game), shown: s.hands(), free: s.rules.freeHands(s.game) }));
// (a couple of frames, so that what was done is drawn)
const frames = (page) => hooks(page, async (s) => { await s.advance(100); await s.advance(100); });

// Where the things on the teacher's desk are, and where to stand to look at each of them.
const MUG = [-2.53, 0.8, -4.8], APPLE = [-2.5, 0.8, -4.4], NOTE = [-3.13, 0.765, -4.65], SHEET = [-2.79, 0.8, -4.6];
async function lookAtDesk(page, [x, y, z]) {
  await hooks(page, (s, at) => s.lookAt(at.x, at.y, at.z, at.x, -3.6), { x, y, z });
  await frames(page);
}

const fullLines = (page) => page.locator('#log div', { hasText: 'Both your hands are full. Throw something (T) to free one.' });

test('the sheet has the left hand and one thing more fits in the right; with both full nothing else is picked up', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await frames(page);
  // (the browser tests start with the attendance sheet already picked up)
  expect(await hands(page)).toEqual({ rules: { left: 'sheet', right: null }, shown: { left: 'sheet', right: null }, free: 1 });

  await lookAtDesk(page, MUG);
  await expect(page.locator('#prompt')).toHaveText(/E\s*Pick up a mug/);
  await page.keyboard.press('e');
  await expect(page.locator('#log')).toContainText('You pick up a mug.');
  await frames(page);
  expect(await hands(page)).toEqual({ rules: { left: 'sheet', right: 'mug' }, shown: { left: 'sheet', right: 'mug' }, free: 0 });
  // (the slots at the foot of the screen say the same, with the key that throws on what is thrown next)
  await expect(page.locator('#handLeft')).toHaveText('Attendance sheet');
  await expect(page.locator('#handRight')).toHaveText('TMug');

  // the apple stays where it is
  await lookAtDesk(page, APPLE);
  await expect(page.locator('#prompt')).toHaveText('Your hands are full');
  await expect(page.locator('#actPrimary')).toBeHidden();
  await page.keyboard.press('e');
  await expect(fullLines(page)).toHaveCount(1);
  expect(await hooks(page, (s) => ({ stash: s.game.stash, apple: s.game.desk[4] }))).toEqual({ stash: ['mug'], apple: 'apple' });

  // and the instructions are not picked up to be read
  await lookAtDesk(page, NOTE);
  await expect(page.locator('#prompt')).toHaveText('Your hands are full');
  await page.keyboard.press('r');
  await expect(fullLines(page)).toHaveCount(2);
  await expect(page.locator('#sheetOverlay')).toBeHidden();
  await expect(page.locator('#seatChart')).toBeHidden();

  // throwing what the right hand has frees it
  await faceStudent(page, 'steve');
  await page.keyboard.press('t');
  await frames(page);
  expect(await hands(page)).toEqual({ rules: { left: 'sheet', right: null }, shown: { left: 'sheet', right: null }, free: 1 });
  await lookAtDesk(page, NOTE);
  await expect(page.locator('#prompt')).toHaveText(/R\s*Read the instructions/);
  await page.keyboard.press('r');
  await expect(page.locator('#sheetOverlay')).toBeVisible();
  // (held up to read, they are in the hand that was free)
  await expect(page.locator('#handRight')).toHaveText('Instructions');
  await page.keyboard.press('Escape');
  await expect(page.locator('#handRight')).toBeHidden();

  // with attendance over the sheet is put away: two things can be carried, the second in the left hand
  await hooks(page, (s) => {
    // (Steve, who has just had a mug thrown at him, is in no mood to answer: settle him first)
    Object.assign(s.game.students.steve, { active: false, escalation: 0 });
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.fastForward(0);
  });
  await lookAtDesk(page, MUG);
  expect((await hands(page)).free).toBe(2);
  await lookAtDesk(page, APPLE);
  await page.keyboard.press('e');
  await hooks(page, (s) => s.rules.takeFromDesk(s.game, 0));
  await frames(page);
  expect(await hands(page)).toEqual({ rules: { left: 'book', right: 'apple' }, shown: { left: 'book', right: 'apple' }, free: 0 });
  await expect(page.locator('#handLeft')).toHaveText('Book');
  await expect(page.locator('#handRight')).toHaveText('TApple');
});

test('a full pair of hands does not pick the attendance sheet up either', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    s.unreadInstructions();
  });
  await frames(page);
  expect(await hands(page)).toEqual({ rules: { left: null, right: null }, shown: { left: null, right: null }, free: 2 });
  // read the instructions, then fill both hands
  await lookAtDesk(page, NOTE);
  await page.keyboard.press('r');
  await expect(page.locator('#sheetOverlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await lookAtDesk(page, MUG);
  await page.keyboard.press('e');
  await lookAtDesk(page, APPLE);
  await page.keyboard.press('e');
  await frames(page);
  expect(await hands(page)).toEqual({ rules: { left: 'apple', right: 'mug' }, shown: { left: 'apple', right: 'mug' }, free: 0 });

  await lookAtDesk(page, SHEET);
  expect(await hooks(page, (s) => s.context().kind)).toBe('clipboard');
  await expect(page.locator('#prompt')).toHaveText('Your hands are full');
  await page.keyboard.press('e');
  await expect(fullLines(page)).toHaveCount(1);
  expect(await hooks(page, (s) => s.scene.getObjectByName('attendanceSheet').visible)).toBe(true);
  await expect(page.locator('#attKicker')).toHaveText('Next');

  // one thrown away, and the sheet goes in the left hand: what was there is now in the right
  await faceStudent(page, 'steve');
  await page.keyboard.press('t');
  await lookAtDesk(page, SHEET);
  await expect(page.locator('#prompt')).toHaveText(/E\s*Pick up the attendance sheet/);
  await page.keyboard.press('e');
  await frames(page);
  expect(await hands(page)).toEqual({ rules: { left: 'sheet', right: 'apple' }, shown: { left: 'sheet', right: 'apple' }, free: 0 });
  await expect(page.locator('#attKicker')).toHaveText('Taking Attendance');
});

test('the pistol takes the right hand: what was in it moves to the left, and a second thing is let go of', async ({ page }) => {
  test.slow();
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.fastForward(0);
    s.game.stash.push('mug', 'apple');
  });
  await frames(page);
  expect((await hands(page)).shown).toEqual({ left: 'apple', right: 'mug' });

  // ask the man at the third window for it
  await hooks(page, (s) => s.lookAt(4.76, 1.5, 1, 3.4, 1));
  await frames(page);
  await page.keyboard.press('e');
  // (the sash takes a moment to go up)
  await hooks(page, async (s) => { for (let i = 0; i < 4; i++) await s.advance(250); });
  expect(await hooks(page, (s) => s.gun().canAsk)).toBe(true);
  await page.keyboard.press('q');
  await hooks(page, async (s) => { for (let i = 0; i < 12; i++) await s.advance(250); });
  expect(await hooks(page, (s) => s.gun().where)).toBe('held');
  expect(await hands(page)).toEqual({ rules: { left: 'mug', right: 'gun' }, shown: { left: 'mug', right: 'gun' }, free: 0 });
  await expect(page.locator('#handLeft')).toHaveText('TMug');
  await expect(page.locator('#handRight')).toHaveText('XPistol 6/6');
  await expect(page.locator('#log')).toContainText('With both hands full, an apple ends up on the floor at your feet.');
  expect(await hooks(page, (s) => s.game.floor)).toEqual([{ id: null, item: 'apple' }]);

  // the left hand throws; the pistol stays where it is
  await faceStudent(page, 'steve');
  await expect(page.locator('#prompt')).toContainText('Throw a mug at Steve');
  await page.keyboard.press('t');
  await frames(page);
  expect(await hands(page)).toEqual({ rules: { left: null, right: 'gun' }, shown: { left: null, right: 'gun' }, free: 1 });
});

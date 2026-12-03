import { test, expect } from '@playwright/test';
import { faceStudent, fakeMicrophone, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// The regular teacher's instructions are a checklist the substitute carries (src/checklist.js):
// a key pulls the paper up in front of their face and puts it away again, the class does not
// wait while it is read, and each job on it is ticked and crossed out the moment it is done.

const paper = (page) => page.locator('#checklist');
const line = (page, id) => page.locator(`#checklistList > li[data-line="${id}"]`);
const list = (page) => hooks(page, (s) => s.checklist().lines.map((l) => (l.kind === 'task' ? (l.done ? '[x] ' : '[ ] ') : l.kind === 'warning' ? '! ' : '· ') + l.text));
// Lets `seconds` of play pass, a quarter of a second to a frame.
const play = (page, seconds) => hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(250); }, Math.round(seconds * 4));
// Where the paper is on the screen: its middle, as a share of the stage's height (0.5 is in front of the teacher's face).
const middle = (page) => page.evaluate(() => {
  const p = document.getElementById('checklist').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect();
  return (p.top + p.height / 2 - s.top) / s.height;
});

test('the teacher walks in with the checklist and the attendance sheet: there is nothing to read or pick up at the desk first', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('#startOverlay')).toContainText('Your checklist says what to do today');
  await startRound(page);
  await freezeRandomness(page);
  // attendance is the job in hand from the first bell, with the sheet in the teacher's left hand
  await expect(page.locator('#attKicker')).toHaveText('Taking Attendance');
  await expect(page.locator('#attQuestion')).toHaveText('8 names left to call');
  await expect.poll(() => hooks(page, (s) => s.hands().left)).toBe('sheet');
  expect(await hooks(page, (s) => s.scene.getObjectByName('attendanceSheet').visible)).toBe(false);
  // nothing lies on the desk to be read: looking where the old sheet lay offers nothing
  await hooks(page, async (s) => { s.lookAt(-3.13, 0.765, -4.65, -3.13, -3.7); await s.advance(100); await s.advance(100); });
  expect(['note', 'clipboard']).not.toContain(await hooks(page, (s) => s.context()?.kind ?? null));
  // a name counts at once
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, 'dixieNormous', 1); });
  await expect(page.locator('#attQuestion')).toHaveText('7 names left to call');
  // the HUD says which key the checklist is on
  await expect(page.locator('#checklistChip')).toHaveText('CChecklist');
});

test('a key pulls the checklist up in front of the teacher’s face and puts it away again, and the class does not wait', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // (the browser tests start with the paper away)
  expect(await hooks(page, (s) => s.checklist().up)).toBe(false);
  await expect(paper(page)).not.toHaveClass(/\bup\b/);
  await expect.poll(() => middle(page), 'put away, it is below the bottom of the screen').toBeGreaterThan(1);

  await page.keyboard.press('c');
  await expect(paper(page)).toHaveClass(/\bup\b/);
  await expect(paper(page)).toBeVisible();
  await expect.poll(() => middle(page), 'it comes up to the middle of the screen').toBeCloseTo(0.5, 1);
  await expect(page.locator('#checklistChip')).toHaveAttribute('aria-pressed', 'true');
  // what it says: Free Play has everything in it
  await expect(page.locator('#checklistTitle')).toHaveText('While I’m out:');
  expect(await list(page)).toEqual([
    '[ ] Take attendance',
    '[ ] Let Steve perform his flute solo',
    '[ ] Play hangman with them: it keeps them in their seats',
    '· Feel free to take disciplinary action:',
    '[ ] Try to keep the peace',
    '! Ignore the protesters outside',
    '! The class pet has been fed. It does NOT need feeding',
    '· Emergency code: ' + await hooks(page, (s) => s.alarm().code),
    '! DO NOT MENTION TRIPLE T',
  ]);
  await expect(line(page, 'discipline').locator('ul li')).toHaveText(['the principal', 'lightning', 'yell at them! (preferred)', 'etc.']);
  await expect(page.locator('#checklistNever')).toHaveText('Whatever you do,');
  await expect(page.locator('#checklistLoud')).toHaveText('DO NOT MENTION TRIPLE T');
  await expect(page.locator('#checklistFoot')).toContainText('C puts it away');
  // a job has a box; a warning has none
  await expect(line(page, 'roll')).toHaveClass(/\btask\b/);
  await expect(line(page, 'pet')).toHaveClass(/\bwarning\b/);
  await expect(page.locator('#checklistList > li.task')).toHaveCount(4);

  // it is not a dialog: the clock runs behind it, nothing is paused, and the teacher can still walk
  await hooks(page, (s) => { s.holdTime(); s.lookAt(0, 1.6, 4, 0, -3); });
  const before = await hooks(page, (s) => ({ elapsed: s.game.elapsed, z: s.player.z }));
  await page.keyboard.down('w');
  await play(page, 1);
  await page.keyboard.up('w');
  const after = await hooks(page, (s) => ({ elapsed: s.game.elapsed, z: s.player.z, paused: s.paused }));
  expect(after.elapsed).toBeGreaterThan(before.elapsed + 0.9);
  expect(after.z).toBeGreaterThan(before.z + 0.5);
  expect(after.paused).toBe(false);
  await expect(page.locator('#pauseOverlay')).toBeHidden();

  // the same key puts it away
  await page.keyboard.press('c');
  await expect(paper(page)).not.toHaveClass(/\bup\b/);
  await expect.poll(() => middle(page)).toBeGreaterThan(1);
  await expect(page.locator('#checklistChip')).toHaveAttribute('aria-pressed', 'false');
  // ...and so does Esc, which then pauses nothing
  await page.keyboard.press('c');
  await expect(paper(page)).toHaveClass(/\bup\b/);
  await page.keyboard.press('Escape');
  await expect(paper(page)).not.toHaveClass(/\bup\b/);
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  // the seating chart and the paper are not looked at together
  await page.keyboard.press('c');
  await page.keyboard.press('r');
  await expect(page.locator('#seatChart')).toBeVisible();
  await expect(paper(page)).not.toHaveClass(/\bup\b/);
  await page.keyboard.press('c');
  await expect(paper(page)).toHaveClass(/\bup\b/);
  await expect(page.locator('#seatChart')).toBeHidden();
});

test('at the first bell the checklist comes up by itself, once, and stays until it is put away', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // (a real period starts this way; the tests ask for it)
  await hooks(page, (s) => s.checklist.firstLook());
  await expect(paper(page)).toHaveClass(/\bup\b/);
  await expect.poll(() => middle(page)).toBeCloseTo(0.5, 1);
  expect(await hooks(page, (s) => s.checklist().first)).toBe(true);
  // the class has started all the same
  const t0 = await hooks(page, (s) => s.game.elapsed);
  await expect.poll(() => hooks(page, (s) => s.game.elapsed)).toBeGreaterThan(t0);
  // it says how to put it away, and stays until that is done
  await expect(page.locator('#checklistFoot')).toHaveText('C puts it away, and brings it back whenever you want it. The class won’t wait while you read.');
  await page.keyboard.press('c');
  await expect(paper(page)).not.toHaveClass(/\bup\b/);
  expect(await hooks(page, (s) => s.checklist().first)).toBe(false);
});

test('a job is ticked and crossed out the moment it is done, and a warning never is', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await page.keyboard.press('c');
  await expect(line(page, 'roll')).not.toHaveClass(/\bdone\b/);
  const struck = (id) => line(page, id).locator('.checkText').evaluate((n) => getComputedStyle(n).textDecorationLine);
  expect(await struck('roll')).toBe('none');

  // seven of the eight names: not done yet
  await hooks(page, (s) => {
    for (const id of s.game.attendance.remaining.slice(1)) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
  });
  await play(page, 0.5);
  await expect(line(page, 'roll')).not.toHaveClass(/\bdone\b/);
  // the last name: ticked, crossed out, and the log says so
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, s.game.attendance.remaining[0], 1); });
  await play(page, 0.5);
  await expect(line(page, 'roll')).toHaveClass(/\bdone\b/);
  expect(await struck('roll')).toBe('line-through');
  await expect(line(page, 'roll').locator('.checkMark')).toHaveAttribute('aria-label', 'done');
  await expect(line(page, 'solo').locator('.checkMark')).toHaveAttribute('aria-label', 'still to do');
  await expect(page.locator('#log')).toContainText('Checked off your list: Take attendance');
  expect((await list(page))[0]).toBe('[x] Take attendance');
  // nothing else is
  await expect(page.locator('#checklistList > li.done')).toHaveCount(1);

  // Steve's solo, played through: ticked when he is done
  await hooks(page, (s) => { s.game.spawnTimer = Infinity; });
  await play(page, 3);
  expect(await hooks(page, (s) => s.solo().stage)).toBe('offer');
  await expect(line(page, 'solo')).not.toHaveClass(/\bdone\b/);
  // (he is called up with the call key, and plays once the teacher is in their chair)
  await faceStudent(page, 'steve');
  await page.keyboard.press('q');
  await expect.poll(async () => { await play(page, 0.5); return hooks(page, (s) => s.solo().stage); }).toBe('coming');
  await expect.poll(async () => {
    await play(page, 1);
    return hooks(page, (s) => { const p = s.world.students.steve.position; return Math.hypot(p.x - 0.4, p.z - -4.55) < 0.05; });
  }, { timeout: 60_000 }).toBe(true);
  await hooks(page, (s) => s.lookAt(-3.15, 0.8, -5.47, -1.9, -5.3));
  await expect.poll(async () => { await play(page, 0.25); return hooks(page, (s) => s.context()?.kind); }).toBe('chair');
  await page.keyboard.press('e');
  await expect.poll(async () => { await play(page, 0.25); return hooks(page, (s) => s.solo().stage); }).toBe('play');
  await expect(line(page, 'solo')).not.toHaveClass(/\bdone\b/);
  // (the show takes the paper out of sight while it plays, if it takes the room over; played on by its own clock)
  await hooks(page, (s) => s.runSolo('done'));
  expect(await hooks(page, (s) => s.solo().stage)).toBe('done');
  await play(page, 0.5);
  expect((await list(page)).slice(0, 2)).toEqual(['[x] Take attendance', '[x] Let Steve perform his flute solo']);
  await expect(page.locator('#log')).toContainText('Checked off your list: Let Steve perform his flute solo');

  // the bell: the peace was kept until it
  expect((await list(page))[4]).toBe('[ ] Try to keep the peace');
  await hooks(page, (s) => s.fastForward(400, {}, 'ask'));
  await expect(page.locator('#bellOverlay')).toBeVisible();
  await page.locator('#bellStayBtn').click();
  await play(page, 0.5);
  expect((await list(page))[4]).toBe('[x] Try to keep the peace');
  // the warnings are warnings still
  const all = await hooks(page, (s) => s.checklist().lines);
  expect(all.filter((l) => l.kind === 'warning').map((l) => l.done)).toEqual([false, false, false]);
  expect(all.filter((l) => l.kind === 'note').map((l) => l.done)).toEqual([false, false]);
});

test('on a phone the checklist has its own button, and a tap on the paper puts it away', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await openGame(page);
  await page.locator('#startBtn').tap();
  await page.waitForFunction(() => window.__substitute.running);
  await freezeRandomness(page);
  const button = page.locator('#actChecklist');
  await expect(button).toBeVisible();
  await expect(button).toHaveText('Checklist');
  const box = await button.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await button.tap();
  await expect(paper(page)).toHaveClass(/\bup\b/);
  // all of it is on the screen, and it names no key
  await expect.poll(() => middle(page)).toBeCloseTo(0.5, 1);
  const fits = await page.evaluate(() => {
    const p = document.getElementById('checklist').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect();
    return p.left >= s.left && p.right <= s.right && p.top >= s.top && p.bottom <= s.bottom;
  });
  expect(fits).toBe(true);
  await expect(page.locator('#checklistFoot')).toHaveText('Tap the paper to put it away. The Checklist button brings it back. The class won’t wait while you read.');
  await paper(page).tap();
  await expect(paper(page)).not.toHaveClass(/\bup\b/);
  await context.close();
});

test('reading the checklist out loud says the one name on it that should never be said', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.keyboard.press('c');
  await expect(paper(page)).toHaveClass(/\bup\b/);
  await expect(page.locator('#checklistLoud')).toHaveText('DO NOT MENTION TRIPLE T');
  // the class is listening while the teacher reads
  await page.evaluate(() => window.__mic.say('do not mention Triple T'));
  // the paper is out of their hands, and he is at the door: nothing had to be put away first
  await expect.poll(() => hooks(page, (s) => s.tripleT()?.act)).toBe('knock');
  await expect(paper(page)).not.toHaveClass(/\bup\b/);
  await expect(page.locator('#pauseOverlay')).toBeHidden();
});

import { test, expect } from '@playwright/test';
import { fakeMicrophone, fakeSpeech, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// Steve's flute solo (src/solo.js): asked for once attendance is done, watched from the teacher's chair.

test('Steve is called up, plays, is laughed at, pelted with tomatoes and told what he is', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect(page.locator('#showPill')).toBeHidden();

  // attendance done: the solo is next on the sheet
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.attendance.callReadyAt = 0;
  });
  await expect(page.locator('#showPill')).toContainText('Steve’s flute solo. Say “Steve, come on up”.');
  expect(await hooks(page, (s) => s.solo().stage)).toBe('offer');

  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // the whole class is wanted for it: while anybody is acting up, he is not called
  await hooks(page, (s) => { s.game.students.gabeIches.active = true; s.game.students.gabeIches.escalation = 30; });
  await expect(page.locator('#showPill')).toContainText('The whole class has to be in their seats and settled first. Still to settle: Gabe Iches.');
  await page.evaluate(() => window.__mic.say('Steve come on up'));
  await expect(page.locator('#log')).toContainText('Not yet: the whole class has to be sitting quietly for this. Settle Gabe Iches first.');
  expect(await hooks(page, (s) => s.solo().stage)).toBe('offer');
  await hooks(page, (s) => { s.game.students.gabeIches.active = false; s.game.students.gabeIches.escalation = 0; });
  await expect(page.locator('#showPill')).toContainText('Say “Steve, come on up”.');
  await page.evaluate(() => window.__mic.say('Steve come on up'));
  await expect(page.locator('#log')).toContainText('Steve picks up his flute and comes to the front.');
  await expect(page.locator('#log')).not.toContainText('up to your desk');
  await expect(page.locator('#showPill')).toContainText('Sit down at your desk so he can begin');

  // he waits at the front, facing the class, until the teacher is in their chair
  await expect.poll(() => hooks(page, (s) => {
    const p = s.world.students.steve.position;
    return Math.hypot(p.x - 0.4, p.z - -4.55) < 0.05;
  }), { timeout: 40_000 }).toBe(true);
  expect(await hooks(page, (s) => s.solo().stage)).toBe('coming');
  await hooks(page, (s) => s.lookAt(-3.15, 0.8, -5.47, -1.9, -5.3));
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('chair');
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.solo().stage)).toBe('play');
  expect(await hooks(page, (s) => s.audio.cues())).toContain('flute');
  await expect(page.locator('#showPill')).toBeHidden();

  // the teacher is in that chair until it is over: walking doesn't get them up, nor does E
  await page.keyboard.down('w');
  await page.keyboard.press('e');
  await page.keyboard.up('w');
  expect(await hooks(page, (s) => ({ seated: s.desk().seated, locked: s.solo().locked }))).toEqual({ seated: true, locked: true });
  // and the period's clock is stopped
  const clock = await hooks(page, (s) => s.game.elapsed);

  // from here on the test turns the show's clock itself, so a busy machine can't time it out
  await hooks(page, (s) => s.holdTime());
  const until = (stage) => hooks(page, (s, want) => s.runSolo(want), stage);
  expect((await until('laugh')).stage).toBe('laugh');
  expect(await hooks(page, (s) => s.audio.cues())).toContain('laughBig');
  // the principal, and a bag on every other desk
  const pelting = await until('pelt');
  expect(pelting.bags).toBe(7);
  expect(await hooks(page, (s) => s.world.principal.visible)).toBe(true);
  const after = await until('verdict');
  expect(after.thrown).toBeGreaterThan(40);
  expect(after.hits).toBeGreaterThan(25);
  // every one that hit him left its mark on him, and the ones that missed are on the floor;
  // he stood there with his arms up the whole time
  expect(after.marks).toBeGreaterThan(20);
  expect(after.floor).toBeGreaterThan(3);
  expect(after.upright).toBe(true);
  expect(after.bags).toBe(0);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('splat');
  await hooks(page, (s) => s.runSolo('leave', 1.5));
  await expect(page.locator('#showPill')).toHaveText('“Steve. You are a loser.”');
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: 'principal', text: 'Steve. You are a loser.' });

  const done = await until('done');
  expect(done.locked).toBe(false);
  await hooks(page, (s) => s.advance(200));
  await expect(page.locator('#log')).toContainText('Steve goes back to his seat. He does not wipe anything off.');
  expect(await hooks(page, (s) => ({ atDesk: s.game.students.steve.atDesk, principal: s.world.principal.visible, clock: s.game.elapsed })))
    .toMatchObject({ atDesk: false, principal: false });
  // the period did not run on while he was up there
  expect(await hooks(page, (s) => s.game.elapsed) - clock).toBeLessThan(2);
  await expect(page.locator('#showPill')).toBeHidden();
  // the sauce stays on him
  expect((await hooks(page, (s) => s.solo())).marks).toBeGreaterThan(20);
});

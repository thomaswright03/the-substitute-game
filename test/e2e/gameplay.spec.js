import { test, expect } from '@playwright/test';
import {
  activate, faceStudent, freezeRandomness, hooks, lastLog, openGame, readyToCall, startRound,
} from './helpers.js';

test.beforeEach(async ({ page }) => {
  await openGame(page);
  await startRound(page);
});

test('an idle round is no way to pass: the roll goes untaken, or the whole class has walked out', async ({ page }) => {
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
  await expect(page.locator('#endOverlay')).toBeVisible();
  // (now and then all eight of them leave, the office marks every one, and the bell finds an
  // empty room: a period that counts, with the worst report card there is)
  if (await hooks(page, (s) => s.game.counters.escapes) === 8) await expect(page.locator('#gradeValue')).toHaveText('D');
  else await expect(page.locator('#endTitle')).toHaveText('Attendance Not Taken');
});

const canCall = (page) => expect.poll(() => hooks(page, (s) => s.rules.canCall(s.game))).toBe(true);

test('attendance: a called student answers if they can hear, and not if they are too far or too busy', async ({ page }) => {
  await freezeRandomness(page);
  await expect(page.locator('#attQuestion')).toHaveText('8 names left to call');
  await expect(page.locator('#attHint')).toHaveText('Press Q to call the next name: Dixie Normous.');
  // from the back of the room, the front row is out of earshot
  await page.keyboard.press('q');
  await expect(lastLog(page)).toContainText('Dixie Normous can’t hear you over the noise');
  expect(await hooks(page, (s) => s.game.attendance.delivered)).toBe(0);

  // up close she answers, and is ticked off
  await readyToCall(page, 'dixieNormous');
  await page.keyboard.press('q');
  await expect(page.locator('#log')).toContainText('Dixie Normous answered from');
  await expect(page.locator('#attQuestion')).toHaveText('7 names left to call');
  expect(await hooks(page, (s) => s.game.attendance.remaining.includes('dixieNormous'))).toBe(false);
  await expect(page.locator('#attPips .done')).toHaveCount(1);

  // a student who is acting up is too busy to hear, until they are settled
  await activate(page, 'steve', 30);
  await readyToCall(page, 'steve');
  await page.keyboard.press('q');
  await expect(lastLog(page)).toContainText('Steve is too busy acting up to hear their name');
  await faceStudent(page, 'steve');
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.game.students.steve.active)).toBe(false);
  await readyToCall(page, 'steve');
  await canCall(page);
  await page.keyboard.press('q');
  await expect(page.locator('#log')).toContainText('Steve answered from');
});

test('the answer is readable without turning around', async ({ page }) => {
  await freezeRandomness(page);
  await readyToCall(page, 'moeLester');
  await expect(page.locator('#actRollCall')).toBeVisible();
  await page.keyboard.press('q');
  // the answer stays for a few seconds of play; give it longer so a loaded machine can't use
  // them up before the first look
  await expect.poll(() => hooks(page, (s) => !!s.speech)).toBe(true);
  await hooks(page, (s) => { s.speech.until = s.game.elapsed + 600; });
  const answer = page.locator('#attAnswer');
  await expect(answer).toBeVisible();
  await expect(answer).toContainText('Moe Lester answered from behind you');
  await expect(page.locator('#dirArrow')).toBeVisible();

  // the arrow counts only time in play: pausing doesn't use it up
  await page.keyboard.press('Escape');
  const pausedAt = await hooks(page, (s) => s.game.elapsed);
  await page.waitForTimeout(1500);
  expect(await hooks(page, (s) => s.game.elapsed)).toBe(pausedAt);
  await page.locator('#resumeBtn').click();
  await expect(page.locator('#dirArrow')).toBeVisible();

  // facing them, the answer is a bubble over their head; and it goes when its time is up
  await faceStudent(page, 'moeLester');
  await expect(page.locator('#speechBubble')).toBeVisible();
  await hooks(page, (s) => { s.speech.until = s.game.elapsed; });
  await expect(page.locator('#speechBubble')).toBeHidden();
});

test('unfinished attendance at the bell is a loss', async ({ page }) => {
  await freezeRandomness(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 1));
  await expect(page.locator('#endTitle')).toHaveText('Attendance Not Taken');
  await expect(page.locator('#endText')).toContainText('8 students still unmarked');
  await expect(page.locator('#endTip')).toContainText('Call names as you walk the room');
});

test('discipline is refused for a student who is behaving', async ({ page }) => {
  await freezeRandomness(page);
  await faceStudent(page, 'dixieNormous');
  await expect(page.locator('#prompt')).toContainText('Dixie Normous is behaving');
  await page.keyboard.press('f');
  await expect(lastLog(page)).toContainText('Dixie Normous isn’t acting up');
  await expect(page.locator('#disciplineOverlay')).toBeHidden();
});

test('a caught note-passer’s note can be read to the class; nobody else has one', async ({ page }) => {
  await freezeRandomness(page);
  await activate(page, 'mikeOxlong', 20);
  await faceStudent(page, 'mikeOxlong');
  await page.keyboard.press('f');
  await expect(page.locator('#disciplineOverlay')).toBeVisible();
  await expect(page.locator('#discRead')).toBeHidden();
  await page.keyboard.press('5');
  await expect(page.locator('#disciplineOverlay')).toBeVisible();
  await page.keyboard.press('Escape');

  await activate(page, 'dixieNormous', 40);
  await faceStudent(page, 'dixieNormous');
  await page.keyboard.press('f');
  await expect(page.locator('#discRead')).toBeVisible();
  await expect(page.locator('#discReadNote')).toContainText('the class howls');
  await page.keyboard.press('5');
  await expect(page.locator('#disciplineOverlay')).toBeHidden();
  await expect(page.locator('#noteCard')).toBeVisible();
  await expect(page.locator('#noteText')).not.toHaveText('');
  await expect(lastLog(page)).toContainText('read it out');
  const read = await hooks(page, (h) => h.voice.lines().filter((l) => l.id === 'teacher').length);
  expect(read).toBe(1);
});

test('discipline menu: shows costs, traps focus, and detention runs out', async ({ page }) => {
  await freezeRandomness(page);
  for (const [i, id] of ['mikeOxlong', 'steve', 'moeLester'].entries()) {
    await activate(page, id, 20);
    await faceStudent(page, id);
    await page.keyboard.press('f');
    const dialog = page.locator('#disciplineOverlay');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#discTalk')).toBeFocused();
    if (i === 0) {
      await expect(page.locator('#discDetentionNote')).toContainText('2 of 2 left');
      await expect(page.locator('#discPrincipalNote')).toContainText('1 of 1 left');
      await expect(page.locator('#discZapNote')).toContainText('sets another student off');
      // Tab and Shift+Tab stay inside the menu
      for (let k = 0; k < 6; k++) {
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.getElementById('disciplineOverlay').contains(document.activeElement))).toBe(true);
      }
      await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => document.getElementById('disciplineOverlay').contains(document.activeElement))).toBe(true);
    }
    if (i < 2) {
      await page.keyboard.press('2');
      await expect(dialog).toBeHidden();
      await expect(lastLog(page)).toContainText('gets a timeout');
    } else {
      await expect(page.locator('#discDetention')).toBeDisabled();
      await expect(page.locator('#discDetentionNote')).toHaveText('No timeouts left this period.');
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    }
  }
  expect(await hooks(page, (s) => s.game.counters.detentions)).toBe(2);
});

test('calling the principal marches the student out', async ({ page }) => {
  await freezeRandomness(page);
  await activate(page, 'hughJass', 40);
  await faceStudent(page, 'hughJass');
  await page.keyboard.press('f');
  await page.keyboard.press('3');
  await page.waitForFunction(() => window.__substitute.principalSeq !== null);
  expect(await hooks(page, (s) => [s.loop('lava'), s.loop('pitHum')])).toEqual([null, null]);
  // the floor begins to give, and what is under it is heard at once, at its full strength for
  // where the teacher stands: it does not creep up as the flaps drop
  await page.waitForFunction(() => { const q = window.__substitute.principalSeq; return q && q.phase === 'open' && q.t > 1.5; }, null, { timeout: 60_000 });
  const giving = await hooks(page, (s) => ({ lava: s.loop('lava'), hum: s.loop('pitHum'), phase: s.principalSeq.phase, cues: s.audio.cues() }));
  if (giving.phase === 'open') {
    // (0.38 from where the teacher is standing in this test, most of the room away with their
    // back half turned: the level that used to be reached only as the student was thrown in)
    expect(giving.lava.gain).toBeGreaterThan(0.3);
    expect(giving.cues).not.toContain('pitScream');
    // (the portal's own hum with it, at the same strength; and the sound of it opening has been played)
    expect(giving.hum.gain).toBeCloseTo(giving.lava.gain, 5);
    expect(giving.cues).toContain('pitOpen');
  }
  // the floor opens: what is under it is heard for as long as it stands open (louder the nearer
  // the teacher is), and the student screams on the way down
  await page.waitForFunction(() => { const q = window.__substitute.principalSeq; return q && (q.phase === 'toss' || q.phase === 'sink'); }, null, { timeout: 60_000 });
  const open = await hooks(page, (s) => ({ lava: s.loop('lava'), cues: s.audio.cues() }));
  expect(open.lava.gain).toBeGreaterThan(0.3);
  if (giving.phase === 'open') expect(open.lava.gain).toBeCloseTo(giving.lava.gain, 1);
  expect(open.lava.gain).toBeLessThanOrEqual(1);
  expect(open.cues).toEqual(expect.arrayContaining(['pitOpen', 'pitScream']));
  // the walk is played by its own clock, not by frames, so a busy machine can't time it out
  expect(await hooks(page, (s) => s.runCutscene())).toBe(true);
  // (shut again: no more of it)
  expect(await hooks(page, (s) => [s.loop('lava'), s.loop('pitHum')])).toEqual([null, null]);
  // one sound for each thing: the portal opening and the portal shutting, one scream on the way down, one
  // sizzle as the student goes into the lava (after the scream, before the floor is shut), and
  // none of the synthesized rumble that used to go with the spell
  const heard = await hooks(page, (s) => s.audio.cues());
  expect(heard.filter((cue) => cue === 'pitOpen' || cue === 'pitShut')).toEqual(['pitOpen', 'pitShut']);
  // (the spell it used to be is not played with them)
  expect(heard.filter((cue) => cue === 'spell')).toEqual([]);
  expect(heard.filter((cue) => cue === 'pitScream')).toHaveLength(1);
  expect(heard.filter((cue) => cue === 'sizzle')).toHaveLength(1);
  expect(heard.filter((cue) => cue === 'rumble')).toEqual([]);
  expect(heard.indexOf('sizzle')).toBeGreaterThan(heard.indexOf('pitScream'));
  expect(heard.indexOf('sizzle')).toBeLessThan(heard.indexOf('pitShut'));
  // ...and no made-up yelp as he picks the student up: nothing is played for the grab or the carry
  expect(heard.filter((cue) => ['yelp', 'grunt', 'sigh', 'gasp', 'groan'].includes(cue))).toEqual([]);
  expect(heard.indexOf('knock')).toBeLessThan(heard.indexOf('pitOpen'));
  await expect(lastLog(page)).toContainText('The floor closes over');
  expect(await hooks(page, (s) => ({ removed: s.game.students.hughJass.removed, visible: s.world.students.hughJass.visible })))
    .toEqual({ removed: true, visible: false });
});

test('seat swaps change escalation and the game says why', async ({ page }) => {
  await freezeRandomness(page);
  const before = await hooks(page, (s) => s.rules.escalationRate(s.game, 'mikeOxlong'));
  await page.keyboard.press('r');
  await expect(page.locator('#seatChart')).toBeVisible();
  await expect(page.locator('#seatGrid .seat').first()).toBeFocused();
  await page.locator('#seatGrid .seat', { hasText: 'Mike Oxlong' }).click();
  await page.locator('#seatGrid .seat', { hasText: 'Hugh Jass' }).click();
  await expect(page.locator('#log')).toContainText('Gabe Iches and Mike Oxlong are split up');
  const after = await hooks(page, (s) => s.rules.escalationRate(s.game, 'mikeOxlong'));
  expect(after).toBeLessThan(before);
  await page.keyboard.press('Escape');
  await expect(page.locator('#seatChart')).toBeHidden();
});

test('the seating chart says the class keeps going, and the clock does', async ({ page }) => {
  await page.keyboard.press('r');
  await expect(page.locator('#seatChart')).toBeVisible();
  await expect(page.locator('#seatLive')).toBeVisible();
  await expect(page.locator('#seatLive')).toHaveText('The class keeps going while you plan: the clock is still running.');
  const start = await hooks(page, (s) => s.game.elapsed);
  await page.waitForFunction((t) => window.__substitute.game.elapsed > t + 1, start);
  expect(await hooks(page, (s) => s.seatChartOpen)).toBe(true);
});

test('getting hit by a throw has a visible cost', async ({ page }) => {
  await freezeRandomness(page);
  await activate(page, 'steve', 10);
  // stand at the board, back to the class, then someone throws
  await hooks(page, (s) => s.lookAt(0, 1.9, -6.2, 0, -4.5));
  await page.waitForFunction(() => window.__substitute.camera.position.z < -4);
  const thrown = await hooks(page, (s) => {
    s.game.throw = { id: 'dixieNormous', phase: 'windup', t: 0, item: s.game.kit[1] };
    return s.game.kit[1];
  });
  await expect(page.locator('#log')).toContainText('Something hits you in the back of the head');
  await expect(page.locator('#log')).toContainText('Getting hit costs you');
  // the log never says who it was: the item is on the floor, and one desk is missing it
  await expect(page.locator('#log > *').filter({ hasText: 'Something hits you' })).not.toContainText('Dixie');
  const clue = await hooks(page, (s) => ({
    floor: s.game.floor,
    missing: s.game.roster.filter((r) => !s.game.students[r.id].items.includes(s.game.kit[1])).map((r) => r.id),
    desks: s.game.roster.every((r) => r.id === 'dixieNormous' || s.game.students[r.id].items.length === 3),
  }));
  expect(clue.floor).toEqual([{ id: 'dixieNormous', item: thrown }]);
  expect(clue.missing).toEqual(['dixieNormous']);
  expect(clue.desks).toBe(true);
  const esc = await hooks(page, (s) => ({ steve: s.game.students.steve.escalation, dixieNormous: s.game.students.dixieNormous.escalation }));
  expect(esc.steve).toBeGreaterThanOrEqual(18);
  expect(esc.dixieNormous).toBeGreaterThanOrEqual(20);
});

test('the teacher can slap a student up close, and throw back what they carry', async ({ page }) => {
  await freezeRandomness(page);
  // (acting up, but not so far gone that he gets out of his seat and wanders off)
  await activate(page, 'steve', 30);
  // (he tips his chair back as he starts: stand in front of where that leaves his head)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await faceStudent(page, 'steve');
  // nothing to throw yet; the slap is offered
  await expect(page.locator('#prompt')).toContainText('Slap Steve');
  await expect(page.locator('#prompt')).not.toContainText('Throw');
  // (from here the test keeps the clock, so that a slow machine can neither miss the moment the
  // eyes bulge nor give anybody time to wander out of the way of what is thrown)
  await hooks(page, (s) => s.holdTime());
  await page.keyboard.press('g');
  await expect(page.locator('#log')).toContainText('You slap Steve silly');
  const slapped = await hooks(page, (s) => ({ active: s.game.students.steve.active, slaps: s.game.counters.slaps }));
  expect(slapped).toEqual({ active: false, slaps: 1 });
  // the head snaps and the eyes bulge
  const bulged = await hooks(page, async (s) => {
    for (let i = 0; i < 40; i++) {
      await s.advance(50);
      if (s.world.students.steve.userData.parts.face.eyes[0].group.scale.x > 1.2) return true;
    }
    return false;
  });
  expect(bulged).toBe(true);

  // pick something up and throw it at someone else (acting up, and still in his seat)
  await hooks(page, (s) => { s.game.stash.push('apple'); s.game.slapReadyAt = Infinity; });
  await activate(page, 'moeLester', 30);
  await faceStudent(page, 'moeLester');
  await expect(page.locator('#prompt')).toContainText('Throw an apple at Moe Lester');
  await page.keyboard.press('t');
  // (it flies there: a second or so of play)
  await hooks(page, async (s) => { for (let i = 0; i < 60; i++) await s.advance(50); });
  await expect(page.locator('#log')).toContainText('You pelt Moe Lester with an apple');
  expect(await hooks(page, (s) => s.game.stash)).toEqual([]);
});

test('the phone and the arguer explain their rules before you act', async ({ page }) => {
  await freezeRandomness(page);
  await activate(page, 'benDover', 30);
  await faceStudent(page, 'benDover');
  await expect(page.locator('#prompt')).toContainText('It takes two presses');
  await page.keyboard.press('e');
  await expect(page.locator('#prompt')).toContainText('Press again now to take Ben Dover’s phone');

  await activate(page, 'hughJass', 30);
  await hooks(page, (s) => { s.game.students.hughJass.activatedAt = s.game.elapsed - 1.5; });
  await faceStudent(page, 'hughJass');
  await expect(page.locator('#prompt')).toContainText('Wait for the green glow');
});

test('Esc pauses the class and freezes the clock; Resume carries on', async ({ page }) => {
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await expect(page.locator('#resumeBtn')).toBeFocused();
  const t0 = await hooks(page, (s) => s.game.elapsed);
  await page.waitForTimeout(1500);
  expect(await hooks(page, (s) => s.game.elapsed)).toBe(t0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeHidden();
});

test('arrow keys turn the view, so the game needs no mouse', async ({ page }) => {
  const yaw0 = await hooks(page, (s) => s.player.yaw);
  await page.keyboard.down('ArrowLeft');
  // on a loaded machine frames can be far apart: hold the key until the view has turned
  await page.waitForFunction((y0) => window.__substitute.player.yaw > y0 + 0.2, yaw0, { timeout: 30_000 });
  await page.keyboard.up('ArrowLeft');
});

test('a won round reports removals, detentions and every intervention', async ({ page }) => {
  await freezeRandomness(page);
  await hooks(page, (s) => {
    const g = s.game, R = s.rules;
    for (const id of [...g.attendance.remaining]) { g.attendance.callReadyAt = 0; R.callName(g, id, 1); }
    const act = (id) => { const st = g.students[id]; st.active = true; st.escalation = 30; st.activatedAt = g.elapsed; };
    act('moeLester'); R.discipline(g, 'moeLester', 'principal');
    act('steve'); R.discipline(g, 'steve', 'detention');
    act('mikeOxlong'); R.discipline(g, 'mikeOxlong', 'detention');
    act('gabeIches'); R.help(g, 'gabeIches');
  });
  expect(await hooks(page, (s) => s.runCutscene())).toBe(true);
  await expect(page.locator('#log')).toContainText('The floor closes over Moe Lester');
  await freezeRandomness(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 1));
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  const text = page.locator('#endText');
  await expect(text).toContainText('Moe Lester spent the rest of the period in the principal’s office');
  await expect(text).toContainText('Steve and Mike Oxlong sat out timeouts in the corner');
  await expect(text).not.toContainText('Every kid stayed in their seat');
  await expect(page.locator('#statInterventions')).toHaveText('4');
  await expect(page.locator('#statDetentions')).toHaveText('2');
  await expect(page.locator('#statPrincipal')).toHaveText('1');
  await expect(page.locator('#gradeValue')).toHaveText('C');
});

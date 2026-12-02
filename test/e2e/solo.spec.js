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
  // (the test turns the clock for this part: he does not start the moment the chair is sat in)
  await hooks(page, (s) => s.holdTime());
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(true);
  // a second and a half of silence first
  expect((await hooks(page, (s) => s.runSolo('play', 1.3))).stage).toBe('coming');
  expect(await hooks(page, (s) => s.audio.cues())).not.toContain('flute');
  expect((await hooks(page, (s) => s.runSolo('play', 0.3))).stage).toBe('play');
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
  // the class laughs: not one recording going round, but a bed of it, three voices across the desks
  expect(await hooks(page, (s) => s.audio.cues())).toContain('laughBigBed');
  expect(await hooks(page, (s) => s.audio.cues())).not.toContain('laughBig');
  const bed = (name = 'laughBig') => hooks(page, (s, n) => s.audio.beds().filter((b) => b.name === n).at(-1), name);
  const opening = await bed();
  expect(opening).toMatchObject({ name: 'laughBig', lanes: 3, over: false });
  expect(opening.level).toBeCloseTo(0.8, 2);
  expect(opening.pieces).toBeGreaterThanOrEqual(1);
  // ...and under it, a second bed: the class booing him, quieter than the laughing (it is there
  // to be heard once there is a recording of it: assets/sfx `boo`)
  const booing = await bed('boo');
  expect(booing).toMatchObject({ name: 'boo', lanes: 3, over: false });
  expect(booing.level).toBeCloseTo(0.8 * 0.6, 2);
  expect(await hooks(page, (s) => s.audio.beds().map((b) => b.name))).toEqual(['laughBig', 'boo']);
  // the principal, and a bag on every other desk
  const pelting = await until('pelt');
  expect(pelting.bags).toBe(7);
  expect(await hooks(page, (s) => s.world.principal.visible)).toBe(true);
  // ...and a box of them for the teacher, on their own desk
  expect(pelting).toMatchObject({ box: true, mine: 0 });
  await expect(page.locator('#log')).toContainText('He tosses a box of them onto your desk as he goes by.');
  await expect(page.locator('#showPill')).toHaveText('There is a box of them on your desk too. Look at Steve and press T to throw one.');
  const box = await hooks(page, (s) => { const b = s.scene.getObjectByName('tomatoBox'); return { x: b.position.x, y: b.position.y, z: b.position.z }; });
  expect(Math.hypot(box.x + 3.05, box.z + 4.55)).toBeLessThan(0.05);
  expect(box.y).toBeCloseTo(0.76, 2);
  // the throw key sends one where the teacher is looking: at Steve, it lands on him
  const lookFromChair = (x, y, z) => hooks(page, async (s, at) => { s.lookAt(at[0], at[1], at[2], s.player.x, s.player.z); await s.advance(0); await s.advance(0); }, [x, y, z]);
  await lookFromChair(0.4, 1.0, -4.55);
  await page.keyboard.press('t');
  expect(await hooks(page, (s) => s.solo())).toMatchObject({ mine: 1, mineHits: 0 });
  // (one at a time: a second press in the same instant throws nothing)
  await page.keyboard.press('t');
  expect((await hooks(page, (s) => s.solo())).mine).toBe(1);
  expect(await hooks(page, (s) => s.runSolo('never', 1))).toMatchObject({ mine: 1, mineHits: 1, stage: 'pelt' });
  // ...and looking at the floor by the windows, that is where it goes, and it misses him
  await lookFromChair(3.5, 0, -1.5);
  await page.keyboard.press('t');
  expect(await hooks(page, (s) => s.runSolo('never', 1.5))).toMatchObject({ mine: 2, mineHits: 1, stage: 'pelt' });
  // (nothing the teacher was carrying went anywhere, and no student was thrown at)
  expect(await hooks(page, (s) => s.game.counters.pelts)).toBe(0);
  // as the tomatoes land the laughter swells with them, and somebody is heard over the rest
  await hooks(page, (s) => s.runSolo('never', 3.5));
  const pelted = await bed();
  expect(pelted.over).toBe(false);
  expect(pelted.level, 'lifted by what has just hit him').toBeGreaterThan(1);
  const during = await hooks(page, (s) => s.audio.cues());
  expect(during.filter((cue) => cue === 'laugh' || cue === 'laughClass').length).toBeGreaterThanOrEqual(1);
  // (one bed of each for the whole scene: nothing was started again)
  expect(await hooks(page, (s) => s.audio.beds().length)).toBe(2);
  const after = await until('verdict');
  // ...and at the verdict it has all stopped together, and the box has gone with the bags
  expect((await bed()).over).toBe(true);
  expect((await bed('boo')).over).toBe(true);
  expect(after.box).toBe(false);
  expect(after.thrown).toBeGreaterThan(35);
  expect(after.hits).toBeGreaterThan(22);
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
  // he says it from where the teacher, in their chair, can see him: nobody sits between the two
  // of them (the nearest any student is to the straight line from the chair to him, in metres)
  const sight = await hooks(page, (s) => {
    const from = s.player, to = s.world.principal.position;
    const dx = to.x - from.x, dz = to.z - from.z, long = Math.hypot(dx, dz);
    let nearest = Infinity;
    for (const r of s.game.roster) {
      const g = s.world.students[r.id];
      if (r.id === 'steve' || !g.visible) continue;
      const along = Math.max(0, Math.min(long, ((g.position.x - from.x) * dx + (g.position.z - from.z) * dz) / long));
      nearest = Math.min(nearest, Math.hypot(g.position.x - (from.x + (dx / long) * along), g.position.z - (from.z + (dz / long) * along)));
    }
    return { nearest, far: long, seated: s.desk().seated };
  });
  expect(sight.seated).toBe(true);
  expect(sight.nearest).toBeGreaterThan(0.5);
  expect(sight.far).toBeLessThan(5);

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

test('with nobody left in the room nobody laughs: the principal does all the throwing himself, like a machine gun', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);

  // the rest of the class is gone, one way and another: shot, out of a window, down to the office
  await hooks(page, async (s) => {
    const g = s.game, R = s.rules;
    const others = g.roster.map((r) => r.id).filter((id) => id !== 'steve');
    g.tuning.gunRounds = 3;
    R.takeGun(g);
    for (const id of others.slice(0, 3)) R.fire(g, id);
    for (const id of others.slice(3, 6)) Object.assign(g.students[id], { active: true, escalation: 100, activatedAt: g.elapsed });
    s.fastForward(0.2);
    Object.assign(g.students[others[6]], { active: true, escalation: 30, activatedAt: g.elapsed });
    R.discipline(g, others[6], 'principal');
    await s.runCutscene();
    g.attendance.callReadyAt = 0;
    R.callName(g, 'steve', 1);
    g.attendance.callReadyAt = 0;
  });
  expect(await hooks(page, (s) => ({ phase: s.game.phase, here: s.game.roster.filter((r) => !s.game.students[r.id].removed).map((r) => r.id), running: s.running })))
    .toEqual({ phase: 'lesson', here: ['steve'], running: true });
  // an empty room has nobody to settle: he can be called up straight away
  await expect(page.locator('#showPill')).toContainText('Say “Steve, come on up”.');
  expect(await hooks(page, (s) => s.solo())).toMatchObject({ stage: 'offer', waiting: [] });
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('Steve come on up'));
  await expect(page.locator('#log')).toContainText('Steve picks up his flute and comes to the front.');
  await expect.poll(() => hooks(page, (s) => {
    const p = s.world.students.steve.position;
    return Math.hypot(p.x - 0.4, p.z - -4.55) < 0.05;
  }), { timeout: 40_000 }).toBe(true);
  await hooks(page, (s) => s.lookAt(-3.15, 0.8, -5.47, -1.9, -5.3));
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('chair');
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.solo().stage)).toBe('play');
  expect(await hooks(page, (s) => s.audio.cues())).toContain('flute');

  await hooks(page, (s) => s.holdTime());
  const until = (stage) => hooks(page, (s, want) => s.runSolo(want), stage);
  // he plays, he bows, nobody claps: and nobody laughs, because nobody is there to. The next
  // thing that happens is the knock at the door
  const entering = await until('bags');
  expect(entering).toMatchObject({ stage: 'bags', alone: true });
  // (the log of cues keeps the last fifty: the flute is in it, then the knock, and no laughter)
  const sofar = await hooks(page, (s) => s.audio.cues());
  expect(sofar.slice(sofar.lastIndexOf('flute'))).toEqual(['flute', 'knock']);
  await expect(page.locator('#log')).toContainText('There is nobody left to throw anything, so he has brought the tomatoes himself.');
  await expect(page.locator('#log')).not.toContainText('with a bag for everybody');
  expect(await hooks(page, (s) => s.world.principal.visible)).toBe(true);

  // no bags to hand out, and then the machine gun: ten and more a second, where a whole class manages five
  const pelting = await until('pelt');
  expect(pelting).toMatchObject({ bags: 0, thrown: 0 });
  const burst = await hooks(page, (s) => s.runSolo('never', 3));
  expect(burst.stage).toBe('pelt');
  expect(burst.thrown).toBeGreaterThan(25);
  const after = await until('verdict');
  expect(after.thrown).toBeGreaterThan(45);
  expect(after.hits).toBeGreaterThan(28);
  // the same marks, on him and on the floor, and his arms up in the same failed block
  expect(after.marks).toBeGreaterThan(20);
  expect(after.floor).toBeGreaterThan(3);
  expect(after.upright).toBe(true);
  expect(after.bags).toBe(0);
  const heard = await hooks(page, (s) => s.audio.cues());
  expect(heard).toContain('splat');
  expect(heard.filter((cue) => cue.startsWith('laugh'))).toEqual([]);
  expect(await hooks(page, (s) => s.audio.beds())).toEqual([]);

  // then what he always does: stops at the door, says it, and goes
  await hooks(page, (s) => s.runSolo('leave', 1.5));
  await expect(page.locator('#showPill')).toHaveText('“Steve. You are a loser.”');
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: 'principal', text: 'Steve. You are a loser.' });
  const done = await until('done');
  expect(done.locked).toBe(false);
  await hooks(page, (s) => s.advance(200));
  await expect(page.locator('#log')).toContainText('Steve goes back to his seat. He does not wipe anything off.');
  expect(await hooks(page, (s) => ({ atDesk: s.game.students.steve.atDesk, principal: s.world.principal.visible, running: s.running, phase: s.game.phase })))
    .toEqual({ atDesk: false, principal: false, running: true, phase: 'lesson' });
});

test('if Steve himself is gone there is no solo, whoever else is left', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    const g = s.game, R = s.rules;
    R.takeGun(g);
    R.fire(g, 'steve');
    for (const id of [...g.attendance.remaining]) {
      g.attendance.callReadyAt = 0;
      R.callName(g, id, 1);
    }
    s.fastForward(0.2);
  });
  expect(await hooks(page, (s) => ({ phase: s.game.phase, stage: s.solo().stage }))).toEqual({ phase: 'lesson', stage: 'off' });
  await expect(page.locator('#showPill')).not.toContainText('flute solo');
});

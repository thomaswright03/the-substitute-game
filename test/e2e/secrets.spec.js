import { test, expect } from '@playwright/test';
import { fakeMicrophone, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// Two things the period can turn into that no lesson plan covers.

// Plays the game forward in steps the frame loop takes whole, until the period is over.
function playToTheEnd(page) {
  return hooks(page, async (s) => {
    for (let i = 0; i < 700 && s.game.phase !== 'over'; i++) await s.advance(250);
  });
}

test('the code on the desk opens the emergency panel, and the button ends the period on a starship', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);

  // the checklist the teacher carries has this period's code on it
  await hooks(page, async (s) => {
    s.holdTime();
    await s.advance(100);
  });
  const code = await hooks(page, (s) => s.alarm().code);
  expect(code).toMatch(/^\d{4}$/);
  // pulled up to read (C), the whole page is there, the code on it
  await page.keyboard.press('c');
  await expect(page.locator('#checklist')).toHaveClass(/\bup\b/);
  await expect(page.locator('#checklistList')).toContainText('Emergency code: ' + code);
  await page.keyboard.press('c');
  await expect(page.locator('#checklist')).not.toHaveClass(/\bup\b/);

  // the panel on the back wall wants it
  await hooks(page, async (s) => {
    s.lookAt(-1.25, 1.3, 6.13, -1.25, 4.7);
    await s.advance(100);
  });
  await expect(page.locator('#prompt')).toContainText('Enter the code');
  await page.keyboard.press('e');
  await expect(page.locator('#keypadOverlay')).toBeVisible();

  // a wrong code is refused...
  await page.keyboard.type(code === '1234' ? '4321' : '1234');
  await page.keyboard.press('Enter');
  await expect(page.locator('#keypadDisplay')).toHaveText('WRONG CODE');
  expect(await hooks(page, (s) => s.alarm().unlocked)).toBe(false);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('buzz');

  // ...and the right one, on the keypad's own buttons, lifts the cover
  for (const digit of code) await page.locator(`#keypadOverlay [data-key="${digit}"]`).click();
  await page.locator('#keypadOverlay [data-key="enter"]').click();
  await expect(page.locator('#keypadOverlay')).toBeHidden();
  expect(await hooks(page, (s) => s.alarm().unlocked)).toBe(true);
  await hooks(page, (s) => s.advance(100));
  await expect(page.locator('#prompt')).toContainText('Press the emergency button');

  // the button
  await page.keyboard.press('e');
  expect(await hooks(page, (s) => s.aliens().act)).toBe('alarm');
  expect(await hooks(page, (s) => s.audio.cues())).toContain('alarm');
  // the roof goes, and the class with it, one at a time
  await hooks(page, async (s) => {
    for (let i = 0; i < 200 && s.aliens().act !== 'teacher'; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => ({
    roof: s.scene.getObjectByName('ceiling').visible,
    taken: s.aliens().taken.length,
    inSight: Object.values(s.world.students).filter((g) => g.visible).length,
  }))).toEqual({ roof: false, taken: 8, inSight: 0 });

  // then the teacher: up the beam, and awake aboard, with three of the crew looking down at them
  await hooks(page, async (s) => {
    for (let i = 0; i < 200 && s.aliens().act !== 'ship'; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => s.aliens().saying)).toEqual([]);
  // each of the three has something to say, in turn, with the words over its own head
  const aboard = [];
  for (let i = 0; i < 80; i++) {
    const now = await hooks(page, async (s) => {
      await s.advance(250);
      const a = s.aliens();
      return { act: a.act, t: a.t, saying: a.saying, shown: [...document.querySelectorAll('.speechBubble.alien')].filter((n) => !n.hidden).map((n) => n.textContent) };
    });
    if (now.act !== 'ship') break;
    aboard.push(now);
  }
  // (one at a time, and what is on the page is what the crew are saying)
  for (const now of aboard) {
    expect(now.saying.length).toBeLessThanOrEqual(1);
    expect(now.shown).toEqual(now.saying.map((b) => b.text));
  }
  const spoken = aboard.flatMap((now) => now.saying.map((b) => ({ ...b, t: now.t })));
  const turns = spoken.filter((b, i) => i === 0 || b.text !== spoken[i - 1].text);
  expect(turns.map((b) => b.text)).toEqual(['It appears this one shit its pants', 'lmao', 'gross']);
  // the one in the middle, who is leaning over the teacher, first; then the one on its left; then the one on its right
  expect(turns.map((b) => b.alien)).toEqual([1, 0, 2]);
  expect(turns[1].head.x).toBeLessThan(turns[0].head.x - 40);
  expect(turns[2].head.x).toBeGreaterThan(turns[0].head.x + 40);
  // every bubble sits on the head of the one who is speaking, for as long as it is up
  for (const b of spoken) {
    expect(Math.abs(b.x - b.head.x), `${b.text}: over its own head`).toBeLessThan(12);
    // (at the top of its head: or, when it has leaned in so far that its head is up under the clock, as near to that as keeps the words clear of the top of the screen)
    expect(b.y - b.head.y, `${b.text}: at the top of its head`).toBeGreaterThan(-12);
    expect(b.y - b.head.y, `${b.text}: and no lower than its brow`).toBeLessThan(45);
    expect(b.y).toBeGreaterThan(60);
  }
  // not before the teacher has come round, each up long enough to read, and a beat between them
  expect(turns[0].t).toBeGreaterThan(2);
  const upFor = (text) => spoken.filter((b) => b.text === text).length * 0.25;
  expect(upFor(turns[0].text)).toBeGreaterThanOrEqual(2.5);
  expect(upFor('lmao')).toBeGreaterThanOrEqual(1.5);
  expect(upFor('gross')).toBeGreaterThanOrEqual(1.5);
  expect(turns[1].t - turns[0].t).toBeGreaterThan(2.5);
  expect(turns[2].t - turns[1].t).toBeGreaterThan(1.5);
  // and each is heard, in a voice of its own, and written in the log
  expect((await hooks(page, (s) => s.audio.cues())).filter((cue) => cue === 'alienVoice')).toHaveLength(3);
  for (const line of ['It appears this one shit its pants', 'lmao', 'gross']) await expect(page.locator('#log')).toContainText(`One of the crew: “${line}”`);

  await playToTheEnd(page);
  await expect(page.locator('.speechBubble.alien:visible')).toHaveCount(0);
  await expect(page.locator('#endTitle')).toHaveText('You Wake Up on an Alien Starship');
  expect(await hooks(page, (s) => s.game.outcome.reason)).toBe('abducted');
  await expect(page.locator('#reportCard')).toBeHidden();

  // next period the school is back in one piece, with a new code and the cover shut
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => ({
    aliens: s.aliens(),
    unlocked: s.alarm().unlocked,
    roof: s.scene.getObjectByName('ceiling').visible,
    inSight: Object.values(s.world.students).filter((g) => g.visible).length,
  }))).toEqual({ aliens: null, unlocked: false, roof: true, inSight: 8 });
});

test('the keypad closes on Escape and leaves the panel locked', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, async (s) => {
    s.holdTime();
    s.lookAt(-1.25, 1.3, 6.13, -1.25, 4.7);
    await s.advance(100);
  });
  await page.keyboard.press('e');
  await expect(page.locator('#keypadOverlay')).toBeVisible();
  await page.keyboard.type('12');
  await expect(page.locator('#keypadDisplay')).toHaveText('1 2 · ·');
  await page.keyboard.press('Backspace');
  await expect(page.locator('#keypadDisplay')).toHaveText('1 · · ·');
  await page.keyboard.press('Escape');
  await expect(page.locator('#keypadOverlay')).toBeHidden();
  expect(await hooks(page, (s) => ({ unlocked: s.alarm().unlocked, paused: s.paused, running: s.running }))).toEqual({ unlocked: false, paused: false, running: true });
});

test('in the corridor: the bat, a long quiet, one frightened voice, four seconds of nothing, and then the door', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  // two of the class are not here to say anything: one has left, and one has been shot
  await hooks(page, (s) => {
    for (const id of Object.keys(s.game.students)) if (!['steve', 'gabeIches'].includes(id)) s.game.students[id].removed = true;
    s.game.students.benDover.shot = true;
  });
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // (the period's clock runs under his visit now: the bell is kept well out of this test's way)
  await hooks(page, (s) => { s.game.tuning.period = 1e6; });
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');

  // a tenth of a second at a time, noting when each thing is heard (seconds from the words)
  const heard = await hooks(page, async (s) => {
    const at = {}, beats = [], doors = new Set();
    // (the game keeps only its last fifty sounds: what is new is whatever comes after the part already seen)
    const fresh = (seen, all) => {
      for (let gone = 0; gone <= seen.length; gone++) if (seen.slice(gone).every((cue, i) => all[i] === cue)) return all.slice(seen.length - gone);
      return all;
    };
    let cues = s.audio.cues();
    for (let i = 1; i <= 300 && s.tripleT().act === 'knock'; i++) {
      await s.advance(100);
      const t = i / 10, all = s.audio.cues();
      for (const cue of fresh(cues, all)) {
        if (cue === 'heartbeat') beats.push(t);
        else if (at[cue] === undefined) at[cue] = t;
      }
      cues = all;
      const said = s.voice.lines().find((l) => l.text === 'What have you done?!');
      if (said && at.said === undefined) Object.assign(at, { said: t, who: said.id, bubble: s.shout() });
      // (the door hangs where it was hung for as long as he is outside it)
      if (s.tripleT().act === 'hunting') Object.assign(at, { door: t, flying: s.tripleT().door });
      else doors.add(s.tripleT().door);
    }
    return { at, beats, doors: [...doors] };
  });
  const { at, beats } = heard;
  // the drums, then the bat dragged up to the door (two seconds of it), and then nothing: longer than it used to be
  // (times are compared with each other: the first frame of all can be a long one on a busy machine)
  expect(at.batDrag - at.tungFar).toBeCloseTo(3.1, 1);
  expect(at.said - at.batDrag).toBeGreaterThan(4);
  // one of the two who are still here says it, with their name over their head
  expect(['steve', 'gabeIches']).toContain(at.who);
  expect(at.bubble).toMatchObject({ id: at.who, text: 'What have you done?!' });
  // and from their last word, four full seconds of silence: not a drum, not a heartbeat. Then the door
  expect(at.door - at.said).toBeGreaterThanOrEqual(5.1);
  expect(at.door - at.said).toBeLessThanOrEqual(7.6);
  // (blown off its hinges: the explosion, and the sting, on the moment it goes)
  expect(at.doorBlast).toBe(at.door);
  // (one sound for the door, not three: no synthesized crash under it, and no sting)
  expect(at.crash).toBe(undefined);
  expect(at.stinger).toBe(undefined);
  expect(beats.filter((t) => t < at.said).length).toBeGreaterThan(8);
  expect(beats.filter((t) => t > at.door - 3.9 && t < at.door)).toEqual([]);
  expect(Math.max(...beats.filter((t) => t < at.door))).toBeLessThan(at.door - 3.9);
  // the door leaves its hinges on the kick, not before and not after
  expect(heard.doors).toEqual(['hung']);
  expect(at.flying).toBe('flying');
  await expect(page.locator('#log')).toContainText('The door comes off its hinges.');
  await hooks(page, async (s) => {
    for (let i = 0; i < 12; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => s.tripleT().door)).toBe('down');
});

test('with the pistol in hand, a student can be shot during his visit, and a round in Triple T brings him straight for the teacher', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => { s.holdTime(); s.rules.takeGun(s.game); });
  const frames = (ms, n = 1) => hooks(page, async (s, [each, times]) => { for (let i = 0; i < times; i++) await s.advance(each); }, [ms, n]);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // (the period's clock runs under his visit now: the bell is kept well out of this test's way)
  await hooks(page, (s) => { s.game.tuning.period = 1e6; });
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  await frames(250, 12);

  // while he is still in the corridor there is nothing to aim at, and the pistol stays as it is
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');
  await expect(page.locator('#stage')).not.toHaveClass(/fightBack/);
  await expect(page.locator('#crosshair')).toBeHidden();
  await page.keyboard.press('x');
  await frames(0, 2);
  expect(await hooks(page, (s) => s.game.gun.rounds)).toBe(6);

  // the door goes: the crosshairs are back, for as long as there is a pistol to point
  await hooks(page, async (s) => {
    for (let i = 0; i < 90 && s.tripleT().act === 'knock'; i++) await s.advance(250);
  });
  await frames(250, 4);
  expect(await hooks(page, (s) => s.tripleT())).toMatchObject({ act: 'hunting', floored: [], after: null });
  await expect(page.locator('#stage')).toHaveClass(/fightBack/);
  await expect(page.locator('#crosshair')).toBeVisible();

  // a student, shot as they run: down like any other, out for the period, and not his to chase
  await hooks(page, async (s) => {
    const head = s.world.students.steve.userData.headWorld;
    s.lookAt(head.x, head.y - 0.3, head.z, head.x + (head.x > 0 ? -1.1 : 1.1), head.z);
    await s.advance(0);
    await s.advance(0);
  });
  await page.keyboard.press('x');
  await frames(0, 2);
  expect(await hooks(page, (s) => ({ rounds: s.game.gun.rounds, steve: { shot: s.game.students.steve.shot, removed: s.game.students.steve.removed }, act: s.tripleT().act }))).toEqual({ rounds: 5, steve: { shot: true, removed: true }, act: 'hunting' });
  await expect(page.locator('#log')).toContainText('BANG. Steve goes down, and is out for the period.');

  // and a round in him, where he stands in the doorway: he rocks back, and it is the teacher he wants now
  const upright = await hooks(page, (s) => s.scene.getObjectByName('tripleT').rotation.x);
  await hooks(page, async (s) => {
    const him = s.tripleT().at;
    s.lookAt(him.x, 1.05, him.z, him.x, him.z - 2.6);
    await s.advance(0);
    await s.advance(0);
  });
  await page.keyboard.press('x');
  await frames(0, 2);
  await frames(100, 2);
  const hit = await hooks(page, (s) => ({ now: s.tripleT(), rounds: s.game.gun.rounds, lean: s.scene.getObjectByName('tripleT').rotation.x, cues: s.audio.cues().slice(-4) }));
  expect(hit.now).toMatchObject({ act: 'teacher', floored: [], after: null });
  expect(hit.rounds).toBe(4);
  expect(hit.lean).toBeLessThan(upright - 0.2);
  expect(hit.cues).toEqual(expect.arrayContaining(['gunshot', 'stinger']));
  expect(hit.now.at.z).toBeLessThanOrEqual(6.2 - 1);
  await expect(page.locator('#log')).toContainText('BANG. Triple T rocks back on his heels. Now it is you he wants.');
  await expect(page.locator('#log')).not.toContainText('Triple T flattens');

  // the class is left standing, and keeps well away from him; he is over the blow, and only looks
  // (the lean that is left is his looking the teacher in the eye, and no more than that)
  await frames(250, 12);
  const after = await hooks(page, (s) => {
    const him = s.tripleT().at;
    return {
      now: s.tripleT(),
      lean: s.scene.getObjectByName('tripleT').rotation.x,
      apart: Object.entries(s.world.students).filter(([id]) => !s.game.students[id].removed).map(([, g]) => Math.hypot(g.position.x - him.x, g.position.z - him.z)),
    };
  });
  expect(after.now).toMatchObject({ act: 'teacher', floored: [] });
  expect(after.lean).toBeCloseTo(after.now.tilt, 5);
  expect(after.now.tilt).toBeGreaterThanOrEqual(upright - 0.42 - 1e-6);
  expect(after.now.tilt).toBeLessThanOrEqual(upright + 0.42 + 1e-6);
  expect(after.apart).toHaveLength(7);
  expect(Math.min(...after.apart)).toBeGreaterThan(3);

  // another round changes nothing but the count: he is coming for the teacher already
  await hooks(page, async (s) => {
    const him = s.tripleT().at;
    s.lookAt(him.x, 1.05, him.z, him.x, him.z - 2.6);
    await s.advance(0);
    await s.advance(0);
  });
  await page.keyboard.press('x');
  await frames(0, 2);
  expect(await hooks(page, (s) => ({ act: s.tripleT().act, rounds: s.game.gun.rounds }))).toEqual({ act: 'teacher', rounds: 3 });
  await expect(page.locator('#log')).toContainText('BANG. Triple T rocks back, and goes on looking at you.');

  // and then it ends the way it always ends (once his eyes are out there is nothing to aim at)
  await frames(250, 56);
  await expect(page.locator('#stage')).toHaveClass(/blackout/);
  await expect(page.locator('#stage')).not.toHaveClass(/fightBack/);
  await page.keyboard.press('x');
  await frames(0, 2);
  expect(await hooks(page, (s) => s.game.gun.rounds)).toBe(3);
  await playToTheEnd(page);
  await expect(page.locator('#endTitle')).toHaveText('Triple T Was in the House');
  expect(await hooks(page, (s) => s.game.outcome.reason)).toBe('tripleT');
});

test('during his visit things can still be thrown: off Triple T they bounce and he turns to look, a student takes it as ever, one he has laid out feels nothing, and it ends the way it ends', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // (a pistol in the right hand, and the attendance sheet in the left)
  await hooks(page, (s) => { s.holdTime(); s.rules.takeGun(s.game); });
  const frames = (ms, n = 1) => hooks(page, async (s, [each, times]) => { for (let i = 0; i < times; i++) await s.advance(each); }, [ms, n]);
  // plays on, a tenth of a second at a time, until the log says so (or two seconds have gone)
  const until = (text) => hooks(page, async (s, words) => {
    for (let i = 0; i < 20 && !document.getElementById('log').textContent.includes(words); i++) await s.advance(100);
  }, text);
  const pelts = () => page.locator('#log div', { hasText: 'You pelt' }).count();
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // (the period's clock runs under his visit now: the bell is kept well out of this test's way)
  await hooks(page, (s) => { s.game.tuning.period = 1e6; });
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  await frames(250, 12);
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');
  await expect(page.locator('#stage')).not.toHaveClass(/throwBack/);

  // the door goes, and there he is in the doorway: something to throw at, so the crosshairs are back
  await hooks(page, async (s) => {
    for (let i = 0; i < 90 && s.tripleT().act === 'knock'; i++) await s.advance(250);
  });
  await frames(250, 1);
  expect(await hooks(page, (s) => s.tripleT())).toMatchObject({ act: 'hunting', floored: [], after: null });
  await expect(page.locator('#stage')).toHaveClass(/throwBack/);
  await expect(page.locator('#crosshair')).toBeVisible();

  // the pistol, thrown at him from a little to one side: it is a thing thrown, not a shot
  const upright = await hooks(page, (s) => ({ lean: s.scene.getObjectByName('tripleT').rotation.x, yaw: s.scene.getObjectByName('tripleT').rotation.y }));
  const heard = (await hooks(page, (s) => s.audio.cues())).length;
  await hooks(page, async (s) => {
    const him = s.tripleT().at;
    s.lookAt(him.x, 1.05, him.z, him.x + 0.9, him.z - 3.2);
    await s.advance(0);
    await s.advance(0);
  });
  await page.keyboard.press('t');
  await until('You hit Triple T');
  await frames(100, 2);
  const hit = await hooks(page, (s, n) => ({
    now: s.tripleT(),
    lean: s.scene.getObjectByName('tripleT').rotation.x,
    yaw: s.scene.getObjectByName('tripleT').rotation.y,
    gun: { ...s.game.gun },
    where: s.gun().where,
    pelts: s.game.counters.pelts,
    cues: s.audio.cues().slice(n),
  }), heard);
  await expect(page.locator('#log')).toContainText('You hit Triple T with the pistol. It bounces off him. He rocks back, turns, and looks at you.');
  // he rocks back, and turns toward the teacher; he is after whoever he was after (nobody yet), and still hunting
  expect(hit.now).toMatchObject({ act: 'hunting', floored: [], after: null });
  expect(hit.lean).toBeLessThan(upright.lean - 0.1);
  expect(Math.abs(hit.yaw - upright.yaw)).toBeGreaterThan(0.1);
  expect(hit.gun).toEqual({ held: false, rounds: 6 });
  expect(hit.where).toBe('thrown');
  expect(hit.pelts).toBe(0);
  expect(hit.cues).toContain('bonk');
  // (no shot, and none of what a shot does to him)
  expect(hit.cues).not.toContain('gunshot');
  expect(hit.cues).not.toContain('stinger');
  await expect(page.locator('#log')).not.toContainText('Now it is you he wants');
  // it fell where it bounced off him, and he is upright again in a moment
  await frames(100, 12);
  const after = await hooks(page, (s) => ({ lean: s.scene.getObjectByName('tripleT').rotation.x, lying: s.thrown().lying.map((l) => l.item), flying: s.thrown().flying.length, act: s.tripleT().act }));
  expect(after).toEqual({ lean: upright.lean, lying: ['gun'], flying: 0, act: 'hunting' });

  // a student, as they run from him: hit as at any other time
  const runner = await hooks(page, async (s) => {
    const now = s.tripleT();
    const id = s.game.roster.map((r) => r.id).find((who) => !now.floored.includes(who) && who !== now.after && !s.game.students[who].removed);
    s.game.stash.push('apple');
    const head = s.world.students[id].userData.headWorld;
    s.lookAt(head.x, head.y - 0.3, head.z, head.x + (head.x > 0 ? -1.1 : 1.1), head.z);
    await s.advance(0);
    await s.advance(0);
    return { id, name: s.game.roster.find((r) => r.id === id).name };
  });
  await page.keyboard.press('t');
  await until('You pelt ' + runner.name);
  await expect(page.locator('#log')).toContainText('You pelt ' + runner.name + ' with an apple. Bonk!');
  expect(await hooks(page, (s, id) => ({ pelts: s.game.counters.pelts, floored: s.tripleT().floored.includes(id), act: s.tripleT().act }), runner.id)).toEqual({ pelts: 1, floored: false, act: 'hunting' });
  expect(await pelts()).toBe(1);

  // one he has laid out: what is thrown at them now is thrown at nobody
  await hooks(page, async (s) => {
    for (let i = 0; i < 160 && !s.tripleT().floored.length && s.tripleT().act === 'hunting'; i++) await s.advance(250);
  });
  const down = await hooks(page, async (s) => {
    const id = s.tripleT().floored[0];
    if (!id) return null;
    s.game.stash.length = 0;
    s.game.stash.push('eraser');
    const head = s.world.students[id].userData.headWorld || s.world.students[id].position;
    s.lookAt(head.x, Math.max(0.2, head.y), head.z, head.x + (head.x > 0 ? -1.1 : 1.1), head.z);
    await s.advance(0);
    await s.advance(0);
    return id;
  });
  expect(down).not.toBe(null);
  await page.keyboard.press('t');
  await frames(100, 12);
  expect(await hooks(page, (s) => ({ pelts: s.game.counters.pelts, stash: s.game.stash }))).toEqual({ pelts: 1, stash: [] });
  expect(await pelts()).toBe(1);

  // and none of it has kept him from his business: it ends the way it always ends
  await playToTheEnd(page);
  await expect(page.locator('#endTitle')).toHaveText('Triple T Was in the House');
  expect(await hooks(page, (s) => s.game.outcome.reason)).toBe('tripleT');
});

test('saying the words brings Triple T through the door, and nobody is left standing', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());

  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // (the period's clock runs under his visit now: the bell is kept well out of this test's way)
  await hooks(page, (s) => { s.game.tuning.period = 1e6; });
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');

  // first the lights go, and nobody moves; then the door does
  const light = await hooks(page, (s) => s.scene.environmentIntensity);
  await hooks(page, async (s) => {
    for (let i = 0; i < 20; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');
  expect(await hooks(page, (s) => s.scene.environmentIntensity)).toBeLessThan(light * 0.2);
  expect(await hooks(page, (s) => s.audio.cues())).toEqual(expect.arrayContaining(['flicker', 'powerDown', 'heartbeat', 'tungFar']));
  await expect(page.locator('#log')).toContainText('The lights go out.');
  // ...and outside the windows it is not a protest any more: every one of them is him
  expect(await hooks(page, (s) => {
    const protest = s.scene.getObjectByName('protest');
    return { turned: protest.userData.turned, men: protest.children.filter((c) => c.children.length === 2).map((c) => c.children.map((part) => part.visible)) };
  })).toEqual({ turned: 3, men: [[false, true], [false, true], [false, true]] });
  await hooks(page, async (s) => {
    for (let i = 0; i < 70 && s.tripleT().act === 'knock'; i++) await s.advance(250);
  });
  // (the door is blown off its hinges; and the heartbeat is turned up)
  expect(await hooks(page, (s) => s.audio.cues())).toEqual(expect.arrayContaining(['batDrag', 'doorBlast']));
  expect(await hooks(page, (s) => s.audio.cues().filter((cue) => cue === 'crash' || cue === 'stinger'))).toEqual([]);
  expect(await hooks(page, (s) => s.audio.level('heartbeat'))).toBe(1.6);
  // (and the music under his hunt begins with it: nothing of it was heard in the corridor)
  expect((await hooks(page, (s) => s.loop('tripleTMusic')))?.gain ?? 0).toBeLessThan(0.2);
  // the teacher can still look about (and run), though there is nowhere to go
  const yaw = await hooks(page, (s) => s.player.yaw);
  await page.mouse.move(500, 360);
  await page.mouse.move(700, 360);
  expect(await hooks(page, (s) => s.player.yaw)).not.toBe(yaw);

  // the class runs from him, every one of them: in the time he stands in the doorway, nobody has come nearer
  const howFar = () => hooks(page, (s) => {
    const him = s.tripleT().at;
    return Object.fromEntries(Object.entries(s.world.students).map(([id, g]) => [id, Math.hypot(g.position.x - him.x, g.position.z - him.z)]));
  });
  const atFirst = await howFar();
  await hooks(page, async (s) => {
    for (let i = 0; i < 6; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => s.tripleT())).toMatchObject({ act: 'hunting', floored: [], after: null });
  const scattered = await howFar();
  expect(Object.keys(atFirst)).toHaveLength(8);
  for (const id of Object.keys(atFirst)) expect(scattered[id], id).toBeGreaterThan(atFirst[id] + 0.3);
  // the music has come up under it (two seconds from the door going), to six tenths of its recording
  await hooks(page, async (s) => {
    for (let i = 0; i < 4; i++) await s.advance(250);
  });
  expect((await hooks(page, (s) => s.loop('tripleTMusic'))).gain).toBeCloseTo(0.6, 5);

  // he goes after them one at a time; cornered, they make a dash past him, and some of them make it for now.
  // When the last of them is down he turns to the teacher, and only looks, for a long time
  const hunt = await hooks(page, async (s) => {
    const dashed = new Set(), chased = new Set();
    for (let i = 0; i < 500 && s.tripleT().act !== 'teacher'; i++) {
      await s.advance(250);
      const now = s.tripleT();
      now.dashing.forEach((id) => dashed.add(id));
      if (now.after) chased.add(now.after);
    }
    return { dashed: dashed.size, chased: chased.size };
  });
  expect(hunt.dashed).toBeGreaterThan(0);
  expect(hunt.chased).toBeGreaterThan(3);
  expect(await hooks(page, (s) => s.tripleT().floored.length)).toBe(8);
  // (each of them screamed as the bat landed: the scream of the principal's pit, and then the blow)
  const blows = await hooks(page, (s) => s.audio.cues().filter((cue) => cue === 'pitScream' || cue === 'batHit'));
  expect(blows.length).toBeGreaterThan(1);
  for (let i = 1; i < blows.length; i++) if (blows[i] === 'batHit') expect(blows[i - 1]).toBe('pitScream');
  await expect(page.locator('#log')).toContainText('Triple T turns to you.');
  // (the music was still up as the last of them went down)
  expect((await hooks(page, (s) => s.loop('tripleTMusic'))).gain).toBeGreaterThan(0.5);
  await hooks(page, async (s) => {
    for (let i = 0; i < 44; i++) await s.advance(250);
  });
  // ...and has gone, two and a half seconds on: he looks at the teacher with nothing under it but the heart
  expect(await hooks(page, (s) => s.loop('tripleTMusic'))).toBe(null);
  await expect(page.locator('#stage')).not.toHaveClass(/blackout/);
  // then his eyes run down, and there is nothing to see: footsteps, breathing, silence
  await hooks(page, async (s) => {
    for (let i = 0; i < 56; i++) await s.advance(250);
  });
  await expect(page.locator('#stage')).toHaveClass(/blackout/);
  await expect(page.locator('#hud')).toBeHidden();
  expect(await hooks(page, (s) => s.scene.environmentIntensity)).toBe(0);
  expect(await hooks(page, (s) => s.audio.cues().slice(-7))).toEqual(['generator', 'footstep', 'footstep', 'footstep', 'footstep', 'footstep', 'breathing']);
  // (the breathing at half the loudness of its recording)
  expect(await hooks(page, (s) => s.audio.level('breathing'))).toBe(0.5);
  // and then he is right there, the bat lands, and the floor comes up
  await playToTheEnd(page);
  // (the jumpscare as his eyes come back, over everything, and no synthesized sting with it; then the bat: the recording is the blow)
  expect(await hooks(page, (s) => s.audio.cues().slice(-2))).toEqual(['jumpscare', 'batHit']);
  expect(await hooks(page, (s) => [s.audio.level('jumpscare'), s.audio.duck('jumpscare')])).toEqual([1.8, 0.1]);
  expect(await hooks(page, (s) => s.audio.cues().slice(-12))).not.toContain('stinger');
  expect(await hooks(page, (s) => s.camera.position.y)).toBeLessThan(0.6);
  await expect(page.locator('#endTitle')).toHaveText('Triple T Was in the House');
  await expect(page.locator('#endText')).toHaveText('The door never stood a chance, and neither did anyone else. Another classroom falls to Tung, tung, tung Sahur.');
  expect(await hooks(page, (s) => s.game.outcome.reason)).toBe('tripleT');

  // he has gone home by the next period
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  expect(await hooks(page, (s) => s.tripleT())).toBe(null);
  expect(await hooks(page, (s) => s.scene.getObjectByName('protest').userData.turned)).toBe(0);
  expect(await hooks(page, (s) => s.scene.environmentIntensity)).toBe(light);
  await expect(page.locator('#stage')).not.toHaveClass(/blackout|cutscene/);
  await expect(page.locator('#hud')).toBeVisible();
});

test('once his name is said there is no pausing it and no starting again, the period’s clock runs under him, and the bell can get there first', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    for (const id of [...s.game.attendance.remaining]) { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, id, 1); }
  });
  const frames = (ms, n = 1) => hooks(page, async (s, [each, times]) => { for (let i = 0; i < times; i++) await s.advance(each); }, [ms, n]);
  await frames(100, 2);
  // before he is thought of, the game pauses as it always has
  await page.keyboard.press('p');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.locator('#pauseOverlay')).toBeHidden();

  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  expect(await hooks(page, (s) => s.tripleT())).toMatchObject({ act: 'knock', named: true, holds: true });
  // no pause: not by its key, not by Escape, not by the window losing the player's attention
  await page.keyboard.press('p');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await frames(100, 2);
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  expect(await hooks(page, (s) => s.paused)).toBe(false);
  // (said once, however often it is asked for)
  await expect(page.locator('#log div', { hasText: 'There is no pausing this, and no starting again. He heard his name.' })).toHaveCount(1);
  // and the period goes on running out while he is at the door
  const before = await hooks(page, (s) => s.game.elapsed);
  await frames(250, 12);
  const during = await hooks(page, (s) => ({ elapsed: s.game.elapsed, act: s.tripleT().act, steve: s.game.students.steve.escalation }));
  expect(during.act).toBe('knock');
  expect(during.elapsed - before).toBeGreaterThan(2.5);
  expect(during.elapsed - before).toBeLessThan(3.5);

  // the bell goes before he has got to the teacher: the period is over as any period is
  await hooks(page, (s) => { s.game.elapsed = s.game.tuning.period - 0.6; });
  await frames(250, 4);
  await expect(page.locator('#bellOverlay')).toBeVisible();
  await page.locator('#bellSummaryBtn').click();
  await expect(page.locator('#endOverlay')).toBeVisible();
  expect(await hooks(page, (s) => s.game.outcome)).toEqual({ won: true, reason: 'bell' });
  await expect(page.locator('#endTitle')).not.toHaveText('Triple T Was in the House');
});

// When he turns on the teacher he does not take his eyes off them (src/triplet.js: stare): he
// turns to face wherever they go and leans to look them in the eye, smoothly, from the moment he
// turns to them until the last of the light has gone out of his own eyes.
test('Triple T keeps his eyes on the teacher from the moment he turns to them until his eyes have gone out: he follows them round the room, and never at a snap', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await hooks(page, (s) => { s.game.tuning.period = 1e6; });
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  await hooks(page, async (s) => { for (let i = 0; i < 120 && s.tripleT().act === 'knock'; i++) await s.advance(250); });
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('hunting');
  // (nobody for him to go round: he turns to the teacher at once)
  await hooks(page, async (s) => {
    for (const r of s.game.roster) s.game.students[r.id].removed = true;
    for (let i = 0; i < 8 && s.tripleT().act !== 'teacher'; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('teacher');

  // How far off the teacher he is facing (radians, the short way round), and the rest of how he stands.
  const look = () => hooks(page, (s) => {
    const him = s.tripleT();
    const want = Math.atan2(s.player.x - him.at.x, s.player.z - him.at.z);
    const off = Math.atan2(Math.sin(want - him.facing), Math.cos(want - him.facing));
    return { off: Math.abs(off), facing: him.facing, tilt: him.tilt, eyes: him.eyes, seen: him.seen, far: Math.hypot(s.player.x - him.at.x, s.player.z - him.at.z), eye: s.player.eye };
  });
  const frames = (n, ms = 250) => hooks(page, async (s, a) => { for (let i = 0; i < a.n; i++) await s.advance(a.ms); }, { n, ms });
  const stand = (x, z) => hooks(page, (s, at) => { s.player.x = at.x; s.player.z = at.z; }, { x, z });

  // the teacher at the front of the room: he comes round to face them, and leans back to look up at them
  await stand(-2.5, -4);
  await frames(8);
  let now = await look();
  expect(now.off).toBeLessThan(0.02);
  expect(now.eyes).toBe(1);
  expect(now.tilt).toBeCloseTo(-Math.atan2(now.eye - 1.27, now.far), 2);
  expect(now.tilt).toBeLessThan(0);

  // the teacher crosses the room: he follows, turning to them over several frames and not in one
  await stand(3.5, -1);
  const jump = (await look()).off;
  expect(jump).toBeGreaterThan(0.5);
  await frames(1, 50);
  const first = (await look()).off;
  expect(first, 'not a snap: most of the turn is still to come after a twentieth of a second').toBeGreaterThan(jump * 0.5);
  expect(first).toBeLessThan(jump);
  await frames(1, 100);
  const second = (await look()).off;
  expect(second).toBeLessThan(first);
  expect(second).toBeGreaterThan(0.02);
  await frames(6);
  expect((await look()).off).toBeLessThan(0.02);
  // ...and walked right up to, he leans further back, though only so far
  const him = await hooks(page, (s) => s.tripleT().at);
  await stand(him.x + 0.5, him.z - 0.4);
  await frames(6);
  now = await look();
  expect(now.off).toBeLessThan(0.03);
  expect(now.tilt).toBeLessThan(-0.3);
  expect(now.tilt).toBeGreaterThanOrEqual(-0.42 - 1e-6);

  // his eyes begin to fail (the room goes with them): they are on the teacher still, wherever the teacher goes
  await stand(-2.5, -4);
  await hooks(page, async (s) => { for (let i = 0; i < 200 && !document.getElementById('stage').classList.contains('blackout'); i++) await s.advance(250); });
  await expect(page.locator('#stage')).toHaveClass(/blackout/);
  now = await look();
  expect(now.seen).toBe(true);
  expect(now.off).toBeLessThan(0.02);
  await stand(3.5, 2);
  await frames(5);
  now = await look();
  expect(now.seen, 'the light has not all gone yet').toBe(true);
  expect(now.eyes).toBeLessThan(1);
  expect(now.eyes).toBeGreaterThan(0);
  expect(now.off, 'failing, and still following').toBeLessThan(0.05);

  // ...until the last of the light has gone out of them. Then there is nothing to see, and nothing follows
  await hooks(page, async (s) => { for (let i = 0; i < 40 && s.tripleT().seen; i++) await s.advance(250); });
  now = await look();
  expect(now.seen).toBe(false);
  expect(now.eyes).toBe(0);
  const dark = now.facing;
  await stand(-3, 4);
  await frames(6);
  expect((await look()).facing).toBe(dark);
  // and then the eyes are back, a hand's breadth away, as they always were
  await hooks(page, async (s) => { for (let i = 0; i < 80 && !s.tripleT().seen; i++) await s.advance(250); });
  now = await look();
  expect(now.seen).toBe(true);
  expect(now.far).toBeCloseTo(0.85, 1);
  expect(await hooks(page, (s) => s.scene.getObjectByName('tripleT').rotation.x)).toBe(0);
});

test('a student who runs for the doorway finds Triple T standing in it, though he was across the room: he goes there only when nobody can see him go, and nobody gets out', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => { s.holdTime(); s.game.tuning.period = 1e6; });
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  await hooks(page, async (s) => {
    for (let i = 0; i < 100 && s.tripleT().act === 'knock'; i++) await s.advance(250);
  });
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('hunting');

  // Plays `seconds` a tenth at a time. `watching`: the teacher keeps their eyes on him, from where
  // they stand (or else they look up at the ceiling, where nothing of the room is to be seen).
  // Notes how far he got in any one tenth, whether anybody went near the doorway, and the student's way.
  const play = (seconds, watching, who) => hooks(page, async (s, [n, eyes, id]) => {
    let jump = 0, nearest = Infinity;
    const way = [];
    let was = s.tripleT().at;
    for (let i = 0; i < n; i++) {
      const him = s.tripleT().at;
      if (eyes) s.lookAt(him.x, 1.05, him.z, s.player.x, s.player.z);
      else s.lookAt(s.player.x + 0.01, 9, s.player.z, s.player.x, s.player.z);
      await s.advance(100);
      const now = s.tripleT().at;
      jump = Math.max(jump, Math.hypot(now.x - was.x, now.z - was.z));
      was = now;
      // (nobody, all the while, at the door itself)
      for (const [sid, g] of Object.entries(s.world.students)) {
        if (!g.visible || s.game.students[sid].removed) continue;
        nearest = Math.min(nearest, Math.hypot(g.position.x - -2.6, g.position.z - 6.2));
      }
      const g = s.world.students[id];
      way.push({ x: g.position.x, z: g.position.z });
    }
    return { jump, nearest, way, now: s.tripleT() };
  }, [Math.round(seconds * 10), watching, who]);

  // the teacher, in the front corner by the windows, watching him: somebody makes a run for the doorway
  await hooks(page, (s) => { s.player.x = 3.6; s.player.z = -4.5; });
  // (he has to be well away from the doorway first: he starts in it)
  for (let i = 0; i < 30; i++) {
    const now = (await play(0.5, true, 'steve')).now;
    if (now.doorway.running || Math.hypot(now.at.x + 2.6, now.at.z - (6.2 - 0.35)) > 3.5) break;
  }
  const runner = await hooks(page, (s) => {
    const now = s.tripleT();
    // (somebody may have made a run for it by themselves already: that one)
    if (now.doorway.running) return { id: now.doorway.running, name: s.game.roster.find((r) => r.id === now.doorway.running).name };
    const ids = s.game.roster.map((r) => r.id).filter((id) => id !== now.after && !now.floored.includes(id))
      .sort((a, b) => Math.hypot(s.world.students[a].position.x + 2.6, s.world.students[a].position.z - 4.7) - Math.hypot(s.world.students[b].position.x + 2.6, s.world.students[b].position.z - 4.7));
    // (one far enough from the doorway to have to run for it)
    for (const id of ids.reverse()) if (s.tripleTDoorRun(id)) return { id, name: s.game.roster.find((r) => r.id === id).name };
    return null;
  });
  expect(runner).not.toBe(null);
  await expect(page.locator('#log')).toContainText(`${runner.name} makes a run for the doorway.`);
  // ...and while the teacher watches him, he cannot be there: he goes about the class as ever (a
  // walk or a run, never a jump), and they get as near as they dare, and wait
  let watched = await play(0.5, true, runner.id), jump = watched.jump, nearest = watched.nearest;
  for (let i = 0; i < 24 && !watched.now.doorway.waiting; i++) {
    watched = await play(0.5, true, runner.id);
    jump = Math.max(jump, watched.jump);
    nearest = Math.min(nearest, watched.nearest);
  }
  expect(watched.now.doorway, JSON.stringify(watched.way.at(-1))).toMatchObject({ running: runner.id, waiting: true, inDoor: 0 });
  expect(jump).toBeLessThan(0.4);
  const door = watched.now.doorway.spot;
  expect(Math.hypot(watched.now.at.x - door.x, watched.now.at.z - door.z)).toBeGreaterThan(1);
  const stood = watched.way.at(-1);
  expect(Math.hypot(stood.x - -2.6, stood.z - 4.7)).toBeLessThan(0.3);

  // the teacher looks away: and he is in the doorway, facing in, in the space of a frame
  const away = await play(0.3, false, runner.id);
  expect(away.now.doorway).toMatchObject({ running: null, inDoor: 1, runs: 1 });
  expect(away.now.at.x).toBeCloseTo(door.x, 5);
  expect(away.now.at.z).toBeCloseTo(door.z, 5);
  expect(Math.cos(away.now.facing - Math.PI)).toBeGreaterThan(0.99);
  expect(away.now.rest).toBeGreaterThan(2.5);
  await expect(page.locator('#log')).toContainText(`Triple T is standing in the doorway. ${runner.name} stops dead, and runs back.`);
  expect(await hooks(page, (s) => s.audio.cues().slice(-6))).toContain('footstep');
  // they are not laid out for it; they stop dead, and then run back into the room
  expect(away.now.floored).not.toContain(runner.id);
  const back = await play(2.5, false, runner.id);
  const last = back.way.at(-1);
  expect(Math.hypot(last.x - door.x, last.z - door.z)).toBeGreaterThan(Math.hypot(stood.x - door.x, stood.z - door.z) + 1);
  // (he stood there the while, facing in, and nobody went near the door itself)
  expect(back.now.at.z).toBeCloseTo(door.z, 1);
  expect(Math.min(nearest, away.nearest, back.nearest)).toBeGreaterThan(1.2);

  // then he carries on from there, going round the class as before
  const on = await play(3, false, runner.id);
  expect(on.now.act === 'hunting' || on.now.act === 'teacher').toBe(true);
  expect(Math.hypot(on.now.at.x - door.x, on.now.at.z - door.z)).toBeGreaterThan(0.5);
  expect(on.nearest).toBeGreaterThan(0.8);
  // and the teacher cannot get out of it either
  const stays = await hooks(page, async (s) => {
    s.player.x = -2.6;
    s.player.z = 9;
    await s.advance(100);
    return s.player.z;
  });
  expect(stays).toBeLessThan(6.2);
});

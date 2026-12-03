import { test, expect } from '@playwright/test';
import { activate, faceStudent, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// "YELL AT THEM!" (what used to be a stern talking-to): a scream and a gust of wind at the same
// moment, and the student blown backwards out of their chair, down for as long as the scream
// lasts, who then gets up and sits down again.

test('yelling at a student blows them out of their chair with a gust of wind, and they get back up', async ({ page }) => {
  test.slow();
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  const seat = await hooks(page, (s) => ({ ...s.world.students.steve.position }));
  expect(await hooks(page, (s) => s.yell())).toEqual({ wind: null, knocked: [] });

  await activate(page, 'steve', 40);
  await faceStudent(page, 'steve');
  await page.keyboard.press('f');
  await expect(page.locator('#disciplineOverlay')).toBeVisible();
  await expect(page.locator('#discTalk')).toContainText('YELL AT THEM!');
  await expect(page.locator('#discTalkNote')).toContainText('−50% escalation');
  const cuesBefore = (await hooks(page, (s) => s.audio.cues())).length;
  await page.keyboard.press('1');
  await expect(page.locator('#disciplineOverlay')).toBeHidden();

  // the yell and the wind under it, at the same moment; then what the student has to say
  const cues = (await hooks(page, (s) => s.audio.cues())).slice(cuesBefore);
  // (the yell is played over everything: at one and a half times its recording, with the rest of the period's sound at a fifth under it)
  expect(await hooks(page, (s) => [s.audio.level('yell'), s.audio.duck('yell')])).toEqual([1.5, 0.2]);
  expect(cues.slice(0, 2)).toEqual(['yell', 'whoosh']);
  // (and no made-up grunt or sigh from the student on top of it: what they say is their own voice, when the yell is over)
  expect(cues.filter((cue) => ['grunt', 'sigh', 'groan', 'gasp', 'yelp'].includes(cue))).toEqual([]);
  await expect(page.locator('#shoutBubble')).toBeHidden();
  await expect(lastLog(page)).toContainText('You yell at Steve, who is blown clean out of the chair.');
  // what it does to them by the rules is what a talking-to did
  expect(await hooks(page, (s) => ({ talks: s.game.counters.talks, escalation: s.game.students.steve.escalation, active: s.game.students.steve.active })))
    .toEqual({ talks: 1, escalation: 0, active: false });
  await expect(page.locator('#shoutName')).toHaveText('Steve');
  expect(['Ugh. Fine.', 'Okay, okay, jeez.', 'Whatever.', 'Ow, my ears!', 'You don’t have to SCREAM!', 'I think I’ve gone deaf.']).toContain(await page.locator('#shoutText').textContent());

  // the wind is blowing, from the teacher toward him: there are streaks in the air between them
  await hooks(page, (s) => s.advance(250));
  const blowing = await hooks(page, (s) => {
    let streaks = null;
    s.scene.traverse((o) => { if (o.isInstancedMesh && o.visible && o.geometry.type === 'BoxGeometry' && o.material.transparent && o.count > 30) streaks = o; });
    const y = s.yell();
    if (!streaks) return { y, shown: 0 };
    const m = new s.THREE.Matrix4(), p = new s.THREE.Vector3(), q = new s.THREE.Quaternion(), sc = new s.THREE.Vector3();
    let shown = 0, between = 0;
    const cam = s.camera.position, him = s.world.students.steve.position;
    for (let i = 0; i < streaks.count; i++) {
      streaks.getMatrixAt(i, m);
      m.decompose(p, q, sc);
      if (sc.z <= 0) continue;
      shown++;
      // (somewhere along the way from the teacher to the student, give or take the spread of it)
      const along = ((p.x - cam.x) * (him.x - cam.x) + (p.z - cam.z) * (him.z - cam.z)) / ((him.x - cam.x) ** 2 + (him.z - cam.z) ** 2);
      if (along > 0 && along < 2.5) between++;
    }
    return { y, shown, between };
  });
  expect(blowing.y.wind).toBeGreaterThan(0);
  expect(blowing.shown).toBeGreaterThan(10);
  expect(blowing.between).toBe(blowing.shown);
  // and he is in the air, going backwards, away from the teacher
  const flying = blowing.y.knocked[0];
  expect(flying).toMatchObject({ id: 'steve', down: false });
  expect(flying.y).toBeGreaterThan(0.25);
  expect(flying.back).toBeGreaterThan(0.5);
  expect(flying.z).toBeGreaterThan(seat.z + 0.4);

  // then flat on the floor behind his chair, for a couple of seconds
  await hooks(page, async (s) => { await s.advance(500); await s.advance(250); });
  const down = (await hooks(page, (s) => s.yell())).knocked[0];
  expect(down.down).toBe(true);
  expect(down.tilt).toBeGreaterThan(1.4);
  expect(down.y).toBeLessThan(0.2);
  expect(Math.hypot(down.x - seat.x, down.z - seat.z)).toBeGreaterThan(0.9);
  const lying = await hooks(page, (s) => ({ head: s.world.students.steve.userData.headWorld.y, wind: s.yell().wind }));
  expect(lying.head).toBeLessThan(0.6);
  // (what was on his desk is still on it)
  const items = await hooks(page, (s) => {
    let lowest = Infinity;
    const g = s.world.students.steve;
    s.scene.traverse((o) => { if (o.userData.home && o.parent === s.scene) lowest = Math.min(lowest, o.getWorldPosition(new s.THREE.Vector3()).y); });
    return { lowest, onHim: g.children.some((c) => c.userData.home !== undefined && c.parent === g) };
  });
  expect(items.lowest).toBeGreaterThan(0.6);
  // the wind blows, and he stays down, for as long as the yell lasts (3.7 seconds of it)...
  await hooks(page, async (s) => { for (let i = 0; i < 4; i++) await s.advance(500); await s.advance(250); });
  const still = await hooks(page, (s) => s.yell());
  expect(still.wind).toBeGreaterThan(2.4);
  expect(still.knocked[0].down).toBe(true);
  // ...and no longer
  await hooks(page, async (s) => { await s.advance(500); await s.advance(400); });
  const after = await hooks(page, (s) => s.yell());
  expect(after.wind).toBe(null);
  expect(after.knocked[0].down).toBe(false);

  // he picks himself up, and goes back and sits down
  await hooks(page, async (s) => { for (let i = 0; i < 4; i++) await s.advance(500); });
  expect(await hooks(page, (s) => s.yell())).toEqual({ wind: null, knocked: [] });
  const back = await hooks(page, (s) => ({ ...s.world.students.steve.position, head: s.world.students.steve.userData.headWorld.y }));
  expect(Math.hypot(back.x - seat.x, back.z - seat.z)).toBeLessThan(0.02);
  expect(back.y).toBeCloseTo(seat.y, 3);
  expect(back.head).toBeGreaterThan(0.9);
  // the period went on all the while
  expect(await hooks(page, (s) => ({ running: s.running, target: s.disciplineTarget }))).toEqual({ running: true, target: null });
});

test('the menu says to yell, in each language', async ({ page }) => {
  await openGame(page);
  for (const [code, label, timeout] of [['es', '¡GRÍTALES!', 'Al rincón'], ['fr', 'HURLEZ-LEUR DESSUS !', 'Au coin'], ['en', 'YELL AT THEM!', 'Timeout']]) {
    await page.locator('#startOverlay [data-language]').selectOption(code);
    await expect(page.locator('#discTalk [data-i18n]')).toHaveText(label);
    await expect(page.locator('#discDetention [data-i18n]')).toHaveText(timeout);
  }
});

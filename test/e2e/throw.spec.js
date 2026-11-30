import { test, expect } from '@playwright/test';
import { freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// The throw key throws what the teacher is carrying wherever they are looking (flight.js,
// effects.js): it flies there, bounces off what it meets and lies where it lands. A student in
// its way is hit as a student always was; one who comes across it afterwards is not.

// (a few frames, so that what was done is drawn)
const frames = (page) => hooks(page, async (s) => { await s.advance(50); await s.advance(50); });
// Lets `seconds` of play pass, a quarter of a second to a frame.
const play = (page, seconds) => hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(250); }, Math.round(seconds * 4));
const state = (page) => hooks(page, (s) => ({
  ...s.thrown(),
  stash: s.game.stash,
  floor: s.game.floor,
  pelts: s.game.counters.pelts,
  upset: s.game.roster.filter((r) => s.game.students[r.id].active).map((r) => r.id),
  bonks: s.audio.cues().filter((cue) => cue === 'bonk').length,
}));

async function quietRound(page) {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    s.game.slapReadyAt = Infinity;
  });
  await frames(page);
}

test('thrown at nobody, it flies where the teacher is looking, lies where it lands, hurts nobody and can be picked up again', async ({ page }) => {
  test.slow();
  await quietRound(page);
  // nothing to throw: the key does nothing, and nothing offers it
  await hooks(page, (s) => s.lookAt(0, 0, -1.6, 0, -5));
  await frames(page);
  await expect(page.locator('#actPelt')).toBeHidden();
  await page.keyboard.press('t');
  await frames(page);
  expect(await state(page)).toMatchObject({ flying: [], lying: [], pelts: 0 });

  // with an apple in hand, and looking at the floor of the middle aisle (nobody is in the crosshairs)
  await hooks(page, (s) => { s.game.stash.push('apple'); });
  await frames(page);
  await expect(page.locator('#actPelt')).toHaveText('TThrow an apple');
  await expect(page.locator('#prompt')).not.toContainText('Throw');
  await page.keyboard.press('t');
  await frames(page);
  const up = await state(page);
  expect(up.stash).toEqual([]);
  expect(up.flying.length).toBe(1);
  expect(up.flying[0].item).toBe('apple');
  expect(await hooks(page, (s) => s.hands().right)).toBe(null);

  await play(page, 3);
  const down = await state(page);
  expect(down.flying).toEqual([]);
  expect(down.lying.length).toBe(1);
  const apple = down.lying[0];
  // on the floor, further down the aisle than where it first touched (it bounces on a little way)
  expect(apple.y).toBeLessThan(0.01);
  expect(Math.abs(apple.x)).toBeLessThan(0.6);
  expect(apple.z).toBeGreaterThan(-1.7);
  expect(apple.z).toBeLessThan(1);
  expect(down).toMatchObject({ floor: [{ id: null, item: 'apple' }], pelts: 0, upset: [], bonks: 0 });
  await expect(page.locator('#log')).toContainText('You throw an apple. It hits nobody, and lies where it lands.');
  await expect(page.locator('#log')).not.toContainText('You pelt');

  // a student who comes and stands on it is not hit by it: it is a thing on the floor now
  await hooks(page, async (s, at) => {
    for (let i = 0; i < 6; i++) {
      s.world.students.steve.position.set(at.x, 0, at.z);
      await s.advance(200);
    }
  }, apple);
  const after = await state(page);
  expect(after).toMatchObject({ pelts: 0, upset: [], bonks: 0, floor: [{ id: null, item: 'apple' }] });
  expect(after.lying).toEqual([apple]);

  // the teacher walks over to it, and has it again
  await hooks(page, (s, at) => { s.player.x = at.x; s.player.z = at.z - 0.3; }, apple);
  await frames(page);
  await expect(page.locator('#log')).toContainText('You pick up an apple.');
  expect(await state(page)).toMatchObject({ stash: ['apple'], floor: [], lying: [], pelts: 0 });
});

test('thrown at a wall or a desk it bounces off, or lands on top, and nobody minds', async ({ page }) => {
  test.slow();
  await quietRound(page);
  // at the side wall, from the middle of the room: it comes down by the wall
  await hooks(page, (s) => {
    s.game.stash.push('mug');
    s.lookAt(-4.6, 1.8, -1.7, 0, -1.7);
  });
  await frames(page);
  await page.keyboard.press('t');
  await play(page, 3);
  const first = await state(page);
  expect(first.lying.length).toBe(1);
  expect(first.lying[0].x).toBeLessThan(-2.4);
  expect(first.lying[0].x).toBeGreaterThanOrEqual(-4.6);
  expect(first).toMatchObject({ pelts: 0, upset: [], flying: [] });

  // dropped on to the teacher's own desk from right in front of it, it stays up there
  await hooks(page, (s) => {
    s.game.stash.push('book');
    s.lookAt(-3.15, 0.76, -4.42, -3.15, -4.0);
  });
  await frames(page);
  await page.keyboard.press('t');
  await play(page, 3);
  const second = await state(page);
  expect(second.lying.length).toBe(2);
  const book = second.lying.find((l) => l.item === 'book');
  expect(book.y).toBeGreaterThan(0.7);
  expect(book.y).toBeLessThan(0.8);
  expect(Math.abs(book.x + 3.15)).toBeLessThan(0.76);
  expect(second.pelts).toBe(0);
  // ...and is picked up from where the teacher can stand, an arm's length off (once they have stepped away and back)
  await hooks(page, (s) => { s.player.z = -1; });
  await frames(page);
  await hooks(page, (s) => { s.player.x = -3.15; s.player.z = -4.0; });
  await frames(page);
  await expect(page.locator('#log')).toContainText('You pick up a book.');
  expect((await state(page)).stash).toEqual(['book']);
});

test('a student in its way is hit as before, from any distance, and what hit them is on the floor afterwards', async ({ page }) => {
  test.slow();
  await quietRound(page);
  // from the back wall, at the back of Gabe Iches' head: too far to be who E and F would act on
  await hooks(page, (s) => {
    s.game.stash.push('apple');
    const head = s.world.students.gabeIches.userData.headWorld;
    s.lookAt(head.x, head.y, head.z, head.x * 0.6, 4.4);
  });
  await frames(page);
  expect(await hooks(page, (s) => s.context())).toBe(null);
  await expect(page.locator('#prompt')).toHaveText(/T\s*Throw an apple at Gabe Iches/);
  await page.keyboard.press('t');
  await frames(page);
  // (it is on its way: nobody has been hit yet)
  expect(await state(page)).toMatchObject({ pelts: 0, stash: [] });
  await play(page, 3);
  const hit = await state(page);
  expect(hit).toMatchObject({ pelts: 1, upset: ['gabeIches'], bonks: 1, flying: [], floor: [{ id: null, item: 'apple' }] });
  expect(hit.lying.length).toBe(1);
  await expect(page.locator('#log')).toContainText('You pelt Gabe Iches with an apple. Bonk!');
  await expect(page.locator('#log')).toContainText('Gabe Iches wasn’t even doing anything and is not happy.');
  await expect(page.locator('#log')).not.toContainText('It hits nobody');
  // it dropped close to where she sits
  const seat = await hooks(page, (s) => ({ x: s.world.students.gabeIches.position.x, z: s.world.students.gabeIches.position.z }));
  expect(Math.hypot(hit.lying[0].x - seat.x, hit.lying[0].z - seat.z)).toBeLessThan(1.6);

  // thrown past her instead, well over her head, the same apple hits nobody
  await hooks(page, (s) => {
    s.game.stash.push('apple');
    Object.assign(s.game.students.gabeIches, { active: false, escalation: 0 });
    const head = s.world.students.gabeIches.userData.headWorld;
    s.lookAt(head.x, head.y + 1.2, head.z, head.x * 0.6, 4.4);
  });
  await frames(page);
  await expect(page.locator('#prompt')).not.toContainText('Throw');
  await page.keyboard.press('t');
  await play(page, 3);
  expect(await state(page)).toMatchObject({ pelts: 1, upset: [], bonks: 1 });
});

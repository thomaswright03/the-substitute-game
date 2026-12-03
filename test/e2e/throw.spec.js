import { test, expect } from '@playwright/test';
import { fakeSpeech, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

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
  // (what is heard as it lands on a student: the owner's thud, once for each hit, and never the synthesized thunk that used to be)
  thuds: s.audio.cues().filter((cue) => cue === 'thud').length,
  bonks: s.audio.cues().filter((cue) => cue === 'bonk').length,
  // (...and as it first lands on anything that is not somebody: one of the owner's two drops, never the footstep that used to be)
  drops: s.audio.cues().filter((cue) => cue === 'drop').length,
  steps: s.audio.cues().filter((cue) => cue === 'footstep').length,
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
  // (one drop for it, as it first touched the floor: none for the bounces after)
  expect(down).toMatchObject({ floor: [{ id: null, item: 'apple' }], pelts: 0, upset: [], thuds: 0, bonks: 0, drops: 1, steps: 0 });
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
  expect(after).toMatchObject({ pelts: 0, upset: [], thuds: 0, bonks: 0, floor: [{ id: null, item: 'apple' }] });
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
  // (off the wall: the drop, once)
  expect(first).toMatchObject({ pelts: 0, upset: [], flying: [], thuds: 0, drops: 1, steps: 0 });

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
  // (...and on to the desk: once more)
  expect(second).toMatchObject({ thuds: 0, drops: 2, steps: 0 });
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
  // (the thud for the student it hit, and nothing for the floor it fell to afterwards)
  expect(hit).toMatchObject({ pelts: 1, upset: ['gabeIches'], thuds: 1, bonks: 0, drops: 0, steps: 0, flying: [], floor: [{ id: null, item: 'apple' }] });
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
  expect(await state(page)).toMatchObject({ pelts: 1, upset: [], thuds: 1, bonks: 0 });
});

test('the pistol is thrown like anything else: it hits who is in its way, lies where it lands, and comes back with the rounds it had', async ({ page }) => {
  test.slow();
  await fakeSpeech(page);
  await quietRound(page);
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.fastForward(0);
  });
  // asked for at his window, as ever
  await hooks(page, (s) => s.lookAt(4.76, 1.5, 1, 3.4, 1));
  await frames(page);
  await page.keyboard.press('e');
  await play(page, 1);
  expect(await hooks(page, (s) => s.gun().canAsk)).toBe(true);
  await page.keyboard.press('q');
  await play(page, 3);
  expect(await hooks(page, (s) => s.gun())).toMatchObject({ where: 'held', held: true, rounds: 6, inHand: true });
  // one round into the floor of the aisle: five left
  await hooks(page, (s) => s.lookAt(0, 0, -1.6, 0, -5));
  await frames(page);
  await page.keyboard.press('x');
  await frames(page);
  expect(await hooks(page, (s) => s.game.gun.rounds)).toBe(5);
  await expect(page.locator('#handRight')).toHaveText('XPistol 5/6');
  expect(await hooks(page, (s) => s.hands())).toEqual({ left: null, right: 'gun' });

  // thrown, from the back wall, at the back of Gabe Iches' head
  await hooks(page, (s) => {
    const head = s.world.students.gabeIches.userData.headWorld;
    s.lookAt(head.x, head.y, head.z, head.x * 0.6, 4.4);
  });
  await frames(page);
  await expect(page.locator('#prompt')).toContainText('Throw the pistol at Gabe Iches');
  await page.keyboard.press('t');
  await frames(page);
  expect(await hooks(page, (s) => ({ gun: s.gun().where, held: s.game.gun.held, rounds: s.game.gun.rounds, inHand: s.gun().inHand, hands: s.hands(), flying: s.thrown().flying.map((f) => f.item) })))
    .toEqual({ gun: 'thrown', held: false, rounds: 5, inHand: false, hands: { left: null, right: null }, flying: ['gun'] });
  await expect(page.locator('#handRight')).toBeHidden();
  // (out of the hand, the fire key is nothing)
  const shots = await hooks(page, (s) => s.audio.cues().filter((cue) => cue === 'gunshot').length);
  await page.keyboard.press('x');
  await play(page, 3);
  const hit = await state(page);
  expect(hit).toMatchObject({ pelts: 1, upset: ['gabeIches'], thuds: 1, bonks: 0, flying: [], floor: [{ id: null, item: 'gun' }] });
  expect(hit.lying.map((l) => l.item)).toEqual(['gun']);
  expect(await hooks(page, (s) => ({ shots: s.audio.cues().filter((cue) => cue === 'gunshot').length, rounds: s.game.gun.rounds, shot: s.game.students.gabeIches.shot, removed: s.game.students.gabeIches.removed })))
    .toEqual({ shots, rounds: 5, shot: false, removed: false });
  await expect(page.locator('#log')).toContainText('You pelt Gabe Iches with the pistol. Bonk!');
  // he has no other to hand over
  expect(await hooks(page, (s) => s.gun().canAsk)).toBe(false);

  // walked over, it is back in the right hand with the five rounds it had, and the count is back on screen
  await hooks(page, (s, at) => { s.player.x = at.x; s.player.z = at.z + 0.3; }, hit.lying[0]);
  await frames(page);
  await expect(page.locator('#log')).toContainText('You pick the pistol up again. Rounds left in it: 5.');
  expect(await hooks(page, (s) => ({ gun: s.gun().where, held: s.game.gun.held, rounds: s.game.gun.rounds, inHand: s.gun().inHand, hands: s.hands(), lying: s.thrown().lying.length, floor: s.game.floor })))
    .toEqual({ gun: 'held', held: true, rounds: 5, inHand: true, hands: { left: null, right: 'gun' }, lying: 0, floor: [] });
  await expect(page.locator('#handRight')).toHaveText('XPistol 5/6');
  expect(await page.locator('#ammoPill').evaluate((pill) => ({ hidden: pill.hidden, spent: pill.querySelectorAll('.spent').length, label: pill.getAttribute('aria-label') })))
    .toEqual({ hidden: false, spent: 1, label: 'Pistol: 5 rounds left' });
  // and it fires
  await hooks(page, (s) => s.lookAt(0, 0, -1.6, 0, -5));
  await frames(page);
  await page.keyboard.press('x');
  await frames(page);
  expect(await hooks(page, (s) => s.game.gun.rounds)).toBe(4);

  // with an apple in the other hand, the apple is what the throw key throws: the pistol stays
  await hooks(page, (s) => { s.game.stash.push('apple'); });
  await frames(page);
  await expect(page.locator('#handLeft')).toHaveText('TApple');
  await expect(page.locator('#handRight')).toHaveText('XPistol 4/6');
  await page.keyboard.press('t');
  await frames(page);
  expect(await hooks(page, (s) => ({ held: s.game.gun.held, stash: s.game.stash, where: s.gun().where }))).toEqual({ held: true, stash: [], where: 'held' });
});

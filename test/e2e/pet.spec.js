import { test, expect } from '@playwright/test';
import { freezeRandomness, hooks, openGame, seeSummary, startRound, watchPage } from './helpers.js';

// The class pet (monster.js): a baby monster in a tank in the front corner. Fed, by hand or by
// a throw, it grows; the glass cracks at the feed before the last and bursts at the last; and
// then it is loose, the class runs, and it eats whoever it gets to, the teacher included.

// (a few frames, so that what was done is drawn)
const frames = (page) => hooks(page, async (s) => { await s.advance(50); await s.advance(50); });
// Lets `seconds` of play pass, a quarter of a second to a frame.
const play = (page, seconds) => hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(250); }, Math.round(seconds * 4));
const pet = (page) => hooks(page, (s) => ({
  ...s.pet(),
  state: s.game.pet.state,
  count: s.game.pet.fed,
  eaten: s.game.tally.eaten,
  stash: [...s.game.stash],
  floor: s.game.floor.map((f) => f.item),
  ...s.thrown(),
}));
const cues = (page) => hooks(page, (s) => s.audio.cues());
// Stands the teacher in front of the tank, looking into it.
const faceTank = (page) => hooks(page, (s) => {
  const t = s.pet().tank;
  s.lookAt(t.x, 0.95, t.z, t.x, t.z + 1.9);
});
// ...and at the front of the room, a few steps from it and too far off to reach in.
const acrossFromTank = (page) => hooks(page, (s) => {
  const t = s.pet().tank;
  s.lookAt(t.x, 1.0, t.z + 0.25, 0.3, -4.6);
});
const carry = (page, ...items) => hooks(page, (s, list) => { s.game.stash.push(...list); }, items);

async function quietRound(page) {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    s.game.slapReadyAt = Infinity;
    // (these are about the pet in its tank and loose in the room: the scene of it getting out,
    // which has a test of its own below, is left out of them)
    s.game.tuning.petScene = false;
  });
  await frames(page);
}

// The roll taken, the pet fed until it is out, and the teacher in the far corner by the door.
async function letItOut(page) {
  await hooks(page, (s) => {
    const g = s.game, R = s.rules;
    for (const id of [...g.attendance.remaining]) { g.attendance.callReadyAt = 0; R.callName(g, id, 1); }
    s.lookAt(0, 1.2, 0, -4.0, 5.2);
    for (let i = 0; i < g.tuning.petFeeds; i++) R.petFed(g, 'apple');
  });
  await frames(page);
}

test('the class pet is in its tank; fed by hand or by a throw it grows, the glass cracks, and at the last feed it is out', async ({ page }) => {
  test.setTimeout(480_000);
  const problems = watchPage(page);
  await quietRound(page);

  // a small thing in a tank on a stand, in the front corner by the windows, with a card that says what it is
  const first = await pet(page);
  expect(first).toMatchObject({ stage: 'tank', state: 'tank', fed: 0, glass: 'whole', eaten: 0 });
  expect(first.radius).toBeLessThan(0.12);
  expect(first.at.x).toBeCloseTo(first.tank.x, 2);
  expect(first.at.y).toBeGreaterThan(first.tank.standTop);
  expect(first.at.y).toBeLessThan(first.tank.top);
  expect(await hooks(page, (s) => !!s.scene.getObjectByName('petLabel') && !!s.scene.getObjectByName('petTank'))).toBe(true);
  // (it can be seen from the teacher's chair: nothing solid stands between them)
  expect(await hooks(page, (s) => {
    const t = s.pet().tank, from = { x: -3.15, z: -5.47 };
    return s.world.boxColliders.some((b) => {
      // the tank's own box aside, does the straight line from the chair to it cross this one?
      if (t.x > b.minX && t.x < b.maxX && t.z > b.minZ && t.z < b.maxZ) return false;
      for (let k = 0.1; k < 1; k += 0.02) {
        const x = from.x + (t.x - from.x) * k, z = from.z + (t.z + 0.3 - from.z) * k;
        if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return true;
      }
      return false;
    });
  })).toBe(false);

  // looked at with empty hands, it is only looked at
  await faceTank(page);
  await frames(page);
  expect(await hooks(page, (s) => s.context().kind)).toBe('pet');
  await expect(page.locator('#prompt')).toContainText('The class pet. It looks hungry.');
  await page.keyboard.press('e');
  await frames(page);
  expect(await pet(page)).toMatchObject({ fed: 0, count: 0 });

  // with something in a hand, the help key feeds it that
  await carry(page, 'apple');
  await frames(page);
  await expect(page.locator('#prompt')).toContainText('Feed it an apple');
  await page.keyboard.press('e');
  await frames(page);
  expect(await pet(page)).toMatchObject({ count: 1, stash: [], floor: [] });
  await play(page, 1.5);
  const once = await pet(page);
  expect(once).toMatchObject({ stage: 'tank', fed: 1, glass: 'whole', feeding: 0 });
  expect(once.radius).toBeGreaterThan(first.radius + 0.02);
  await expect(page.locator('#log')).toContainText('The class pet swallows an apple in one gulp. It is a little bigger.');
  // the first feed of the period says what else might go down
  await expect(page.locator('#log div').last()).toHaveText('He’s so hungry, I bet he’d eat anything.');
  // its bite, from where it is: and a small one, for a small thing
  expect(await cues(page)).toContain('petBite');
  expect(once.bites).toBe(1);
  // (and the sound is played at that level: a little over a quarter of its recording)
  expect(once.biteLevel).toBeCloseTo(0.283, 5);
  expect(await hooks(page, (s) => s.audio.level('petBite'))).toBeCloseTo(0.283, 5);

  // a round from the pistol makes it flinch, and that is all
  await hooks(page, (s) => { s.rules.takeGun(s.game); });
  await frames(page);
  await expect(page.locator('#prompt')).toContainText('It looks hungry');
  await page.keyboard.press('x');
  await frames(page);
  await expect(page.locator('#log')).toContainText('BANG. The class pet flinches. That is all it does.');
  expect(await pet(page)).toMatchObject({ stage: 'tank', fed: 1, glass: 'whole', flinching: true });
  expect(await hooks(page, (s) => s.game.gun.rounds)).toBe(5);

  // thrown at the tank from across the front of the room: eaten, and nothing is left to pick up
  await acrossFromTank(page);
  await carry(page, 'book');
  await frames(page);
  expect(await hooks(page, (s) => s.context())).toBe(null);
  await page.keyboard.press('t');
  await play(page, 2);
  expect(await pet(page)).toMatchObject({ stage: 'tank', fed: 2, count: 2, stash: [], floor: [], flying: [], lying: [] });
  await expect(page.locator('#log')).toContainText('The class pet swallows a book in one gulp.');
  await expect(page.locator('#log')).not.toContainText('You throw a book');
  // (said once: the second feed does not say it again)
  await expect(page.locator('#log div', { hasText: 'I bet he’d eat anything' })).toHaveCount(1);

  // the feed before the last: it fills the tank, and the glass cracks
  for (const item of ['mug', 'ruler']) {
    await faceTank(page);
    await carry(page, item);
    await frames(page);
    await page.keyboard.press('e');
    await play(page, 1.5);
  }
  const full = await pet(page);
  expect(full).toMatchObject({ stage: 'cracked', state: 'cracked', fed: 4, glass: 'cracked' });
  expect(full.radius).toBeGreaterThan(0.22);
  // (four bites so far, each two decibels louder than the one before: the fourth is twice the first)
  expect(full.bites).toBe(4);
  expect(full.biteLevel).toBeCloseTo(0.283 * 10 ** (6 / 20), 5);
  expect(full.biteLevel).toBeGreaterThan(once.biteLevel * 1.99);
  await expect(page.locator('#log')).toContainText('The class pet swallows a ruler. It fills its tank now, and the glass has cracked.');
  expect(await cues(page)).toContain('glassCrack');
  await expect(page.locator('#stage')).not.toHaveClass(/cutscene/);

  // and the last: the tank bursts, and it is on the floor in front of it
  await acrossFromTank(page);
  await carry(page, 'pencil');
  await frames(page);
  await page.keyboard.press('t');
  await play(page, 1.25);
  const out = await pet(page);
  expect(out).toMatchObject({ stage: 'loose', state: 'loose', fed: 5, glass: 'gone', eaten: 0 });
  expect(out.at.y).toBeLessThan(0.2);
  expect(out.at.z).toBeGreaterThan(out.tank.z + out.tank.halfDepth);
  expect(out.radius).toBeGreaterThan(0.27);
  expect(out.bites).toBe(5);
  expect(out.biteLevel).toBeCloseTo(0.283 * 10 ** (8 / 20), 5);
  expect(await hooks(page, (s) => s.audio.level('petBite'))).toBeCloseTo(out.biteLevel, 5);
  await expect(page.locator('#log')).toContainText('One feed too many: a pencil. The tank bursts. The class pet is loose, and it is still hungry.');
  expect(await cues(page)).toEqual(expect.arrayContaining(['glass', 'petRoar']));
  // there is no feeding it now
  expect(await hooks(page, (s) => s.rules.petFed(s.game, 'apple'))).toBe(false);

  // something thrown at it bounces off: it rocks back, and the thing lies where it drops
  await hooks(page, (s) => {
    const p = s.pet();
    s.game.stash.push('eraser');
    s.lookAt(p.at.x, p.radius, p.at.z, s.player.x, s.player.z);
  });
  await frames(page);
  await page.keyboard.press('t');
  await play(page, 0.75);
  await expect(page.locator('#log')).toContainText('You throw an eraser. It bounces off the class pet.');
  const hit = await pet(page);
  expect(hit).toMatchObject({ stage: 'loose', eaten: 0, stash: [] });
  expect([...hit.flying, ...hit.lying].map((f) => f.item)).toEqual(['eraser']);
  expect(await hooks(page, (s) => s.game.counters.pelts)).toBe(0);
  // it is play, not a scene: the clock runs, and the period is still the teacher's
  await expect(page.locator('#stage')).not.toHaveClass(/cutscene/);
  expect(await hooks(page, (s) => ({ phase: s.game.phase, paused: s.paused, running: s.running }))).toEqual({ phase: 'attendance', paused: false, running: true });
  expect(problems.errors).toEqual([]);
});

test('loose, the class runs from it and it eats whoever it gets to: each one makes it bigger, and the teacher ends the period', async ({ page }) => {
  test.setTimeout(900_000);
  const problems = watchPage(page);
  await quietRound(page);
  const seats = await hooks(page, (s) => Object.fromEntries(s.game.roster.map((r) => [r.id, { x: s.world.students[r.id].position.x, z: s.world.students[r.id].position.z }])));
  await letItOut(page);
  expect(await pet(page)).toMatchObject({ stage: 'loose', glass: 'gone', eaten: 0 });
  const clock = await hooks(page, (s) => s.game.elapsed);

  // a few seconds in: every one of them is out of their seat and keeping away from it, and nobody is acting up
  await play(page, 4);
  const early = await hooks(page, (s) => {
    const p = s.pet();
    return {
      pet: p,
      at: Object.fromEntries(s.game.roster.map((r) => [r.id, { x: s.world.students[r.id].position.x, z: s.world.students[r.id].position.z }])),
      active: s.game.roster.filter((r) => s.game.students[r.id].active).map((r) => r.id),
      elapsed: s.game.elapsed,
    };
  });
  expect(early.active).toEqual([]);
  expect(early.elapsed).toBeGreaterThan(clock + 3);
  for (const [id, at] of Object.entries(early.at)) {
    expect(Math.hypot(at.x - seats[id].x, at.z - seats[id].z), id + ' has left their seat').toBeGreaterThan(0.3);
    expect(Math.hypot(at.x - early.pet.at.x, at.z - early.pet.at.z), id + ' is keeping away from it').toBeGreaterThan(1.2);
  }
  await expect(page.locator('#stage')).not.toHaveClass(/cutscene/);

  // it gets one of them in the end (the teacher is across the room, and never the nearest)
  let eaten = [];
  for (let i = 0; i < 90 && !eaten.length; i++) {
    await play(page, 1);
    eaten = await hooks(page, (s) => {
      // (the teacher keeps to whichever back corner is further from it)
      const p = s.pet().at;
      s.lookAt(0, 1.2, 0, p.x < 0 ? 4.0 : -4.0, 5.2);
      return s.rules.eatenStudents(s.game);
    });
  }
  expect(eaten.length).toBeGreaterThan(0);
  const who = eaten[0];
  const name = await hooks(page, (s, id) => s.game.roster.find((r) => r.id === id).name, who);
  await expect(page.locator('#log')).toContainText(`The class pet swallows ${name} whole. It is bigger.`);
  expect(await cues(page)).toContain('petBite');
  await play(page, 1);
  const fed = await hooks(page, (s, id) => ({
    pet: s.pet(),
    student: { ...s.game.students[id], items: undefined },
    visible: s.world.students[id].visible,
    row: s.register().rows.find((r) => r.id === id),
    phase: s.game.phase,
    eaten: s.game.tally.eaten,
  }), who);
  expect(fed.student).toMatchObject({ removed: true, eaten: true, shot: false, escaped: false });
  expect(fed.visible).toBe(false);
  expect(fed.pet.radius).toBeGreaterThan(0.33);
  // (and its bite is louder for every one it has had: louder than the last feed in the tank was)
  expect(fed.pet.bites).toBe(5 + fed.eaten);
  expect(fed.pet.biteLevel).toBeCloseTo(Math.min(2.4, 0.283 * 10 ** ((2 * (5 + fed.eaten - 1)) / 20)), 5);
  expect(fed.pet.biteLevel).toBeGreaterThan(0.89);
  // crossed off the attendance sheet, with what became of them beside the name
  expect(fed.row).toMatchObject({ label: 'eaten', ticked: false });
  expect(fed.row.struck).toBeGreaterThan(0);
  expect(fed.phase).toBe('lesson');

  // a menu over the class holds it where it is
  await page.locator('#pauseBtn').click();
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  const held = (await pet(page)).at;
  await play(page, 2);
  expect((await pet(page)).at).toEqual(held);
  await page.locator('#resumeBtn').click();
  await expect(page.locator('#pauseOverlay')).toBeHidden();

  // the teacher walks up to it: eaten too, and that is the period, with its own ending
  for (let i = 0; i < 40; i++) {
    const over = await hooks(page, (s) => {
      const p = s.pet().at;
      if (s.game.phase !== 'over') s.lookAt(p.x, 0.6, p.z, p.x, p.z + 0.8);
      return s.game.phase === 'over';
    });
    if (over) break;
    await play(page, 0.5);
  }
  expect(await hooks(page, (s) => s.game.outcome)).toEqual({ won: false, reason: 'eaten' });
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#endKicker')).toHaveText('You Fed the Class Pet');
  await expect(page.locator('#endTitle')).toHaveText('The Class Pet Ate You');
  await expect(page.locator('#endText')).toContainText('you kept feeding it');
  await expect(page.locator('#reportCard')).toBeHidden();
  await expect(page.locator('#log')).toContainText('Its mouth is the last thing you see.');
  // (the last bite is the teacher: as loud as it has got)
  const last = await pet(page);
  expect(last.bites).toBe(5 + last.eaten + 1);
  expect(last.biteLevel).toBeCloseTo(Math.min(2.4, 0.283 * 10 ** ((2 * (5 + last.eaten)) / 20)), 5);
  expect(last.biteLevel).toBeGreaterThanOrEqual(fed.pet.biteLevel);
  expect((await cues(page)).filter((cue) => cue === 'petBite').length).toBeGreaterThan(0);
  const count = await hooks(page, (s) => s.game.tally.eaten);
  await expect(page.locator('#breakdownList [data-stat="eaten"] span')).toHaveText('Students eaten');
  await expect(page.locator('#statEaten')).toHaveText(String(count), { timeout: 30_000 });

  // a new period: it is back in its tank, as small as it was, the glass is whole and the class is all there
  await page.locator('#restartBtn').click();
  await expect(page.locator('#endOverlay')).toBeHidden();
  await frames(page);
  const again = await pet(page);
  expect(again).toMatchObject({ stage: 'tank', state: 'tank', fed: 0, count: 0, glass: 'whole', eaten: 0, swallowing: false });
  expect(again.radius).toBeLessThan(0.12);
  expect(await hooks(page, (s) => s.game.roster.every((r) => s.world.students[r.id].visible && !s.game.students[r.id].removed))).toBe(true);
  expect(problems.errors).toEqual([]);
});

test('with the pet loose the period still runs to its bell, and the summary counts who it ate', async ({ page }) => {
  test.setTimeout(480_000);
  await quietRound(page);
  await letItOut(page);
  await play(page, 1);
  // (it has had Steve)
  expect(await hooks(page, (s) => s.rules.eatStudent(s.game, 'steve'))).toBe(true);
  await frames(page);
  await hooks(page, (s) => s.fastForward(400, {}, 'ask'));
  await seeSummary(page);
  expect(await hooks(page, (s) => s.game.outcome)).toEqual({ won: true, reason: 'bell' });
  await expect(page.locator('#endText')).toContainText('The class pet ate Steve.');
  await expect(page.locator('#gradeNotes')).toContainText('students eaten by the class pet ×1: −20');
  await expect(page.locator('#statEaten')).toHaveText('1', { timeout: 30_000 });
});

// The scene of it getting out (the tests above leave it out, and start with it already loose).
const sceneNow = (page) => hooks(page, (s) => ({ scene: s.pet().scene, eaten: s.game.tally.eaten, at: { x: s.player.x, z: s.player.z }, phase: s.game.phase }));
// Plays on, half a second at a time, until `done` says so of the scene (or `seconds` have gone by).
async function playUntil(page, done, seconds = 30) {
  for (let i = 0; i < seconds * 2; i++) {
    const now = await sceneNow(page);
    if (done(now)) return now;
    await play(page, 0.5);
  }
  return sceneNow(page);
}

test('getting out is a scene the teacher is made to watch: Steve says it is friendly and pets it, it eats him a limb at a time, it grows, and then everybody runs', async ({ page }) => {
  test.setTimeout(480_000);
  const problems = watchPage(page);
  await quietRound(page);
  await hooks(page, (s) => { s.game.tuning.petScene = true; });
  await letItOut(page);
  await play(page, 0.5);
  const began = await sceneNow(page);
  expect(began).toMatchObject({ scene: { who: 'steve', act: 'comes', bites: 0, canSkip: false }, eaten: 0 });
  await expect(page.locator('#log')).toContainText('Steve gets up and goes over to it. Nobody else moves. You can’t either: you can’t even look away.');
  await expect(page.locator('#log')).not.toContainText('looks away until it is over');
  // rooted: walking gets the teacher nowhere, and their eyes are brought round to it and held there
  await page.keyboard.down('w');
  await play(page, 1.5);
  await page.keyboard.up('w');
  const held = await hooks(page, (s) => {
    const p = s.pet().at, f = new s.THREE.Vector3();
    s.camera.getWorldDirection(f);
    const dx = p.x - s.player.x, dz = p.z - s.player.z, far = Math.hypot(dx, dz);
    return { at: { x: s.player.x, z: s.player.z }, facing: (f.x * dx + f.z * dz) / far, seats: s.game.roster.filter((r) => r.id !== 'steve').map((r) => [s.world.students[r.id].position.x, s.world.students[r.id].position.z]) };
  });
  expect(held.at).toEqual(began.at);
  expect(held.facing).toBeGreaterThan(0.97);
  // (the skip key is for a scene that has been seen before: this one has not)
  await page.keyboard.press('n');
  expect((await sceneNow(page)).scene).not.toBe(null);

  // he walks over to it, says his piece, and pets it; for a few seconds it lets him
  const petting = await playUntil(page, (now) => !now.scene || now.scene.act === 'pets');
  expect(petting.scene).toMatchObject({ who: 'steve', act: 'pets' });
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: 'steve', text: 'Hey… I think he’s friendly!' });
  await expect(page.locator('#log')).toContainText('Steve is petting the class pet. It seems to like that.');
  const beside = await hooks(page, (s) => { const p = s.pet().at, g = s.world.students.steve.position; return Math.hypot(p.x - g.x, p.z - g.z); });
  expect(beside).toBeLessThan(1.2);
  expect(petting.eaten).toBe(0);
  const limbs = () => hooks(page, (s) => ['UpperArmR', 'UpperArmL', 'UpperLegR', 'UpperLegL'].filter((limb) => s.world.students.steve.userData.parts.joints[limb].scale.x < 0.01).length);
  expect(await limbs()).toBe(0);

  // then it eats him: the arm that was petting it first, a limb at a time, and the rest in one
  const eating = await playUntil(page, (now) => !now.scene || now.scene.act === 'eats');
  expect(eating.scene.act).toBe('eats');
  await expect(page.locator('#log')).toContainText('It likes Steve better than that. It starts with the arm.');
  await play(page, 1);
  const partway = await sceneNow(page);
  expect(partway.scene.bites).toBeGreaterThanOrEqual(2);
  expect(await limbs()).toBe(Math.min(4, partway.scene.bites));
  expect(partway.eaten).toBe(0);
  const before = (await pet(page)).radius;
  const over = await playUntil(page, (now) => !now.scene);
  expect(over).toMatchObject({ scene: null, eaten: 1, phase: 'lesson' });
  await expect(page.locator('#log')).toContainText('That was the last of Steve. The class pet is bigger, and it is looking round the room.');
  const after = await pet(page);
  expect(after.radius).toBeGreaterThan(before + 0.03);
  expect(after.bites).toBe(10); // (five feeds, four limbs, and the rest of him)
  expect(await hooks(page, (s) => ({ ...s.game.students.steve, visible: s.world.students.steve.visible }))).toMatchObject({ removed: true, eaten: true, visible: false });
  // (the other seven had not stirred while it went on)
  expect(await hooks(page, (s) => s.game.roster.filter((r) => r.id !== 'steve').map((r) => [s.world.students[r.id].position.x, s.world.students[r.id].position.z]))).toEqual(held.seats);
  expect(await limbs()).toBe(0);

  // and now everybody can move, the teacher included, and the class does
  await page.keyboard.down('w');
  await play(page, 1);
  await page.keyboard.up('w');
  const free = await sceneNow(page);
  expect(Math.hypot(free.at.x - began.at.x, free.at.z - began.at.z)).toBeGreaterThan(0.5);
  await play(page, 2);
  const moved = await hooks(page, (s, seats) => s.game.roster.filter((r) => r.id !== 'steve').filter((r, i) => Math.hypot(s.world.students[r.id].position.x - seats[i][0], s.world.students[r.id].position.z - seats[i][1]) > 0.3).length, held.seats);
  expect(moved).toBeGreaterThanOrEqual(4);
  expect(await page.evaluate(() => localStorage.getItem('substitute.seen.petScene'))).toBe('1');
  expect(problems.errors).toEqual([]);
});

test('seen before, the scene can be skipped; and with no Steve in the room whoever is nearest goes up to it, and says nothing', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem('substitute.seen.petScene', '1'));
  await quietRound(page);
  await hooks(page, (s) => { s.game.tuning.petScene = true; s.rules.takeGun(s.game); s.rules.fire(s.game, 'steve'); });
  await frames(page);
  await letItOut(page);
  await play(page, 0.5);
  const began = await sceneNow(page);
  expect(began.scene).toMatchObject({ act: 'comes', canSkip: true });
  expect(began.scene.who).not.toBe('steve');
  const who = began.scene.who;
  const name = await hooks(page, (s, id) => s.game.roster.find((r) => r.id === id).name, who);
  await expect(page.locator('#log')).toContainText(name + ' gets up and goes over to it.');
  await expect(page.locator('#log')).toContainText('You have seen this before: N looks away until it is over.');
  const petting = await playUntil(page, (now) => !now.scene || now.scene.act === 'pets');
  expect(petting.scene.act).toBe('pets');
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.text.includes('friendly')))).toEqual([]);
  // the skip key: it is over, with the same result
  await page.keyboard.press('n');
  await frames(page);
  expect(await sceneNow(page)).toMatchObject({ scene: null, eaten: 1, phase: 'lesson' });
  await expect(page.locator('#log')).toContainText('You look away. When you look back, ' + name + ' is gone and the class pet is bigger.');
  expect(await hooks(page, (s, id) => s.game.students[id].eaten, who)).toBe(true);
});

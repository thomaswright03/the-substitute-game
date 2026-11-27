import { test, expect } from '@playwright/test';
import { activate, faceStudent, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// A timeout (what used to be detention): the student walks to the corner by the door and sits
// there on a chair, facing the wall and crying, for the rest of the period.

// Lets `seconds` of play pass, half a second to a frame (frames are slow to draw in the tests).
function play(page, seconds) {
  return hooks(page, async (s, n) => {
    for (let i = 0; i < n; i++) await s.advance(500);
  }, Math.round(seconds * 2));
}

// Plays on until this student is sitting in the corner; resolves to how they sit there.
async function untilSeated(page, id) {
  await expect.poll(async () => {
    await play(page, 1);
    return (await hooks(page, (s) => s.timeout())).some((t) => t.id === id);
  }, { timeout: 90_000 }).toBe(true);
  return (await hooks(page, (s) => s.timeout())).find((t) => t.id === id);
}

// Stands the teacher at (x, z) looking at a point, and resolves to how that student's crying is heard from there.
function cryFrom(page, id, x, z, lookX, lookZ) {
  return hooks(page, async (s, a) => {
    s.lookAt(a.lookX, 1.0, a.lookZ, a.x, a.z);
    await s.advance(100);
    await s.advance(100);
    // (and, to compare: how loud their voice would be from here, if they were talking)
    return { ...s.timeout().find((t) => t.id === a.id).cry, voice: s.audio.hears(a.id).gain };
  }, { id, x, z, lookX, lookZ });
}

test.beforeEach(async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
});

test('a timeout sends the student to the corner by the door, to sit facing the wall and cry', async ({ page }) => {
  test.slow();
  expect(await hooks(page, (s) => s.timeout())).toEqual([]);
  const seat = await hooks(page, (s) => ({ x: s.world.students.hughJass.position.x, z: s.world.students.hughJass.position.z }));

  // the menu calls it a timeout, and says where it sends them
  await activate(page, 'hughJass');
  await faceStudent(page, 'hughJass');
  await page.keyboard.press('f');
  await expect(page.locator('#discDetention')).toContainText('Timeout');
  await expect(page.locator('#discDetentionNote')).toContainText('To the corner, facing the wall, for the rest of the period.');
  await expect(page.locator('#discDetentionNote')).toContainText('2 of 2 left');
  await page.keyboard.press('2');
  await expect(page.locator('#disciplineOverlay')).toBeHidden();
  await expect(lastLog(page)).toHaveText('Hugh Jass gets a timeout and trudges off to the corner. The class grumbles about it.');

  // they get up and walk there: for a while they are neither in their seat nor in the corner
  await play(page, 1.5);
  const walking = await hooks(page, (s) => ({ x: s.world.students.hughJass.position.x, z: s.world.students.hughJass.position.z, y: s.world.students.hughJass.position.y, seated: s.timeout() }));
  expect(Math.hypot(walking.x - seat.x, walking.z - seat.z)).toBeGreaterThan(0.5);
  expect(walking.seated).toEqual([]);
  expect(walking.y).toBeLessThan(0.05);

  // then: on the chair right in the corner beside the door, turned to the left wall
  const sat = await untilSeated(page, 'hughJass');
  const room = await hooks(page, (s) => ({ door: s.scene.getObjectByName('timeoutCorner') !== undefined }));
  expect(room.door).toBe(true);
  expect(sat.x).toBeLessThan(-3.7);
  expect(sat.x).toBeGreaterThan(-4.6);
  expect(sat.z).toBeGreaterThan(5.5);
  expect(sat.yaw).toBeCloseTo(-Math.PI / 2, 5);
  // sitting, not standing: hips at chair height, facing the wall (their head is nearer it than their hips)
  const body = await hooks(page, (s) => {
    const g = s.world.students.hughJass;
    return { y: g.position.y, head: g.userData.headWorld.x, hips: g.position.x, up: g.userData.headWorld.y };
  });
  expect(body.up).toBeGreaterThan(0.9);
  expect(body.up).toBeLessThan(1.35);
  expect(body.head).toBeLessThan(body.hips + 0.05);
  // no trouble from them, and no menu for them either
  expect(await hooks(page, (s) => ({ detained: s.game.students.hughJass.detained, can: s.rules.canMisbehave(s.game, 'hughJass') }))).toEqual({ detained: true, can: false });
  await hooks(page, async (s) => { const g = s.world.students.hughJass; const h = g.userData.headWorld; s.lookAt(h.x, h.y, h.z, -2.9, h.z); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'detained', id: 'hughJass' });
  await expect(page.locator('#prompt')).toContainText('Hugh Jass is in timeout');

  // crying: there to be heard, louder close to and looked at, and never loud
  const near = await cryFrom(page, 'hughJass', -3.0, sat.z, sat.x, sat.z);
  const nearAway = await cryFrom(page, 'hughJass', -3.0, sat.z, 4, sat.z);
  const far = await cryFrom(page, 'hughJass', 3.8, -4.5, sat.x, sat.z);
  const farAway = await cryFrom(page, 'hughJass', 3.8, -4.5, 4.6, -6);
  expect(near.sounding).toBe(true);
  expect(farAway.gain).toBeGreaterThan(0);
  expect(far.gain).toBeGreaterThan(farAway.gain);
  expect(nearAway.gain).toBeGreaterThan(far.gain);
  expect(near.gain).toBeGreaterThan(nearAway.gain);
  expect(near.gain).toBeGreaterThan(farAway.gain * 4);
  expect(near.gain).toBeLessThanOrEqual(0.22);
  // (talking, from the same chair, they would be several times louder, wherever it is heard from)
  for (const heard of [near, nearAway, far, farAway]) expect(heard.voice).toBeGreaterThan(heard.gain * 3);
  // a pause hushes it
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await hooks(page, (s) => s.advance(100));
  expect((await hooks(page, (s) => s.timeout()))[0].cry.gain).toBe(0);
  await page.locator('#resumeBtn').click();

  // a second one gets the next chair along; then there are no more to give
  await activate(page, 'benDover');
  await hooks(page, (s) => { s.rules.discipline(s.game, 'benDover', 'detention'); s.fastForward(0); });
  const second = await untilSeated(page, 'benDover');
  expect(second.x).toBeCloseTo(sat.x, 1);
  expect(sat.z - second.z).toBeGreaterThan(0.45);
  expect(sat.z - second.z).toBeLessThan(0.7);
  expect((await hooks(page, (s) => s.timeout())).map((t) => t.id).sort()).toEqual(['benDover', 'hughJass']);
  expect(second.cry.sounding).toBe(true);
  await activate(page, 'steve');
  await faceStudent(page, 'steve');
  await page.keyboard.press('f');
  await expect(page.locator('#discDetention')).toBeDisabled();
  await expect(page.locator('#discDetentionNote')).toHaveText('No timeouts left this period.');
  await page.keyboard.press('Escape');

  // at the bell: the report calls it what it was, and the crying stops
  await hooks(page, (s) => {
    for (const st of Object.values(s.game.students)) { st.active = false; st.escalation = 0; }
    s.game.spawnTimer = Infinity;
    for (const id of [...s.game.attendance.remaining]) { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, id, 1); }
    s.fastForward(s.game.tuning.period + 1);
  });
  await expect(page.locator('#endText')).toContainText('sat out timeouts in the corner');
  await expect(page.locator('#breakdownList [data-stat="detentions"] span')).toHaveText('Timeouts');
  await expect(page.locator('#gradeNotes')).toContainText('timeouts ×2');
  await hooks(page, (s) => s.advance(100));
  expect((await hooks(page, (s) => s.timeout())).every((t) => t.cry === null)).toBe(true);

  // the next period: everybody back at their own desk
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => s.timeout())).toEqual([]);
  const back = await hooks(page, (s) => ({ x: s.world.students.hughJass.position.x, z: s.world.students.hughJass.position.z }));
  expect(Math.hypot(back.x - seat.x, back.z - seat.z)).toBeLessThan(0.05);
});

test('the plant in the corner, the timeout chairs and the cubbies are in the way, as furniture is', async ({ page }) => {
  // Walks the teacher from (x, z) the way `yaw` faces for a while, and says where they end up.
  const walkFrom = async (x, z, yaw) => {
    await hooks(page, (s, a) => { Object.assign(s.player, { x: a.x, z: a.z, yaw: a.yaw, pitch: 0 }); s.keys.KeyW = true; }, { x, z, yaw });
    await hooks(page, async (s) => { for (let i = 0; i < 12; i++) await s.advance(250); });
    return hooks(page, (s) => { s.keys.KeyW = false; return { x: s.player.x, z: s.player.z }; });
  };
  // straight at the tall plant in the front corner by the windows (it stands at 4.15, -5.7)
  const plant = await walkFrom(2.2, -5.7, -Math.PI / 2);
  expect(plant.x).toBeGreaterThan(2.6);
  expect(plant.x).toBeLessThan(4.15 - 0.4 - 0.3);
  // the open floor beside it can still be walked
  const beside = await walkFrom(2.2, -4.6, -Math.PI / 2);
  expect(beside.x).toBeGreaterThan(4.0);
  // into the timeout corner from the room: stopped short of the chairs
  const chairs = await walkFrom(-2.6, 5.3, Math.PI / 2);
  expect(chairs.x).toBeLessThan(-3.0);
  expect(chairs.x).toBeGreaterThan(-3.75 + 0.3);
  // at the cubbies, where they stand now (further along the wall, to make room)
  const cubbies = await walkFrom(-2.6, 3.3, Math.PI / 2);
  expect(cubbies.x).toBeGreaterThan(-4.14 + 0.3);
  expect(cubbies.x).toBeLessThan(-3.6);
  // ...and past the end of them, toward the front, the wall can be walked right up to
  const wall = await walkFrom(-2.6, 1.4, Math.PI / 2);
  expect(wall.x).toBeLessThan(-4.0);
});

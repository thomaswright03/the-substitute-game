import { test, expect } from '@playwright/test';
import { activate, faceStudent, fakeMicrophone, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, startRound } from './helpers.js';

// A timeout (what used to be detention): the student walks to the corner by the door and sits
// there on the one chair, facing straight into the corner and crying, until somebody else is sent
// (who takes the chair, while the first goes back to their own desk).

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

test('a timeout sends the student to the one chair in the corner, to sit facing into it and cry; the next one sent takes the chair', async ({ page }) => {
  test.slow();
  expect(await hooks(page, (s) => s.timeout())).toEqual([]);
  const seat = await hooks(page, (s) => ({ x: s.world.students.hughJass.position.x, z: s.world.students.hughJass.position.z }));

  // the menu calls it a timeout, and says where it sends them
  await activate(page, 'hughJass');
  await faceStudent(page, 'hughJass');
  await page.keyboard.press('f');
  await expect(page.locator('#discDetention')).toContainText('Timeout');
  await expect(page.locator('#discDetentionNote')).toContainText('To the chair in the corner, facing the wall. Whoever is in it goes back to their desk.');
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

  // then: on the chair in the corner beside the door, turned 45 degrees to face the corner itself
  const sat = await untilSeated(page, 'hughJass');
  const room = await hooks(page, (s) => ({ door: s.scene.getObjectByName('timeoutCorner') !== undefined }));
  expect(room.door).toBe(true);
  expect(sat.x).toBeLessThan(-3.7);
  expect(sat.x).toBeGreaterThan(-4.6);
  expect(sat.z).toBeGreaterThan(5.3);
  expect(sat.yaw).toBeCloseTo(-Math.PI / 4, 5);
  // sitting, not standing: hips at chair height, facing the corner (their head is nearer both
  // of its walls than their hips are, and they are as far from the one wall as from the other)
  const body = await hooks(page, (s) => {
    const g = s.world.students.hughJass, head = g.userData.headWorld;
    return { headX: head.x, headZ: head.z, hipsX: g.position.x, hipsZ: g.position.z, up: head.y, fromLeft: head.x + 4.6, fromBack: 6.2 - head.z };
  });
  expect(body.up).toBeGreaterThan(0.9);
  expect(body.up).toBeLessThan(1.35);
  expect(body.headX).toBeLessThan(body.hipsX + 0.02);
  expect(body.headZ).toBeGreaterThan(body.hipsZ - 0.02);
  expect(Math.abs(body.fromLeft - body.fromBack), 'square on to the corner').toBeLessThan(0.12);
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

  // there is the one chair. A second student sent there takes it: the first is let out at once,
  // stops crying, walks back to their own desk and sits down, one of the class again
  await activate(page, 'benDover');
  await hooks(page, (s) => { s.rules.discipline(s.game, 'benDover', 'detention'); s.fastForward(0); });
  await expect(page.locator('#log')).toContainText('Hugh Jass is let out of the corner and heads back to their desk.');
  await expect(lastLog(page)).toHaveText('Ben Dover gets a timeout and trudges off to the corner. The class grumbles about it.');
  await play(page, 1);
  expect(await hooks(page, (s) => ({ detained: s.game.students.hughJass.detained, can: s.rules.canMisbehave(s.game, 'hughJass'), ben: s.game.students.benDover.detained })))
    .toEqual({ detained: false, can: true, ben: true });
  expect((await hooks(page, (s) => s.timeout())).some((t) => t.id === 'hughJass'), 'off the chair').toBe(false);
  const second = await untilSeated(page, 'benDover');
  expect(second.x).toBeCloseTo(sat.x, 1);
  expect(second.z).toBeCloseTo(sat.z, 1);
  expect(second.yaw).toBeCloseTo(-Math.PI / 4, 5);
  expect(second.cry.sounding).toBe(true);
  await play(page, 8);
  // (only the one of them is in the corner, and only that one is crying)
  expect((await hooks(page, (s) => s.timeout())).map((t) => t.id)).toEqual(['benDover']);
  const home = await hooks(page, (s) => {
    const g = s.world.students.hughJass;
    return { x: g.position.x, z: g.position.z, yaw: g.rotation.y };
  });
  expect(Math.hypot(home.x - seat.x, home.z - seat.z), 'back at their own desk').toBeLessThan(0.05);
  await hooks(page, async (s) => { const h = s.world.students.hughJass.userData.headWorld; s.lookAt(h.x, h.y, h.z, h.x, h.z - 1.6); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'calm', id: 'hughJass' });
  // then there are no more timeouts to give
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

// (the lines are the game's own: which of them it is does not matter, only that one is said)
const TIMEOUT_LINES = ['Timeout? Seriously?', 'This is so unfair!', 'You’re not even our real teacher!', 'Not the corner!'];

test('a student sent to the corner always has something to say about it, even on top of a line that nothing else is said over', async ({ page }) => {
  await fakeSpeech(page);
  await noShippedVoices(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // somebody else has this moment been slapped, and is saying so: for a second and a half
  // nothing less important is said over that (a student sent to the corner used to be among
  // them, and walked off without a word)
  await hooks(page, (s) => {
    s.game.events.push({ type: 'teacherHit', how: 'slap', id: 'steve', item: null, angry: false, t: s.game.elapsed });
    s.fastForward(0);
  });
  expect((await hooks(page, (s) => s.shout())).id).toBe('steve');
  // in the same breath, Hugh Jass is sent to the corner
  await hooks(page, (s) => {
    s.game.events.push({ type: 'detention', id: 'hughJass', left: 1, t: s.game.elapsed });
    s.fastForward(0);
  });
  const said = await hooks(page, (s) => ({ shout: s.shout(), who: document.getElementById('shoutName').textContent, aloud: window.__said.at(-1).text, log: [...document.querySelectorAll('#log div')].at(-1).textContent }));
  expect(said.shout.id).toBe('hughJass');
  expect(TIMEOUT_LINES).toContain(said.shout.text);
  expect(said.who).toBe('Hugh Jass');
  // (...and said aloud, not only shown)
  expect(said.aloud).toBe(said.shout.text);
  expect(said.log).toBe('Hugh Jass gets a timeout and trudges off to the corner. The class grumbles about it.');
  // every time: ten more of them, one after another, each with a line
  for (let i = 0; i < 10; i++) {
    const again = await hooks(page, (s) => {
      const before = window.__said.length;
      s.game.events.push({ type: 'teacherHit', how: 'slap', id: 'steve', item: null, angry: false, t: s.game.elapsed });
      s.game.events.push({ type: 'detention', id: 'benDover', left: 1, t: s.game.elapsed });
      s.fastForward(0);
      return { shout: s.shout(), spoke: window.__said.slice(before).map((u) => u.text) };
    });
    expect(again.shout.id, 'time ' + (i + 1)).toBe('benDover');
    expect(TIMEOUT_LINES).toContain(again.shout.text);
    expect(again.spoke.at(-1)).toBe(again.shout.text);
  }
});

test('the plant in the corner, the timeout chair and the cubbies are in the way, as furniture is', async ({ page }) => {
  // Walks the teacher from (x, z) the way `yaw` faces for a while, and says where they end up.
  const walkFrom = async (x, z, yaw) => {
    await hooks(page, (s, a) => { Object.assign(s.player, { x: a.x, z: a.z, yaw: a.yaw, pitch: 0 }); s.keys.KeyW = true; }, { x, z, yaw });
    await hooks(page, async (s) => { for (let i = 0; i < 12; i++) await s.advance(250); });
    return hooks(page, (s) => { s.keys.KeyW = false; return { x: s.player.x, z: s.player.z }; });
  };
  // straight at the tall plant in the front corner by the windows (it stands at 4.15, -5.7), down the window wall
  const plant = await walkFrom(4.1, -3.6, 0);
  expect(plant.z).toBeLessThan(-4.6);
  expect(plant.z).toBeGreaterThan(-5.7 + 0.4 + 0.3);
  // along the front wall toward it, the class pet's tank is in the way first (it stands at 3.1, on a stand a metre wide)
  const tank = await walkFrom(1.6, -5.7, -Math.PI / 2);
  expect(tank.x).toBeGreaterThan(2.0);
  expect(tank.x).toBeLessThan(3.1 - 0.5 - 0.3);
  // the open floor beside it can still be walked
  const beside = await walkFrom(2.2, -4.6, -Math.PI / 2);
  expect(beside.x).toBeGreaterThan(4.0);
  // into the timeout corner from the room: stopped short of the chair
  const chairs = await walkFrom(-2.6, 5.6, Math.PI / 2);
  expect(chairs.x).toBeLessThan(-3.0);
  expect(chairs.x).toBeGreaterThan(-3.6 + 0.3 - 0.02);
  // at the cubbies, where they stand now (further along the wall, to make room)
  const cubbies = await walkFrom(-2.6, 3.3, Math.PI / 2);
  expect(cubbies.x).toBeGreaterThan(-4.14 + 0.3);
  expect(cubbies.x).toBeLessThan(-3.6);
  // ...and past the end of them, toward the front, the wall can be walked right up to
  const wall = await walkFrom(-2.6, 1.4, Math.PI / 2);
  expect(wall.x).toBeLessThan(-4.0);
});

// Stands the teacher beside the corner, looking at whoever is on the chair in it.
const faceTheCorner = (page, id) => hooks(page, async (s, who) => {
  const head = s.world.students[who].userData.headWorld;
  s.lookAt(head.x, head.y, head.z, head.x + 1.0, head.z - 0.9);
  await s.advance(100);
  await s.advance(100);
}, id);

test('the teacher can end a timeout: walked up to and looked at, the student in the corner is sent back to their desk', async ({ page }) => {
  test.slow();
  const seat = await hooks(page, (s) => ({ x: s.world.students.benDover.position.x, z: s.world.students.benDover.position.z }));
  await activate(page, 'benDover', 60);
  await hooks(page, (s) => { if (!s.rules.discipline(s.game, 'benDover', 'detention')) throw new Error('no timeout was given'); });
  await untilSeated(page, 'benDover');
  // from across the room there is nothing to be done with them
  await hooks(page, async (s) => { s.lookAt(-4.0, 1.0, 5.6, 0, -3); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context()?.id ?? null)).not.toBe('benDover');

  // from beside the corner: who it is, and the key that lets them out
  await faceTheCorner(page, 'benDover');
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'detained', id: 'benDover' });
  await expect(page.locator('#prompt')).toHaveText(/Ben Dover is in timeout\s*E\s*Send Ben Dover back to their desk/);
  expect(await hooks(page, (s) => s.timeout().find((t) => t.id === 'benDover').cry)).not.toBe(null);
  await page.keyboard.press('e');
  await expect(lastLog(page)).toHaveText('You let Ben Dover out of the corner. They wipe their eyes and head back to their desk.');
  // out of the corner in the rules at once: calm, one of the class again, and the timeout still counted
  expect(await hooks(page, (s) => ({ ...s.game.students.benDover, detentions: s.game.counters.detentions, left: s.rules.disciplineMenu(s.game, 'steve').detention.left })))
    .toMatchObject({ detained: false, timedOut: true, active: false, escalation: 0, detentions: 1, left: 1 });
  // they get up, the crying stops, and they walk back to their own desk and sit down
  await expect.poll(async () => { await play(page, 1); return hooks(page, (s) => s.timeout()); }, { timeout: 60_000 }).toEqual([]);
  expect(await hooks(page, (s) => s.loop('cry#benDover'))).toBe(null);
  await expect.poll(async () => {
    await play(page, 1);
    const at = await hooks(page, (s) => ({ x: s.world.students.benDover.position.x, z: s.world.students.benDover.position.z }));
    return Math.hypot(at.x - seat.x, at.z - seat.z);
  }, { timeout: 90_000 }).toBeLessThan(0.1);
  // back at their desk they are a student like any other: there is no timeout left to end
  await faceStudent(page, 'benDover');
  expect(await hooks(page, (s) => s.context().kind)).toBe('calm');
  await page.keyboard.press('e');
  await expect(lastLog(page)).toHaveText('You let Ben Dover out of the corner. They wipe their eyes and head back to their desk.');
  // ...and the corner is free: the next one sent finds nobody to turn out of it
  await activate(page, 'moeLester', 60);
  await hooks(page, (s) => s.rules.discipline(s.game, 'moeLester', 'detention'));
  await play(page, 0.5);
  await expect(page.locator('#log')).not.toContainText('Ben Dover is let out of the corner');
  expect(await hooks(page, (s) => s.game.counters.detentions)).toBe(2);
});

test('a timeout is ended aloud too: “go sit down”, said to the student in the corner', async ({ page }) => {
  test.slow();
  // (the period again, with a microphone this time)
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await activate(page, 'hughJass', 60);
  await hooks(page, (s) => s.rules.discipline(s.game, 'hughJass', 'detention'));
  await untilSeated(page, 'hughJass');
  // said from across the room, with nobody in the corner looked at, it is nothing to them
  await hooks(page, async (s) => { s.lookAt(0, 1.6, 4, 0, -3); await s.advance(100); await s.advance(100); });
  await page.evaluate(() => window.__mic.say('go sit down'));
  await play(page, 0.5);
  expect(await hooks(page, (s) => s.game.students.hughJass.detained)).toBe(true);
  // beside the corner, the prompt says it can be said
  await faceTheCorner(page, 'hughJass');
  await expect(page.locator('#prompt')).toContainText('Send Hugh Jass back to their desk');
  await expect(page.locator('#prompt')).toContainText('or say “go sit down”');
  await page.evaluate(() => window.__mic.say('okay go sit down'));
  await expect(lastLog(page)).toHaveText('You let Hugh Jass out of the corner. They wipe their eyes and head back to their desk.');
  expect(await hooks(page, (s) => s.game.students.hughJass.detained)).toBe(false);
});

test('on a phone the action button sends the student in the corner back', async ({ browser }) => {
  test.slow();
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  await openGame(phone);
  await phone.locator('#startBtn').tap();
  await phone.waitForFunction(() => window.__substitute.running);
  await freezeRandomness(phone);
  await hooks(phone, (s) => s.holdTime());
  await activate(phone, 'gabeIches', 60);
  await hooks(phone, (s) => s.rules.discipline(s.game, 'gabeIches', 'detention'));
  await untilSeated(phone, 'gabeIches');
  await faceTheCorner(phone, 'gabeIches');
  await expect(phone.locator('#actPrimary')).toHaveText('Send back');
  await phone.locator('#actPrimary').tap();
  await expect(phone.locator('#log')).toContainText('You let Gabe Iches out of the corner.');
  expect(await hooks(phone, (s) => s.game.students.gabeIches.detained)).toBe(false);
  await context.close();
});

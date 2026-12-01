import { test, expect } from '@playwright/test';
import { activate, faceStudent, fakeMicrophone, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

test('the class hears the teacher from the first bell: a name read out calls that student, however the microphone spells it', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // the microphone is open without a key being held
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  expect(await hooks(page, (s) => s.calling())).toMatchObject({ open: true, muted: false, byVoice: true });
  await expect(page.locator('#attHint')).toHaveText('Read a name off your sheet, out loud. (Hold Q to mute your microphone.)');
  await expect(page.locator('#actRollCall')).toContainText('Hold to mute');
  await faceStudent(page, 'benDover');

  // a name is called as it is said, before the sentence is over; the sheet comes up to be read from
  await page.evaluate(() => window.__mic.hear('bend over'));
  await expect(page.locator('#attHint')).toHaveText('Heard: “bend over”');
  await expect.poll(() => hooks(page, (s) => s.calling().held)).toBe(true);
  await expect(page.locator('#log')).toContainText('Ben Dover answered from');
  await page.evaluate(() => window.__mic.say('bend over'));
  expect(await hooks(page, (s) => s.game.attendance.remaining.includes('benDover'))).toBe(false);
  expect(await hooks(page, (s) => s.game.attendance.delivered)).toBe(1);

  // two names in one breath are called one after the other
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await page.evaluate(() => window.__mic.say('dixie enormous and molester'));
  await expect(page.locator('#log')).toContainText('Dixie Normous answered from');
  await expect(page.locator('#log')).toContainText('Moe Lester answered from', { timeout: 20_000 });
  expect(await hooks(page, (s) => s.game.attendance.delivered)).toBe(3);
});

test('holding the call key mutes the microphone: nothing said meanwhile reaches the class', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await faceStudent(page, 'benDover');

  await page.keyboard.down('q');
  await expect(page.locator('#attHint')).toHaveText('Muted: the class can’t hear you.');
  expect(await page.evaluate(() => window.__mic.listening)).toBe(false);
  expect(await hooks(page, (s) => s.calling())).toMatchObject({ open: false, muted: true });
  // (even if the browser were still listening, the game isn't)
  await page.evaluate(() => window.__mic.say('Ben Dover', 'triple t is in the house'));
  await page.keyboard.up('q');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await expect(page.locator('#attHint')).toHaveText('Read a name off your sheet, out loud. (Hold Q to mute your microphone.)');
  expect(await hooks(page, (s) => s.game.attendance.delivered)).toBe(0);
  expect(await hooks(page, (s) => s.tripleT())).toBe(null);

  // pausing shuts it too, and resuming opens it again
  await page.keyboard.press('p');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  expect(await page.evaluate(() => window.__mic.listening)).toBe(false);
  await page.locator('#resumeBtn').click();
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('Ben Dover'));
  await expect(page.locator('#log')).toContainText('Ben Dover answered from');
});

test('during the roll, a name that is nobody’s gets a retort from whoever it sounded like', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('Gary Inches'));
  await expect(lastLog(page)).toHaveText('Nobody answers to “Gary Inches”.');
  expect(await hooks(page, (s) => s.game.attendance.delivered)).toBe(0);
  expect((await hooks(page, (s) => s.shout())).id).toBe('gabeIches');
  // ordinary talk is just talk
  await page.evaluate(() => window.__mic.say('all right everybody settle down now please'));
  await expect(lastLog(page)).toHaveText('Nobody answers to “Gary Inches”.');
});

test('a student is louder close to and looked at, and comes from the side they are on', async ({ page }) => {
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.attendance.callReadyAt = 0;
  });

  // from the back of the room, with your back to him, Steve is a murmur; walk up and look at him and he isn't
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const heardFrom = async (x, z, lookX, lookZ, who = 'steve') => {
    await hooks(page, (s, [px, pz, lx, lz]) => { s.lookAt(lx, 1.2, lz, px, pz); s.advance(50); }, [x, z, lookX, lookZ]);
    await frames();
    return hooks(page, (s, id) => s.audio.hears(id), who);
  };
  const seat = await hooks(page, (s) => ({ x: s.world.students.steve.position.x, z: s.world.students.steve.position.z }));
  const far = await heardFrom(-3.5, 5.5, -3.5, 9);
  const near = await heardFrom(seat.x, seat.z + 1.4, seat.x, seat.z);
  expect(far.gain).toBeLessThan(0.5);
  expect(near.gain).toBeGreaterThan(1.3);
  expect(near.loud).toBe(false);
  // he is to the right of a teacher standing at the left wall and facing the board
  expect((await heardFrom(-4, seat.z + 3, -4, -6)).pan).toBeGreaterThan(0.3);
  // the loud kid, from the same distance, is twice as loud
  const desk = await hooks(page, (s) => ({ x: s.world.students.hughJass.position.x, z: s.world.students.hughJass.position.z }));
  const hugh = await heardFrom(desk.x, desk.z + 1.4, desk.x, desk.z, 'hughJass');
  expect(hugh.loud).toBe(true);
  expect(hugh.gain).toBeCloseTo(near.gain * 2, 1);
});

test('the name of a student who is behaving gets no answer, and nothing the teacher says is sent anywhere', async ({ page }) => {
  const sent = [];
  await page.route('**/api/**', (route) => { sent.push(route.request().url()); return route.fulfill({ status: 404, body: 'Not found' }); });
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.attendance.callReadyAt = 0;
    s.game.tuning.hearQuiet = 30;
  });
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  const say = (...readings) => page.evaluate((r) => window.__mic.say(...r), readings);
  // (the roll has just been answered: let those answers be said and logged first)
  await hooks(page, async (s) => { for (let i = 0; i < 40; i++) await s.advance(100); });
  const steves = () => hooks(page, (s) => s.voice.lines().filter((line) => line.id === 'steve').length);
  const spoken = await steves();

  // a streamer talking about him to somebody else: he has heard it, and has nothing to say
  await say('okay I think Steve is up to something');
  await expect(page.locator('#heardPill')).toContainText('Steve is up to something');
  await hooks(page, (s) => s.advance(800));
  await say('what are you doing back there');
  await hooks(page, (s) => s.advance(800));
  expect(await steves()).toBe(spoken);
  await expect(page.locator('#log')).not.toContainText('Steve looks up');
  await expect(page.locator('#deskSayBox')).toHaveCount(0);

  // the name of one who is acting up still stops them in their tracks
  await activate(page, 'benDover', 40);
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await say('Ben Dover');
  await expect(page.locator('#log')).toContainText('Ben Dover');
  await expect.poll(() => hooks(page, (s) => s.game.students.benDover.frozenUntil > s.game.elapsed)).toBe(true);
  expect(sent).toEqual([]);
});

test('the game’s own voices coming back through the microphone are not taken for the teacher', async ({ page }) => {
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await faceStudent(page, 'benDover');
  // Ben answers the roll, and the loudspeakers play his answer into the microphone
  await page.evaluate(() => window.__mic.say('Ben Dover'));
  await expect(page.locator('#log')).toContainText('Ben Dover answered from');
  const answer = await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'benDover').at(-1).text);
  await page.evaluate((heard) => window.__mic.say(heard), answer);
  await expect(page.locator('#attHint')).not.toContainText(answer);
  await expect(page.locator('#log')).not.toContainText('Nobody answers to');
});

test('when the microphone is refused, the key calls the next name instead', async ({ page }) => {
  await fakeMicrophone(page, { refuses: true });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // the browser said no as the period began
  await expect(page.locator('#log')).toContainText('The microphone is switched off for this page, so press Q to call each name instead.');
  await expect(page.locator('#attHint')).toContainText('Press Q to call the next name');
  expect(await hooks(page, (s) => s.calling())).toMatchObject({ byVoice: false, open: false, muted: false });
  await faceStudent(page, 'dixieNormous');
  await page.keyboard.press('q');
  await expect(page.locator('#log')).toContainText('Dixie Normous answered from');
  expect(await page.evaluate(() => window.__mic.starts)).toBe(1);
});

test('the teacher’s hands are in view during a period, with the attendance sheet in one of them', async ({ page }) => {
  await openGame(page);
  const hands = () => hooks(page, (s) => {
    const rig = s.camera.getObjectByName('hands');
    return rig ? { shown: rig.visible, meshes: rig.children.length } : null;
  });
  expect((await hands()).shown).toBe(false);
  await startRound(page);
  await expect.poll(async () => (await hands()).shown).toBe(true);
  expect((await hands()).meshes).toBe(2);
});

test('the lightning gathers, strikes and leaves its target scorched for a while', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // the test keeps the clock from the start: she can't wander out of the crosshairs before the
  // key is pressed, and a slow machine can't skip an act of the show
  await hooks(page, (s) => s.holdTime());
  await activate(page, 'gabeIches', 50);
  await faceStudent(page, 'gabeIches');
  const daylight = await hooks(page, (s) => s.scene.getObjectByName('outside').material.color.getHex());
  await page.keyboard.press('f');
  await expect(page.locator('#disciplineOverlay')).toBeVisible();
  await page.keyboard.press('4');
  await page.evaluate(() => window.__substitute.advance(100));
  await expect(page.locator('#log')).toContainText('storm clouds roll in across the ceiling. Gabe Iches looks up');
  expect(await hooks(page, (s) => s.storms())).toEqual([{ id: 'gabeIches', act: 'gathering' }]);
  // she is calm at once, frozen under the clouds; the bolt lands a moment later
  expect(await hooks(page, (s) => s.game.students.gabeIches.active)).toBe(false);

  // Plays the show on, a fiftieth of a second at a time, until it reaches `act`; says what was
  // seen on the way.
  const until = (act, before = 0) => page.evaluate(async ([want, before]) => {
    const s = window.__substitute;
    const seen = { frames: 0, cover: 0, light: 0, level: 0, shown: [], rises: [], t: 0 };
    let last = before;
    for (let i = 0; i < 400 && !(s.storms()[0] && s.storms()[0].act === want); i++) {
      await s.advance(20);
      const l = s.lightning();
      seen.frames++;
      seen.t += 0.02;
      seen.cover = Math.max(seen.cover, l.cover);
      seen.light = Math.max(seen.light, l.light);
      seen.level = Math.max(seen.level, l.level);
      if (l.bolts[0] && seen.shown.at(-1) !== l.bolts[0].shown) seen.shown.push(l.bolts[0].shown);
      // (a flash: the channel suddenly much brighter than it was a moment ago)
      if (l.level - last > 0.15) seen.rises.push(+seen.t.toFixed(2));
      last = l.level;
    }
    return { ...seen, last, now: s.lightning(), act: s.storms()[0] && s.storms()[0].act };
  }, [act, before]);

  // the clouds come over, from the windows across, until the whole ceiling is under them, and
  // the daylight goes; somewhere in them something flickers
  const gathered = await until('leader');
  expect(gathered.act).toBe('leader');
  expect(gathered.now.clouds).toBe(true);
  expect(gathered.cover).toBeGreaterThan(0.99);
  const halfWidth = 4.6, frontZ = -6.2, backZ = 6.2, height = 3.15; // (the room: ROOM in src/data.js)
  expect(gathered.now.deck.x[0]).toBeLessThanOrEqual(-halfWidth);
  expect(gathered.now.deck.x[1]).toBeGreaterThanOrEqual(halfWidth);
  expect(gathered.now.deck.z[0]).toBeLessThanOrEqual(frontZ);
  expect(gathered.now.deck.z[1]).toBeGreaterThanOrEqual(backZ);
  // (a puff for every half square metre of it, and all of it up above everybody's head)
  expect(gathered.now.deck.puffs).toBeGreaterThan((2 * halfWidth) * (backZ - frontZ) * 1.9);
  expect(gathered.now.deck.lowest).toBeGreaterThan(height - 0.9);
  expect(gathered.light, 'a flicker in the cloud lit the room').toBeGreaterThan(1);
  expect(await hooks(page, (s) => s.scene.getObjectByName('outside').material.color.getHex())).not.toBe(daylight);

  // the leader works its way down out of the cloud in steps, forking as it comes: faint, and no flash yet
  const bolt = gathered.now.bolts[0];
  expect(bolt).toMatchObject({ id: 'gabeIches', drawn: true, since: -1 });
  expect(bolt.main).toBeGreaterThanOrEqual(12);
  expect(bolt.pieces).toBeGreaterThan(bolt.main + 3);
  expect(bolt.from.y).toBeGreaterThan(height - 0.5);
  const head = await hooks(page, (s) => s.world.students.gabeIches.userData.headWorld);
  expect(Math.hypot(bolt.to.x - head.x, bolt.to.z - head.z)).toBeLessThan(0.1);
  expect(bolt.to.y).toBeGreaterThan(head.y);
  const coming = await until('striking');
  expect(coming.shown.length, 'it comes down in steps').toBeGreaterThanOrEqual(6);
  expect([...coming.shown].sort((a, b) => a - b)).toEqual(coming.shown);
  // (nothing flashed on the way down: the only leap is the last moment of it, the connection itself)
  expect(coming.rises.filter((at) => at < coming.t - 0.03)).toEqual([]);

  // it connects: the whole channel at once, the room lit from where it is, and things on the desks jump
  await expect(page.locator('#log')).toContainText('CRACK! The bolt lands on Gabe Iches');
  const landed = await hooks(page, (s) => s.lightning());
  expect(landed.bolts[0].shown).toBe(landed.bolts[0].pieces);
  expect(landed.bolts[0].thunder).toBe(true);
  // (the recording was set going just early enough for its crack to fall on this moment)
  expect(landed.crackAt).toBe(0.05);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('thunder');
  expect(landed.hopping).toBeGreaterThanOrEqual(1);
  expect(await hooks(page, (s) => s.world.students.gabeIches.userData.struck.bones.some((b) => b.visible))).toBe(true);
  // the return stroke, then two dimmer ones down the same channel: three flashes, and no more
  const strokes = await until('smoking', coming.last);
  expect(strokes.act).toBe('smoking');
  expect(Math.max(coming.level, strokes.level)).toBeGreaterThan(0.7);
  expect(Math.max(coming.light, strokes.light)).toBeGreaterThan(10);
  expect(coming.rises.length + strokes.rises.length).toBe(3);
  // (the two after the first, each a good quarter of a second from the one before)
  const again = strokes.rises.slice(-2);
  expect(again[0]).toBeGreaterThanOrEqual(0.25);
  expect(again[1] - again[0]).toBeGreaterThanOrEqual(0.25);
  expect(strokes.t).toBeGreaterThan(1);
  // scorched: her clothes are soot, her skeleton is put away again
  const look = await hooks(page, (s) => {
    const struck = s.world.students.gabeIches.userData.struck;
    return { sooty: struck.body.filter((m) => m.material.color.getHex() === 0x1b1a19).length, bones: struck.bones.some((b) => b.visible), bolts: s.lightning().bolts.filter((b) => b.drawn).length };
  });
  expect(look.sooty).toBeGreaterThan(5);
  expect(look.bones).toBe(false);
  expect(look.bolts).toBe(0);
  const cues = await hooks(page, (s) => s.audio.cues());
  expect(cues).toEqual(expect.arrayContaining(['zapCharge', 'thunder']));
  expect(cues.indexOf('zapCharge')).toBeLessThan(cues.indexOf('thunder'));

  // the clouds thin away, and the day comes back exactly as it was
  await page.evaluate(async () => {
    const s = window.__substitute;
    for (let i = 0; i < 200 && s.lightning().clouds; i++) await s.advance(50);
  });
  expect(await hooks(page, (s) => s.lightning())).toMatchObject({ clouds: false, cover: 0, light: 0 });
  expect(await hooks(page, (s) => s.scene.getObjectByName('outside').material.color.getHex())).toBe(daylight);
});

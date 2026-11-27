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

test('a student who is behaving answers to their name, and is louder close to and looked at', async ({ page }) => {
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
    // close enough to Steve to be heard
    const p = s.world.students.steve.position;
    s.lookAt(p.x, 1.2, p.z, p.x, p.z + 1.6);
    s.advance(50);
  });
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate(() => window.__mic.say('Steve'));
  await expect(page.locator('#log')).toContainText('Steve looks up. They weren’t doing anything.');
  const said = await hooks(page, (s) => s.shout());
  expect(said.id).toBe('steve');
  expect(said.text).toBe('Yes?');
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: 'steve', text: said.text });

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

test('a student who hears their name says “Yes?”, and can then be talked to where they sit', async ({ page }) => {
  /** @type {any[]} what the game sent to the host */
  const asked = [];
  const answers = ['Nothing. Practising my flute fingering.', 'It’s called being prepared.', 'I’m texting my mom.'];
  await page.route('**/api/talk', async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { reply: answers[asked.length - 1] } });
  });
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

  // words that only sound like a name call nobody: the class overhears everything
  await say('I have been meaning to ask who gave you more time');
  expect(await hooks(page, (s) => s.chat().with)).toBe(null);
  expect(await hooks(page, (s) => s.shout())).toBe(null);

  // his name, in passing: he answers, and is listening
  await say('okay I think Steve is up to something');
  await expect.poll(() => hooks(page, (s) => s.chat().with)).toBe('steve');
  expect((await hooks(page, (s) => s.shout()))).toMatchObject({ id: 'steve', text: 'Yes?' });
  await expect(page.locator('#heardPill')).toContainText('Steve');
  expect(asked).toHaveLength(0);

  // what is said next is said to him, and he answers in his own words
  await say('what are you doing back there');
  await expect.poll(() => hooks(page, (s) => s.shout()?.text)).toBe(answers[0]);
  expect(asked[0]).toMatchObject({ student: 'steve', heard: 'what are you doing back there', where: 'seat', history: [] });
  await expect(page.locator('#log')).toContainText('You, to Steve: “what are you doing back there”');
  // ...with what has been said so far, when the teacher goes on (somebody else's name in it is just talk)
  await say('does Ben Dover know about this');
  await expect.poll(() => hooks(page, (s) => s.shout()?.text)).toBe(answers[1]);
  expect(asked[1]).toMatchObject({ student: 'steve', history: [{ who: 'teacher', text: 'what are you doing back there' }, { who: 'student', text: answers[0] }] });
  expect(await hooks(page, (s) => s.chat().with)).toBe('steve');

  // a sentence that starts with another name is said to them: no “Yes?”, just the answer
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await say('Ben Dover, put that phone away right now');
  await expect.poll(() => hooks(page, (s) => s.chat().with)).toBe('benDover');
  await expect.poll(() => hooks(page, (s) => s.shout()?.text)).toBe(answers[2]);
  expect(asked[2]).toMatchObject({ student: 'benDover', where: 'seat', history: [] });
  expect(await hooks(page, (s) => s.voice.lines().some((l) => l.id === 'benDover' && l.text === 'Yes?'))).toBe(false);

  // "never mind" lets him get back to it; and so does saying nothing for a while
  await say('never mind');
  await expect.poll(() => hooks(page, (s) => s.chat().with)).toBe(null);
  expect(asked).toHaveLength(3);
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await say('Dixie');
  await expect.poll(() => hooks(page, (s) => s.chat().with)).toBe('dixieNormous');
  // (the test keeps the clock from here: a quarter of a minute of play, a frame at a time)
  const waited = await page.evaluate(async () => {
    const s = window.__substitute;
    s.holdTime();
    const from = s.game.elapsed;
    for (let i = 0; i < 400 && s.chat().with; i++) await s.advance(100);
    return s.game.elapsed - from;
  });
  expect(await hooks(page, (s) => s.chat().with)).toBe(null);
  expect(waited).toBeGreaterThan(10);
  expect(waited).toBeLessThan(20);
});

test('without a microphone, the call key says a student’s name and the teacher types to them', async ({ page }) => {
  /** @type {any[]} */
  const asked = [];
  await page.route('**/api/talk', async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { reply: 'It’s not a phone, it’s a calculator.' } });
  });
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
  await expect(page.locator('#deskSayBox')).toBeHidden();
  await faceStudent(page, 'benDover');
  await expect(page.locator('#actRollCall')).toContainText('Say Ben Dover’s name');
  await page.keyboard.press('q');
  await expect.poll(() => hooks(page, (s) => s.chat().with)).toBe('benDover');
  expect(await hooks(page, (s) => s.shout())).toMatchObject({ id: 'benDover', text: 'Yes?' });
  // there is a box to type in, and Enter goes to it
  await expect(page.locator('#deskSayBox')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#deskSay')).toBeFocused();
  await page.keyboard.type('Is that a phone');
  await page.keyboard.press('Enter');
  await expect.poll(() => hooks(page, (s) => s.shout()?.text)).toBe('It’s not a phone, it’s a calculator.');
  expect(asked[0]).toMatchObject({ student: 'benDover', heard: 'Is that a phone', where: 'seat' });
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
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // the test keeps the clock from the start: she can't wander out of the crosshairs before the
  // key is pressed, and a slow machine can't skip an act of the show
  await hooks(page, (s) => s.holdTime());
  await activate(page, 'gabeIches', 50);
  await faceStudent(page, 'gabeIches');
  await page.keyboard.press('f');
  await expect(page.locator('#disciplineOverlay')).toBeVisible();
  await page.keyboard.press('4');
  await page.evaluate(() => window.__substitute.advance(100));
  await expect(page.locator('#log')).toContainText('a storm cloud gathers over Gabe Iches');
  expect(await hooks(page, (s) => s.storms())).toEqual([{ id: 'gabeIches', act: 'gathering' }]);
  // she is calm at once, frozen under the cloud; the bolt lands a moment later
  expect(await hooks(page, (s) => s.game.students.gabeIches.active)).toBe(false);
  await page.evaluate(async () => {
    const s = window.__substitute;
    for (let i = 0; i < 100 && !(s.storms()[0] && s.storms()[0].act === 'smoking'); i++) await s.advance(100);
  });
  await expect(page.locator('#log')).toContainText('CRACK! The bolt lands on Gabe Iches');
  expect((await hooks(page, (s) => s.storms()))[0].act).toBe('smoking');
  // scorched: her clothes are soot, her skeleton is put away again
  const look = await hooks(page, (s) => {
    const struck = s.world.students.gabeIches.userData.struck;
    return { sooty: struck.body.filter((m) => m.material.color.getHex() === 0x1b1a19).length, bones: struck.bones.some((b) => b.visible) };
  });
  expect(look.sooty).toBeGreaterThan(5);
  expect(look.bones).toBe(false);
  expect(await hooks(page, (s) => s.audio.cues())).toEqual(expect.arrayContaining(['zapCharge', 'zap']));
});

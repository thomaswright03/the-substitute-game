import { test, expect } from '@playwright/test';
import { fakeMicrophone, fakeSpeech, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// A word at the teacher's desk (src/deskside.js): sit down, call a student up, talk to them.

// Attendance is behind us and nobody starts anything, so the only thing going on is the desk.
function quietLesson(page) {
  return hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
    s.game.attendance.callReadyAt = 0;
  });
}

// Walks round the desk, looks at the chair and sits in it.
async function sitDown(page) {
  await hooks(page, (s) => s.lookAt(-3.15, 0.8, -5.47, -1.9, -5.3));
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('chair');
  await expect(page.locator('#prompt')).toContainText('Sit at your desk');
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(true);
}

async function say(page, words) {
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate((heard) => window.__mic.say(heard), words);
}

test('the teacher sits down, calls a student up by name, and the two of them talk', async ({ page }) => {
  /** @type {any[]} what the game sent to the host */
  const asked = [];
  const answers = ['Because of my flute lesson.', 'It’s a very long flute.'];
  await page.route('**/api/talk', async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { reply: answers[asked.length - 1] } });
  });
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await quietLesson(page);
  await sitDown(page);
  await expect(page.locator('#prompt')).toContainText('Say a name to call them up to your desk');
  // sitting down, looking at the class from lower down
  expect(await hooks(page, (s) => s.camera.position.y)).toBeLessThan(1.3);

  await say(page, 'Steve come up here');
  await expect(page.locator('#log')).toContainText('You call Steve up to your desk.');
  await expect(page.locator('#prompt')).toContainText('Steve is on the way up');
  await expect.poll(() => hooks(page, (s) => s.desk().here), { timeout: 30_000 }).toBe(true);
  // he is standing in front of the desk, and says something on arriving
  const at = await hooks(page, (s) => ({ x: s.world.students.steve.position.x, z: s.world.students.steve.position.z }));
  expect(Math.hypot(at.x - -3.15, at.z - -3.77)).toBeLessThan(0.1);
  expect(['You wanted to see me?', 'Am I in trouble?', 'What did I do?']).toContain((await hooks(page, (s) => s.shout())).text);
  await expect(page.locator('#prompt')).toContainText('Just talk: Steve is listening');
  await expect(page.locator('#deskSayBox')).toBeVisible();
  // being up here, he is no trouble, and nobody else's name is taken for a shout
  expect(await hooks(page, (s) => s.game.students.steve.atDesk)).toBe(true);

  await say(page, 'Why were you late Ben Dover says you missed the bus');
  await expect.poll(() => hooks(page, (s) => s.shout()?.text)).toBe('Because of my flute lesson.');
  expect(asked[0]).toEqual({ student: 'steve', heard: 'Why were you late Ben Dover says you missed the bus', history: [], where: 'desk', language: 'en' });
  await expect(page.locator('#log')).toContainText('You, to Steve: “Why were you late Ben Dover says you missed the bus”');
  await expect(page.locator('#log')).not.toContainText('Ben Dover looks up');
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: 'steve', text: 'Because of my flute lesson.' });

  // typed instead of said: Enter, the words, Enter
  await page.keyboard.press('Enter');
  await expect(page.locator('#deskSay')).toBeFocused();
  await page.keyboard.type('How long is it? we');
  expect(await hooks(page, (s) => s.desk().seated)).toBe(true); // the W typed didn't walk the teacher out of the chair
  await page.keyboard.press('Enter');
  await expect.poll(() => hooks(page, (s) => s.shout()?.text)).toBe('It’s a very long flute.');
  await expect(page.locator('#deskSay')).toHaveValue('');
  expect(asked[1].history).toEqual([
    { who: 'teacher', text: 'Why were you late Ben Dover says you missed the bus' },
    { who: 'student', text: 'Because of my flute lesson.' },
  ]);

  // sent back
  await say(page, 'okay go sit down');
  await expect(page.locator('#log')).toContainText('Steve goes back to their seat.');
  expect(await hooks(page, (s) => s.desk().visitor)).toBe(null);
  expect(asked.length).toBe(2);
  await expect(page.locator('#deskSayBox')).toBeHidden();
  await expect.poll(() => hooks(page, (s) => s.world.students.steve.position.z), { timeout: 30_000 }).toBeGreaterThan(-3.2);

  // walking gets the teacher out of the chair
  await page.keyboard.down('w');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(false);
  await page.keyboard.up('w');
  expect(await hooks(page, (s) => s.camera.position.y)).toBeGreaterThan(1.3);
});

test('from the chair, a student still on the attendance sheet answers to their name and then comes up', async ({ page }) => {
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await sitDown(page);
  expect(await hooks(page, (s) => s.game.phase)).toBe('attendance');
  await hooks(page, (s) => { s.game.tuning.hearQuiet = 30; });
  await say(page, 'Gabe Iches');
  await expect(page.locator('#log')).toContainText('Gabe Iches answered from');
  await expect(page.locator('#log')).toContainText('You call Gabe Iches up to your desk.');
  expect(await hooks(page, (s) => ({ left: s.game.attendance.remaining.length, visitor: s.desk().visitor }))).toEqual({ left: 7, visitor: 'gabeIches' });
});

test('with no host to ask and no microphone, the call key calls up whoever is looked at, and they have stock answers', async ({ page }) => {
  await page.route('**/api/talk', (route) => route.fulfill({ status: 404, body: 'Not found' }));
  await fakeMicrophone(page, { refuses: true });
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await quietLesson(page);
  // (the first press finds out that the microphone is refused)
  await page.keyboard.press('q');
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await sitDown(page);
  await expect(page.locator('#prompt')).toContainText('Call up the student you’re looking at');
  const seat = await hooks(page, (s) => {
    const head = s.world.students.gabeIches.position;
    s.player.yaw = Math.atan2(-(head.x - s.player.x), -(head.z - s.player.z));
    s.player.pitch = -0.02;
    return { x: head.x, z: head.z };
  });
  expect(seat.z).toBeGreaterThan(-4);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.keyboard.press('q');
  await expect(page.locator('#log')).toContainText('You call Gabe Iches up to your desk.');
  await expect.poll(() => hooks(page, (s) => s.desk().here), { timeout: 30_000 }).toBe(true);
  expect(await hooks(page, (s) => s.tellVisitor('What are you eating?'))).toBe(true);
  const stock = ['I don’t know.', 'It wasn’t me.', 'Can I go back to my seat now?', 'Huh?', 'If you say so.'];
  await expect.poll(() => hooks(page, (s) => s.desk().history.at(-1)?.who)).toBe('student');
  expect(stock).toContain(await hooks(page, (s) => s.desk().history.at(-1).text));
  expect(await hooks(page, (s) => s.desk().answered)).toBe(0);
  // getting up would end the conversation, so the teacher is asked first: by E...
  await expect(page.locator('#prompt')).toContainText('Get up (ends the conversation)');
  await page.keyboard.press('e');
  const confirm = page.locator('#confirmOverlay');
  await expect(confirm).toBeVisible();
  await expect(page.locator('#confirmTitle')).toHaveText('Get up from your desk?');
  await expect(page.locator('#confirmBody')).toHaveText('That ends your conversation with Gabe Iches, who goes back to their seat.');
  await expect(page.locator('#confirmNo')).toBeFocused();
  // "Keep talking" (or Escape) and nothing has changed
  await page.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  expect(await hooks(page, (s) => ({ seated: s.desk().seated, here: s.desk().here }))).toEqual({ seated: true, here: true });
  // ...and by walking off
  await page.keyboard.down('w');
  await expect(confirm).toBeVisible();
  await page.keyboard.up('w');
  expect(await hooks(page, (s) => s.desk().seated)).toBe(true);
  await page.locator('#confirmYes').click();
  await expect(confirm).toBeHidden();
  await expect(page.locator('#log')).toContainText('Gabe Iches goes back to their seat.');
  expect(await hooks(page, (s) => ({ seated: s.desk().seated, visitor: s.desk().visitor }))).toEqual({ seated: false, visitor: null });
});

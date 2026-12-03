import { test, expect } from '@playwright/test';
import { activate, faceStudent, fakeMicrophone, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, startRound } from './helpers.js';

// The moment the teacher has to say something out loud that isn't a name: a confiscated note
// (src/asides.js), and what the note sets off in the room once it has been read (src/notes.js).

const NOTES = [
  'This sub actin like I won’t swiss cheese him rn',
  'word to everything I love, I will really put this substitute teacher on a T-shirt',
  'Bro your forehead look like I could park my car on it',
  'It’s dudes like this that are the reason shampoo has instructions',
  'This teacher the kind to clap when the plane lands',
  'I put goofies on stretchers!',
  'Hey I have a crush on the teacher',
  'I love you Dixie and I always have. Do you want to hang out sometime?',
];
const CRUSH = 6, LOVE = 7;
const UNFOLD = 'You unfold the note Dixie Normous was passing and read it out. ';

// Dixie is caught passing a note, and it is this one of them. (The game draws one at random from
// those that were not the last one read: with everybody in the room, that is all the others.)
async function catchNote(page, index) {
  await activate(page, 'dixieNormous', 40);
  await hooks(page, (s, a) => {
    const pool = a.all.filter((i) => i !== window.__lastNote);
    window.__lastNote = a.index;
    const random = Math.random;
    Math.random = () => (pool.indexOf(a.index) + 0.5) / pool.length;
    try {
      s.rules.discipline(s.game, 'dixieNormous', 'read');
      s.fastForward(0);
    } finally {
      Math.random = random;
    }
  }, { index, all: NOTES.map((_, i) => i) });
  await expect(page.locator('#noteText')).toHaveText(NOTES[index]);
}

// `seconds` of the period go by, and a couple of frames are drawn.
async function pass(page, seconds) {
  await hooks(page, async (s, n) => {
    s.fastForward(n);
    await s.advance(50);
    await s.advance(50);
  }, seconds);
}

// A second or so of frames, for anybody who is turning round to have turned.
async function frames(page, count = 14) {
  await hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(50); }, count);
}

// How squarely each of the class is looking at one of them: 1 straight at them, 0 side on, -1 the other way.
function looksAt(page, at) {
  return hooks(page, (s, to) => {
    const T = s.THREE, there = s.world.students[to].position;
    const out = {};
    for (const [id, g] of Object.entries(s.world.students)) {
      if (id === to || s.game.students[id].removed) continue;
      g.updateMatrixWorld(true);
      const ahead = new T.Vector3(0, 0, 1).applyQuaternion(g.getObjectByName('Head').getWorldQuaternion(new T.Quaternion()));
      const way = new T.Vector3(there.x - g.position.x, 0, there.z - g.position.z).normalize();
      out[id] = ahead.x * way.x + ahead.z * way.z;
    }
    return out;
  }, at);
}

const laughs = (page, cue) => hooks(page, (s, name) => s.audio.cues().filter((c) => c === name).length, cue);

test('with a microphone, the teacher reads a confiscated note out word for word', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await activate(page, 'dixieNormous', 40);
  await faceStudent(page, 'dixieNormous');
  await page.keyboard.press('f');
  await page.keyboard.press('5');
  await expect(page.locator('#noteCard')).toBeVisible();
  await expect(page.locator('#noteKicker')).toHaveText('The note says');
  await expect(page.locator('#noteHint')).toHaveText('Read it out, word for word. Or N to put it away unread.');
  // nobody reads it for them
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'teacher').length)).toBe(0);

  const note = await page.locator('#noteText').textContent();
  expect(NOTES).toContain(note);
  const words = note.split(' ');
  // Dixie was only passing it: whose it is, and what kind of note, decides what happens next
  const about = await hooks(page, (s) => s.aside().note);
  const names = await hooks(page, (s) => Object.fromEntries(s.game.roster.map((r) => [r.id, r.name])));
  const told = {
    sub: `${UNFOLD}${names[about.author]} wrote it, and is not sorry. The class howls.`,
    brag: `${UNFOLD}${names[about.author]} wrote it, and stands by every word. The class howls.`,
    roast: `${UNFOLD}${names[about.author]} wrote it about ${names[about.target]}, who has something to say back. The class howls.`,
    crush: `${UNFOLD}Steve wrote it, and it is about you. Every head in the room turns to find him.`,
    love: 'You unfold the note Dixie Normous had just been handed and read it out. Steve wrote it, and it is for her. Nobody makes a sound.',
  }[about.kind];
  await expect(page.locator('#log')).toContainText(told);
  await expect(page.locator('#log')).not.toContainText('beet red');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // a name called across the room meanwhile is not the note
  await page.evaluate(() => window.__mic.say('Ben Dover'));
  await expect(page.locator('#noteHint')).toHaveText('Read it out, word for word. Or N to put it away unread.');
  // the note takes two breaths: what has been read of it so far adds up
  const half = Math.max(2, Math.floor(words.length / 3));
  await page.evaluate((first) => window.__mic.say(first), words.slice(0, half).join(' '));
  await expect(page.locator('#noteHint')).toContainText('Keep going…');
  await expect(page.locator('#noteCard')).toBeVisible();
  // (the clock is stopped here, so that what the note sets off is still at its first moment when it is looked at)
  await hooks(page, (s) => s.holdTime());
  await page.evaluate((rest) => window.__mic.say(rest), words.slice(half).join(' '));
  await expect(lastLog(page)).toHaveText(about.kind === 'love' ? 'You read every word out loud. You could hear a pin drop.' : 'You read every word out loud. The class is delighted.');
  await expect(page.locator('#noteHint')).toBeHidden();
  // what the note sets off has begun; and where that is somebody's answer, it is theirs, said aloud
  const first = about.scene[0];
  expect(await hooks(page, (s) => s.noteScene())).toMatchObject({ beat: 0, beats: about.scene.length });
  if (first.say) {
    const said = await hooks(page, (s) => ({ shout: s.shout() }));
    expect(said.shout.id).toBe(first.say);
    expect(first.say).not.toBe('dixieNormous');
    expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: first.say, text: said.shout.text });
    expect(['Noooo! Please stop!', 'That was private!', 'Why would you read that?!']).not.toContain(said.shout.text);
  }
});

test('without a microphone the game reads the note, and then whoever it concerns has their say: one of the lines written for them', async ({ page }) => {
  await fakeSpeech(page);
  await noShippedVoices(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // each of the six that are answered in a line: who answers it, and with what
  const ANSWERS = [
    ['gabeIches', ['I really do it to folks!', 'Come find out about this switch and I ain’t talm bout the lights, bitch']],
    ['gabeIches', ['I mean it! You wanna meet God homie?']],
    ['steve', ['At least my forehead gets used. Ask your brain.', 'Park it, then. You can’t even drive.']],
    ['hughJass', ['Am I wrong?! You’re a SUBSTITUTE!']],
    ['gabeIches', ['Don’t be mad at me cus you look goofy!', 'Don’t act like it ain’t true!']],
    ['gabeIches', ['I really do, so act goofy and you can be next!', 'That’s a fact!']],
  ];
  for (const [index, [who, lines]] of ANSWERS.entries()) {
    await catchNote(page, index);
    const aside = await hooks(page, (s) => s.aside());
    expect(aside).toMatchObject({ id: 'dixieNormous', index, text: NOTES[index] });
    // the teacher's voice reads it
    expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'teacher').at(-1))).toEqual({ id: 'teacher', text: NOTES[index], source: 'speech' });
    // (nothing is said about it before the reading is over)
    expect(await hooks(page, (s) => s.noteScene())).toBe(null);
    await pass(page, 7);
    const shout = await hooks(page, (s) => s.shout());
    expect(shout.id, NOTES[index]).toBe(who);
    expect(lines, NOTES[index]).toContain(shout.text);
    expect(await page.evaluate(() => window.__said.at(-1).text)).toBe(shout.text);
    // (a lone answer does not silence the room)
    expect(await hooks(page, (s) => s.rules.hushed(s.game))).toBe(false);
    // the card goes, and the next note can come up
    await pass(page, 9);
    await expect(page.locator('#noteCard')).toBeHidden();
    expect(await hooks(page, (s) => s.noteScene())).toBe(null);
  }
});

test('Steve’s crush on the teacher: the whole class turns to look at him and laughs, and then he says they are mean', async ({ page }) => {
  await fakeSpeech(page);
  await noShippedVoices(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await frames(page, 4);
  // (as they sit, most of them have their backs to him, or their sides)
  const before = await looksAt(page, 'steve');
  expect(Object.values(before).some((d) => d < 0.2)).toBe(true);
  await catchNote(page, CRUSH);
  await expect(page.locator('#log')).toContainText(UNFOLD + 'Steve wrote it, and it is about you. Every head in the room turns to find him.');
  const laughed = await laughs(page, 'laughBig');
  // the reading first
  await pass(page, 1);
  expect(await hooks(page, (s) => s.noteScene())).toBe(null);
  await pass(page, 3);
  // then the laugh: all of them, at him, wherever he is
  expect(await hooks(page, (s) => s.noteScene())).toEqual({ index: CRUSH, beat: 0, beats: 2 });
  expect(await laughs(page, 'laughBig')).toBe(laughed + 1);
  await frames(page);
  const during = await looksAt(page, 'steve');
  expect(Object.keys(during).sort()).toEqual(['benDover', 'dixieNormous', 'gabeIches', 'hughJass', 'mikeHunt', 'mikeOxlong', 'moeLester']);
  for (const [id, d] of Object.entries(during)) expect(d, id).toBeGreaterThan(0.45);
  // (he has not said anything yet, and nobody else is making a sound)
  expect((await hooks(page, (s) => s.shout()))?.id).not.toBe('steve');
  expect(await hooks(page, (s) => s.rules.hushed(s.game))).toBe(true);
  // when the laugh is over, his line
  await pass(page, 3);
  expect(await hooks(page, (s) => s.noteScene())).toEqual({ index: CRUSH, beat: 1, beats: 2 });
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'steve', text: 'You guys are so mean!' });
  expect(await page.evaluate(() => window.__said.at(-1).text)).toBe('You guys are so mean!');
  // and the period carries on: the class faces the front again
  await pass(page, 3);
  expect(await hooks(page, (s) => s.noteScene())).toBe(null);
  await hooks(page, async (s) => { for (let i = 0; i < 24; i++) await s.advance(250); });
  const after = await looksAt(page, 'steve');
  for (const id of Object.keys(before)) expect(Math.abs(after[id] - before[id]), id).toBeLessThan(0.3);
  await pass(page, 1);
  expect(await hooks(page, (s) => s.rules.hushed(s.game))).toBe(false);
});

test('they find him wherever he is: on the timeout chair, the class turns to the corner', async ({ page }) => {
  await fakeSpeech(page);
  await noShippedVoices(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  test.slow();
  await activate(page, 'steve');
  await hooks(page, (s) => { s.rules.discipline(s.game, 'steve', 'detention'); s.fastForward(0); });
  await expect(page.locator('#log')).toContainText('Steve gets a timeout');
  // (he walks to the corner and sits)
  await expect.poll(async () => {
    await hooks(page, async (s) => { for (let i = 0; i < 4; i++) await s.advance(500); });
    return (await hooks(page, (s) => s.timeout())).map((t) => t.id);
  }, { timeout: 90_000 }).toEqual(['steve']);
  const corner = await hooks(page, (s) => ({ x: s.world.students.steve.position.x, z: s.world.students.steve.position.z }));
  await catchNote(page, CRUSH);
  await pass(page, 4);
  expect(await hooks(page, (s) => s.noteScene())).toMatchObject({ index: CRUSH, beat: 0 });
  await frames(page);
  const during = await looksAt(page, 'steve');
  for (const [id, d] of Object.entries(during)) expect(d, id).toBeGreaterThan(0.45);
  // (and it is the corner they are looking at, not his empty desk)
  const now = await hooks(page, (s) => ({ x: s.world.students.steve.position.x, z: s.world.students.steve.position.z }));
  expect(Math.hypot(now.x - corner.x, now.z - corner.z)).toBeLessThan(0.3);
  await pass(page, 3.5);
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'steve', text: 'You guys are so mean!' });
});

test('Steve’s letter to Dixie: three seconds of nothing, she turns him down, he asks why, she tells him, and the class has a short laugh at him', async ({ page }) => {
  await fakeSpeech(page);
  await noShippedVoices(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
  await catchNote(page, LOVE);
  // she is the one caught with it, and it is to her
  await expect(page.locator('#log')).toContainText('You unfold the note Dixie Normous had just been handed and read it out. Steve wrote it, and it is for her. Nobody makes a sound.');
  const laughed = { small: await laughs(page, 'laughClass'), big: await laughs(page, 'laughBig') };
  const said = () => page.evaluate(() => window.__said.filter((l) => !l.text.startsWith('I love you Dixie')).map((l) => l.text));
  const scene = () => hooks(page, (s) => s.noteScene());
  // the reading; then the silence: three seconds in which nobody says a word, or laughs
  await pass(page, 5.5);
  expect(await scene()).toEqual({ index: LOVE, beat: 0, beats: 5 });
  await pass(page, 2.6);
  expect(await scene()).toMatchObject({ beat: 0 });
  expect(await said()).toEqual([]);
  expect(await hooks(page, (s) => s.shout())).toBe(null);
  expect(await hooks(page, (s) => s.rules.hushed(s.game))).toBe(true);
  expect(await laughs(page, 'laughClass')).toBe(laughed.small);
  // Dixie turns to him: "Ew! No!"
  const away = (await looksAt(page, 'steve')).dixieNormous;
  await pass(page, 0.6);
  expect(await scene()).toMatchObject({ beat: 1 });
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'dixieNormous', text: 'Ew! No!' });
  await frames(page);
  const turned = (await looksAt(page, 'steve')).dixieNormous;
  expect(turned).toBeGreaterThan(0.45);
  expect(turned).toBeGreaterThan(away + 0.3);
  // each line is said to its end before the next
  await pass(page, 1.5);
  expect(await scene()).toMatchObject({ beat: 2 });
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'steve', text: 'Why not?!' });
  await pass(page, 1.9);
  expect(await scene()).toMatchObject({ beat: 3 });
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'dixieNormous', text: 'Cus..... you’re chopped!' });
  expect(await said()).toEqual(['Ew! No!', 'Why not?!', 'Cus..... you’re chopped!']);
  expect(await laughs(page, 'laughClass')).toBe(laughed.small);
  // a short laugh from the class, at him
  await pass(page, 1.9);
  expect(await scene()).toMatchObject({ beat: 4 });
  expect(await laughs(page, 'laughClass')).toBe(laughed.small + 1);
  expect(await laughs(page, 'laughBig')).toBe(laughed.big);
  await frames(page);
  for (const [id, d] of Object.entries(await looksAt(page, 'steve'))) expect(d, id).toBeGreaterThan(0.45);
  // and class continues
  await pass(page, 2.3);
  expect(await scene()).toBe(null);
  await pass(page, 1);
  expect(await hooks(page, (s) => s.rules.hushed(s.game))).toBe(false);
  expect(await said()).toEqual(['Ew! No!', 'Why not?!', 'Cus..... you’re chopped!']);
});

test('with Steve out of the room his notes are not the ones that come up; and one of the scene sent out stops it where it is', async ({ page }) => {
  await fakeSpeech(page);
  await noShippedVoices(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await catchNote(page, LOVE);
  await pass(page, 5.5);
  await pass(page, 3.2);
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'dixieNormous', text: 'Ew! No!' });
  // he is sent to the principal before he can ask why
  await hooks(page, (s) => { s.game.students.steve.removed = true; });
  await pass(page, 2);
  expect(await hooks(page, (s) => s.noteScene())).toBe(null);
  expect(await page.evaluate(() => window.__said.map((l) => l.text))).not.toContain('Why not?!');
  await pass(page, 8);
  // from now on, whatever the draw, the note is one whose author is there
  for (const index of [0, 2, 5, 6, 7]) {
    await activate(page, 'dixieNormous', 40);
    await hooks(page, (s, v) => {
      const random = Math.random;
      Math.random = () => v;
      try {
        s.rules.discipline(s.game, 'dixieNormous', 'read');
        s.fastForward(0);
      } finally {
        Math.random = random;
      }
    }, (index + 0.5) / 8);
    const note = (await hooks(page, (s) => s.aside())).note;
    expect(note.author).not.toBe('steve');
    expect(note.target).toBeUndefined();
    await pass(page, 16);
  }
});

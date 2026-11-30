import { test, expect } from '@playwright/test';
import { faceStudent, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// Hangman with the class (src/hangman.js): next on the plan after Steve's solo. The teacher types
// a word, draws it up on the chalkboard, and calls on the hands that go up.

const hangman = (page) => hooks(page, (s) => s.hangman());

// Lets `seconds` of play pass, half a second to a frame (frames are slow to draw in the tests).
function play(page, seconds) {
  return hooks(page, async (s, n) => {
    for (let i = 0; i < n; i++) await s.advance(500);
  }, Math.round(seconds * 2));
}

// Every name called and answered; the dice loaded, so the commonest letter is always the guess.
async function attendanceDone(page) {
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    s.hangmanLuck(() => 0);
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.attendance.callReadyAt = 0;
  });
}

// Plays on until a hand is up, and stands the teacher in front of whoever it belongs to.
async function faceAHand(page) {
  await expect.poll(async () => {
    await play(page, 0.5);
    return (await hangman(page)).hands.length;
  }, { timeout: 60_000 }).toBeGreaterThan(0);
  const id = (await hangman(page)).hands[0];
  await faceStudent(page, id);
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'guess', id });
  return id;
}

// How far up or down each student in their own seat is looking: the height of the way their head points.
const headings = (page) => hooks(page, (s) => Object.fromEntries(s.game.roster.filter((r) => !s.game.students[r.id].removed && !s.game.students[r.id].detained).map((r) => [r.id, s.headForward(r.id)[1]])));

const nameOf = (page, id) => hooks(page, (s, who) => s.game.roster.find((r) => r.id === who).name, id);
const boardPaints = (page) => hooks(page, (s) => s.scene.getObjectByName('chalkboard').material.map.version);

test.beforeEach(async ({ page }) => {
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
});

test('with no solo to wait for, the plan asks for a word; the teacher draws it up, calls on hands, and the man is hanged', async ({ page }) => {
  test.slow();
  const box = page.locator('#hangmanBox'), word = page.locator('#hangmanWord'), pill = page.locator('#showPill');
  expect((await hangman(page)).stage).toBe('off');
  await expect(box).toBeHidden();
  await attendanceDone(page);

  // while Steve's solo is still to come, hangman waits its turn
  await play(page, 4);
  await expect(pill).toContainText('Steve’s flute solo');
  expect((await hangman(page)).stage).toBe('off');
  // ...and when there is never going to be one (he is in detention), it is next
  await hooks(page, (s) => { s.game.students.steve.detained = true; });
  await play(page, 4);
  expect((await hangman(page)).stage).toBe('ask');
  await expect(pill).toHaveText('Next on the lesson plan: hangman with the class. What’s the hangman word? Press Enter and type it.');
  await expect(page.locator('#log')).toContainText('Next on the lesson plan: hangman.');
  await expect(box).toBeVisible();
  await expect(word).not.toBeFocused();

  // Enter starts typing. The keys typed are letters, not the game's controls: nobody walks anywhere
  const stood = await hooks(page, (s) => ({ x: s.player.x, z: s.player.z }));
  await page.keyboard.press('Enter');
  await expect(word).toBeFocused();
  await page.keyboard.type('was d2');
  await play(page, 1);
  expect(await hooks(page, (s) => ({ x: s.player.x, z: s.player.z }))).toEqual(stood);
  // a word is one word: nothing but letters, three to fourteen of them, and no spaces
  await page.keyboard.press('Enter');
  await play(page, 0.5);
  await expect(pill).toHaveText('Letters only: no numbers or symbols. What’s the hangman word?');
  await word.fill('hot dog');
  await page.keyboard.press('Enter');
  await play(page, 0.5);
  await expect(pill).toHaveText('One word only: no spaces. What’s the hangman word?');
  await word.fill('ox');
  await page.keyboard.press('Enter');
  await play(page, 0.5);
  await expect(pill).toHaveText('Too short: it needs at least 3 letters.');
  await word.fill('abcdefghijklmno');
  await page.keyboard.press('Enter');
  await play(page, 0.5);
  await expect(pill).toHaveText('Too long: 14 letters at most.');
  expect(await hangman(page)).toMatchObject({ stage: 'ask', word: null });
  await word.fill('');
  await page.keyboard.type('fuzz');
  await page.keyboard.press('Enter');
  await play(page, 0.5);
  expect(await hangman(page)).toMatchObject({ stage: 'toBoard', word: 'FUZZ', shown: [null, null, null, null] });
  await expect(box).toBeHidden();
  await expect(word).toHaveValue('');
  await expect(pill).toHaveText('Now go to the chalkboard and draw it up (E).');
  // the class has not been shown it
  await expect(lastLog(page)).toHaveText('You have your word: 4 letters. Nobody has seen it.');
  await expect(page.locator('#log')).not.toContainText(/fuzz/i);

  // from the back of the room there is nothing to draw on; at the board there is
  await hooks(page, async (s) => { s.lookAt(0, 1.7, -6.2, 0, 2); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context()?.kind)).not.toBe('board');
  await hooks(page, async (s) => { s.lookAt(1.2, 1.7, -6.2, 1.2, -4.4); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'board', id: '' });
  await expect(page.locator('#prompt')).toHaveText('EDraw it up');
  const paints = await boardPaints(page);
  await page.keyboard.press('e');
  expect(await hangman(page)).toMatchObject({ stage: 'drawing', marks: 9 }); // the title, four strokes of gallows, four dashes
  expect(await hooks(page, (s) => s.audio.cues().at(-1))).toBe('chalkDraw');
  await expect(lastLog(page)).toHaveText('You chalk up a gallows and 4 dashes.');
  await play(page, 1);
  // it goes up stroke by stroke: the board is painted again and again as the chalk moves
  const during = await boardPaints(page);
  expect(during).toBeGreaterThan(paints);
  expect((await hangman(page)).stage).toBe('drawing');
  await play(page, 1.5);
  expect((await hangman(page)).stage).toBe('playing');
  expect(await boardPaints(page)).toBeGreaterThan(during);
  await expect(pill).toHaveText('Ask the class for letters. When a hand goes up, look at that student and press E, or say their name.');
  expect(await hooks(page, (s) => s.context()?.kind)).not.toBe('board');

  // a hand goes up; looked at, that student can be called on, and says a letter
  const first = await faceAHand(page);
  await expect(page.locator('#prompt')).toHaveText('ECall on ' + await nameOf(page, first));
  await page.keyboard.press('e');
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: first, text: 'Is there a letter E?' });
  expect((await page.evaluate(() => window.__said)).at(-1).text).toBe('Is there a letter E?');
  expect(await hangman(page)).toMatchObject({ hands: [], said: { id: first, letter: 'E' }, misses: [] });
  await expect(lastLog(page)).toHaveText(`You call on ${await nameOf(page, first)}.`);
  // a moment later it is chalked up: not in the word, so into the row of misses, and the man gets his head
  const headsUp = await headings(page);
  expect((await hangman(page)).groans).toBe(0);
  await play(page, 1.2);
  // (nobody groans yet: the letter and the man's head are still being chalked, and the class is watching)
  expect(await hangman(page)).toMatchObject({ said: null, tried: ['E'], misses: ['E'], marks: 11, shown: [null, null, null, null], groans: 0 });
  await expect(lastLog(page)).toHaveText('No E. The man gets another piece.');
  expect(await hooks(page, (s) => s.audio.cues().at(-1))).toBe('chalk');
  const watching = await headings(page);
  for (const id of Object.keys(headsUp)) expect(watching[id], id + ' is still looking at the board').toBeGreaterThan(headsUp[id] - 0.1);
  // ...and once it is on the board the class groans at it (the recording), and deflates: every
  // head in the room drops for as long as the groan lasts
  await play(page, 1);
  expect((await hangman(page)).groans).toBe(1);
  expect(await hooks(page, (s) => s.audio.cues().slice(-2))).toEqual(['chalk', 'aww']);
  expect((await hangman(page)).groan).toBeGreaterThan(0);
  const slumped = await headings(page);
  for (const id of Object.keys(headsUp)) expect(slumped[id], id + ' hangs their head').toBeLessThan(headsUp[id] - 0.25);
  // then they sit up again
  await play(page, 2);
  expect((await hangman(page)).groan).toBe(0);
  const recovered = await headings(page);
  for (const id of Object.keys(headsUp)) expect(recovered[id], id + ' sits up again').toBeGreaterThan(slumped[id] + 0.25);

  // the next one is called on by name (the call key, looking at them, says it): that is no shout across the room
  const second = await faceAHand(page);
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await page.keyboard.press('q');
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: second, text: 'Is there a letter T?' });
  await expect(page.locator('#log')).not.toContainText('jumps');
  await play(page, 1.5);
  expect((await hangman(page)).misses).toEqual(['E', 'T']);

  // four more wrong ones, and that is all of him
  for (const letter of ['A', 'O', 'I', 'N']) {
    expect((await hangman(page)).stage).toBe('playing');
    await faceAHand(page);
    await page.keyboard.press('e');
    expect((await hooks(page, (s) => s.shout())).text).toBe(`Is there a letter ${letter}?`);
    await play(page, 1.5);
  }
  // (the last wrong letter sinks in like the others)
  await play(page, 1);
  const lost = await hangman(page);
  expect(lost).toMatchObject({ stage: 'lost', misses: ['E', 'T', 'A', 'O', 'I', 'N'], hands: [], shown: [null, null, null, null] });
  expect(lost.marks).toBe(9 + 6 * 2 + 4); // every miss and its piece of the man, and the word filled in for them
  // a groan for every wrong guess, the last one included (and no second one for losing)
  expect(lost.groans).toBe(6);
  expect(await hooks(page, (s) => s.audio.cues().slice(-2))).toEqual(['chalk', 'aww']);
  await expect(pill).toHaveText('The man is hanged. It was FUZZ.');
  await expect(lastLog(page)).toHaveText('The man is hanged. The word was FUZZ.');
  // somebody says what they thought it was
  await play(page, 2);
  expect((await hooks(page, (s) => s.shout())).text).toBe('I thought it was “BUTTS”.');

  // a little later the board is as the regular teacher left it, and the lesson goes on
  await play(page, 6);
  expect(await hangman(page)).toMatchObject({ stage: 'wiped', marks: 0 });
  await expect(pill).toHaveText('The board is wiped clean. Back to the lesson.');
  await expect(page.locator('#log')).toContainText('You wipe the board.');
  await play(page, 6);
  expect((await hangman(page)).stage).toBe('done');
  await expect(pill).toBeHidden();
  // the period went on underneath the whole time
  expect(await hooks(page, (s) => ({ running: s.running, phase: s.game.phase, show: !!s.desk().seated }))).toEqual({ running: true, phase: 'lesson', show: false });

  // a new period: nothing on the plan yet
  await page.keyboard.press('Escape');
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused);
  expect(await hangman(page)).toMatchObject({ stage: 'off', word: null, marks: 0 });
  await expect(box).toBeHidden();
});

test('after Steve’s solo the class plays hangman, and gets the word', async ({ page }) => {
  test.slow();
  const pill = page.locator('#showPill');
  await attendanceDone(page);
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => s.solo().stage)).toBe('offer');

  // the solo: called up with the call key, watched from the chair, and played through
  await faceStudent(page, 'steve');
  await page.keyboard.press('q');
  expect(await hooks(page, (s) => s.solo().stage)).toBe('coming');
  await expect.poll(async () => {
    await play(page, 1);
    const p = await hooks(page, (s) => s.world.students.steve.position);
    return Math.hypot(p.x - 0.4, p.z - -4.55) < 0.05;
  }, { timeout: 90_000 }).toBe(true);
  await hooks(page, async (s) => { s.lookAt(-3.15, 0.8, -5.47, -1.9, -5.3); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context()?.kind)).toBe('chair');
  await page.keyboard.press('e');
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => s.solo().stage)).toBe('play');
  expect((await hangman(page)).stage).toBe('off');
  expect((await hooks(page, (s) => s.runSolo('done'))).stage).toBe('done');
  await hooks(page, (s) => s.advance(200));
  await expect(pill).toBeHidden();

  // ...and then, a moment later, the next thing on the plan
  await play(page, 3);
  expect((await hangman(page)).stage).toBe('ask');
  await expect(pill).toContainText('What’s the hangman word?');
  await page.keyboard.press('Enter');
  await expect(page.locator('#hangmanWord')).toBeFocused();
  await page.keyboard.type('Tea');
  await page.keyboard.press('Enter');
  await play(page, 0.5);
  expect(await hangman(page)).toMatchObject({ stage: 'toBoard', word: 'TEA' });

  // up out of the chair and over to the board
  await page.keyboard.press('e');
  await hooks(page, async (s) => { s.lookAt(-0.5, 1.7, -6.2, -0.5, -4.5); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => ({ seated: s.desk().seated, kind: s.context()?.kind }))).toEqual({ seated: false, kind: 'board' });
  await page.keyboard.press('e');
  await play(page, 2.5);
  expect(await hangman(page)).toMatchObject({ stage: 'playing', marks: 8 });

  // Steve, sauce and all, is as likely to have a guess as anybody
  // the first hand has nothing useful to say (the dice are loaded the other way for this one)
  const joker = await faceAHand(page);
  await hooks(page, (s) => s.hangmanLuck(() => 0.99));
  await page.keyboard.press('e');
  await hooks(page, (s) => s.hangmanLuck(() => 0));
  const useless = await hooks(page, (s) => s.shout());
  expect(useless.id).toBe(joker);
  expect(useless.text).not.toMatch(/letter/);
  expect((await hangman(page)).said).toMatchObject({ id: joker, letter: null });
  await play(page, 1.5);
  expect(await hangman(page)).toMatchObject({ tried: [], misses: [], marks: 8, said: null });
  await expect(lastLog(page)).toHaveText(`${await nameOf(page, joker)} was no help.`);

  // then three right ones, each chalked into its place
  for (const [letter, shown] of [['E', [null, 'E', null]], ['T', ['T', 'E', null]]]) {
    await faceAHand(page);
    await page.keyboard.press('e');
    expect((await hooks(page, (s) => s.shout())).text).toBe(`Is there a letter ${letter}?`);
    await play(page, 1.5);
    expect(await hangman(page)).toMatchObject({ stage: 'playing', shown, misses: [] });
    await expect(lastLog(page)).toHaveText(`${letter} is in it. You chalk it in.`);
  }
  await faceAHand(page);
  await page.keyboard.press('e');
  await play(page, 1.5);
  expect(await hangman(page)).toMatchObject({ stage: 'won', shown: ['T', 'E', 'A'], misses: [], hands: [], marks: 11 });
  expect(await hooks(page, (s) => s.audio.cues().at(-1))).toBe('cheer');
  await expect(pill).toHaveText('They got it: TEA!');
  await expect(lastLog(page)).toHaveText('The class got it: TEA!');
  await play(page, 8);
  expect((await hangman(page)).stage).toBe('wiped');
  await expect(pill).toHaveText('The board is wiped clean. Back to the lesson.');
});

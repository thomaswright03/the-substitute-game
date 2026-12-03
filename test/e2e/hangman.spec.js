import { test, expect } from '@playwright/test';
import { faceStudent, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, shippedVoices, startRound } from './helpers.js';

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
// `inOne`: whether the game to come is one where the first student called on gets the whole word
// (one game in three is, by the toss of a coin: the coin is loaded too).
async function attendanceDone(page, inOne = false) {
  await freezeRandomness(page);
  await hooks(page, (s, heads) => {
    s.holdTime();
    s.hangmanLuck(() => 0);
    s.hangmanCoin(() => (heads ? 0 : 0.99));
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.attendance.callReadyAt = 0;
  }, inOne);
}

// From here on nobody new starts acting up (the lesson has begun: the rules have set their clock
// for it), so that who is playing hangman is the same from one end of a test to the other.
const classBehaves = (page) => hooks(page, (s) => {
  if (s.game.phase !== 'lesson') throw new Error('the lesson has not begun');
  s.game.spawnTimer = Infinity;
});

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

// Lets `seconds` pass a tenth of a second to a frame: for watching something as it happens.
function watch(page, seconds) {
  return hooks(page, async (s, n) => {
    for (let i = 0; i < n; i++) await s.advance(100);
  }, Math.round(seconds * 10));
}

// The sounds of the game of hangman so far, oldest first (whatever else is going on in the period
// makes sounds of its own: the man outside the window fires his pistol when he likes).
const heard = (page) => hooks(page, (s) => s.audio.cues().filter((cue) => ['chalk', 'chalkDraw', 'aww', 'cheer', 'sadTrombone'].includes(cue)));

// Where each student's head is: how high, and how far along the room from the middle of their own seat.
const heads = (page) => hooks(page, (s) => Object.fromEntries(s.game.roster.filter((r) => !s.game.students[r.id].removed && !s.game.students[r.id].detained).map((r) => {
  const head = s.world.students[r.id].userData.headWorld;
  return [r.id, { y: head.y, aside: head.x - [-2.98, -0.99, 0.99, 2.98][s.game.seats[r.id].col] }];
})));

// How far apart the hands of two who are high-fiving are: the one on the left's right hand, and the other's left.
const handsApart = (page, left, right) => hooks(page, (s, [a, b]) => {
  const at = (id, wrist) => s.world.students[id].userData.parts.joints[wrist].matrixWorld.elements.slice(12, 15);
  const p = at(a, 'WristR'), q = at(b, 'WristL');
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}, [left, right]);

const pencilOut = (page, id) => hooks(page, (s, who) => !!s.world.students[who].getObjectByName('pencil-thrown')?.visible, id);
const count = (poses, pose) => Object.values(poses).filter((p) => p === pose).length;

// The plan asks for a word (Steve is in detention: there is no solo to wait for); the teacher
// types it, and draws it up at the board.
async function drawUp(page, text, inOne = false) {
  await attendanceDone(page, inOne);
  await play(page, 1);
  await classBehaves(page);
  await hooks(page, (s) => { s.game.students.steve.detained = true; });
  await play(page, 4);
  expect((await hangman(page)).stage).toBe('ask');
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await play(page, 0.5);
  await hooks(page, async (s) => { s.lookAt(1.2, 1.7, -6.2, 1.2, -4.4); await s.advance(100); await s.advance(100); });
  await page.keyboard.press('e');
  await play(page, 2.5);
  expect((await hangman(page)).stage).toBe('playing');
}

const nameOf = (page, id) => hooks(page, (s, who) => s.game.roster.find((r) => r.id === who).name, id);
const boardPaints = (page) => hooks(page, (s) => s.scene.getObjectByName('chalkboard').material.map.version);

// For the test of a guess said from recordings: every student has "Is there a letter" and the
// letter E (any sound will do for a test), and nobody has any other letter.
const STUDENT_IDS = ['dixieNormous', 'benDover', 'moeLester', 'steve', 'hughJass', 'mikeHunt', 'gabeIches', 'mikeOxlong'];
const RECORDED = Object.fromEntries(STUDENT_IDS.flatMap((id) => [[`en/${id}/guessLead.0`, 'en/steve/talk.0.mp3'], [`en/${id}/letter.E`, 'en/steve/talk.1.mp3']]));

test.beforeEach(async ({ page }, testInfo) => {
  // (every other test here is of the game as it is with no recording of a guess: the class's
  // guesses are all recorded now, and would otherwise never reach the fallback voice these tests listen to)
  if (testInfo.title.includes('own recordings')) await shippedVoices(page, RECORDED);
  else await noShippedVoices(page);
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
  await classBehaves(page);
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
  expect((await heard(page)).at(-1)).toBe('chalkDraw');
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
  expect((await heard(page)).at(-1)).toBe('chalk');
  const watching = await headings(page);
  for (const id of Object.keys(headsUp)) expect(watching[id], id + ' is still looking at the board').toBeGreaterThan(headsUp[id] - 0.1);
  expect((await hangman(page)).reaction).toBeNull();
  // ...and once it is on the board the class groans at it (the recording), and deflates, each
  // their own way, for as long as the groan lasts: a head down on the desk, a face in a hand, a
  // slump in the chair; and one or two throw their arms up at the ceiling
  await play(page, 1);
  expect((await hangman(page)).groans).toBe(1);
  expect((await heard(page)).slice(-2)).toEqual(['chalk', 'aww']);
  const groaning = await hangman(page);
  expect(groaning.groan).toBeGreaterThan(0);
  expect(groaning.reaction.moment).toBe('miss');
  expect(groaning.reactions).toEqual({ hit: 0, won: 0, miss: 1, lost: 0 });
  const took = groaning.reaction.poses;
  expect(Object.keys(took).sort()).toEqual(Object.keys(headsUp).sort());
  expect(groaning.reacting.sort()).toEqual(Object.keys(headsUp).sort());
  expect(count(took, 'despair')).toBe(2);
  for (const pose of ['headDesk', 'facepalm', 'deflated']) expect(count(took, pose), pose).toBeGreaterThan(0);
  const slumped = await headings(page);
  for (const id of Object.keys(headsUp)) {
    if (took[id] === 'despair') expect(slumped[id], id + ' looks at the ceiling').toBeGreaterThan(headsUp[id] + 0.25);
    else expect(slumped[id], id + ' hangs their head').toBeLessThan(headsUp[id] - 0.25);
  }
  // (the ones with their heads on their desks have them a good way down)
  const seated = await heads(page);
  // then they sit up again
  await play(page, 2);
  expect(await hangman(page)).toMatchObject({ groan: 0, reacting: [] });
  const recovered = await headings(page);
  for (const id of Object.keys(headsUp)) expect(Math.abs(recovered[id] - slumped[id]), id + ' sits up again').toBeGreaterThan(0.25);
  const sittingUp = await heads(page);
  for (const id of Object.keys(took)) if (took[id] === 'headDesk') expect(seated[id].y, id + '’s head was down on the desk').toBeLessThan(sittingUp[id].y - 0.08);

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
  expect((await heard(page)).slice(-2)).toEqual(['chalk', 'aww']);
  await expect(pill).toHaveText('The man is hanged. It was FUZZ.');
  // (the checklist ticks hangman off in the same moment, on the line after it)
  await expect(page.locator('#log')).toContainText('The man is hanged. The word was FUZZ.');
  // ...but they take it harder than a wrong letter: heads go down onto desks and into hands,
  // and somebody throws their pencil down
  expect(lost.reactions).toEqual({ hit: 0, won: 0, miss: 5, lost: 1 });
  expect(lost.reaction.moment).toBe('lost');
  const beaten = lost.reaction.poses;
  expect(Object.keys(beaten).sort()).toEqual(Object.keys(headsUp).sort());
  expect(count(beaten, 'pencilDown')).toBe(1);
  expect(count(beaten, 'headDesk')).toBeGreaterThanOrEqual(3);
  expect(count(beaten, 'facepalm')).toBeGreaterThanOrEqual(1);
  const thrower = Object.keys(beaten).find((id) => beaten[id] === 'pencilDown');
  expect(await pencilOut(page, thrower)).toBe(true);
  // nobody has anything to say about it (the wisecrack about what they thought it was is gone,
  // and the arms thrown up that went with it): nothing has been said since the last guess
  await play(page, 2);
  expect(count(beaten, 'despair')).toBe(0);
  const spoken = await page.evaluate(() => window.__said.map((u) => u.text));
  expect(spoken.at(-1)).toMatch(/^(Is there a letter [A-Z]\?|[A-Z]!|I’ll say [A-Z]\.|Um… [A-Z]\?)$/);
  expect(spoken.filter((text) => /thought|sure it was|Wasn’t it|I had/.test(text))).toEqual([]);
  // ...and a trombone has the last word (after the groan, never on top of it)
  await play(page, 1);
  expect((await heard(page)).slice(-3)).toEqual(['chalk', 'aww', 'sadTrombone']);
  // the class is down for all of it: well after a wrong letter's slump would have been over
  await play(page, 2);
  expect((await hangman(page)).reacting.sort()).toEqual(Object.keys(headsUp).sort());
  const down = await headings(page);
  for (const id of Object.keys(beaten)) if (beaten[id] !== 'despair') expect(down[id], id + ' is still down').toBeLessThan(headsUp[id] - 0.25);
  expect(await pencilOut(page, thrower)).toBe(true);
  // then they sit up (the pencil is picked up again), with the game still on the board
  await play(page, 3);
  expect(await hangman(page)).toMatchObject({ stage: 'lost', reacting: [], groans: 6 });
  expect(await pencilOut(page, thrower)).toBe(false);
  const over = await headings(page);
  for (const id of Object.keys(beaten)) expect(Math.abs(over[id] - headsUp[id]), id + ' has sat up').toBeLessThan(0.2);
  expect((await heard(page)).at(-1)).toBe('sadTrombone');

  // a little later the board is as the regular teacher left it, and the lesson goes on
  await play(page, 3);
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
  await classBehaves(page);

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
  // (he waits a second and a half after the teacher sits down before he starts)
  expect((await hooks(page, (s) => s.runSolo('play', 2))).stage).toBe('play');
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

  const everybody = Object.keys(await heads(page)).sort();
  expect(everybody).toHaveLength(8);

  // then three right ones, each chalked into its place
  // the first: once it is chalked in, the class is pleased with itself. A quick cheer, and a
  // little celebration each (a fist pump, a bounce, a clap), one starting after another
  await faceAHand(page);
  await page.keyboard.press('e');
  expect((await hooks(page, (s) => s.shout())).text).toBe('Is there a letter E?');
  await play(page, 0.5);
  /** @type {number[]} */
  const joining = [];
  await expect.poll(async () => {
    await watch(page, 0.1);
    const now = await hangman(page);
    if (now.reactions.hit === 1) joining.push(now.reacting.length);
    return joining.length;
  }, { timeout: 300_000, intervals: [0] }).toBeGreaterThanOrEqual(6);
  expect(joining[0], 'they do not all start on the same beat').toBeLessThan(8);
  expect(Math.max(...joining)).toBe(8);
  const pleased = await hangman(page);
  expect(pleased).toMatchObject({ stage: 'playing', shown: [null, 'E', null], misses: [], groans: 0, reactions: { hit: 1, won: 0, miss: 0, lost: 0 } });
  expect(pleased.reaction.moment).toBe('hit');
  expect(Object.keys(pleased.reaction.poses).sort()).toEqual(everybody);
  for (const pose of ['pump', 'bounce', 'clap']) expect(count(pleased.reaction.poses, pose), pose).toBeGreaterThanOrEqual(2);
  expect((await heard(page)).slice(-2)).toEqual(['chalk', 'cheer']);
  await expect(lastLog(page)).toHaveText('E is in it. You chalk it in.');
  // (nobody is out of their seat for it, and nothing comes off the board)
  expect(pleased.confetti.pieces).toBe(0);
  // ...and it is over in a moment
  await play(page, 2);
  expect((await hangman(page)).reacting).toEqual([]);
  // the second, the same again
  await faceAHand(page);
  await page.keyboard.press('e');
  expect((await hooks(page, (s) => s.shout())).text).toBe('Is there a letter T?');
  await play(page, 1.5);
  expect(await hangman(page)).toMatchObject({ stage: 'playing', shown: ['T', 'E', null], misses: [], reactions: { hit: 2, won: 0, miss: 0, lost: 0 } });
  expect((await hangman(page)).reacting.sort()).toEqual(everybody);
  expect((await heard(page)).slice(-4)).toEqual(['chalk', 'cheer', 'chalk', 'cheer']);
  await expect(lastLog(page)).toHaveText('T is in it. You chalk it in.');
  await play(page, 2);
  expect((await hangman(page)).reacting).toEqual([]);
  const sitting = await heads(page);
  await faceAHand(page);
  await page.keyboard.press('e');
  // the last one: when it is on the board, the whole cheer; the class is out of its seats with
  // its arms up, jumping, and the board throws confetti
  await play(page, 0.5);
  await expect.poll(async () => {
    await watch(page, 0.1);
    return (await hangman(page)).reactions.won;
  }, { timeout: 300_000, intervals: [0] }).toBe(1);
  const solved = await hangman(page);
  expect(solved).toMatchObject({ stage: 'won', shown: ['T', 'E', 'A'], misses: [], hands: [], marks: 11, reactions: { hit: 2, won: 1, miss: 0, lost: 0 } });
  expect((await heard(page)).slice(-2)).toEqual(['chalk', 'cheer']);
  await expect(pill).toHaveText('They got it: TEA!');
  // (the checklist ticks hangman off in the same moment, on the line after it)
  await expect(page.locator('#log')).toContainText('The class got it: TEA!');
  const joy = solved.reaction.poses;
  expect(solved.reaction.moment).toBe('won');
  expect(Object.keys(joy).sort()).toEqual(everybody);
  expect(count(joy, 'highFive')).toBe(4);
  expect(count(joy, 'jump')).toBe(4);
  // ...a few of them high-five the neighbour beside them: their hands meet in the aisle between
  await watch(page, 0.8);
  const fivers = everybody.filter((id) => joy[id] === 'highFive');
  const seatOf = await hooks(page, (s) => ({ ...s.game.seats }));
  let met = 0;
  for (const id of fivers) {
    const other = fivers.find((o) => seatOf[o].row === seatOf[id].row && seatOf[o].col === seatOf[id].col + 1);
    if (!other) continue;
    met++;
    expect(await handsApart(page, id, other), `${id} and ${other}`).toBeLessThan(0.2);
  }
  expect(met).toBe(2);
  const upNow = await heads(page);
  for (const id of everybody) {
    expect(upNow[id].y, id + ' is on their feet').toBeGreaterThan(sitting[id].y + 0.2);
    expect(Math.abs(upNow[id].aside), id + ' is beside their chair').toBeGreaterThan(0.3);
  }
  // (the tests draw the game the cheap way, and there is less of it then: 60 pieces, not 170)
  const burst = (await hangman(page)).confetti;
  expect(burst.pieces).toBe(60);
  expect(burst.flying).toBe(60);
  expect(burst.highest).toBeGreaterThan(2);
  // (they jump: over the next half second and more, every one of them goes up and comes down)
  const range = Object.fromEntries(everybody.map((id) => [id, { low: upNow[id].y, high: upNow[id].y }]));
  for (let i = 0; i < 6; i++) {
    await watch(page, 0.1);
    const now = await heads(page);
    for (const id of everybody) range[id] = { low: Math.min(range[id].low, now[id].y), high: Math.max(range[id].high, now[id].y) };
  }
  for (const id of everybody) expect(range[id].high - range[id].low, id + ' jumps').toBeGreaterThan(0.06);
  // it lasts as long as the cheer does; then they sit back down, and the last of the confetti lies where it fell
  await play(page, 2);
  expect((await hangman(page)).reacting.sort()).toEqual(everybody);
  await play(page, 2.5);
  const after = await hangman(page);
  expect(after.reacting).toEqual([]);
  expect(after.confetti.pieces).toBe(60);
  expect(after.confetti.flying).toBeLessThan(burst.flying);
  const satDown = await heads(page);
  for (const id of everybody) {
    expect(Math.abs(satDown[id].y - sitting[id].y), id + ' is back in their seat').toBeLessThan(0.06);
    expect(Math.abs(satDown[id].aside - sitting[id].aside)).toBeLessThan(0.06);
  }
  // ...and is gone before the board is wiped
  await play(page, 2.5);
  expect((await hangman(page)).confetti.pieces).toBe(0);
  expect((await hangman(page)).stage).toBe('wiped');
  await expect(pill).toHaveText('The board is wiped clean. Back to the lesson.');
});

test('whatever the dice, a student called on says a letter and nothing else: nobody has a wisecrack in place of a guess', async ({ page }) => {
  test.slow();
  await drawUp(page, 'fuzzy');
  // (the dice loaded the way that used to get a joke out of them)
  await hooks(page, (s) => s.hangmanLuck(() => 0.99));
  const said = [];
  for (let i = 0; i < 3; i++) {
    const id = await faceAHand(page);
    await page.keyboard.press('e');
    const now = await hooks(page, (s) => ({ shout: s.shout(), said: s.hangman().said }));
    expect(now.shout.id).toBe(id);
    expect(now.said.letter).toMatch(/^[A-Z]$/);
    expect(now.shout.text).toBe(`Um… ${now.said.letter}?`);
    said.push(now.said.letter);
    await play(page, 3);
  }
  expect(new Set(said).size).toBe(3);
  expect((await hangman(page)).tried).toEqual(said);
  await expect(page.locator('#log')).not.toContainText('was no help');
});

test('in a game that is got in one, the first student called on spells out the whole word, every letter of it is chalked in, and the class is out of its seats', async ({ page }) => {
  test.slow();
  await drawUp(page, 'tea', true);
  expect(await hangman(page)).toMatchObject({ stage: 'playing', inOne: true, tried: [], misses: [] });
  const sitting = await heads(page);
  const everybody = Object.keys(sitting).sort();
  const first = await faceAHand(page);
  await page.keyboard.press('e');
  // the whole word, a letter at a time (in the fallback voice here: with their own recordings of
  // the letters it is those, one after another)
  const guess = await hooks(page, (s) => ({ shout: s.shout(), now: s.hangman(), aloud: window.__said.at(-1).text }));
  expect(guess.shout).toEqual({ id: first, text: 'T-E-A!' });
  expect(guess.aloud).toBe('T-E-A!');
  expect(guess.now).toMatchObject({ stage: 'playing', inOne: false, hands: [], said: { id: first, letter: null }, tried: [], marks: 8 });
  // (they are given long enough to spell it: 0.9 s, and 0.4 s more for each letter after the first)
  expect(guess.now.said.in).toBeCloseTo(1.7, 5);
  await play(page, 1.5);
  expect((await hangman(page)).stage).toBe('playing');
  // then it is on the board, all of it, and that is the game: no misses, nothing else guessed
  await expect.poll(async () => {
    await watch(page, 0.1);
    return (await hangman(page)).reactions.won;
  }, { timeout: 300_000, intervals: [0] }).toBe(1);
  const solved = await hangman(page);
  expect(solved).toMatchObject({ stage: 'won', shown: ['T', 'E', 'A'], tried: ['T', 'E', 'A'], misses: [], hands: [], marks: 11, reactions: { hit: 0, won: 1, miss: 0, lost: 0 } });
  expect(await heard(page)).toEqual(['chalkDraw', 'chalk', 'cheer']);
  const log = await page.evaluate(() => [...document.querySelectorAll('#log div')].map((d) => d.textContent));
  expect(log).toContain(`${await nameOf(page, first)} gets it in one: TEA!`);
  expect(log).toContain('The class got it: TEA!');
  expect(log.filter((line) => / is in it\. You chalk it in\./.test(line))).toEqual([]);
  // the celebration is the one for getting the word: everybody up beside their desk, and confetti
  expect(solved.reaction.moment).toBe('won');
  expect(Object.keys(solved.reaction.poses).sort()).toEqual(everybody);
  await watch(page, 0.8);
  const upNow = await heads(page);
  for (const id of everybody) expect(upNow[id].y, id + ' is on their feet').toBeGreaterThan(sitting[id].y + 0.2);
  expect((await hangman(page)).confetti.flying).toBeGreaterThan(0);
});

test('with less motion wanted, the class celebrates in its seats: hands up, nobody jumping, no confetti', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drawUp(page, 'tea');
  const sitting = await heads(page);
  const everybody = Object.keys(sitting).sort(); // (all but Steve, who is in detention)
  expect(everybody).toHaveLength(7);

  for (const moment of ['hit', 'hit', 'won']) {
    await faceAHand(page);
    await page.keyboard.press('e');
    await play(page, 2);
    const now = await hangman(page);
    expect(now.reaction.moment).toBe(moment);
    expect(Object.keys(now.reaction.poses).sort()).toEqual(everybody);
    expect([...new Set(Object.values(now.reaction.poses))]).toEqual(['handsUp']);
    expect((await heard(page)).at(-1)).toBe('cheer');
    // nobody has left their seat, and nothing has come off the board
    const where = await heads(page);
    for (const id of everybody) {
      expect(Math.abs(where[id].y - sitting[id].y), id + ' is sitting').toBeLessThan(0.08);
      expect(Math.abs(where[id].aside - sitting[id].aside)).toBeLessThan(0.08);
    }
    expect(now.confetti).toMatchObject({ pieces: 0, flying: 0 });
  }
  // the hands are up for as long as the cheer lasts
  const won = await hangman(page);
  expect(won).toMatchObject({ stage: 'won', shown: ['T', 'E', 'A'], reactions: { hit: 2, won: 1, miss: 0, lost: 0 } });
  expect(won.reacting.sort()).toEqual(everybody);
  await play(page, 5);
  expect((await hangman(page)).reacting).toEqual([]);
  expect((await hangman(page)).confetti.bursts).toBe(0);
});

test('a guess is said from the student’s own recordings when they have both parts of it (what comes before the letter, and the letter), and by the speech voice when they do not', async ({ page }) => {
  test.slow();
  await drawUp(page, 'tea');
  const said = () => page.evaluate(() => window.__said.length);
  const before = await said();
  // "Is there a letter" and "E" are both recorded: the two are played as one line, and the speech voice says nothing
  const first = await faceAHand(page);
  await page.keyboard.press('e');
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: first, text: 'Is there a letter E?' });
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toEqual({ id: first, text: 'Is there a letter E?', source: 'file' });
  await expect.poll(() => hooks(page, (s) => s.voice.clips().slice(-2))).toEqual([`en/${first}/guessLead.0`, `en/${first}/letter.E`]);
  expect(await said()).toBe(before);
  await play(page, 3.5);
  expect(await hangman(page)).toMatchObject({ shown: [null, 'E', null], misses: [] });
  // the next guess is T, and nobody has a recording of T: the whole line is the speech voice's, as before
  const second = await faceAHand(page);
  await page.keyboard.press('e');
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: second, text: 'Is there a letter T?' });
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toEqual({ id: second, text: 'Is there a letter T?', source: 'speech' });
  expect((await page.evaluate(() => window.__said)).at(-1).text).toBe('Is there a letter T?');
  expect(await said()).toBe(before + 1);
});

import { test, expect } from '@playwright/test';
import { faceStudent, fakeMicrophone, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, shippedVoices, startRound } from './helpers.js';

// One of the men at the protest has a pistol. Open a window and ask for it ("Can I have that?")
// and he hands it in; after that the fire key fires it. A student who is hit goes down and
// stays down for the period: a cartoon, with nothing more to see than that.

const gun = (page) => hooks(page, (s) => s.gun());

// (nobody has recorded anything, unless a test says so: the placeholder voice says his lines)
test.beforeEach(({ page }) => noShippedVoices(page));

// Lets `seconds` of play pass, a quarter of a second to a frame.
function play(page, seconds) {
  return hooks(page, async (s, n) => {
    for (let i = 0; i < n; i++) await s.advance(250);
  }, Math.round(seconds * 4));
}

// Every name called, nobody acting up, the clock held: a quiet class to try things on.
async function quietClass(page) {
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.holdTime();
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.attendance.callReadyAt = 0;
    s.fastForward(0);
  });
}

// Stands the teacher close to a window, looking at its sash: the third from the board (the one
// the man with the pistol is standing at) unless another is asked for.
async function atTheWindow(page, index = 2) {
  await hooks(page, async (s, z) => { s.lookAt(4.76, 1.5, z, 3.4, z); await s.advance(100); await s.advance(100); }, [-4.4, -1.7, 1, 3.7][index]);
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'window', id: String(index) });
}

// Looks at a student from well across the room, with nobody else in the line of fire: the front
// row from the board, the back row from the back wall.
async function lookAcrossAt(page, id) {
  await hooks(page, async (s, who) => {
    const head = s.world.students[who].userData.headWorld;
    const front = s.game.seats[who].row === 0;
    s.lookAt(head.x, head.y, head.z, head.x * 0.6, front ? -5.2 : 4.4);
    await s.advance(100);
    await s.advance(100);
  }, id);
}

// Where the things on a student's desk are, in the room.
const deskThings = (page, id) => hooks(page, (s, who) => {
  const items = s.world.students[who].userData.parts.deskItems;
  items.updateWorldMatrix(true, false);
  return [...items.matrixWorld.elements.slice(12, 15)].map((n) => Math.round(n * 1000) / 1000);
}, id);

const pips = (page) => page.locator('#ammoPill').evaluate((pill) => ({ hidden: pill.hidden, count: pill.querySelector('b')?.textContent ?? null, all: pill.querySelectorAll('i').length, spent: pill.querySelectorAll('.spent').length, label: pill.getAttribute('aria-label') }));

test('asked for at an open window, the protester hands his pistol in; it fires six times, and whoever is hit is out for the period', async ({ page }) => {
  test.slow();
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await quietClass(page);

  // he is out there with it: in the front row, in plain sight through the third window
  const first = await gun(page);
  expect(first).toMatchObject({ where: 'outside', held: false, rounds: 0, outside: true, inHand: false, canAsk: false });
  expect(first.at[0]).toBeGreaterThan(4.6 + 1);
  expect(first.at[0]).toBeLessThan(4.6 + 2.6);
  expect(first.at[1]).toBeGreaterThan(1.7);
  expect(first.at[1]).toBeLessThan(2.6);
  expect(first.at[2]).toBeGreaterThan(0);
  expect(first.at[2]).toBeLessThan(2);
  // (and no bigger than a pistol would be in his hand: shorter than his head is tall)
  expect(first.long).toBeGreaterThan(0.2);
  expect(first.long).toBeLessThan(0.3);
  expect((await pips(page)).hidden).toBe(true);
  await expect(page.locator('#actFire')).toBeHidden();
  // (the fire key is nothing without it)
  await lookAcrossAt(page, 'steve');
  await page.keyboard.press('x');
  expect(await hooks(page, (s) => ({ shot: s.game.students.steve.shot, fired: s.game.tally.gunshots }))).toEqual({ shot: false, fired: 0 });

  // through a shut window there is no asking
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EOpen the window');
  await page.keyboard.press('q');
  await play(page, 0.5);
  expect((await gun(page)).where).toBe('outside');

  // nor through any window but his: the one next to it, open, offers nothing and gets nothing
  await atTheWindow(page, 1);
  await page.keyboard.press('e');
  await play(page, 1);
  expect(await hooks(page, (s) => s.crowd().open)).toEqual([false, true, false, false]);
  expect((await gun(page)).canAsk).toBe(false);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await expect(page.locator('#actRollCall')).not.toHaveText('QAsk for his gun');
  await page.keyboard.press('q');
  await play(page, 0.5);
  expect((await gun(page)).where).toBe('outside');
  // (and with that one open, his own, still shut, does not offer it either)
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EOpen the window');
  await page.keyboard.press('q');
  await play(page, 0.5);
  expect((await gun(page)).where).toBe('outside');

  // his, open, does: on the call key, for want of a microphone
  await page.keyboard.press('e');
  await play(page, 1);
  expect((await gun(page)).canAsk).toBe(true);
  await expect(page.locator('#prompt')).toHaveText('EClose the windowQAsk for his gun');
  await expect(page.locator('#actRollCall')).toHaveText('QAsk for his gun');
  await page.keyboard.press('q');
  expect(await gun(page)).toMatchObject({ where: 'asked', canAsk: false, held: false });
  // he says something as he hands it over
  const line = (await page.evaluate(() => window.__said)).at(-1).text;
  expect(['Sure. I wasn’t using it.', 'Knock yourself out.', 'It’s for the cramps. But okay.']).toContain(line);
  await expect(lastLog(page)).toHaveText(`You ask the man at the window for his pistol. “${line}”`);
  // in over the sill and into the teacher's hand: six rounds
  await play(page, 2.5);
  expect(await gun(page)).toMatchObject({ where: 'held', held: true, rounds: 6, outside: false, inHand: true, canAsk: false });
  await expect(page.locator('#log')).toContainText('He hands it in through the window. You have a pistol: 6 rounds.');
  expect(await pips(page)).toEqual({ hidden: false, count: '6/6', all: 6, spent: 0, label: 'Pistol: 6 rounds left' });
  // (the number is big enough to read at a glance)
  expect(await page.locator('#ammoPill b').evaluate((b) => parseFloat(getComputedStyle(b).fontSize))).toBeGreaterThanOrEqual(24);
  await expect(page.locator('#actFire')).toHaveText('XFire');
  // there was only the one: asking again gets nothing
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await page.keyboard.press('q');
  await play(page, 0.5);
  expect((await gun(page)).where).toBe('held');

  // across the room, at whoever is in the crosshairs: a bang, a flash, and down they go
  await lookAcrossAt(page, 'gabeIches');
  expect(await hooks(page, (s) => Math.hypot(s.camera.position.x - s.world.students.gabeIches.position.x, s.camera.position.z - s.world.students.gabeIches.position.z))).toBeGreaterThan(3.5);
  const cuesBefore = (await hooks(page, (s) => s.audio.cues())).length;
  const onHerDesk = await deskThings(page, 'gabeIches');
  await page.keyboard.press('x');
  await hooks(page, (s) => s.advance(30));
  const cues = (await hooks(page, (s) => s.audio.cues())).slice(cuesBefore);
  expect(cues[0]).toBe('gunshot');
  expect(cues.filter((c) => c === 'gasp').length).toBeGreaterThanOrEqual(2);
  expect((await gun(page)).flash).toBe(true);
  await expect(lastLog(page)).toHaveText('BANG. Gabe Iches goes down, and is out for the period.');
  expect(await hooks(page, (s) => ({ ...s.game.students.gabeIches }))).toMatchObject({ removed: true, shot: true, active: false, escaped: false });
  expect(await pips(page)).toMatchObject({ count: '5/6', all: 6, spent: 1, label: 'Pistol: 5 rounds left' });
  await play(page, 1);
  expect((await gun(page)).flash).toBe(false);
  // flat on the floor where she was, and still there to be seen
  const down = await hooks(page, (s) => ({ lying: s.yell().knocked.find((k) => k.id === 'gabeIches'), seen: s.world.students.gabeIches.visible, head: s.world.students.gabeIches.userData.headWorld.y }));
  expect(down.lying).toMatchObject({ stay: true, down: true });
  expect(down.lying.tilt).toBeGreaterThan(1.4);
  expect(down.seen).toBe(true);
  expect(down.head).toBeLessThan(0.6);
  // what was on her desk is still on it, where it lay
  expect(await deskThings(page, 'gabeIches')).toEqual(onHerDesk);
  // gone from the class as far as everything else goes
  expect(await hooks(page, (s) => ({ can: s.rules.canMisbehave(s.game, 'gabeIches'), desk: s.rules.summon(s.game, 'gabeIches'), slap: s.rules.canSlap(s.game, 'gabeIches') }))).toEqual({ can: false, desk: false, slap: false });
  await lookAcrossAt(page, 'mikeOxlong');
  await hooks(page, async (s) => { const h = s.world.students.gabeIches.userData.headWorld; s.lookAt(h.x, h.y, h.z, h.x, h.z - 1.5); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context()?.id)).not.toBe('gabeIches');
  // and she does not get up
  await play(page, 8);
  expect(await hooks(page, (s) => ({ down: s.yell().knocked.find((k) => k.id === 'gabeIches').down, head: s.world.students.gabeIches.userData.headWorld.y }))).toMatchObject({ down: true });
  expect(await deskThings(page, 'gabeIches')).toEqual(onHerDesk);

  // at nobody: it goes off all the same, and the round is gone
  await hooks(page, async (s) => { s.lookAt(0, 3.1, 0, 0, -4.5); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context())).toBe(null);
  await page.keyboard.press('x');
  await hooks(page, (s) => s.advance(30));
  await expect(lastLog(page)).toHaveText('BANG. A miss: nobody is hit.');
  expect(await hooks(page, (s) => ({ rounds: s.game.gun.rounds, shot: s.game.tally.shot, fired: s.game.tally.gunshots }))).toEqual({ rounds: 4, shot: 1, fired: 2 });

  // up close the prompt says who, and the button does what the key does
  await faceStudent(page, 'benDover');
  await expect(page.locator('#prompt')).toContainText('XShoot Ben Dover');
  await page.locator('#actFire').click();
  await hooks(page, (s) => s.advance(30));
  expect(await hooks(page, (s) => s.game.students.benDover.shot)).toBe(true);
  expect(await pips(page)).toMatchObject({ spent: 3 });

  // three more into the ceiling, and then it only clicks
  await hooks(page, async (s) => { s.lookAt(0, 3.1, 0, 0, -4.5); await s.advance(100); await s.advance(100); });
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('x');
    await hooks(page, (s) => s.advance(100));
  }
  expect(await pips(page)).toEqual({ hidden: false, count: '0/6', all: 6, spent: 6, label: 'Pistol: 0 rounds left' });
  await lookAcrossAt(page, 'steve');
  await page.keyboard.press('x');
  await hooks(page, (s) => s.advance(30));
  expect(await hooks(page, (s) => ({ cue: s.audio.cues().at(-1), steve: s.game.students.steve.shot, fired: s.game.tally.gunshots }))).toEqual({ cue: 'gunClick', steve: false, fired: 6 });
  await expect(lastLog(page)).toHaveText('Click. It’s empty.');

  // the bell: the report takes it seriously, and the breakdown has a line for it
  await hooks(page, (s) => {
    for (const st of Object.values(s.game.students)) { st.active = false; st.escalation = 0; }
    s.game.spawnTimer = Infinity;
    s.fastForward(s.game.tuning.period + 1);
  });
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  await expect(page.locator('#endText')).toContainText('Ben Dover and Gabe Iches spent the rest of the period on the floor.');
  await expect(page.locator('#endText')).not.toContainText('principal’s office');
  await expect(page.locator('#endText')).not.toContainText('Every kid stayed in their seat');
  await expect(page.locator('#gradeNotes')).toContainText('students shot ×2: −50');
  await page.locator('#endTitle').click();
  await expect(page.locator('#breakdownList [data-stat="shot"] span')).toHaveText('Students shot');
  await expect(page.locator('#statShot')).toHaveText('2');
  await expect(page.locator('#statPrincipal')).toHaveText('0');

  // the next period: it is back in his fist, and everybody is back in their seat
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await hooks(page, (s) => s.advance(100));
  expect(await gun(page)).toMatchObject({ where: 'outside', held: false, rounds: 0, outside: true, inHand: false });
  expect((await pips(page)).hidden).toBe(true);
  await expect(page.locator('#actFire')).toBeHidden();
  expect(await hooks(page, (s) => ({ knocked: s.yell().knocked, shot: Object.values(s.game.students).filter((st) => st.shot || st.removed).length, head: s.world.students.gabeIches.userData.headWorld.y })))
    .toMatchObject({ knocked: [], shot: 0 });
});

test('with a microphone the words do it: “Can I have that?” or “Give me that”, but only with his window open and while he still has it', async ({ page }) => {
  test.slow();
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);

  // the windows are shut: he can't hear, and nothing comes of it
  await page.evaluate(() => window.__mic.say('can I have that'));
  await play(page, 0.5);
  expect((await gun(page)).where).toBe('outside');

  // nor with some other window open: he is not at that one
  await atTheWindow(page, 3);
  await page.keyboard.press('e');
  await play(page, 1);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await page.evaluate(() => window.__mic.say('give me that'));
  await play(page, 0.5);
  expect(await gun(page)).toMatchObject({ where: 'outside', canAsk: false });

  // with his open the prompt says what to say, and ordinary talk is still just talk
  await atTheWindow(page);
  await page.keyboard.press('e');
  await play(page, 1);
  await expect(page.locator('#prompt')).toHaveText('EClose the windowSay “Can I have that?”');
  await page.evaluate(() => window.__mic.say('what is that'));
  await play(page, 0.5);
  expect((await gun(page)).where).toBe('outside');
  // ...from anywhere in the room, however the recogniser writes it down
  await hooks(page, async (s) => { s.lookAt(0, 1.5, 6, -3, -2); await s.advance(100); });
  await page.evaluate(() => window.__mic.say('give me that', 'Give me that.'));
  expect((await gun(page)).where).toBe('asked');
  await expect(page.locator('#log')).toContainText('You ask the man at the window for his pistol.');
  // (it was not taken for somebody's name, or shouted at anybody)
  await expect(page.locator('#log')).not.toContainText('nobody’s name');
  await play(page, 2.5);
  expect(await gun(page)).toMatchObject({ where: 'held', held: true, rounds: 6 });

  // once it has been handed over the words are only words
  await page.evaluate(() => window.__mic.say('can I have that'));
  await play(page, 1);
  expect(await gun(page)).toMatchObject({ where: 'held', rounds: 6, canAsk: false });
  expect(await hooks(page, (s) => s.game.tally.gunshots)).toBe(0);

  // more bullets. A full pistol gets a word from him, at his window, and nothing else
  const said = () => page.evaluate(() => window.__said.map((u) => u.text));
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await page.evaluate(() => window.__mic.say('more bullets'));
  await play(page, 0.5);
  expect(await gun(page)).toMatchObject({ where: 'held', rounds: 6, reloads: 0, canReload: false });
  const full = (await said()).at(-1);
  expect(['It’s full.', 'That one’s full, pal.']).toContain(full);
  await expect(lastLog(page)).toHaveText(`You ask for more bullets. “${full}”`);
  // two rounds into the back wall
  await hooks(page, async (s) => { s.lookAt(0, 2.6, 6, 3.4, 1); await s.advance(100); await s.advance(100); });
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('x');
    await hooks(page, (s) => s.advance(30));
  }
  expect(await gun(page)).toMatchObject({ where: 'held', rounds: 4 });
  // from across the room the words are only words: it has to be handed out to him
  await hooks(page, async (s) => { s.lookAt(0, 1.5, 6, -3, -2); await s.advance(100); });
  await page.evaluate(() => window.__mic.say('reload'));
  await play(page, 0.5);
  expect(await gun(page)).toMatchObject({ where: 'held', rounds: 4, reloads: 0, canReload: false });
  // at his window the prompt says what to say; what got the pistol in the first place gets nothing now
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EClose the windowSay “More bullets”');
  expect((await gun(page)).canReload).toBe(true);
  await page.evaluate(() => window.__mic.say('can I have that'));
  await play(page, 0.5);
  expect(await gun(page)).toMatchObject({ where: 'held', rounds: 4 });
  const before = (await said()).length;
  // ...and asking for bullets does, however it is put
  await page.evaluate(() => window.__mic.say('can I have more bullets', 'Can I have more bullets?'));
  expect(await gun(page)).toMatchObject({ where: 'handing', inHand: false, rounds: 4 });
  const sure = (await said()).slice(before);
  expect(sure).toHaveLength(1);
  expect(['Hand it here.', 'Sure. Pass it out.', 'Give it here. I’ve got plenty.']).toContain(sure[0]);
  await expect(lastLog(page)).toHaveText(`You ask for more bullets and hand the pistol out of the window. “${sure[0]}”`);
  await expect(page.locator('#log')).not.toContainText('nobody’s name');
  await play(page, 4);
  expect(await gun(page)).toMatchObject({ where: 'held', held: true, inHand: true, rounds: 6, reloads: 1 });
  // (in the log, if not its last line: with his window open a man may have read his sign out since)
  await expect(page.locator('#log')).toContainText('He hands it back loaded: 6 rounds.');
  expect((await hooks(page, (s) => s.audio.cues())).filter((cue) => cue === 'gunClick')).toHaveLength(2);
});

test('asked for more bullets at his window, the man outside reloads the pistol: out it goes, the rounds click in, and it comes back full', async ({ page }) => {
  test.slow();
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  const clicks = async () => (await hooks(page, (s) => s.audio.cues())).filter((cue) => cue === 'gunClick').length;
  const state = () => hooks(page, (s) => ({ ...s.gun(), away: s.game.gunAway, fired: s.game.tally.gunshots, loose: s.game.gunLoose }));
  const fire = async (times = 1) => {
    for (let i = 0; i < times; i++) {
      await page.keyboard.press('x');
      await hooks(page, (s) => s.advance(30));
    }
  };
  // Points the pistol up at the back wall, from beside his window: a round that hits nobody.
  const atTheWall = () => hooks(page, async (s) => { s.lookAt(0, 2.6, 6, 3.4, 1); await s.advance(100); await s.advance(100); });

  // the pistol, asked for and handed in: six rounds, and with all six in it there is nothing to ask for
  await atTheWindow(page);
  await page.keyboard.press('e');
  await play(page, 1);
  await page.keyboard.press('q');
  await play(page, 2.5);
  expect(await state()).toMatchObject({ where: 'held', rounds: 6, canReload: false, reloads: 0 });
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await page.keyboard.press('q');
  await play(page, 0.5);
  expect(await state()).toMatchObject({ where: 'held', rounds: 6, away: false });

  // four rounds gone
  await atTheWall();
  await fire(4);
  expect(await state()).toMatchObject({ where: 'held', rounds: 2, fired: 4 });
  await expect(page.locator('#handRight')).toContainText('Pistol 2/6');
  // at another window, open, there is nobody to ask
  await atTheWindow(page, 1);
  await page.keyboard.press('e');
  await play(page, 1);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await page.keyboard.press('q');
  await play(page, 0.5);
  expect(await state()).toMatchObject({ where: 'held', rounds: 2, away: false });
  // nor through his own when it is shut
  await atTheWindow(page);
  await page.keyboard.press('e');
  await play(page, 1);
  await expect(page.locator('#prompt')).toHaveText('EOpen the window');
  expect((await state()).canReload).toBe(false);
  await page.keyboard.press('q');
  await play(page, 0.5);
  expect(await state()).toMatchObject({ where: 'held', rounds: 2, away: false });

  // open, it is offered: on the call key, for want of a microphone
  await page.keyboard.press('e');
  await play(page, 1);
  expect((await state()).canReload).toBe(true);
  await expect(page.locator('#prompt')).toHaveText('EClose the windowQAsk for more bullets');
  await expect(page.locator('#actRollCall')).toHaveText('QAsk for more bullets');
  const quiet = await clicks();
  await page.keyboard.press('q');
  // out of the teacher's hand it goes, and he has something to say about it
  expect(await state()).toMatchObject({ where: 'handing', inHand: false, held: true, away: true, rounds: 2, canReload: false });
  const line = (await page.evaluate(() => window.__said)).at(-1).text;
  expect(['Hand it here.', 'Sure. Pass it out.', 'Give it here. I’ve got plenty.']).toContain(line);
  await expect(lastLog(page)).toHaveText(`You ask for more bullets and hand the pistol out of the window. “${line}”`);
  // while he has it there is nothing to fire and nothing to throw, and no asking twice
  await expect(page.locator('#actFire')).toBeHidden();
  await page.keyboard.press('x');
  await page.keyboard.press('t');
  await page.keyboard.press('q');
  // in his fist, the rounds go in one at a time, each with a click
  await play(page, 1.5);
  const loading = await state();
  expect(loading).toMatchObject({ where: 'loading', outside: true, inHand: false, away: true, fired: 4, loose: false, rounds: 2 });
  expect(loading.loading.rounds).toBe(4);
  expect(loading.loading.in).toBeGreaterThanOrEqual(1);
  expect(loading.loading.in).toBeLessThan(4);
  expect(await clicks()).toBe(quiet + loading.loading.in);
  // and back it comes, full: the hand has it again, and the count says so
  await play(page, 2.5);
  expect(await state()).toMatchObject({ where: 'held', held: true, inHand: true, away: false, rounds: 6, reloads: 1, outside: false, canReload: false });
  expect(await clicks()).toBe(quiet + 4);
  // (in the log, if not its last line: with his window open a man may have read his sign out since)
  await expect(page.locator('#log')).toContainText('He hands it back loaded: 6 rounds.');
  await expect(page.locator('#handRight')).toContainText('Pistol 6/6');
  expect(await pips(page)).toMatchObject({ count: '6/6', spent: 0 });
  await expect(page.locator('#actFire')).toHaveText('XFire');

  // it fires again, and he will do it as often as he is asked: one round short is enough
  await atTheWall();
  await fire();
  expect(await state()).toMatchObject({ rounds: 5, fired: 5 });
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EClose the windowQAsk for more bullets');
  await page.keyboard.press('q');
  await play(page, 3);
  expect(await state()).toMatchObject({ where: 'held', rounds: 6, reloads: 2, inHand: true });
  expect(await clicks()).toBe(quiet + 5);

  // shot, he reloads nothing: two rounds, the second into him through his open window, and there is no more asking
  const armed = (await gun(page)).men.find((m) => m.armed);
  await atTheWall();
  await fire();
  await hooks(page, async (s, a) => { s.lookAt(a.x, 1.0, a.z, 2, a.z); await s.advance(100); await s.advance(100); }, { x: armed.x, z: armed.z });
  await fire();
  const after = await state();
  expect(after).toMatchObject({ rounds: 4, dropped: 1, canReload: false });
  expect(after.men.find((m) => m.armed).down).toBe(true);
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await page.keyboard.press('q');
  await play(page, 1);
  expect(await state()).toMatchObject({ where: 'held', rounds: 4, away: false, reloads: 2 });
});

test('what the man with the pistol says is played from his own recordings where he has made them', async ({ page }) => {
  test.slow();
  // every line of his, recorded (the files are a student's: any sound will do)
  const clips = {};
  for (const [kind, count] of [['sure', 3], ['reload', 3], ['full', 2]]) for (let i = 0; i < count; i++) clips[`en/gunman/${kind}.${i}`] = 'en/steve/talk.0.mp3';
  await shippedVoices(page, clips);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  const SURE = ['Sure. I wasn’t using it.', 'Knock yourself out.', 'It’s for the cramps. But okay.'];
  const RELOAD = ['Hand it here.', 'Sure. Pass it out.', 'Give it here. I’ve got plenty.'];

  // asked for his pistol, he says so in his own voice
  await atTheWindow(page);
  await page.keyboard.press('e');
  await play(page, 1);
  await page.keyboard.press('q');
  expect((await gun(page)).where).toBe('asked');
  const sure = await hooks(page, (s) => s.voice.lines().at(-1));
  expect(sure).toMatchObject({ id: 'gunman', source: 'file' });
  expect(SURE).toContain(sure.text);
  await expect(lastLog(page)).toHaveText(`You ask the man at the window for his pistol. “${sure.text}”`);
  await expect.poll(() => hooks(page, (s) => s.voice.clips())).toEqual([`en/gunman/sure.${SURE.indexOf(sure.text)}`]);
  await play(page, 2.5);
  expect(await gun(page)).toMatchObject({ where: 'held', rounds: 6 });

  // ...and asked for more bullets, with a round gone
  await hooks(page, async (s) => { s.lookAt(0, 2.6, 6, 3.4, 1); await s.advance(100); await s.advance(100); });
  await page.keyboard.press('x');
  await hooks(page, (s) => s.advance(30));
  expect((await gun(page)).rounds).toBe(5);
  await atTheWindow(page);
  // (his first line has had its say)
  await page.waitForTimeout(2000);
  await page.keyboard.press('q');
  expect((await gun(page)).where).toBe('handing');
  const reload = await hooks(page, (s) => s.voice.lines().at(-1));
  expect(reload).toMatchObject({ id: 'gunman', source: 'file' });
  expect(RELOAD).toContain(reload.text);
  await expect.poll(() => hooks(page, (s) => s.voice.clips().at(-1))).toBe(`en/gunman/reload.${RELOAD.indexOf(reload.text)}`);
  // the browser's voice has said none of it
  const aloud = await page.evaluate(() => window.__said.map((u) => u.text));
  expect(aloud.filter((text) => [...SURE, ...RELOAD].includes(text))).toEqual([]);
});

test('NOT A GUN is lettered on the pistol and its muzzle is blaze orange: on his, on the one in the teacher’s hand and on the one that is thrown, all from the one drawing and the one paint', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  // Every lettered face there is to be found, with the pistol it is on and which way it faces and reads (in that pistol's own terms).
  const labels = () => hooks(page, (s) => {
    const found = [], seen = new Set();
    const round = (v) => v.toArray().map((n) => Math.round(n * 1000) / 1000 + 0);
    for (const root of [s.scene, s.camera]) {
      root.traverse((o) => {
        if (o.name !== 'gunLabel' || seen.has(o.uuid)) return;
        seen.add(o.uuid);
        let shown = true;
        for (let p = o; p; p = p.parent) shown = shown && p.visible;
        const out = o.position.clone().set(0, 0, 1).applyQuaternion(o.quaternion);
        const along = o.position.clone().set(1, 0, 0).applyQuaternion(o.quaternion);
        const image = o.material.map.image;
        const pixels = image.getContext('2d').getImageData(0, 0, image.width, image.height).data;
        let painted = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 128) painted++;
        found.push({
          pistol: o.parent.uuid, map: o.material.map.uuid, material: o.material.uuid, words: o.material.map.userData.words, shown,
          faces: round(out), reads: round(along), mirrored: o.scale.x < 0 || o.scale.y < 0 || o.material.side !== 0,
          at: round(o.position), long: o.geometry.parameters.width, painted: painted / (image.width * image.height),
        });
      });
    }
    return found;
  });
  // Every orange tip there is to be found: the pistol it is on, where on it, its colour, and where that pistol's muzzle flash is drawn.
  const tips = () => hooks(page, (s) => {
    const found = [], seen = new Set();
    for (const root of [s.scene, s.camera]) {
      root.traverse((o) => {
        if (o.name !== 'gunTip' || seen.has(o.uuid)) return;
        seen.add(o.uuid);
        let shown = true;
        for (let p = o; p; p = p.parent) shown = shown && p.visible;
        const { width, height, depth } = o.geometry.parameters;
        const hsl = o.material.color.getHSL({}, 'srgb');
        // (the flash is the one thing on a pistol that is a group of its own)
        const flash = o.parent.children.find((c) => c.isGroup);
        found.push({
          pistol: o.parent.uuid, material: o.material.uuid, shown, hue: Math.round(hsl.h * 360), vivid: hsl.s, bright: hsl.l,
          rough: o.material.roughness, metal: o.material.metalness, wide: width, high: height,
          from: Math.round((o.position.z + depth / 2) * 1000) / 1000, to: Math.round((o.position.z - depth / 2) * 1000) / 1000, y: o.position.y,
          flashAt: flash ? flash.position.z : null,
        });
      });
    }
    return found;
  });
  // A pistol's one tip: bright safety orange and matte, over the muzzle end of the slide (which
  // ends 0.155 m ahead of the grip) and out past it, just clear of the lettering, and a hair
  // bigger round than the slide (0.03 by 0.042) so that it shows from behind and above as well.
  const tipped = (found) => {
    expect(found).toHaveLength(1);
    const [tip] = found;
    expect(tip.hue).toBeGreaterThanOrEqual(15);
    expect(tip.hue).toBeLessThanOrEqual(30);
    expect(tip.vivid).toBeGreaterThan(0.95);
    expect(tip.bright).toBeGreaterThan(0.45);
    expect(tip.rough).toBeGreaterThan(0.85);
    expect(tip.metal).toBe(0);
    expect(tip.from).toBeGreaterThan(-0.155);
    expect(tip.from).toBeLessThanOrEqual(-0.149);
    expect(tip.to).toBeLessThan(-0.175);
    expect(tip.to).toBeGreaterThan(-0.19);
    expect(tip.wide).toBeGreaterThan(0.03);
    expect(tip.high).toBeGreaterThan(0.042);
    expect(tip.y).toBeCloseTo(0.045, 4);
    // (a pistol that fires has its flash out in front of the tip, not inside it)
    if (tip.flashAt !== null) expect(tip.flashAt).toBeLessThan(tip.to - 0.01);
  };

  // A pistol's three faces: each side reading left to right for whoever looks at that side
  // (the muzzle is down -z), and the top, read from the left of whoever holds it.
  const lettered = (faces) => {
    expect(faces).toHaveLength(3);
    const byFace = Object.fromEntries(faces.map((f) => [f.faces.join(','), f]));
    expect(byFace['-1,0,0'].reads).toEqual([0, 0, 1]);
    expect(byFace['1,0,0'].reads).toEqual([0, 0, -1]);
    expect(byFace['0,1,0'].reads).toEqual([0, 0, 1]);
    for (const face of faces) {
      expect(face.words).toBe('NOT A GUN');
      expect(face.mirrored).toBe(false);
      // along the slide (0.2 m long, its middle 0.055 m ahead of the grip), and nearly all of its length
      expect(face.long).toBeGreaterThan(0.18);
      expect(face.long).toBeLessThanOrEqual(0.2);
      expect(face.at[2]).toBeCloseTo(-0.055, 3);
      // ...and there is paint on it, with the steel showing through between the letters
      expect(face.painted).toBeGreaterThan(0.12);
      expect(face.painted).toBeLessThan(0.7);
    }
  };

  // before anybody asks: the one in his fist outside
  const outside = await labels();
  lettered(outside);
  expect(outside.every((f) => f.shown)).toBe(true);
  const his = outside[0].pistol;
  expect(new Set(outside.map((f) => f.pistol)).size).toBe(1);
  const tipOutside = await tips();
  tipped(tipOutside);
  expect(tipOutside[0]).toMatchObject({ pistol: his, shown: true });
  expect(tipOutside[0].flashAt).not.toBeNull();

  // handed in: the one in the teacher's hand has it too
  await atTheWindow(page);
  await page.keyboard.press('e');
  await play(page, 1);
  await page.keyboard.press('q');
  await play(page, 2.5);
  expect(await gun(page)).toMatchObject({ where: 'held', inHand: true, rounds: 6 });
  const held = (await labels()).filter((f) => f.pistol !== his);
  lettered(held);
  expect(held.every((f) => f.shown)).toBe(true);
  const mine = held[0].pistol;
  const tipHeld = (await tips()).filter((tip) => tip.pistol !== his);
  tipped(tipHeld);
  expect(tipHeld[0]).toMatchObject({ pistol: mine, shown: true });
  expect(tipHeld[0].flashAt).not.toBeNull();
  await expect(page.locator('#handRight')).toContainText('Pistol 6/6');

  // thrown: what flies and lies on the floor is lettered as well
  await hooks(page, async (s) => { s.lookAt(0, 0.4, 3, 0, -3); await s.advance(100); });
  await page.keyboard.press('t');
  await play(page, 2);
  expect((await gun(page)).where).toBe('thrown');
  const thrown = (await labels()).filter((f) => f.pistol !== his && f.pistol !== mine);
  lettered(thrown);
  expect(thrown.every((f) => f.shown)).toBe(true);
  const tipThrown = (await tips()).filter((tip) => tip.pistol !== his && tip.pistol !== mine);
  tipped(tipThrown);
  expect(tipThrown[0]).toMatchObject({ pistol: thrown[0].pistol, shown: true });

  // every one of them is the one drawing and the one paint
  const every = [...outside, ...held, ...thrown];
  expect(new Set(every.map((f) => f.map)).size).toBe(1);
  expect(new Set(every.map((f) => f.material)).size).toBe(1);
  expect(new Set(every.map((f) => f.pistol)).size).toBe(3);
  // ...and every tip the one orange
  expect(new Set([...tipOutside, ...tipHeld, ...tipThrown].map((tip) => tip.material)).size).toBe(1);
});

test('a shot hits only a student the crosshairs are on: beside them, over them, or with their desk in the way, it is a miss', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  // (a pistol with plenty in it, and somebody in the back row to try it on, from just in front of
  // their desk: a shot that misses them has only the back wall to go into)
  const id = await hooks(page, (s) => {
    s.game.tuning.gunRounds = 12;
    s.rules.takeGun(s.game);
    s.fastForward(0);
    const ids = s.game.roster.map((r) => r.id);
    const last = Math.max(...ids.map((who) => s.game.seats[who].row));
    return ids.find((who) => s.game.seats[who].row === last);
  });
  // Points the pistol at a spot `dx` to the side of, and `dy` above, the bottom of their head (the
  // head is a ball 37 cm across, sitting on that spot).
  const aim = (dx, dy) => hooks(page, async (s, [who, x, y]) => {
    const head = s.world.students[who].userData.headWorld;
    s.lookAt(head.x + x, head.y + y, head.z, head.x, head.z - 1.25);
    await s.advance(100);
    await s.advance(100);
    return s.gun().target;
  }, [id, dx, dy]);
  const fire = async () => {
    await page.keyboard.press('x');
    await hooks(page, (s) => s.advance(30));
    return hooks(page, (s, who) => ({ shot: s.game.students[who].shot, hit: s.game.tally.shot, fired: s.game.tally.gunshots, rounds: s.game.gun.rounds, down: s.yell().knocked.length, log: document.querySelector('#log').lastElementChild.textContent }), id);
  };
  const named = await hooks(page, (s, who) => s.game.roster.find((r) => r.id === who).name, id);

  // just beside their head (well inside what the old, forgiving aim took for a hit): nobody is in the sights
  expect(await aim(0.27, 0)).toBe(null);
  await expect(page.locator('#prompt')).not.toContainText('Shoot');
  expect(await fire()).toEqual({ shot: false, hit: 0, fired: 1, rounds: 11, down: 0, log: 'BANG. A miss: nobody is hit.' });
  expect(await aim(-0.27, 0)).toBe(null);
  expect(await fire()).toMatchObject({ shot: false, hit: 0, fired: 2, rounds: 10, down: 0 });
  // just over it
  expect(await aim(0, 0.5)).toBe(null);
  expect(await fire()).toMatchObject({ shot: false, hit: 0, fired: 3, rounds: 9, down: 0 });

  // at the top of their desk, with their lap behind it on the far side: the desk is in the way
  const top = await deskThings(page, id);
  expect(await hooks(page, async (s, [x, y, z]) => {
    s.lookAt(x + 0.12, y, z, x + 0.12, z - 0.8);
    await s.advance(100);
    await s.advance(100);
    return s.gun().target;
  }, top)).toBe(null);
  expect(await fire()).toMatchObject({ shot: false, hit: 0, fired: 4, rounds: 8, down: 0 });
  // (it is the desk that stops it: with the desks out of the way, the same line meets their lap)
  expect(await hooks(page, async (s) => {
    const desks = s.scene.getObjectByName('desks');
    desks.position.y = -50;
    desks.updateMatrixWorld(true);
    await s.advance(100);
    const without = s.gun().target;
    desks.position.y = 0;
    desks.updateMatrixWorld(true);
    await s.advance(100);
    return [without, s.gun().target];
  })).toEqual([id, null]);

  // on their chest, or anywhere on their head: in the sights, and the prompt says so
  expect(await aim(0, -0.32)).toBe(id);
  expect(await aim(0.1, 0.2)).toBe(id);
  await expect(page.locator('#prompt')).toContainText('XShoot ' + named);
  expect(await fire()).toEqual({ shot: true, hit: 1, fired: 5, rounds: 7, down: 1, log: `BANG. ${named} goes down, and is out for the period.` });

  // on the floor they are nobody to shoot: not offered, and a round at them is a round wasted
  await play(page, 1);
  expect(await hooks(page, async (s, who) => {
    const g = s.world.students[who];
    const head = g.userData.headWorld;
    s.lookAt((head.x + g.position.x) / 2, 0.15, (head.z + g.position.z) / 2, g.position.x + 1.2, g.position.z - 1.2);
    await s.advance(100);
    await s.advance(100);
    return s.gun().target;
  }, id)).toBe(null);
  await expect(page.locator('#prompt')).not.toContainText('Shoot');
  expect(await fire()).toMatchObject({ shot: true, hit: 1, fired: 6, rounds: 6, down: 1, log: 'BANG. A miss: nobody is hit.' });
});

// How far every part of a student reaches, as they are drawn now (the corners of the box round each part of them).
const reach = (page, id) => hooks(page, (s, who) => {
  const g = s.world.students[who];
  g.updateMatrixWorld(true);
  const skip = g.userData.parts.deskItems;
  const out = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, maxY: -Infinity };
  const walk = (o) => {
    if (!o.visible || o === skip) return;
    if (o.isMesh) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox, e = o.matrixWorld.elements;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        out.minX = Math.min(out.minX, wx);
        out.maxX = Math.max(out.maxX, wx);
        out.minZ = Math.min(out.minZ, wz);
        out.maxZ = Math.max(out.maxZ, wz);
        out.maxY = Math.max(out.maxY, wy);
      }
    }
    o.children.forEach(walk);
  };
  walk(g);
  return out;
}, id);

test('shot in the timeout corner, or at a desk by the windows, a student goes down inside the room: never into a wall', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  // (a pistol, and somebody sent to the corner by the door)
  const ids = await hooks(page, (s) => {
    s.game.tuning.gunRounds = 8;
    s.rules.takeGun(s.game);
    const all = s.game.roster.map((r) => r.id);
    const cornered = all.find((who) => s.game.seats[who].row === 1 && s.game.seats[who].col === 1);
    s.game.students[cornered].detained = true;
    s.fastForward(0);
    // (and somebody sitting in the column of desks by the windows)
    return { cornered, byWindows: all.find((who) => s.game.seats[who].row === 1 && s.game.seats[who].col === 3) };
  });
  // (they walk there and sit down: half a minute of play is more than it takes)
  expect(await hooks(page, async (s, who) => {
    for (let i = 0; i < 60 && !s.timeout().some((t) => t.id === who); i++) await s.advance(500);
    return s.timeout().some((t) => t.id === who);
  }, ids.cornered)).toBe(true);
  await play(page, 1);
  const sat = await hooks(page, (s, who) => ({ x: s.world.students[who].position.x, z: s.world.students[who].position.z }), ids.cornered);
  expect(sat.x).toBeLessThan(-3.4);
  expect(sat.z).toBeGreaterThan(4);

  // Shoots `who` from (fromX, fromZ), and resolves to how they lie a second later.
  const shoot = async (who, fromX, fromZ) => {
    expect(await hooks(page, async (s, a) => {
      const head = s.world.students[a.who].userData.headWorld;
      s.lookAt(head.x, head.y + 0.12, head.z, a.fromX, a.fromZ);
      await s.advance(100);
      await s.advance(100);
      return s.gun().target;
    }, { who, fromX, fromZ })).toBe(who);
    const before = await reach(page, who);
    await page.keyboard.press('x');
    await hooks(page, (s) => s.advance(30));
    expect(await hooks(page, (s, id) => s.game.students[id].shot, who)).toBe(true);
    // (part way down, and then down: at no moment of it are they in the wall)
    const falling = [];
    for (let i = 0; i < 6; i++) {
      await hooks(page, (s) => s.advance(100));
      falling.push(await reach(page, who));
    }
    await play(page, 1);
    const lying = await hooks(page, (s, id) => ({ ...s.yell().knocked.find((k) => k.id === id), head: s.world.students[id].userData.headWorld.y, seen: s.world.students[id].visible }), who);
    return { before, falling, lying, body: await reach(page, who) };
  };
  const insideTheRoom = (body) => {
    expect(body.minX).toBeGreaterThan(-4.6);
    expect(body.maxX).toBeLessThan(4.6);
    expect(body.minZ).toBeGreaterThan(-6.2);
    expect(body.maxZ).toBeLessThan(6.2);
  };

  // from the middle of the room, which knocks them toward the corner they are sitting in
  const corner = await shoot(ids.cornered, -2.2, 3.2);
  // they react: down flat, on the floor, and still to be seen
  expect(corner.lying).toMatchObject({ stay: true, down: true, seen: true });
  expect(corner.lying.tilt).toBeGreaterThan(1.4);
  expect(corner.lying.head).toBeLessThan(0.6);
  expect(corner.body.maxY).toBeLessThan(0.8);
  // ...and every part of them is in the room, all the way down and once they are lying there
  for (const body of [...corner.falling, corner.body]) insideTheRoom(body);
  // (they stay there)
  await play(page, 5);
  insideTheRoom(await reach(page, ids.cornered));

  // at a desk by the windows, shot from the aisle beside it: knocked toward the window wall, and no further than it
  const seat = await hooks(page, (s, who) => ({ x: s.world.students[who].position.x, z: s.world.students[who].position.z }), ids.byWindows);
  expect(seat.x).toBeGreaterThan(2.5);
  const windows = await shoot(ids.byWindows, seat.x - 1.0, seat.z - 0.1);
  expect(windows.lying).toMatchObject({ stay: true, down: true, seen: true });
  expect(windows.body.maxY).toBeLessThan(0.8);
  for (const body of [...windows.falling, windows.body]) insideTheRoom(body);
});

test('through an open window a round drops one of the men outside for the rest of the period', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  await hooks(page, (s) => {
    s.game.tuning.gunRounds = 12;
    s.rules.takeGun(s.game);
    s.fastForward(0);
  });
  const men = (await gun(page)).men;
  expect(men.length).toBeGreaterThan(20);
  expect(men.every((m) => !m.down)).toBe(true);
  // (two of the front row, standing in front of the third window: the one with the pistol, and his neighbour)
  const armed = men.find((m) => m.armed);
  const man = men.filter((m) => !m.armed && Math.abs(m.z - 1) < 0.8).sort((a, b) => Math.abs(a.z - 1) - Math.abs(b.z - 1))[0];
  expect(armed && man).toBeTruthy();
  // Points the pistol at a man outside, `y` metres up him, from straight across the wall from him.
  const aimAt = (who, y) => hooks(page, async (s, a) => {
    s.lookAt(a.x, a.y, a.z, 2, a.z);
    await s.advance(100);
    await s.advance(100);
  }, { x: who.x, y, z: who.z });
  const fire = async () => {
    await page.keyboard.press('x');
    await hooks(page, (s) => s.advance(30));
    return hooks(page, (s) => ({
      rounds: s.game.gun.rounds, fired: s.game.tally.gunshots, students: s.game.tally.shot, dropped: s.gun().dropped,
      down: s.gun().men.filter((m) => m.down).map((m) => m.index), counted: s.scene.getObjectByName('protest').userData.down || 0,
    }));
  };
  const logged = (text) => page.locator('#log').evaluate((log, t) => log.textContent.split(t).length - 1, text);

  // with the window open, a shot at his belly goes out under the sash and he drops
  await atTheWindow(page);
  await page.keyboard.press('e');
  await play(page, 1);
  await aimAt(man, 1.0);
  expect((await gun(page)).target).toBe(null);
  expect(await fire()).toEqual({ rounds: 11, fired: 1, students: 0, dropped: 1, down: [man.index], counted: 1 });
  expect(await logged('BANG. One of the men outside goes down, and stays down.')).toBe(1);
  // (the class heard it, and nobody in the room is the worse for it)
  expect(await hooks(page, (s) => ({ shot: Object.values(s.game.students).filter((st) => st.shot || st.removed).length, lying: s.yell().knocked.length }))).toEqual({ shot: 0, lying: 0 });
  // he is on the ground half a second later, and still there after that
  await play(page, 1);
  expect((await gun(page)).men.find((m) => m.index === man.index)).toMatchObject({ down: true, over: 1 });
  await play(page, 6);
  expect((await gun(page)).men.find((m) => m.index === man.index)).toMatchObject({ down: true, over: 1 });

  // the wall between two windows is a wall
  await hooks(page, async (s) => { s.lookAt(4.6, 1.3, 2.35, 2, 2.35); await s.advance(100); await s.advance(100); });
  expect(await fire()).toMatchObject({ rounds: 10, fired: 2, dropped: 1 });
  expect(await logged('BANG. A miss: nobody is hit.')).toBe(1);

  // the man with the pistol himself (a thing that can only happen to a teacher who has come by a
  // pistol some other way): it goes down with him, and there is no more asking for it or shooting in the air
  const before = await gun(page);
  expect(before).toMatchObject({ where: 'outside', outside: true });
  await aimAt(armed, 1.0);
  expect(await fire()).toMatchObject({ rounds: 9, fired: 3, students: 0, dropped: 2, counted: 2 });
  expect((await gun(page)).men.find((m) => m.index === armed.index).down).toBe(true);
  await play(page, 0.5);
  expect(await gun(page)).toMatchObject({ where: 'outside', outside: false, canAsk: false, held: true });
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await hooks(page, (s) => { s.fastForward(70); });
  await play(page, 4);
  expect((await gun(page)).outsideShots).toBe(before.outsideShots);

  // the next period, every one of them is back on his feet, and he has his pistol again
  await hooks(page, (s) => {
    for (const st of Object.values(s.game.students)) { st.active = false; st.escalation = 0; }
    s.game.spawnTimer = Infinity;
    s.fastForward(s.game.tuning.period + 1);
  });
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  await page.locator('#endTitle').click();
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await hooks(page, (s) => s.advance(100));
  const again = await gun(page);
  expect(again).toMatchObject({ where: 'outside', outside: true, dropped: 0 });
  expect(again.men.some((m) => m.down || m.over > 0)).toBe(false);
  expect(await hooks(page, (s) => s.scene.getObjectByName('protest').userData.down)).toBe(0);
});

test('a round at the glass of a window shatters it: that round is spent, and the next goes through where the pane was', async ({ page }) => {
  test.slow();
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  // (a pistol come by some other way, so that the man outside still has his)
  await hooks(page, (s) => {
    s.game.tuning.gunRounds = 12;
    s.rules.takeGun(s.game);
    s.fastForward(0);
  });
  const men = (await gun(page)).men;
  const man = men.filter((m) => !m.armed && Math.abs(m.z - 1) < 0.8).sort((a, b) => Math.abs(a.z - 1) - Math.abs(b.z - 1))[0];
  expect(man).toBeTruthy();
  // Points the pistol at a point outside, from straight across the wall from it.
  const aimAt = (x, y, z) => hooks(page, async (s, a) => {
    s.lookAt(a.x, a.y, a.z, 2, a.z);
    await s.advance(100);
    await s.advance(100);
  }, { x, y, z });
  const fire = async () => {
    await page.keyboard.press('x');
    await hooks(page, (s) => s.advance(30));
    return hooks(page, (s) => ({
      rounds: s.game.gun.rounds, fired: s.game.tally.gunshots, students: s.game.tally.shot,
      down: s.gun().men.filter((m) => m.down).map((m) => m.index), broken: s.getaways().brokenWindows.sort(),
    }));
  };
  const logged = (text) => page.locator('#log').evaluate((log, t) => log.textContent.split(t).length - 1, text);
  const crowd = () => hooks(page, (s) => s.crowd());

  // every window shut: the crowd is a murmur through the glass, and he cannot be asked for his pistol
  await aimAt(man.x, 1.0, man.z);
  const shut = await crowd();
  expect(shut.cutoff).toBeLessThan(600);
  expect((await gun(page)).canAsk).toBe(false);

  // the round aimed at the man outside meets the pane first: the window goes, and he is still standing
  expect(await fire()).toEqual({ rounds: 11, fired: 1, students: 0, down: [], broken: [2] });
  expect(await logged('BANG. The window shatters.')).toBe(1);
  expect(await hooks(page, (s) => s.audio.cues())).toEqual(expect.arrayContaining(['gunshot', 'glass']));
  // (the glass is in pieces, in the air on both sides of the wall)
  const shards = await hooks(page, (s) => {
    let flying = 0;
    s.scene.traverse((o) => { if (o.isInstancedMesh && o.material.opacity === 0.7 && o.count > flying) flying = o.count; });
    return flying;
  });
  expect(shards).toBeGreaterThan(30);
  // it lets the crowd in like an open one, and he can be asked for the pistol through it
  await hooks(page, (s) => s.advance(100));
  const gone = await crowd();
  expect(gone.cutoff).toBeGreaterThan(8000);
  expect(gone.gain).toBeGreaterThan(shut.gain * 1.5);
  expect(gone.open).toEqual([false, false, false, false]);
  expect((await gun(page)).canAsk).toBe(true);

  // the next round goes through where the pane was, at any height in the frame: aimed at his head, he drops
  await aimAt(man.x, man.tall - 0.1, man.z);
  expect(await fire()).toEqual({ rounds: 10, fired: 2, students: 0, down: [man.index], broken: [2] });
  expect(await logged('BANG. One of the men outside goes down, and stays down.')).toBe(1);
  expect(await logged('BANG. The window shatters.')).toBe(1);

  // up close there is nothing left to open or shut, and the help key does nothing; the man with the pistol can be asked for it
  await atTheWindow(page);
  await expect(page.locator('#prompt')).toHaveText('The glass is goneQAsk for his gun');
  await page.keyboard.press('e');
  await play(page, 1);
  expect(await crowd()).toMatchObject({ open: [false, false, false, false], lift: [0, 0, 0, 0] });
  expect(await hooks(page, (s) => s.getaways().brokenWindows)).toEqual([2]);
  await expect(page.locator('#prompt')).toHaveText('The glass is goneQAsk for his gun');

  // an open window has glass still, over the raised sash: a round into that breaks the window too
  await atTheWindow(page, 1);
  await page.keyboard.press('e');
  await play(page, 1);
  await expect(page.locator('#prompt')).toHaveText('EClose the window');
  await aimAt(6.3, 2.0, -1.7);
  expect(await fire()).toEqual({ rounds: 9, fired: 3, students: 0, down: [man.index], broken: [1, 2] });
  expect(await logged('BANG. The window shatters.')).toBe(2);
  await atTheWindow(page, 1);
  await expect(page.locator('#prompt')).toHaveText('The glass is gone');
  // (shards and all, it has cost a round each and nobody in the room anything)
  expect(await hooks(page, (s) => ({ shot: Object.values(s.game.students).filter((st) => st.shot || st.removed).length, lying: s.yell().knocked.length }))).toEqual({ shot: 0, lying: 0 });
});

test('until he hands it over, the man outside fires it into the air: a few shots, unevenly spaced, and then nothing for most of a minute', async ({ page }) => {
  test.slow();
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  const clock = () => hooks(page, (s) => s.game.elapsed);
  // Plays on until he has fired `shots` times (or `limit` seconds have gone by): when each of the
  // new ones was. A tenth of a second to a frame when a shot is nearly due, and in one stride up
  // to then (frames are slow to draw here).
  const until = (shots, limit) => hooks(page, async (s, [want, most]) => {
    const fired = [];
    let had = s.gun().outsideShots;
    const end = s.game.elapsed + most;
    while (had < want && s.game.elapsed < end - 1e-6) {
      const wait = Math.min(s.gun().volley.next, end) - s.game.elapsed;
      await s.advance(wait > 0.35 ? Math.min(4000, Math.round((wait - 0.25) * 1000)) : 100);
      const now = s.gun().outsideShots;
      if (now > had) fired.push({ at: s.game.elapsed, flash: s.gun().hisFlash, loud: s.gun().outsideLoud });
      had = now;
    }
    return fired;
  }, [shots, limit]);

  // nothing for the first eight seconds of the period
  expect(await gun(page)).toMatchObject({ outsideShots: 0, hisFlash: false, volley: { next: 8, left: 0 } });
  expect(await clock()).toBeLessThan(7);
  // (a frame plays five seconds at the most, however long it is told to)
  await hooks(page, async (s) => { while (s.game.elapsed < 7.55) await s.advance(Math.min(4000, Math.round((7.6 - s.game.elapsed) * 1000))); });
  expect(await clock()).toBeLessThan(7.9);
  expect(await gun(page)).toMatchObject({ outsideShots: 0, hisFlash: false });
  const cuesBefore = (await hooks(page, (s) => s.audio.cues())).filter((c) => c === 'gunshot').length;

  // then the first shot: the recording, a flash at his muzzle, and a line for those who can't hear it
  const [first] = await until(1, 2);
  expect(first.at).toBeGreaterThanOrEqual(8);
  expect(first.at).toBeLessThan(8.15);
  expect(first.flash).toBe(true);
  expect((await hooks(page, (s) => s.audio.cues())).filter((c) => c === 'gunshot').length).toBe(cuesBefore + 1);
  await expect(lastLog(page)).toHaveText('Outside, the man with the pistol fires it into the air.');
  // (the windows are shut: it comes through the glass, a good deal quieter than it is)
  expect(first.loud).toBe(0);
  // (the flash is gone again at once, and he still has the thing)
  await hooks(page, (s) => s.advance(250));
  expect(await gun(page)).toMatchObject({ hisFlash: false, where: 'outside', outside: true, held: false });

  // the rest of the burst: one to three more, each 1.0 to 3.1 seconds after the one before
  const burst = [first];
  for (;;) {
    const left = (await gun(page)).volley.left;
    if (!left) break;
    const [next] = await until(burst.length + 1, 4);
    expect(next, 'a shot was due and did not come').toBeTruthy();
    const gap = next.at - burst.at(-1).at;
    expect(gap).toBeGreaterThan(0.99);
    expect(gap).toBeLessThan(3.21);
    // (in whole tenths of a second, give or take the frame it fell in)
    const off = Math.abs(gap * 10 - Math.round(gap * 10));
    expect(off < 0.05 || Math.round(gap * 10) >= 10).toBe(true);
    burst.push(next);
  }
  expect(burst.length).toBeGreaterThanOrEqual(2);
  expect(burst.length).toBeLessThanOrEqual(4);
  // one line in the log for the burst, not one for every shot
  expect(await page.locator('#log').evaluate((log) => log.textContent.split('fires it into the air').length - 1)).toBe(1);

  // and then nothing until 48 seconds after the last of them
  const due = (await gun(page)).volley.next;
  expect(due - burst.at(-1).at).toBeGreaterThan(47.89);
  expect(due - burst.at(-1).at).toBeLessThan(48.01);
  expect(await until(burst.length + 1, 6)).toEqual([]);

  // paused, the clock stands still and so does he
  await hooks(page, (s) => { s.fastForward(s.gun().volley.next - s.game.elapsed - 0.6); });
  await hooks(page, (s) => s.advance(100));
  expect((await gun(page)).outsideShots).toBe(burst.length);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await hooks(page, async (s) => { for (let i = 0; i < 4; i++) await s.advance(1000); });
  expect((await gun(page)).outsideShots).toBe(burst.length);
  await page.locator('#resumeBtn').click();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  // (his window is opened while he waits: the next one is heard as what it is)
  await atTheWindow(page);
  await page.keyboard.press('e');
  const [second] = await until(burst.length + 1, 4);
  expect(second, 'the second burst did not begin').toBeTruthy();
  expect(second.at).toBeGreaterThan(due - 0.01);
  expect(second.at).toBeLessThan(due + 2.5);
  expect(await page.locator('#log').evaluate((log) => log.textContent.split('fires it into the air').length - 1)).toBe(2);
  // (the one after it, a second or more later, comes through a window that is all the way up)
  const [open] = await until(burst.length + 2, 4);
  expect(open, 'the second burst had only the one shot').toBeTruthy();
  expect(open.at - second.at).toBeGreaterThan(0.99);
  expect(open.loud).toBeGreaterThan(0.85);

  // asked for it, he stops: he is handing it over, and after that it is not his to fire
  const before = (await gun(page)).outsideShots;
  await atTheWindow(page);
  await page.keyboard.press('q');
  expect((await gun(page)).where).toBe('asked');
  await play(page, 2.5);
  expect(await gun(page)).toMatchObject({ where: 'held', held: true, hisFlash: false });
  await hooks(page, (s) => { s.fastForward(60); });
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(1000); });
  expect((await gun(page)).outsideShots).toBe(before);
});

test('when the last student in the room goes down, the period still runs on to the bell', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await quietClass(page);
  // (a pistol with a round for everybody, and all but one of them already on the floor)
  const last = await hooks(page, (s) => {
    s.game.tuning.gunRounds = 8;
    s.rules.takeGun(s.game);
    const ids = s.game.roster.map((r) => r.id);
    for (const id of ids.slice(0, -1)) s.rules.fire(s.game, id);
    s.fastForward(0);
    return ids.at(-1);
  });
  await play(page, 1);
  expect(await hooks(page, (s) => ({ over: s.game.phase, lying: s.yell().knocked.filter((k) => k.stay).length, seen: Object.values(s.world.students).filter((g) => g.visible).length })))
    .toEqual({ over: 'lesson', lying: 7, seen: 8 });
  await expect(page.locator('#endOverlay')).toBeHidden();

  await lookAcrossAt(page, last);
  await page.keyboard.press('x');
  await hooks(page, (s) => s.advance(30));
  expect(await hooks(page, (s, id) => s.game.students[id].shot, last)).toBe(true);
  // an empty room is still a period: nothing ends until the bell
  await hooks(page, (s) => s.fastForward(20));
  await play(page, 0.5);
  expect(await hooks(page, (s) => ({ phase: s.game.phase, running: s.running }))).toEqual({ phase: 'lesson', running: true });
  await expect(page.locator('#endOverlay')).toBeHidden();
  await hooks(page, (s) => s.fastForward(s.game.tuning.period));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  expect(await hooks(page, (s) => s.game.outcome)).toEqual({ won: true, reason: 'bell' });
  await page.locator('#endTitle').click();
  await expect(page.locator('#statShot')).toHaveText('8');
});

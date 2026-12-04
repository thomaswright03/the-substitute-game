import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// Line 4 of the phone (src/hypno.js): the mentalist, his five tricks, the code he leaves on the
// board, and what he leaves behind when he snaps his fingers at the door: a perfect class for
// half a minute, chickens for twenty seconds, and then the class it was.

const ACT = [
  'You. Think of any number from one to a thousand. Don’t tell me. Whisper it to her.',
  'It’s not a round number. It’s odd. Four hundred... and seventeen.',
  'Somebody close that door.',
  'It’s been there all week.',
  'Substitute. Think of any number. Don’t say it.',
  'Double it.',
  'Add eight.',
  'Halve it.',
  'Now take away the number you started with.',
  'You’re thinking of four.',
  'Pick one. Don’t touch it. Don’t even look at it too long.',
  'Got it? Good.',
  'I took yours.',
  'And you. The substitute. You’ve been very quiet.',
  'It’s late where you are, isn’t it.',
  'It’s early where you are. You haven’t even eaten.',
  'It’s the middle of the day where you are. Shouldn’t you be at work?',
  'And you’re sitting somewhere in...',
  'One more. In here they call you the teacher. That’s not your name.',
  'Nice to finally meet you.',
];
// What he has said so far, by which line of his act each was.
const said = (page) => hooks(page, (s) => s.hypno().said);
// The act goes on until he has said line `n` (and no further).
const until = (page, n) => hooks(page, (s, line) => s.runVisit(() => s.hypno().said.includes(line), 300), n);

async function begin(page) {
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
    s.holdTime();
  });
  // (the frame that was already on its way plays, and from here on no time passes by itself)
  await hooks(page, (s) => s.advance(1));
}

const call = (page) => hooks(page, (s) => { s.rules.phoneCall(s.game, 4); s.fastForward(4.5); });
const logLines = (page) => page.evaluate(() => [...document.querySelectorAll('#log div')].map((d) => d.textContent));
// Lets `seconds` of the period go by (the rules and the students, without waiting for frames).
const pass = (page, seconds) => hooks(page, (s, n) => {
  for (let i = 0; i < n * 10; i++) { s.rules.tick(s.game, 0.1, {}); s.stepStudents(0.1, 1); }
  s.fastForward(0);
}, seconds);
const phases = (page) => hooks(page, (s) => Object.fromEntries(s.game.roster.map((r) => [r.id, s.rules.entranced(s.game, r.id)])));
// How each student is sitting or standing: on their feet (a walking student's feet are on the floor), elbows out, head up.
const bodies = (page, ids) => hooks(page, (s, list) => Object.fromEntries(list.map((id) => {
  const g = s.world.students[id];
  return [id, { standing: g.position.y === 0, elbow: g.userData.parts.joints.UpperArmL.rotation.z, look: s.headForward(id)[1], x: g.position.x, z: g.position.z }];
})), ids);

test('line 4: the mentalist snaps his fingers on his way out and the class goes under; for half a minute it is a perfect class, then it is chickens, then it is itself again', async ({ page }) => {
  test.setTimeout(300_000);
  await begin(page);
  await call(page);
  // (said in the log, though not last: the checklist ticks its first line off in the same moment)
  await expect(page.locator('#log')).toContainText('A tall man in a tailcoat and a cape lets himself in. He has a pocket watch on a chain.');
  // two of the class are acting up (one is out of her seat); one is in the corner; one has gone
  await activate(page, 'steve', 62);
  await activate(page, 'mikeOxlong', 70);
  await hooks(page, (s) => {
    Object.assign(s.game.students.steve, { warnedHigh: true, eggedOnNoted: true });
    Object.assign(s.game.students.mikeOxlong, { up: true, warnedHigh: true, eggedOnNoted: true });
    Object.assign(s.game.students.hughJass, { detained: true, timedOut: true });
    s.game.students.dixieNormous.removed = true;
    s.stepStudents(0.1, 60);
  });
  const seats = await bodies(page, ['mikeOxlong', 'steve']);
  expect(seats.mikeOxlong.standing).toBe(true);
  expect(seats.steve.standing).toBe(false);

  // in at the door, up the aisle to the front, and round to face the class
  await hooks(page, (s) => s.runVisit(() => s.hypno().phase === 'act'));
  const front = await hooks(page, (s) => s.hypno());
  expect(front.man).toMatchObject({ visible: true, x: front.front.x, z: front.front.z, yaw: 0, walking: false });

  // the whole of his act, with two of the four who have a line in it not there to say it:
  // somebody who is in their seat says it for them, and nobody is under while he is at it
  await hooks(page, (s) => s.runVisit(() => s.hypno().phase === 'out', 300));
  const act = await hooks(page, (s) => ({ h: s.hypno(), bound: s.rules.spellbound(s.game), who: document.getElementById('shoutName').textContent }));
  expect(act.bound).toBe(false);
  expect(act.h.heard.map((h) => h.line)).toEqual([0, 1, 2]);
  expect(act.h.heard[0].who).toBe('benDover');
  expect(act.h.heard[2].who).toBe('steve');
  expect(['moeLester', 'mikeHunt', 'gabeIches', 'mikeOxlong']).toContain(act.h.heard[1].who);
  expect(act.h.board.at(-1)).toEqual({ row: 3, text: '4174', done: true });

  // at the door he snaps his fingers: they are under
  await hooks(page, (s) => { s.runVisit(() => s.rules.spellbound(s.game), 60); s.fastForward(0); });
  expect(await hooks(page, (s) => s.audio.cues().includes('spell'))).toBe(true);
  expect(await logLines(page)).toContain('At the door the mentalist snaps his fingers, once, and is gone.');
  await expect(lastLog(page)).toHaveText('The whole class goes under. Every one of them is sitting up straight, hands folded.');
  expect(await phases(page)).toEqual({
    benDover: 'under', moeLester: 'under', steve: 'under', mikeHunt: 'under', gabeIches: 'under', mikeOxlong: 'under',
    // (in the corner, and gone: left as they are)
    hughJass: null, dixieNormous: null,
  });
  expect(await hooks(page, (s) => s.game.roster.filter((r) => s.game.students[r.id].active).length)).toBe(0);

  // ...and he goes, and the class does not notice
  await hooks(page, (s) => s.runVisit());
  expect(await hooks(page, (s) => ({ h: s.hypno().phase, man: s.hypno().man.visible, phone: s.game.phone, bound: s.rules.spellbound(s.game) })))
    .toEqual({ h: 'gone', man: false, phone: { called: [4], ringing: null, visit: null }, bound: true });

  // a perfect class: everybody in their seat (the one who was wandering has walked back), sitting
  // up, and nothing rising, for as long as they are under
  const tune = await hooks(page, (s) => ({ under: s.tuning.tranceSeconds, chickens: s.tuning.chickenSeconds }));
  expect(tune).toEqual({ under: 30, chickens: 20 });
  await hooks(page, (s) => { s.game.spawnTimer = 0.5; });
  await pass(page, 12);
  const perfect = await bodies(page, ['benDover', 'moeLester', 'steve', 'mikeHunt', 'gabeIches', 'mikeOxlong']);
  for (const [id, b] of Object.entries(perfect)) {
    expect(b.standing, id + ' is in their seat').toBe(false);
    expect(b.look, id + ' is looking straight ahead').toBeGreaterThan(-0.2);
    expect(Math.abs(b.elbow), id).toBeLessThan(0.8);
  }
  expect(await hooks(page, (s) => ({ active: s.game.roster.filter((r) => s.game.students[r.id].active).length, steve: s.game.students.steve.escalation, timer: s.game.spawnTimer })))
    .toEqual({ active: 0, steve: 0, timer: 0.5 });
  // (the teacher is not under: the period's clock has been running all the while)
  await pass(page, 17);
  expect((await phases(page)).steve).toBe('under');

  // thirty seconds after the word: chickens, the one in the corner too
  await pass(page, 2);
  expect(await logLines(page)).toContain('The class comes out of it. As chickens.');
  expect(await phases(page)).toEqual({
    benDover: 'chickens', moeLester: 'chickens', steve: 'chickens', mikeHunt: 'chickens', gabeIches: 'chickens', mikeOxlong: 'chickens', hughJass: 'chickens',
    dixieNormous: null,
  });
  await pass(page, 6);
  const flock = await bodies(page, ['benDover', 'moeLester', 'steve', 'mikeHunt', 'gabeIches', 'mikeOxlong', 'hughJass']);
  for (const [id, b] of Object.entries(flock)) {
    // out of their seats and strutting, elbows out (the one in the corner flaps where they sit)
    if (id !== 'hughJass') expect(b.standing, id + ' is out of their seat').toBe(true);
    expect(b.elbow, id + ' has their elbows out').toBeGreaterThan(0.6);
  }
  expect(await hooks(page, (s) => s.game.roster.filter((r) => s.game.students[r.id].active).length)).toBe(0);
  // ...and it sounds like it
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(400); });
  expect(await hooks(page, (s) => s.audio.cues().filter((c) => c === 'cluck').length)).toBeGreaterThanOrEqual(2);

  // twenty seconds of that, and they are themselves again: as rowdy as they were before he came
  // (31 s, 6 s and 2.4 s have gone by since the word: this takes it just past the fifty)
  await pass(page, 10.8);
  expect(await logLines(page)).toContain('They shake it off, and are themselves again. Which is a pity.');
  const after = await hooks(page, (s) => ({
    bound: s.rules.spellbound(s.game), steve: s.game.students.steve, mike: s.game.students.mikeOxlong, moe: s.game.students.moeLester.active, hugh: s.game.students.hughJass.detained,
  }));
  expect(after.bound).toBe(false);
  expect(after.steve.active).toBe(true);
  expect(after.steve.escalation).toBeGreaterThanOrEqual(62);
  expect(after.steve.escalation).toBeLessThan(66);
  expect(after.mike).toMatchObject({ active: true, up: true });
  expect(after.mike.escalation).toBeGreaterThanOrEqual(70);
  expect(after.mike.escalation).toBeLessThan(75);
  expect(after).toMatchObject({ moe: false, hugh: true });
  expect(Object.values(await phases(page)).every((p) => p === null)).toBe(true);
});

test('shown the door before he has finished, he goes: the code is on the board and the class goes under all the same', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ hypnotist: 1 })));
  await begin(page);
  await call(page);
  await expect(lastLog(page)).toHaveText('You have seen this one before: N sends them on their way.');
  await activate(page, 'steve', 62);
  await hooks(page, (s) => Object.assign(s.game.students.steve, { up: true, warnedHigh: true, eggedOnNoted: true }));
  await until(page, 0);
  expect(await hooks(page, (s) => s.rules.spellbound(s.game))).toBe(false);
  await page.keyboard.press('n');
  const cut = await hooks(page, async (s) => {
    await s.advance(0);
    await s.advance(0);
    return { h: s.hypno(), phone: s.game.phone, bound: s.rules.spellbound(s.game), steve: s.rules.entranced(s.game, 'steve'), active: s.game.students.steve.active };
  });
  expect(cut.h).toMatchObject({ phase: 'gone', man: { visible: false } });
  expect(cut).toMatchObject({ phone: { called: [4], ringing: null, visit: null }, bound: true, steve: 'under', active: false });
  expect(await logLines(page)).toContain('The whole class goes under. Every one of them is sitting up straight, hands folded.');
  expect(cut.h.board).toEqual([{ row: 3, text: '4174', done: true }]);
  expect(await logLines(page)).toContain('Last, he chalks a row of numbers and underlines it twice: 4174. It has the look of a password.');
});

test('the mentalist’s five tricks: the number on the door, the four, the card that goes, the time and the place on the board, the name, and the code', async ({ page }) => {
  test.setTimeout(300_000);
  await begin(page);
  // nine in the evening in Ohio, for a player Steam calls Big Dave
  await hooks(page, (s) => {
    s.hypno.clock(new Date(2026, 11, 3, 21, 7));
    s.hypno.place({ country: 'US', region: 'OH' }, 'America/New_York');
    s.hypno.called('  Big Dave 🔥 ');
  });
  // the number has been on the back of the door since before he came
  expect(await hooks(page, (s) => { let there = false; s.scene.traverse((o) => { if (o.name === 'doorNumber') there = o.visible; }); return there; })).toBe(true);
  await call(page);
  await hooks(page, (s) => s.runVisit(() => s.hypno().phase === 'act'));

  // 1. the number: one of them is told to think of it, and whispers it to her
  await until(page, 0);
  expect(await hooks(page, (s) => ({ shout: s.shout(), who: document.getElementById('shoutName').textContent, h: s.hypno() }))).toMatchObject({ shout: { id: 'hypnotist', text: ACT[0] }, who: 'Mentalist', h: { look: 'class', hand: 'point', door: 1 } });
  await until(page, 1);
  expect(await logLines(page)).toContain('Ben Dover whispers something to Dixie Normous, behind a hand.');
  await until(page, 2);
  expect((await hooks(page, (s) => s.hypno().heard))).toEqual([{ line: 0, who: 'benDover' }, { line: 1, who: 'dixieNormous' }]);
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'benDover' || l.id === 'dixieNormous').map((l) => l.text).slice(-2))).toEqual(['No way. NO WAY.', 'That’s what he said! That’s EXACTLY what he said!']);
  // the door shuts, and there it is
  await until(page, 3);
  expect(await hooks(page, (s) => ({ door: s.hypno().door, slam: s.audio.cues().includes('slam') }))).toEqual({ door: 0, slam: true });
  expect(await logLines(page)).toContain('The door swings shut. Across the back of it, in red paint that is long dry: 417.');
  await until(page, 4);
  expect((await hooks(page, (s) => s.hypno().heard)).at(-1)).toEqual({ line: 2, who: 'steve' });

  // 2. the teacher's number: he turns to wherever the teacher is, and it comes to four
  const facing = await hooks(page, (s) => { s.runVisit((t) => t >= 1); const h = s.hypno(); return { yaw: h.man.yaw, want: Math.atan2(s.camera.position.x - h.man.x, s.camera.position.z - h.man.z), look: h.look }; });
  expect(facing.look).toBe('player');
  expect(Math.abs(facing.yaw - facing.want)).toBeLessThan(0.05);
  await until(page, 9);
  expect(await said(page)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(await hooks(page, (s) => s.hypno())).toMatchObject({ hand: 'four', man: { fingers: true } });
  expect(await logLines(page)).toContain('He holds up four fingers.');

  // 3. six cards; then five, and none of them one of the six
  await until(page, 10);
  const six = await hooks(page, (s) => { s.runVisit((t) => t >= 1); return s.hypno(); });
  expect(six.cards).toHaveLength(6);
  expect(six.man).toMatchObject({ cardsShown: 6, fingers: false });
  // (they are not for picking up: looking straight at them offers nothing to do with them)
  expect(await hooks(page, (s) => { let hit = 0; s.scene.traverse((o) => { if (o.userData.card) { const found = []; o.raycast(null, found); hit += found.length; } }); return hit; })).toBe(0);
  await until(page, 12);
  const five = await hooks(page, (s) => s.hypno());
  expect(five.cards).toHaveLength(5);
  expect(five.man.cardsShown).toBe(5);
  for (const card of five.cards) expect(six.cards).not.toContain(card);
  expect(new Set(five.cards.map((c) => c.split(' ')[0]))).toEqual(new Set(['K', 'Q', 'J']));
  expect(await logLines(page)).toContain('He sweeps them up, and lays five back. Not one of them was there before.');

  // 4. it is late, and he writes how late, and where: the state, and nothing nearer
  await until(page, 17);
  expect((await said(page)).slice(-3)).toEqual([13, 14, 17]);
  expect(await hooks(page, (s) => s.hypno().man.cardsShown)).toBe(0);
  expect(await hooks(page, (s) => s.hypno().board)).toEqual([{ row: 0, text: '9:07 PM', done: true }]);
  expect(await logLines(page)).toContain('He turns to the board and chalks up the time: 9:07 PM.');
  await until(page, 18);
  expect(await hooks(page, (s) => s.hypno().board[1])).toEqual({ row: 1, text: 'Ohio', done: true });

  // 5. the name, a letter at a time (the board has it, and nothing he says or the log does)
  const writing = await hooks(page, (s) => { s.runVisit(() => { const row = s.hypno().board[2]; return !!row && row.text.length >= 3; }, 60); return s.hypno(); });
  expect(writing).toMatchObject({ look: 'board', hand: 'write' });
  expect('Big Dave').toContain(writing.board[2].text);
  expect(writing.board[2].done).toBe(false);
  expect(Math.abs(Math.abs(writing.man.yaw) - Math.PI)).toBeLessThan(0.3);
  await until(page, 19);
  expect(await hooks(page, (s) => s.hypno().board[2])).toEqual({ row: 2, text: 'Big Dave', done: true });
  expect(await hooks(page, (s) => s.audio.cues().includes('chalk'))).toBe(true);

  // ...and the code, under it all; then he goes
  await hooks(page, (s) => s.runVisit(() => s.hypno().phase === 'out', 120));
  const end = await hooks(page, (s) => s.hypno());
  expect(end.heard.at(-1)).toEqual({ line: 3, who: 'hughJass' });
  expect(end.said).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, 18, 19]);
  expect(end.board).toEqual([{ row: 0, text: '9:07 PM', done: true }, { row: 1, text: 'Ohio', done: true }, { row: 2, text: 'Big Dave', done: true }, { row: 3, text: '4174', done: true }]);
  const log = await logLines(page);
  expect(log).toContain('Last, he chalks a row of numbers and underlines it twice: 4174. It has the look of a password.');
  // (what is spoken, and what the log keeps, has neither the place nor the name in it)
  const spoken = await hooks(page, (s) => s.voice.lines().map((l) => l.text).join(' | '));
  for (const text of [log.join(' | '), spoken]) {
    expect(text).not.toContain('Ohio');
    expect(text).not.toContain('Big Dave');
  }
  expect(spoken).not.toContain('9:07');
  await hooks(page, (s) => { s.runVisit(undefined, 60); s.fastForward(0); });
  expect(await hooks(page, (s) => ({ h: s.hypno().phase, man: s.hypno().man.visible, board: s.hypno().board.length }))).toEqual({ h: 'gone', man: false, board: 4 });

  // the code opens the folder marked staff only, and nothing else does
  await hooks(page, (s) => { s.computer.staff(false); s.computer.open(); s.computer.app('staff'); });
  const folder = page.locator('#computerOverlay .pcWindow[data-app="staff"]');
  await expect(folder.locator('.sfLocked')).toHaveText('This folder is locked. Staff only.');
  await folder.locator('#staffCode').fill('417');
  await page.keyboard.press('Enter');
  await expect(folder.locator('#staffWrong')).toBeVisible();
  await expect(folder.locator('.flItem')).toHaveCount(0);
  await folder.locator('#staffCode').fill('4174');
  await folder.locator('#staffUnlock').click();
  await expect(folder.locator('.flItem .pcIconName')).toHaveText(['Substitutes this year.txt', 'Checkers.txt', 'RE the man on line 4.txt']);
  await folder.locator('.flItem').nth(2).click();
  await expect(folder.locator('.sfNoteText')).toContainText('Line 4 was disconnected in 1998.');
  await folder.locator('#staffBack').click();
  await expect(folder.locator('.flItem')).toHaveCount(3);
  expect(await hooks(page, (s) => s.computer().staff)).toEqual({ open: true, reading: -1 });
  await hooks(page, (s) => s.computer.staff(false));
});

test('on the web page there is no name to know, and with nothing to say where the player is he does not guess: the morning, the time, the code, and out', async ({ page }) => {
  test.setTimeout(300_000);
  await begin(page);
  await hooks(page, (s) => {
    s.hypno.clock(new Date(2026, 11, 3, 6, 30));
    s.hypno.place(null, 'UTC');
  });
  await call(page);
  await hooks(page, (s) => s.runVisit(() => s.hypno().phase === 'out', 300));
  const end = await hooks(page, (s) => s.hypno());
  expect(end.knows).toEqual({ part: 'morning', time: '6:30 AM', where: '', name: '' });
  expect(end.said).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15]);
  expect(end.heard.map((h) => h.line)).toEqual([0, 1, 2]);
  expect(end.board).toEqual([{ row: 0, text: '6:30 AM', done: true }, { row: 3, text: '4174', done: true }]);
  // with no answer from the site, the time zone will do: a country, or a continent
  await hooks(page, (s) => s.hypno.place(null, 'Europe/Madrid'));
  expect(await hooks(page, (s) => s.hypno.where())).toEqual({ kind: 'country', code: 'ES' });
  await hooks(page, (s) => s.hypno.place({ country: 'NL', region: 'NH' }, 'America/Chicago'));
  expect(await hooks(page, (s) => s.hypno.where())).toEqual({ kind: 'country', code: 'US' });
  // (a test run asks nobody anything)
  expect(await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.name.includes('api/place')).length)).toBe(0);
});

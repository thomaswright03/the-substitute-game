import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// Line 4 of the phone (src/hypno.js): the hypnotist, and what he leaves behind: a perfect class
// for half a minute, chickens for twenty seconds, and then the class it was.

const LINES = [
  'Good morning. Eyes on the watch, if you please. All of you.',
  'Back, and forth. Back, and forth. Your eyelids are very heavy.',
  'You are calm. You are in your seats. You have never thrown anything in your lives.',
  'And when you wake... well. You will see. Sleep!',
];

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

test('line 4: the hypnotist puts the class under; for half a minute it is a perfect class, then it is chickens, then it is itself again', async ({ page }) => {
  test.setTimeout(300_000);
  await begin(page);
  await call(page);
  await expect(lastLog(page)).toHaveText('A tall man in a tailcoat and a cape lets himself in. He has a pocket watch on a chain.');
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
  await hooks(page, (s) => s.runVisit(() => s.hypno().phase === 'patter'));
  const front = await hooks(page, (s) => s.hypno());
  expect(front.man).toMatchObject({ visible: true, x: front.front.x, z: front.front.z, yaw: 0, walking: false });

  // four lines of patter, the watch going back and forth; nobody is under until the last word
  let swung = 0;
  for (let i = 0; i < LINES.length; i++) {
    await hooks(page, (s, n) => s.runVisit(() => s.hypno().said >= n), i + 1);
    const now = await hooks(page, (s) => ({
      shout: s.shout(), who: document.getElementById('shoutName').textContent, said: s.voice.lines().filter((l) => l.id === 'hypnotist').map((l) => l.text),
      bound: s.rules.spellbound(s.game), watch: s.hypno().man.watch,
    }));
    expect(now.shout).toEqual({ id: 'hypnotist', text: LINES[i] });
    expect(now.who).toBe('Hypnotist');
    expect(now.said).toEqual(LINES.slice(0, i + 1));
    expect(now.bound, 'line ' + (i + 1)).toBe(false);
    swung = Math.max(swung, Math.abs(now.watch));
    await hooks(page, (s) => s.runVisit((t) => t >= 0.6));
    swung = Math.max(swung, Math.abs(await hooks(page, (s) => s.hypno().man.watch)));
  }
  expect(swung).toBeGreaterThan(0.3);
  expect(await hooks(page, (s) => s.audio.cues().includes('tick'))).toBe(true);

  // the word: they are under
  await hooks(page, (s) => { s.runVisit(() => s.rules.spellbound(s.game)); s.fastForward(0); });
  await expect(lastLog(page)).toHaveText('The whole class goes under. Every one of them is sitting up straight, hands folded.');
  expect(await phases(page)).toEqual({
    benDover: 'under', moeLester: 'under', steve: 'under', mikeHunt: 'under', gabeIches: 'under', mikeOxlong: 'under',
    // (in the corner, and gone: left as they are)
    hughJass: null, dixieNormous: null,
  });
  expect(await hooks(page, (s) => s.game.roster.filter((r) => s.game.students[r.id].active).length)).toBe(0);

  // he bows, and goes, and the class does not notice
  await hooks(page, (s) => s.runVisit(() => s.hypno().phase === 'bow'));
  await hooks(page, (s) => s.runVisit((t) => t >= 0.7));
  expect(await hooks(page, (s) => s.hypno().man.bow)).toBeGreaterThan(0.6);
  await hooks(page, (s) => s.runVisit());
  await expect(lastLog(page)).toHaveText('The hypnotist bows to the room, and leaves. The class does not notice.');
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

test('shown the door before he has finished, he goes, and the class goes under all the same', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ hypnotist: 1 })));
  await begin(page);
  await call(page);
  await expect(lastLog(page)).toHaveText('You have seen this one before: N sends them on their way.');
  await activate(page, 'steve', 62);
  await hooks(page, (s) => Object.assign(s.game.students.steve, { up: true, warnedHigh: true, eggedOnNoted: true }));
  await hooks(page, (s) => s.runVisit(() => s.hypno().said >= 1));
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
});

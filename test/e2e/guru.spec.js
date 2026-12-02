import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, shippedVoices, startRound } from './helpers.js';

// Line 1 of the phone (src/guru.js): the motivational speaker, his supercar, and the hole it
// leaves in the back wall (src/breach.js).

// His script (the owner's): always the opener; then three from the pool, drawn afresh each visit;
// then "So fix your lives"; then the closer, said pointing at the teacher.
const OPEN = 'Listen up. Look around you. Every single one of you is financially pathetic.';
const POOL = [
  'I arrived here in a $400,000 supercar. You arrived here in a vehicle that stops every 200 feet to pick up strangers.',
  'It’s third period. Three hours into the day. And not one of you has closed a business deal. Disgusting.',
  'Winners wake up at 4 AM. Champions take ice baths. You lot can’t even stay awake through algebra.',
  'Your father has a job. Your grandfather had a job. And somehow you’ve managed to inherit absolutely none of their ambition.',
  'You have 17 missing assignments. I have 17 businesses. We are not the same.',
  'You ask your mother for money. I ask my accountant why there is only 8 million in my account.',
  'The only thing you’re grinding is your pencil against that worksheet.',
  'You think you’re tired? I’ve been awake for 38 hours negotiating with billionaires.',
  'Your teacher says you have potential. Potential is what poor people call excuses.',
  'I don’t believe in homework. I believe in home ownership.',
  'Look at this classroom. Not one person here looks like they’ve ever had a tax attorney.',
];
const FIX = 'So fix your lives. Starting now. Delete TikTok. Fire your parents. Buy a Lamborghini.';
const CLOSE = 'Because if you don’t, you’ll end up exactly like that man over there. A substitute teacher. No Bugatti. No business empire. No women. And worst of all... hourly wages.';
// the music in his car: how it is heard from the corridor, at its top, and under his voice
const MUSIC = { outside: 0.11, muffled: 520, top: 0.85, under: 0.17, clear: 20000 };
// ...and where in its recording it has to be: the downbeat that lands on the wall, 11.73 s into
// the cut the game ships, with ten seconds of lead-in before it
const THEME = { burst: 11.73, lead: 10, start: 1.73 };
const theme = (page) => hooks(page, (s) => ({ loop: s.loop('guruTheme'), at: s.guru().theme.at, phase: s.guru().phase }));

// `recordings`: which of the recordings that ship with the game are there to be found. None, by
// default: these tests are about the visit, and every line is then the fallback voice's (a line
// with a recording is played from it instead, and never reaches the speech voice at all).
async function begin(page, recordings = {}) {
  await fakeSpeech(page);
  if (Object.keys(recordings).length) await shippedVoices(page, recordings);
  else await noShippedVoices(page);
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

// A student who has been acting up for a while: the class has been told all there is to tell about it.
async function actingUp(page, id, escalation) {
  await activate(page, id, escalation);
  await hooks(page, (s, sid) => Object.assign(s.game.students[sid], { up: true, warnedHigh: true, eggedOnNoted: true }), id);
}

// The call, and the wait for it to be answered.
const call = (page) => hooks(page, (s) => { s.rules.phoneCall(s.game, 1); s.fastForward(4.5); });
// Plays the visit on until he is in `phase` (or has said `said` lines).
const until = (page, want) => hooks(page, (s, w) => s.runVisit(() => (w.phase ? s.guru().phase === w.phase : s.guru().said >= w.said)), want);

test('line 1: a supercar comes through the back wall, the motivational speaker lectures the class into the ground, and the hole stays', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  expect(await hooks(page, (s) => s.visits())).toEqual(['speaker', 'food', 'chief', 'hypnotist', null, null]);
  // the wall he comes through is clear of the desks, the door, the bin, the bookshelf and the emergency panel
  const room = await hooks(page, (s) => ({ breach: s.breach(), boxes: s.world.boxColliders.map((b) => ({ ...b })) }));
  expect(room.breach.open).toBe(false);
  for (const b of room.boxes) {
    const beside = b.maxX <= room.breach.x0 || b.minX >= room.breach.x1;
    expect(beside || b.maxZ < 2.4, JSON.stringify(b)).toBe(true);
  }
  expect(room.breach.x0).toBeGreaterThan(-1.25 + 0.21); // the emergency panel, 0.42 m wide at x -1.25
  expect(room.breach.top).toBeLessThan(2.45); // the number line on the wall above

  await call(page);
  await expect(lastLog(page)).toHaveText('An engine, out in the corridor. Getting closer. A lot closer.');
  // (three of the class are acting up when he arrives)
  await actingUp(page, 'steve', 90);
  await actingUp(page, 'hughJass', 50);
  await actingUp(page, 'benDover', 20);
  expect(await hooks(page, (s) => ({ phase: s.guru().phase, open: s.breach().open, visit: s.game.phone.visit })))
    .toEqual({ phase: 'coming', open: false, visit: 1 });
  // his music is heard before he is seen: quiet and muffled, as the crowd is through shut windows,
  // and started far enough into the recording for its downbeat to arrive with the car
  const far = await theme(page);
  expect(far.loop.cutoff).toBe(MUSIC.muffled);
  expect(far.loop.at).toBeCloseTo(THEME.start, 5);
  expect(far.loop.gain).toBeCloseTo(MUSIC.outside / 2, 5);
  expect(far.at).toBeCloseTo(THEME.start, 5);
  const cue = await hooks(page, (s) => s.guru().theme);
  expect(cue.burst).toBe(THEME.burst);
  expect(cue.coming).toBe(THEME.lead);
  expect(cue.start).toBeCloseTo(THEME.start, 5);
  // (the recording is the one the game ships, and is listed for this cue)
  const listed = await page.evaluate(() => fetch('assets/sfx/manifest.json').then((r) => r.json()).then((m) => m.sounds.guruTheme));
  expect(listed).toEqual(['guruTheme.mp3']);
  expect((await page.request.get('/assets/sfx/guruTheme.mp3')).ok()).toBe(true);
  await hooks(page, (s) => s.runVisit((t) => t >= 3));
  const nearer = await theme(page);
  expect(nearer.phase).toBe('coming');
  expect(nearer.loop.cutoff).toBe(MUSIC.muffled);
  expect(nearer.loop.gain).toBeGreaterThan(far.loop.gain);
  expect(nearer.loop.gain).toBeLessThanOrEqual(MUSIC.outside);
  expect(nearer.at).toBeCloseTo(THEME.start + 3, 1);

  // through the wall
  await until(page, { phase: 'burst' });
  await expect(lastLog(page)).toHaveText('A supercar comes through the back wall. Nobody is hurt. The wall is.');
  const burst = await hooks(page, (s) => ({
    breach: s.breach(), cues: s.audio.cues(), wall: s.scene.getObjectByName('wallBack').geometry.type, trim: s.scene.getObjectByName('breachTrim').visible,
    rubble: s.scene.getObjectByName('breach').visible, car: s.guru().car,
  }));
  expect(burst.breach.open).toBe(true);
  // (no tape across it while the car that made it is still in it)
  expect(burst.breach).toMatchObject({ taped: false, tapeShown: false });
  expect(burst.cues).toEqual(expect.arrayContaining(['engine', 'crash', 'glass']));
  // the wall goes, and the music with it: unmuffled, at its top, on that downbeat
  const hit = await theme(page);
  expect(hit.loop).toMatchObject({ gain: MUSIC.top, cutoff: MUSIC.clear, at: THEME.burst });
  expect(Math.abs(hit.at - THEME.burst)).toBeLessThan(0.051);
  expect(burst).toMatchObject({ wall: 'ShapeGeometry', trim: false, rubble: true });
  expect(burst.car.visible).toBe(true);

  // it stops short of the desks, its tail still in the hole, and is in the way for as long as it stands there
  await until(page, { phase: 'out' });
  const parked = await hooks(page, (s) => ({ g: s.guru(), desks: s.world.boxColliders.filter((b) => b.maxZ < 2).map((b) => b.maxZ) }));
  expect(parked.g.car.z - 2).toBeCloseTo(parked.g.spots.nose, 5);
  expect(parked.g.spots.nose).toBeGreaterThan(Math.max(...parked.desks) + 1.5);
  expect(parked.g.footprint).toMatchObject({ minZ: parked.g.spots.nose - 0.05, maxZ: 6.2 });
  expect(parked.g.footprint.minX).toBeGreaterThan(-0.98 - 0.01);
  expect(parked.g.footprint.maxX).toBeLessThan(0.92 + 0.01);

  // he gets out, and walks to the front of the class
  await until(page, { phase: 'walkIn' });
  // (the music is still at its top while he walks up the room)
  expect((await theme(page)).loop).toMatchObject({ gain: MUSIC.top, cutoff: MUSIC.clear });
  await expect(lastLog(page)).toHaveText('The motivational speaker gets out, and takes the room in. He is not impressed.');
  expect(await hooks(page, (s) => s.guru().man)).toMatchObject({ visible: true, walking: true });
  await until(page, { phase: 'lecture' });
  const front = await hooks(page, (s) => s.guru());
  expect(front.man).toMatchObject({ x: front.spots.front.x, z: front.spots.front.z, yaw: 0, walking: false });
  expect(front.man.z).toBeLessThan(-4);

  // six lines, each one said aloud in a bubble over his head, each one taking the class down a peg
  const shame = await hooks(page, (s) => s.tuning.lectureShame);
  const script = await hooks(page, (s) => s.guru().script);
  expect(script).toHaveLength(6);
  expect([script[0], script[4], script[5]]).toEqual([OPEN, FIX, CLOSE]);
  for (const line of script.slice(1, 4)) expect(POOL).toContain(line);
  expect(new Set(script.slice(1, 4)).size).toBe(3);
  const LINES = script;
  for (let i = 0; i < LINES.length; i++) {
    await until(page, { said: i + 1 });
    const now = await hooks(page, (s) => ({
      shout: s.shout(), said: s.voice.lines().filter((l) => l.id === 'guru').map((l) => l.text), who: document.getElementById('shoutName').textContent,
      steve: s.game.students.steve.escalation, g: s.guru(),
    }));
    expect(now.shout).toEqual({ id: 'guru', text: LINES[i] });
    expect(now.who).toBe('Motivational speaker');
    expect(now.said).toEqual(LINES.slice(0, i + 1));
    expect(now.steve).toBeCloseTo(90 - shame * (i + 1), 5);
    expect(now.g.phase).toBe('lecture');
    // under his voice the music is much quieter, and still there
    const under = await theme(page);
    expect(under.loop).toMatchObject({ gain: MUSIC.under, cutoff: MUSIC.clear });
  }
  expect(MUSIC.under / MUSIC.top).toBeCloseTo(0.2, 5);
  // (with no recording of any of them, every one went to the fallback voice)
  expect(await page.evaluate(() => window.__said.map((u) => u.text))).toEqual(expect.arrayContaining(LINES));
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru').every((l) => l.source === 'speech'))).toBe(true);
  expect(await hooks(page, (s) => ['hughJass', 'benDover'].map((id) => s.game.students[id].active))).toEqual([false, false]);
  // the class has sunk: heads down
  const slumped = await hooks(page, (s) => { s.stepStudents(0.1, 6); return ['mikeHunt', 'dixieNormous', 'steve'].map((id) => s.headForward(id)[1]); });
  for (const y of slumped) expect(y).toBeLessThan(-0.3);
  // the last line is said about the teacher: he has turned to them, and is pointing
  await hooks(page, (s) => { s.player.x = 2.6; s.player.z = -2.2; s.runVisit((t) => t > 0.3); });
  const pointing = await hooks(page, (s) => ({ man: s.guru().man, want: Math.atan2(2.6 - s.guru().man.x, -2.2 - s.guru().man.z) }));
  expect(pointing.man.yaw).toBeCloseTo(pointing.want, 5);
  expect(pointing.man.arm).toBeLessThan(-1.3);

  // then back to the car, and out backwards through the hole
  await until(page, { phase: 'walkOut' });
  await expect(lastLog(page)).toHaveText('He has said his piece. The class has gone very quiet.');
  // he has done talking: the music is back at its top
  expect((await theme(page)).loop).toMatchObject({ gain: MUSIC.top, cutoff: MUSIC.clear });
  await until(page, { phase: 'away' });
  expect(await hooks(page, (s) => s.guru())).toMatchObject({ man: { visible: false }, footprint: null });
  // ...and it goes with the car: fainter as it backs away, through the wall again, and then gone
  await hooks(page, (s) => s.runVisit((t) => t >= 0.6));
  const going = await theme(page);
  expect(going.phase).toBe('away');
  expect(going.loop.gain).toBeLessThan(MUSIC.top * 0.8);
  expect(going.loop.gain).toBeGreaterThan(0);
  expect(going.loop.cutoff).toBeLessThan(MUSIC.clear / 2);
  await hooks(page, (s) => s.runVisit((t) => t >= 1.2));
  const fainter = await theme(page);
  expect(fainter.loop.gain).toBeLessThan(going.loop.gain / 2);
  expect(fainter.loop.cutoff).toBe(MUSIC.muffled);
  await hooks(page, (s) => s.runVisit());
  expect((await theme(page)).loop).toBe(null);
  await expect(lastLog(page)).toHaveText('The motivational speaker reverses out the way he came in. The hole stays, with caution tape strung across it.');
  const after = await hooks(page, (s) => ({ g: s.guru(), breach: s.breach(), phone: s.game.phone, wall: s.scene.getObjectByName('wallBack').geometry.type, rubble: s.scene.getObjectByName('breach').visible }));
  expect(after.g).toMatchObject({ phase: 'gone', said: 6, car: { visible: false }, man: { visible: false }, footprint: null });
  // ...and now that he has gone there is caution tape across the hole
  expect(after.breach).toMatchObject({ open: true, settled: true, taped: true, tapeShown: true });
  expect(await hooks(page, (s) => s.scene.getObjectByName('breachTape').children.length)).toBe(3);
  expect(after).toMatchObject({ phone: { called: [1], ringing: null, visit: null }, wall: 'ShapeGeometry', rubble: true });

  // a new period: the wall is whole again
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused && window.__substitute.game.elapsed < 1);
  expect(await hooks(page, (s) => s.breach())).toMatchObject({ taped: false, tapeShown: false });
  expect(await hooks(page, (s) => ({ open: s.breach().open, wall: s.scene.getObjectByName('wallBack').geometry.type, trim: s.scene.getObjectByName('breachTrim').visible, rubble: s.scene.getObjectByName('breach').visible, phase: s.guru().phase })))
    .toEqual({ open: false, wall: 'PlaneGeometry', trim: true, rubble: false, phase: null });
});

test('nobody is under the car when it stops, and a lecture cut short still counts', async ({ page }) => {
  // (he has been seen before, on this browser)
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ speaker: 1 })));
  await begin(page);
  // the teacher is standing right where it will come through
  await hooks(page, (s) => { s.player.x = -0.1; s.player.z = 4.6; });
  await call(page);
  await expect(lastLog(page)).toHaveText('You have seen this one before: N sends them on their way.');
  await actingUp(page, 'steve', 95);
  await until(page, { phase: 'out' });
  const moved = await hooks(page, (s) => ({ x: s.player.x, z: s.player.z, f: s.guru().footprint }));
  expect(moved.x < moved.f.minX - 0.3 || moved.x > moved.f.maxX + 0.3, JSON.stringify(moved)).toBe(true);

  // two lines in, the teacher has heard enough
  await until(page, { said: 2 });
  expect(await hooks(page, (s) => s.loop('guruTheme').gain)).toBe(MUSIC.under);
  const shame = await hooks(page, (s) => s.tuning.lectureShame);
  expect(await hooks(page, (s) => s.game.students.steve.escalation)).toBeCloseTo(95 - 2 * shame, 5);
  await page.keyboard.press('n');
  await expect(lastLog(page)).toHaveText('You wave them off. They take it well.');
  const cut = await hooks(page, async (s) => { await s.advance(0); await s.advance(0); return { g: s.guru(), breach: s.breach(), phone: s.game.phone, steve: s.game.students.steve.escalation }; });
  expect(cut.g).toMatchObject({ phase: 'gone', said: 6, car: { visible: false }, man: { visible: false }, footprint: null });
  expect(cut.breach).toMatchObject({ open: true, settled: true });
  expect(cut.phone).toEqual({ called: [1], ringing: null, visit: null });
  expect(cut.steve).toBeCloseTo(95 - 6 * shame, 5);
  // (and what was left of his music is on its way out with him)
  expect(await hooks(page, (s) => s.loop('guruTheme'))).toBe(null);
});

test('a line of his that has a recording is said with it, and the rest by the fallback voice', async ({ page }) => {
  // (two of his lines have recordings: the opener, and the one he always says fourth)
  await begin(page, { 'en/guru/open.0': 'en/guru/open.0.mp3', 'en/guru/fix.0': 'en/guru/fix.0.mp3' });
  await call(page);
  // his first line: the recording is what plays (once it has been read), and the fallback voice
  // is never asked for it
  await until(page, { said: 1 });
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru'))).toEqual([{ id: 'guru', text: OPEN, source: 'file' }]);
  await expect.poll(() => hooks(page, (s) => s.voice.clips()), { timeout: 30_000 }).toContain('en/guru/open.0');
  // his second has none
  await until(page, { said: 2 });
  const two = await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru'));
  expect(two).toHaveLength(2);
  expect(two[1].source).toBe('speech');
  expect(POOL).toContain(two[1].text);
  const spoken = await page.evaluate(() => window.__said.map((u) => u.text));
  expect(spoken).not.toContain(OPEN);
  expect(spoken).toContain(two[1].text);
  // (the bubble over his head shows the words either way, with no direction in them)
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'guru', text: two[1].text });
  await until(page, { said: 5 });
  const fifth = await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru').at(-1));
  expect(fifth).toEqual({ id: 'guru', text: FIX, source: 'file' });
});

import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, shippedVoices, startRound } from './helpers.js';

// Line 1 of the phone (src/guru.js): the motivational speaker, his supercar, and the hole it
// leaves in the back wall (src/breach.js).

// His script (the owner's): his opening; three of the class's five questions, each asked by a
// student and answered (all but the one about being arrested: whoever asks that goes out of a
// window); and his verdict, said pointing at the teacher.
const INTRO = 'I’ll keep this short because I don’t have time for you little shits. I’m rich, I get loads of women, and everyone knows who I am. I’ve forgotten more about being a G than you’ll ever know. Questions?';
const QUESTIONS = ['What can I do to become like you some day?', 'I don’t know, you seem like kind of a bad guy.', 'Have you ever been arrested?', 'What’s your best advice?', 'What can I do to become more of a man?'];
const ANSWERS = ['You have absolutely no chance. Next question.', 'What color is your Bugatti?', 'Cut off your day ones.', 'Do whatever you’ve been doing, but the opposite.'];
const OUTRO = 'Those were easily the most unintelligent questions I’ve ever been asked, and to be honest you guys sound like children. You’re on a trajectory to end up like your teacher! No women, no Bugatti, and no money. Do better.';
// (who asks each, when they are in their seat to ask it)
const ASKERS = ['steve', 'hughJass', 'benDover', 'gabeIches', 'moeLester'];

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
    // (the dice loaded: the first three questions come up, in order, the third of them the one he does not answer)
    s.guruLuck(() => 0);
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

  // his opening, three questions and his verdict: every turn of his takes the class down a peg
  const shame = await hooks(page, (s) => s.tuning.lectureShame);
  const script = await hooks(page, (s) => s.guru().script);
  expect(script.map((b) => b.by)).toEqual(['speaker', 'student', 'speaker', 'student', 'speaker', 'student', 'throw', 'speaker']);
  expect(script.map((b) => b.text)).toEqual([INTRO, QUESTIONS[0], ANSWERS[0], QUESTIONS[1], ANSWERS[1], QUESTIONS[2], '', OUTRO]);
  const LINES = script.filter((b) => b.by === 'speaker').map((b) => b.text);
  const said = () => hooks(page, (s) => ({
    shout: s.shout(), guru: s.voice.lines().filter((l) => l.id === 'guru').map((l) => l.text), who: document.getElementById('shoutName').textContent,
    steve: s.game.students.steve.escalation, g: s.guru(),
  }));
  let turns = 0, asked = 0, thrown = null;
  for (const beat of script) {
    if (beat.by === 'speaker') {
      await until(page, { said: ++turns });
      const now = await said();
      expect(now.shout).toEqual({ id: 'guru', text: beat.text });
      expect(now.who).toBe('Motivational speaker');
      expect(now.guru).toEqual(LINES.slice(0, now.guru.length));
      expect(now.guru.at(-1)).toBe(beat.text);
      expect(now.steve).toBeCloseTo(Math.max(0, 90 - shame * turns), 5);
      expect(now.g.phase).toBe('lecture');
    } else if (beat.by === 'student') {
      // a hand goes up, he points at whoever it belongs to, and they ask
      await hooks(page, (s, n) => s.runVisit(() => s.guru().askers.length > n), asked);
      const now = await said();
      const who = now.g.askers[asked++];
      expect(who).not.toBe(null);
      expect(now.shout).toEqual({ id: who, text: beat.text });
      // (it is the line of the student whose question it is, when they are in their seat to ask it)
      // (somebody still on the way back to their chair is not: anybody else who is sitting asks it for them)
      if (now.g.couldAsk.includes(ASKERS[beat.question])) expect(who).toBe(ASKERS[beat.question]);
      else expect(now.g.couldAsk).toContain(who);
      const pointing = await hooks(page, (s, id) => { s.runVisit((t) => t > 0.2); const g = s.world.students[id].position, m = s.guru().man; return { yaw: m.yaw, want: Math.atan2(g.x - m.x, g.z - m.z), arm: m.arm }; }, who);
      expect(pointing.yaw).toBeCloseTo(pointing.want, 5);
      expect(pointing.arm).toBeLessThan(-1.2);
    } else {
      // "Have you ever been arrested?" He does not answer it: he goes down the room to whoever
      // asked, picks them up, and throws them out of the nearest window
      const who = (await said()).g.askers[asked - 1];
      await until(page, { said: ++turns });
      expect((await said()).steve).toBeCloseTo(Math.max(0, 90 - shame * turns), 5);
      await hooks(page, (s) => s.runVisit(() => s.guru().thrown !== null));
      thrown = (await said()).g.thrown;
      expect(thrown).toBe(who);
      await expect(lastLog(page)).toContainText('He does not answer that one. He walks down the room, picks');
      expect(await hooks(page, (s, id) => { const st = s.game.students[id]; return [st.removed, st.thrown, st.escaped]; }, thrown)).toEqual([true, true, false]);
      expect(await hooks(page, (s) => s.game.phase)).toBe('lesson');
      // through the air, and through the glass: by the time he is back at the front they are gone
      await hooks(page, (s) => { s.fastForward(0); s.stepStudents(0.05, 4); });
      expect(await hooks(page, (s) => s.getaways().leaving.map((g) => [g.id, g.kind]))).toEqual([[thrown, 'window']]);
      await hooks(page, (s) => { for (let i = 0; i < 80; i++) s.stepStudents(0.05, 1); });
      expect(await hooks(page, (s, id) => s.world.students[id].visible, thrown)).toBe(false);
      await hooks(page, (s) => s.runVisit(() => s.guru().tossing === null));
      const back = await hooks(page, (s) => s.guru());
      expect(back.man).toMatchObject({ x: back.spots.front.x, z: back.spots.front.z, yaw: 0, walking: false });
    }
    // under his voice (and theirs) the music is much quieter, and still there
    const under = await theme(page);
    expect(under.loop).toMatchObject({ gain: MUSIC.under, cutoff: MUSIC.clear });
  }
  expect(turns).toBe(5);
  expect(thrown).not.toBe(null);
  expect(MUSIC.under / MUSIC.top).toBeCloseTo(0.2, 5);
  // (with no recording of any of them, every one went to the fallback voice)
  expect(await page.evaluate(() => window.__said.map((u) => u.text))).toEqual(expect.arrayContaining([...LINES, QUESTIONS[0], QUESTIONS[1], QUESTIONS[2]]));
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru').every((l) => l.source === 'speech'))).toBe(true);
  expect(await hooks(page, (s) => ['hughJass', 'benDover'].map((id) => s.game.students[id].active))).toEqual([false, false]);
  // the class has sunk: heads down
  // (he keeps them there for as long as he is talking: the visit and the class are played on together)
  const slumped = await hooks(page, (s, gone) => {
    for (let k = 0; k < 6; k++) { s.runVisit((t) => t > 0.05); s.stepStudents(0.1, 1); }
    return ['mikeHunt', 'dixieNormous', 'mikeOxlong'].filter((id) => id !== gone).map((id) => s.headForward(id)[1]);
  }, thrown);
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
  expect(after.g).toMatchObject({ phase: 'gone', said: 5, car: { visible: false }, man: { visible: false }, footprint: null });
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
  expect(cut.g).toMatchObject({ phase: 'gone', said: 5, car: { visible: false }, man: { visible: false }, footprint: null });
  expect(cut.breach).toMatchObject({ open: true, settled: true });
  expect(cut.phone).toEqual({ called: [1], ringing: null, visit: null });
  expect(cut.steve).toBeCloseTo(95 - 5 * shame, 5);
  // (and nobody was thrown anywhere: what he had still to do is taken as said, not done)
  expect(cut.g.thrown).toBe(null);
  expect(await hooks(page, (s) => s.game.roster.every((r) => !s.game.students[r.id].removed))).toBe(true);
  // (and what was left of his music is on its way out with him)
  expect(await hooks(page, (s) => s.loop('guruTheme'))).toBe(null);
});

test('a line of his that has a recording is said with it, and the rest by the fallback voice', async ({ page }) => {
  // (two of his lines have recordings: his opening, and his verdict. Any sound will do for a test)
  await begin(page, { 'en/guru/intro.0': 'en/steve/talk.0.mp3', 'en/guru/outro.0': 'en/steve/talk.1.mp3' });
  await call(page);
  // his opening: the recording is what plays (once it has been read), and the fallback voice
  // is never asked for it
  await until(page, { said: 1 });
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru'))).toEqual([{ id: 'guru', text: INTRO, source: 'file' }]);
  await expect.poll(() => hooks(page, (s) => s.voice.clips()), { timeout: 30_000 }).toContain('en/guru/intro.0');
  // his first answer has none
  await until(page, { said: 2 });
  const two = await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru'));
  expect(two).toHaveLength(2);
  expect(two[1]).toEqual({ id: 'guru', text: ANSWERS[0], source: 'speech' });
  const spoken = await page.evaluate(() => window.__said.map((u) => u.text));
  expect(spoken).not.toContain(INTRO);
  expect(spoken).toContain(ANSWERS[0]);
  // (the bubble over his head shows the words either way, with no direction in them)
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'guru', text: ANSWERS[0] });
  await until(page, { said: 5 });
  const last = await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'guru').at(-1));
  expect(last).toEqual({ id: 'guru', text: OUTRO, source: 'file' });
});

// What he says to a room with nobody in it (the owner's line), and the log's account of it.
const EMPTY = 'Damn, everybody got slimed out. Nice.';
const NOBODY = 'The motivational speaker gets out, and takes the room in. There is nobody in it to talk to.';
// Everybody but `keep` has gone from the room, one way or another.
const emptyRoom = (page, keep = []) => hooks(page, (s, staying) => {
  for (const r of s.game.roster) {
    if (staying.includes(r.id)) continue;
    s.game.students[r.id].removed = true;
    s.world.students[r.id].visible = false;
  }
}, keep);

test('with nobody in the room he gets out of his car, looks, says “Damn, everybody got slimed out. Nice.”, gets back in and drives away', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await emptyRoom(page);
  await call(page);
  // through the wall as ever, and out of the car: and that is as far into the room as he comes
  await until(page, { phase: 'look' });
  const out = await hooks(page, (s) => ({ g: s.guru(), log: [...document.querySelectorAll('#log div')].map((d) => d.textContent), shout: s.shout() }));
  expect(out.g).toMatchObject({ phase: 'look', empty: true, said: 0, man: { visible: true, walking: false }, car: { visible: true } });
  expect(out.g.man.x).toBeCloseTo(out.g.spots.door.x, 5);
  expect(out.g.man.z).toBeCloseTo(out.g.spots.door.z, 5);
  expect(out.log).toContain(NOBODY);
  expect(out.log).not.toContain('The motivational speaker gets out, and takes the room in. He is not impressed.');
  expect(out.shout).toBe(null);

  // he looks the room over (1.6 s), and says the one thing he has to say about it
  const looked = await hooks(page, (s) => ({ took: s.runVisit(() => !!s.shout()), shout: s.shout(), who: document.getElementById('shoutName').textContent, g: s.guru(), music: s.loop('guruTheme').gain }));
  expect(looked.took).toBeGreaterThan(1.5);
  expect(looked.took).toBeLessThan(1.8);
  expect(looked.shout).toEqual({ id: 'guru', text: EMPTY });
  expect(looked.who).toBe('Motivational speaker');
  expect(looked.g).toMatchObject({ phase: 'look', said: 0 });
  // (still beside his car; and his music is down under his voice, as it is for a lecture)
  expect(looked.g.man.x).toBeCloseTo(looked.g.spots.door.x, 5);
  expect(looked.music).toBe(MUSIC.under);

  // the line has its time (2.6 s for six words), and then he is back in the car and going
  const spoke = await hooks(page, (s) => ({ took: s.runVisit(() => s.guru().phase === 'in'), g: s.guru() }));
  expect(spoke.took).toBeGreaterThan(2.5);
  expect(spoke.took).toBeLessThan(2.8);
  await until(page, { phase: 'away' });
  expect(await hooks(page, (s) => s.guru())).toMatchObject({ phase: 'away', man: { visible: false }, footprint: null });
  await hooks(page, (s) => s.runVisit());
  await expect(lastLog(page)).toHaveText('The motivational speaker reverses out the way he came in. The hole stays, with caution tape strung across it.');
  const end = await hooks(page, (s) => ({
    g: s.guru(), breach: s.breach(), phone: s.game.phone, phase: s.game.phase, outcome: s.game.outcome,
    said: s.voice.lines().filter((l) => l.id === 'guru').map((l) => l.text), log: [...document.querySelectorAll('#log div')].map((d) => d.textContent),
  }));
  // nothing else was said: no opening, no questions, no verdict; nobody was thrown anywhere
  expect(end.said).toEqual([EMPTY]);
  expect(end.g).toMatchObject({ phase: 'gone', empty: true, said: 0, askers: [], thrown: null, car: { visible: false }, man: { visible: false } });
  expect(end.log).not.toContain('He has said his piece. The class has gone very quiet.');
  // the wall is as broken as it ever is, and taped off; and the period goes on as it was
  expect(end.breach).toMatchObject({ open: true, settled: true, taped: true, tapeShown: true });
  expect(end).toMatchObject({ phone: { called: [1], ringing: null, visit: null }, phase: 'lesson', outcome: null });
});

test('one student left in the room is somebody to talk to: he lectures as ever, and the room emptying afterwards does not change that', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await emptyRoom(page, ['steve']);
  await call(page);
  // (he is out of his seat, and up to something: he is in the room, and that is somebody)
  await actingUp(page, 'steve', 90);
  await until(page, { phase: 'walkIn' });
  const out = await hooks(page, (s) => ({ g: s.guru(), log: [...document.querySelectorAll('#log div')].map((d) => d.textContent) }));
  expect(out.g).toMatchObject({ empty: false, man: { walking: true } });
  expect(out.log).toContain('The motivational speaker gets out, and takes the room in. He is not impressed.');
  expect(out.log).not.toContain(NOBODY);
  // (...and now Steve goes too: it was settled when he got out of the car)
  await emptyRoom(page);
  await until(page, { said: 1 });
  expect(await hooks(page, (s) => s.shout())).toEqual({ id: 'guru', text: INTRO });
  await hooks(page, (s) => s.runVisit());
  const end = await hooks(page, (s) => ({ g: s.guru(), said: s.voice.lines().filter((l) => l.id === 'guru').map((l) => l.text) }));
  // his opening and his verdict, with nobody to ask anything between them: as it was before
  expect(end.g).toMatchObject({ phase: 'gone', empty: false, askers: [null, null, null], thrown: null });
  expect(end.said).toEqual([INTRO, OUTRO]);
});

test('waved off from an empty room before he has got out of his car, nothing is taken as said', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ speaker: 1 })));
  await begin(page);
  await emptyRoom(page);
  await call(page);
  await hooks(page, (s) => s.runVisit((t) => t >= 2));
  expect(await hooks(page, (s) => s.guru())).toMatchObject({ phase: 'coming', empty: null });
  await page.keyboard.press('n');
  await expect(lastLog(page)).toHaveText('You wave them off. They take it well.');
  const cut = await hooks(page, async (s) => { await s.advance(0); await s.advance(0); return { g: s.guru(), breach: s.breach(), said: s.voice.lines().filter((l) => l.id === 'guru').length }; });
  // (no lecture is taken as read, where a lecture cut short in front of a class counts for all five of his turns)
  expect(cut.g).toMatchObject({ phase: 'gone', empty: true, said: 0, car: { visible: false }, man: { visible: false } });
  expect(cut.breach).toMatchObject({ open: true, settled: true });
  expect(cut.said).toBe(0);
});

import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// Line 1 of the phone (src/guru.js): the motivational speaker, his supercar, and the hole it
// leaves in the back wall (src/breach.js).

const LINES = [
  'Listen up. Look around you. Every single one of you is broke.',
  'I came here in a supercar. You came here on a bus.',
  'You are in third period. Where is your second income?',
  'Winners are up at four. You people are asleep at your desks.',
  'So clean up your act. Starting now.',
  'Or you will end up like that: a lazy-ass substitute with no money and no women.',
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
  expect(await hooks(page, (s) => ({ phase: s.guru().phase, open: s.breach().open, visit: s.game.phone.visit, engine: s.audio.cues().includes('engine') })))
    .toEqual({ phase: 'coming', open: false, visit: 1, engine: true });

  // through the wall
  await until(page, { phase: 'burst' });
  await expect(lastLog(page)).toHaveText('A supercar comes through the back wall. Nobody is hurt. The wall is.');
  const burst = await hooks(page, (s) => ({
    breach: s.breach(), cues: s.audio.cues(), wall: s.scene.getObjectByName('wallBack').geometry.type, trim: s.scene.getObjectByName('breachTrim').visible,
    rubble: s.scene.getObjectByName('breach').visible, car: s.guru().car,
  }));
  expect(burst.breach.open).toBe(true);
  expect(burst.cues).toEqual(expect.arrayContaining(['crash', 'glass']));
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
  await expect(lastLog(page)).toHaveText('The motivational speaker gets out, and takes the room in. He is not impressed.');
  expect(await hooks(page, (s) => s.guru().man)).toMatchObject({ visible: true, walking: true });
  await until(page, { phase: 'lecture' });
  const front = await hooks(page, (s) => s.guru());
  expect(front.man).toMatchObject({ x: front.spots.front.x, z: front.spots.front.z, yaw: 0, walking: false });
  expect(front.man.z).toBeLessThan(-4);

  // six lines, each one said aloud in a bubble over his head, each one taking the class down a peg
  const shame = await hooks(page, (s) => s.tuning.lectureShame);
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
  }
  expect(await page.evaluate(() => window.__said.map((u) => u.text))).toEqual(expect.arrayContaining(LINES));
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
  await until(page, { phase: 'away' });
  expect(await hooks(page, (s) => s.guru())).toMatchObject({ man: { visible: false }, footprint: null });
  await hooks(page, (s) => s.runVisit());
  await expect(lastLog(page)).toHaveText('The motivational speaker reverses out the way he came in. The hole stays.');
  const after = await hooks(page, (s) => ({ g: s.guru(), breach: s.breach(), phone: s.game.phone, wall: s.scene.getObjectByName('wallBack').geometry.type, rubble: s.scene.getObjectByName('breach').visible }));
  expect(after.g).toMatchObject({ phase: 'gone', said: 6, car: { visible: false }, man: { visible: false }, footprint: null });
  expect(after.breach).toMatchObject({ open: true, settled: true });
  expect(after).toMatchObject({ phone: { called: [1], ringing: null, visit: null }, wall: 'ShapeGeometry', rubble: true });

  // a new period: the wall is whole again
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused && window.__substitute.game.elapsed < 1);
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
  const shame = await hooks(page, (s) => s.tuning.lectureShame);
  expect(await hooks(page, (s) => s.game.students.steve.escalation)).toBeCloseTo(95 - 2 * shame, 5);
  await page.keyboard.press('n');
  await expect(lastLog(page)).toHaveText('You wave them off. They take it well.');
  const cut = await hooks(page, async (s) => { await s.advance(0); await s.advance(0); return { g: s.guru(), breach: s.breach(), phone: s.game.phone, steve: s.game.students.steve.escalation }; });
  expect(cut.g).toMatchObject({ phase: 'gone', said: 6, car: { visible: false }, man: { visible: false }, footprint: null });
  expect(cut.breach).toMatchObject({ open: true, settled: true });
  expect(cut.phone).toEqual({ called: [1], ringing: null, visit: null });
  expect(cut.steve).toBeCloseTo(95 - 6 * shame, 5);
});

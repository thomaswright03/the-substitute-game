// A student who loses it no longer ends the period: they leave it. Out of a window (and the
// glass goes with them), out of the door at a run, or through a hole they open in the wall.
import { test, expect } from '@playwright/test';
import { freezeRandomness, hooks, openGame, seeSummary, startRound } from './helpers.js';

// Fills a student's ring. Which way they go is the roll of a die: under 0.4 a window, under 0.7
// the door, and otherwise the wall.
function losesIt(page, id, roll) {
  return hooks(page, async (s, a) => {
    const random = Math.random;
    Math.random = () => a.roll;
    const st = s.game.students[a.id];
    st.active = true;
    st.escalation = 100;
    st.activatedAt = s.game.elapsed;
    await s.advance(50);
    Math.random = random;
    return s.getaways().leaving.find((g) => g.id === a.id).kind;
  }, { id, roll });
}

// Plays on until they are out of sight and their way out has shut behind them. Resolves to the
// widest any hole in the wall stood on the way.
function untilGone(page, id) {
  return hooks(page, async (s, who) => {
    let widest = 0;
    for (let i = 0; i < 400 && s.getaways().leaving.some((g) => g.id === who); i++) {
      await s.advance(50);
      for (const p of s.getaways().portals) widest = Math.max(widest, p.size);
    }
    return { widest, stillLeaving: s.getaways().leaving.some((g) => g.id === who), seen: s.scene.getObjectByName('student-' + who).visible };
  }, id);
}

test.beforeEach(async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
});

test('students who lose it leave by a window, the door or a hole in the wall, and the period goes on', async ({ page }) => {
  test.slow();
  // out of a window: the pane bursts, and stays burst
  expect(await losesIt(page, 'steve', 0.1)).toBe('window');
  await expect(page.locator('#log')).toContainText('Steve dives out of the window!');
  expect(await untilGone(page, 'steve')).toMatchObject({ stillLeaving: false, seen: false });
  expect(await hooks(page, (s) => s.getaways().brokenWindows.length)).toBe(1);
  expect(await hooks(page, (s) => s.audio.cues())).toContain('glass');

  // out of the door, which slams
  expect(await losesIt(page, 'hughJass', 0.5)).toBe('door');
  await expect(page.locator('#log')).toContainText('Hugh Jass races out of the door and is gone!');
  await untilGone(page, 'hughJass');
  expect(await hooks(page, (s) => s.audio.cues())).toContain('slam');

  // through the wall: a hole opens for them, and is gone again when they are
  expect(await losesIt(page, 'dixieNormous', 0.9)).toBe('portal');
  await expect(page.locator('#log')).toContainText('Dixie Normous opens a portal in the wall');
  expect((await untilGone(page, 'dixieNormous')).widest).toBeGreaterThan(0.9);
  expect(await hooks(page, (s) => s.getaways().portals)).toEqual([]);
  expect(await hooks(page, (s) => s.audio.cues())).toEqual(expect.arrayContaining(['portalOpen', 'portalShut']));

  // nobody has lost anything but three students: the period is still on, and they are off the sheet
  expect(await hooks(page, (s) => ({ phase: s.game.phase, running: s.running, escapes: s.game.counters.escapes, left: s.game.attendance.remaining.length }))).toEqual({ phase: 'attendance', running: true, escapes: 3, left: 5 });
  await expect(page.locator('#endOverlay')).toBeHidden();

  // the bell still wins it, and the report card has something to say
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    s.game.spawnTimer = Infinity; // (nobody else starts anything in the last moments)
    s.game.elapsed = s.game.tuning.period - 0.05;
    return s.advance(200);
  });
  await seeSummary(page);
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
  await expect(page.locator('#endText')).toContainText('left early: by a window, by the door or by a hole in the wall.');
  await expect(page.locator('#gradeNotes')).toContainText('students who got away ×3: −45');

  // next period the glass is back in the window
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  expect(await hooks(page, (s) => ({ ...s.getaways(), escapes: s.game.counters.escapes }))).toEqual({ brokenWindows: [], portals: [], leaving: [], escapes: 0 });
});

test('when the whole class has gone the period is not over: the empty room runs on to the bell', async ({ page }) => {
  test.slow();
  await hooks(page, async (s) => {
    s.game.spawnTimer = Infinity;
    for (const st of Object.values(s.game.students)) {
      st.active = true;
      st.escalation = 100;
      st.activatedAt = s.game.elapsed;
    }
    await s.advance(100);
    // (well short of the bell, and long enough for the old ending to have come and gone)
    s.game.elapsed = 10;
    for (let i = 0; i < 60; i++) await s.advance(100);
  });
  expect(await hooks(page, (s) => ({ phase: s.game.phase, running: s.running, escapes: s.game.counters.escapes, over: s.game.events.some((e) => e.type === 'over') })))
    .toEqual({ phase: 'lesson', running: true, escapes: 8, over: false }); // (the office marked each of them as they went)
  await expect(page.locator('#endOverlay')).toBeHidden();
});

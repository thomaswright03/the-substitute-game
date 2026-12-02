import { test, expect } from '@playwright/test';
import { fakeMicrophone, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// The end screen reads the period out by the numbers: one line at a time, each with its sound,
// and the last of them, after a drum roll, is always Steve.

const ORDER = ['slaps', 'sacrificed', 'shot', 'eaten', 'aliens', 'tripleT', 'hits', 'pelts', 'escapes', 'summons', 'zaps', 'detentions', 'nuisance', 'loser'];

const landed = (page) => hooks(page, (s) => s.breakdown().landed);
const row = (page, stat) => page.locator(`#breakdownList [data-stat="${stat}"]`);

// A period with something of everything in it, played to the bell.
async function eventfulPeriod(page) {
  await freezeRandomness(page);
  await hooks(page, (s) => {
    const g = s.game, R = s.rules;
    g.tuning.failAt = Infinity;
    g.tuning.upAt = Infinity;
    for (const id of [...g.attendance.remaining]) { g.attendance.callReadyAt = 0; R.callName(g, id, 1); }
    const act = (id) => { const st = g.students[id]; st.active = true; st.escalation = 30; st.activatedAt = g.elapsed; };
    // Ben Dover acts up for a good while, and is slapped for it; so, later, is Hugh Jass
    act('benDover');
    s.fastForward(20);
    R.slap(g, 'benDover');
    g.slapReadyAt = 0;
    R.slap(g, 'hughJass');
    R.help(g, 'hughJass');
    act('moeLester'); R.discipline(g, 'moeLester', 'principal');
    act('gabeIches'); R.discipline(g, 'gabeIches', 'detention');
    R.summon(g, 'dixieNormous');
    R.dismiss(g, 'dixieNormous');
    g.counters.hits = 3;
    R.noteVisitor(g, 'aliens');
  });
  expect(await hooks(page, (s) => s.runCutscene())).toBe(true);
  await hooks(page, (s) => {
    for (const st of Object.values(s.game.students)) { st.active = false; st.escalation = 0; }
    s.game.spawnTimer = Infinity;
    s.fastForward(s.game.tuning.period + 1);
  });
  await expect(page.locator('#endTitle')).toHaveText('You Made It');
}

test('the end screen reads the period out one line at a time, each with its sound, and ends on Steve', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await eventfulPeriod(page);

  // nothing has been read yet: the lines are there, unseen, and a key would skip the reading
  await expect(page.locator('#breakdownTitle')).toHaveText('The period, by the numbers');
  await expect(page.locator('#breakdownSkip')).toBeVisible();
  await expect(page.locator('#breakdown')).toBeFocused();
  expect(await landed(page)).toEqual([]);
  await expect(row(page, 'loser')).toHaveCSS('opacity', '0');
  // the headline, the grade and the report card are still where they were
  await expect(page.locator('#reportCard')).toBeVisible();
  await expect(page.locator('#statInterventions')).toHaveText('5');

  // they land one after another, in order: never one before the line above it
  const seen = [];
  await expect.poll(async () => {
    const now = await landed(page);
    seen.push(now);
    return now.length;
  }, { intervals: [150], timeout: 20_000 }).toBeGreaterThanOrEqual(13);
  for (const now of seen) expect(now).toEqual(ORDER.slice(0, now.length));
  expect(seen.some((now) => now.length > 0 && now.length < 13), 'the lines did not all arrive at once').toBe(true);
  expect(new Set(seen.map((now) => now.length)).size).toBeGreaterThan(3);

  // the last one keeps everybody waiting: a drum roll, and nothing in it yet
  await expect(row(page, 'loser')).toHaveClass(/rolling/);
  await expect(page.locator('#statLoser')).toHaveText('…');
  expect(await hooks(page, (s) => s.audio.cues())).toContain('drumroll');
  expect(await hooks(page, (s) => s.breakdown().reading)).toBe(true);
  await expect(page.locator('#statLoser')).toHaveText('Steve', { timeout: 10_000 });
  expect(await landed(page)).toEqual(ORDER);
  expect(await hooks(page, (s) => s.breakdown().reading)).toBe(false);
  await expect(page.locator('#breakdownSkip')).toBeHidden();
  await expect(page.locator('#restartBtn')).toBeFocused();

  // every figure is the period's own
  const figures = await page.locator('#breakdownList li').evaluateAll((rows) => Object.fromEntries(rows.map((r) => [r.dataset.stat, r.querySelector('strong').textContent])));
  expect(figures).toEqual({
    slaps: '2', sacrificed: '1', shot: '0', eaten: '0', aliens: '1', tripleT: '0', hits: '3', pelts: '0', escapes: '0', summons: '1', zaps: '0', detentions: '1',
    nuisance: 'Ben Dover', loser: 'Steve',
  });
  for (const stat of ORDER) await expect(row(page, stat)).toHaveCSS('opacity', '1');

  // a stamp for each line that lands, then the roll, the cymbal and the trombone
  const cues = await hooks(page, (s) => s.audio.cues());
  const mine = cues.slice(cues.lastIndexOf('bell') + 1);
  expect(mine).toEqual([...Array(13).fill('statLand'), 'drumroll', 'reveal', 'sadTrombone']);
});

test('any key finishes the reading at once, and does not start another period', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
  await expect(page.locator('#endOverlay')).toBeVisible();
  expect(await hooks(page, (s) => s.breakdown().reading)).toBe(true);
  await page.keyboard.press('Space');
  expect(await landed(page)).toEqual(ORDER);
  await expect(page.locator('#statLoser')).toHaveText('Steve');
  await expect(page.locator('#breakdownSkip')).toBeHidden();
  for (const stat of ORDER) await expect(row(page, stat)).toHaveClass(/landed/);
  expect(await hooks(page, (s) => ({ reading: s.breakdown().reading, running: s.running }))).toEqual({ reading: false, running: false });
  await expect(page.locator('#endOverlay')).toBeVisible();
  // skipped, there was no drum roll to sit through
  expect(await hooks(page, (s) => s.audio.cues())).not.toContain('drumroll');
  // the way out has the focus now, and the next press of the key takes it
  await expect(page.locator('#restartBtn')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__substitute.running);
  await expect(page.locator('#endOverlay')).toBeHidden();
});

test('a click or a tap skips it too, and the buttons work while it is still being read', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await page.locator('#endTitle').click();
  expect(await landed(page)).toEqual(ORDER);
  await expect(page.locator('#statLoser')).toHaveText('Steve');
  await expect(page.locator('#endOverlay')).toBeVisible();

  // the next period: "Sub again" in the middle of the reading starts one, and the reading stops
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
  await expect(page.locator('#endOverlay')).toBeVisible();
  expect(await hooks(page, (s) => s.breakdown().reading)).toBe(true);
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
  expect(await hooks(page, (s) => s.breakdown().reading)).toBe(false);
  const before = (await hooks(page, (s) => s.audio.cues())).filter((cue) => cue === 'statLand').length;
  await page.waitForTimeout(1500);
  const after = (await hooks(page, (s) => s.audio.cues())).filter((cue) => cue === 'statLand').length;
  expect(after, 'nothing of the old reading sounds in the new period').toBe(before);
  // ...and so does "Back to menu"
  await hooks(page, (s) => s.fastForward(s.game.tuning.period + 5));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await page.locator('#endMenuBtn').click();
  await expect(page.locator('#startOverlay')).toBeVisible();
  expect(await hooks(page, (s) => s.breakdown().reading)).toBe(false);
});

test('the visitors are counted as they arrive, and the count starts again with the next period', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  expect(await hooks(page, (s) => s.game.tally)).toEqual({ tripleT: 0, aliens: 0, summons: 0, gunshots: 0, shot: 0, eaten: 0, gassed: 0, laidOut: 0, trouble: {} });

  // the emergency button, and what answers it
  await hooks(page, async (s) => {
    s.holdTime();
    s.lookAt(-1.25, 1.3, 6.13, -1.25, 4.7);
    await s.advance(100);
  });
  await page.keyboard.press('e');
  await expect(page.locator('#keypadOverlay')).toBeVisible();
  await page.keyboard.type(await hooks(page, (s) => s.alarm().code));
  await page.keyboard.press('Enter');
  await expect(page.locator('#keypadOverlay')).toBeHidden();
  await hooks(page, (s) => s.advance(100));
  await page.keyboard.press('e');
  expect(await hooks(page, (s) => s.aliens().act)).toBe('alarm');
  expect(await hooks(page, (s) => s.game.tally)).toMatchObject({ tripleT: 0, aliens: 1 });

  // another visit to the school, and the words nobody is supposed to say
  await page.reload();
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
  await startRound(page);
  await freezeRandomness(page);
  expect(await hooks(page, (s) => s.game.tally)).toMatchObject({ tripleT: 0, aliens: 0 });
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // (the period's clock runs under his visit now: the bell is kept well out of this test's way)
  await hooks(page, (s) => { s.game.tuning.period = 1e6; });
  await page.evaluate(() => window.__mic.say('triple tea is in the house'));
  expect(await hooks(page, (s) => s.tripleT().act)).toBe('knock');
  expect(await hooks(page, (s) => s.game.tally)).toMatchObject({ tripleT: 1, aliens: 0 });
});

test('on a phone-width stage, with reduced motion: the lines still come one at a time, with their sounds, and nothing spills', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGame(page);
  await startRound(page);
  await eventfulPeriod(page);
  expect(await landed(page)).toEqual([]);
  await expect.poll(() => landed(page).then((l) => l.length), { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
  expect((await landed(page)).length).toBeLessThan(14);
  // nothing moves: a line that is up is simply there
  expect(await row(page, 'slaps').evaluate((r) => getComputedStyle(r).animationName)).toBe('none');
  await expect(page.locator('#statLoser')).toHaveText('Steve', { timeout: 20_000 });
  const cues = await hooks(page, (s) => s.audio.cues());
  expect(cues.filter((c) => c === 'statLand')).toHaveLength(13);
  expect(cues.slice(-3)).toEqual(['drumroll', 'reveal', 'sadTrombone']);

  // one line under another, each inside the panel, and the label never under its figure
  const overlay = page.locator('#endOverlay');
  expect(await overlay.evaluate((o) => o.scrollWidth <= o.clientWidth)).toBe(true);
  const boxes = await page.locator('#breakdownList li').evaluateAll((rows) => rows.map((r) => {
    const b = r.getBoundingClientRect(), label = r.querySelector('span').getBoundingClientRect(), figure = r.querySelector('strong').getBoundingClientRect();
    return { left: b.left, right: b.right, top: b.top, labelRight: label.right, figureLeft: figure.left };
  }));
  const panel = await page.locator('#endOverlay .panel').boundingBox();
  for (const [i, b] of boxes.entries()) {
    expect(b.left).toBeGreaterThanOrEqual(panel.x);
    expect(b.right).toBeLessThanOrEqual(panel.x + panel.width + 0.5);
    expect(b.labelRight).toBeLessThanOrEqual(b.figureLeft + 0.5);
    if (i) expect(b.top).toBeGreaterThan(boxes[i - 1].top);
  }
  // the way out is still within reach
  await page.locator('#restartBtn').click();
  await page.waitForFunction(() => window.__substitute.running);
});

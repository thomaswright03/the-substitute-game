import { test, expect } from '@playwright/test';
import { activate, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// The phone on the teacher's desk (src/phone.js): six labelled lines, a call that rings, and
// whoever answers it turning up (src/visits.js; here, a visit of the test's own).

function quietLesson(page) {
  return hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
  });
}

// A visit that does nothing but last `seconds`, and counts what is asked of it.
function stubVisit(page, line, seconds = 0.6, id = 'stub' + line) {
  return hooks(page, (s, a) => {
    const v = {
      id: a.id, label: 'phone.lines.speaker', starts: 0, skips: 0, resets: 0, t: 0, on: false,
      start() { this.starts++; this.t = 0; this.on = true; },
      update(dt) { this.t += dt; },
      finished() { return this.t >= a.seconds; },
      skip() { this.skips++; this.t = 999; },
      reset() { this.resets++; this.on = false; },
    };
    window.__visits = { ...(window.__visits || {}), [a.line]: v };
    s.setVisit(a.line, v);
  }, { line, seconds, id });
}

const stub = (page, line) => page.evaluate((n) => { const v = window.__visits[n]; return { starts: v.starts, skips: v.skips, resets: v.resets, t: v.t }; }, line);

// Stands in front of the desk and looks down at the phone.
async function faceThePhone(page) {
  await hooks(page, (s) => {
    const at = s.phone().at;
    s.lookAt(at.x, at.y, at.z, at.x, at.z + 1.15);
  });
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('phone');
}

// Lets `seconds` of play go by, a quarter of a second to a frame.
async function play(page, seconds) {
  await hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(250); }, Math.ceil(seconds * 4));
}

async function begin(page) {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await quietLesson(page);
  await hooks(page, (s) => s.holdTime());
}

test('a phone stands on the teacher’s desk, clear of everything else on it, and can be used standing by the desk or sitting at it', async ({ page }) => {
  await begin(page);
  const boxes = await hooks(page, (s) => {
    const box = (name) => {
      const b = new s.THREE.Box3().setFromObject(s.scene.getObjectByName(name));
      return { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z };
    };
    // (the instructions are a sheet of paper lying by the middle of the desk: alarm.js)
    const note = { x0: -3.13 - 0.17, x1: -3.13 + 0.17, z0: -4.65 - 0.23, z1: -4.65 + 0.23 };
    const others = [];
    for (const child of s.scene.getObjectByName('teacherComputer').children) {
      const b = new s.THREE.Box3().setFromObject(child);
      others.push({ name: 'computer', x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z });
    }
    return { phone: box('deskPhone'), sheet: box('attendanceSheet'), note, others };
  });
  const apart = (a, b) => a.x1 < b.x0 || b.x1 < a.x0 || a.z1 < b.z0 || b.z1 < a.z0;
  expect(apart(boxes.phone, boxes.sheet), 'clear of the attendance sheet').toBe(true);
  expect(apart(boxes.phone, boxes.note), 'clear of the instructions').toBe(true);
  for (const other of boxes.others) expect(apart(boxes.phone, other), 'clear of the computer').toBe(true);
  // on the desk top (0.76 m up), within its edges, and no taller than a phone
  expect(boxes.phone.y0).toBeGreaterThan(0.755);
  expect(boxes.phone.y1).toBeLessThan(0.76 + 0.16);
  expect(boxes.phone.x0).toBeGreaterThan(-3.15 - 0.75);
  expect(boxes.phone.x1).toBeLessThan(-3.15 + 0.75);
  expect(boxes.phone.z0).toBeGreaterThan(-4.75 - 0.38);
  expect(boxes.phone.z1).toBeLessThan(-4.75 + 0.38);

  // standing by the desk: looking at it offers the help key
  await faceThePhone(page);
  await expect(page.locator('#prompt')).toHaveText('EUse the phone');
  // (the instructions beside it are still themselves)
  await hooks(page, async (s) => { s.lookAt(-3.13, 0.765, -4.65, -3.13, -3.6); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context()?.kind)).toBe('note');
  // (deskside.spec.js looks at the attendance sheet, while there is one to pick up)

  // sitting at the desk: the same
  await hooks(page, (s) => s.lookAt(-3.15, 0.8, -5.47, -1.9, -5.3));
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('chair');
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(true);
  await hooks(page, async (s) => {
    const at = s.phone().at;
    // (from the chair the teacher's eyes are lower: let them settle there, then look down at it)
    for (let i = 0; i < 12; i++) await s.advance(100);
    s.lookAt(at.x, at.y, at.z, s.player.x, s.player.z);
    s.player.pitch = Math.atan2(at.y - s.player.eye, Math.hypot(at.x - s.player.x, at.z - s.player.z));
    await s.advance(100);
    await s.advance(100);
  });
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('phone');
  await expect(page.locator('#prompt')).toHaveText('EUse the phone');
  await page.keyboard.press('e');
  await expect(page.locator('#phoneOverlay')).toBeVisible();
  // (and the teacher is still in their chair when they hang up)
  await page.keyboard.press('Escape');
  await expect(page.locator('#phoneOverlay')).toBeHidden();
  expect(await hooks(page, (s) => s.desk().seated)).toBe(true);
});

test('the phone has six labelled lines; a number or a click calls one, it rings, and the visitor comes: one call at a time, each line once a period', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await stubVisit(page, 1);
  await stubVisit(page, 2);
  await faceThePhone(page);
  await page.keyboard.press('e');
  const dialog = page.locator('#phoneOverlay');
  await expect(dialog).toBeVisible();
  const lines = dialog.locator('#phoneLines button');
  await expect(lines).toHaveCount(6);
  // the first four have names; the last two are out of order
  await expect(lines.nth(0)).toContainText('Motivational speaker');
  await expect(lines.nth(2)).toContainText('Chief Sunfire');
  await expect(lines.nth(3)).toContainText('Hypnotist');
  for (const i of [0, 1, 2, 3]) await expect(lines.nth(i)).toBeEnabled();
  for (const i of [4, 5]) {
    await expect(lines.nth(i)).toContainText('Out of order');
    await expect(lines.nth(i)).toBeDisabled();
  }
  for (const i of [0, 1, 2, 3, 4, 5]) await expect(lines.nth(i).locator('.key')).toHaveText(String(i + 1));
  await expect(lines.nth(0)).toBeFocused();
  // nothing moves while the phone is in hand
  const frozen = await hooks(page, async (s) => { const t = s.game.elapsed; await s.advance(500); return s.game.elapsed - t; });
  expect(frozen).toBe(0);
  // a dead line does nothing; the key that picked the phone up puts it down again
  await page.keyboard.press('5');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('e');
  await expect(dialog).toBeHidden();
  expect(await hooks(page, (s) => s.game.phone)).toEqual({ called: [], ringing: null, visit: null });

  // a line nobody is at the other end of yet rings out, and is not used up by it
  await hooks(page, (s) => s.setVisit(3, { id: 'notYet', label: 'phone.lines.chief' }));
  await page.keyboard.press('e');
  await page.keyboard.press('3');
  await expect(dialog).toBeHidden();
  await expect(lastLog(page)).toHaveText('You call “Chief Sunfire”. It rings and rings. Nobody picks up.');
  expect(await hooks(page, (s) => s.game.phone.called)).toEqual([]);

  // line 1, by its number
  await page.keyboard.press('e');
  await page.keyboard.press('1');
  await expect(dialog).toBeHidden();
  await expect(lastLog(page)).toHaveText('You call “Motivational speaker”. It rings…');
  expect(await hooks(page, (s) => s.audio.cues().filter((c) => c === 'phoneRing').length)).toBe(2);
  expect(await hooks(page, (s) => ({ ...s.phone(), lines: null, at: null, seen: null }))).toMatchObject({ open: false, ringing: 1, visit: null });
  expect((await stub(page, 1)).starts).toBe(0);
  // while it rings every other line is engaged, and the one called is used
  await page.keyboard.press('e');
  await expect(lines.nth(0)).toContainText('Already called this period.');
  await expect(lines.nth(1)).toContainText('One call at a time.');
  for (const i of [0, 1, 2]) await expect(lines.nth(i)).toBeDisabled();
  await expect(page.locator('#phoneCancel')).toBeFocused();
  await page.keyboard.press('2');
  await expect(dialog).toBeVisible();
  await page.locator('#phoneCancel').click();
  await expect(dialog).toBeHidden();

  // a few seconds later the visitor is here, and stays for as long as the visit takes
  await hooks(page, (s) => s.fastForward(3.5));
  expect(await hooks(page, (s) => s.game.phone.visit)).toBe(null);
  await hooks(page, (s) => s.fastForward(1));
  expect(await hooks(page, (s) => s.game.phone)).toEqual({ called: [1], ringing: null, visit: 1 });
  expect((await stub(page, 1)).starts).toBe(1);
  await page.keyboard.press('e');
  await expect(lines.nth(1)).toContainText('One call at a time.');
  await expect(lines.nth(1)).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await play(page, 1);
  expect(await hooks(page, (s) => s.game.phone)).toEqual({ called: [1], ringing: null, visit: null });
  expect((await stub(page, 1)).starts).toBe(1);

  // then the next line can be called: with a click this time
  await page.keyboard.press('e');
  await expect(lines.nth(0)).toBeDisabled();
  await expect(lines.nth(1)).toBeEnabled();
  await expect(lines.nth(1)).toBeFocused();
  await lines.nth(1).click();
  await expect(dialog).toBeHidden();
  expect(await hooks(page, (s) => s.game.phone.ringing?.line)).toBe(2);
  await hooks(page, (s) => s.fastForward(4.5));
  expect(await hooks(page, (s) => s.game.phone.visit)).toBe(2);
  await play(page, 1);
  expect(await hooks(page, (s) => s.game.phone)).toEqual({ called: [1, 2], ringing: null, visit: null });
  expect((await stub(page, 2)).starts).toBe(1);

  // a new period: every line is fresh, and whatever a visit left behind is cleared away
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await page.locator('#restartFromPause').click();
  const confirm = page.locator('#confirmYes');
  if (await confirm.isVisible()) await confirm.click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused && window.__substitute.game.elapsed < 1);
  expect(await hooks(page, (s) => s.game.phone)).toEqual({ called: [], ringing: null, visit: null });
  expect((await stub(page, 1)).resets).toBeGreaterThan(0);
  expect(await hooks(page, (s) => s.phone().lines.map((l) => l.can))).toEqual([true, true, true, true, false, false]);
});

test('nobody comes out while the principal is at his work, and a visit that has been seen before can be cut short', async ({ page }) => {
  await begin(page);
  await stubVisit(page, 1, 30, 'seenTwice');
  await stubVisit(page, 2, 30, 'seenTwice');
  await stubVisit(page, 3, 30, 'another');

  // the principal is sent for: the lines are all dead until he has gone
  await activate(page, 'hughJass', 40);
  await hooks(page, (s) => { s.rules.discipline(s.game, 'hughJass', 'principal'); s.fastForward(0); });
  await page.waitForFunction(() => window.__substitute.principalSeq !== null);
  expect(await hooks(page, (s) => s.phone().lines.slice(0, 3))).toEqual([
    { label: 'Motivational speaker', note: 'Nobody will come out to this.', can: false },
    { label: 'Motivational speaker', note: 'Nobody will come out to this.', can: false },
    { label: 'Motivational speaker', note: 'Nobody will come out to this.', can: false },
  ]);
  expect(await hooks(page, (s) => s.runCutscene())).toBe(true);
  expect(await hooks(page, (s) => s.phone().lines.slice(0, 3).map((l) => l.can))).toEqual([true, true, true]);

  // a call that is still ringing when he is sent for comes to nothing
  await hooks(page, (s) => { s.rules.phoneCall(s.game, 3); s.fastForward(0); });
  await activate(page, 'steve', 40);
  await hooks(page, (s) => {
    s.game.counters.principalCalls = 0;
    s.rules.discipline(s.game, 'steve', 'principal');
    s.fastForward(0);
  });
  await page.waitForFunction(() => window.__substitute.principalSeq !== null);
  await hooks(page, (s) => s.fastForward(5));
  await expect(page.locator('#log')).toContainText('Whoever you called takes one look in at the door and thinks better of it.');
  expect(await hooks(page, (s) => s.game.phone)).toEqual({ called: [3], ringing: null, visit: null });
  expect((await stub(page, 3)).starts).toBe(0);
  expect(await hooks(page, (s) => s.runCutscene())).toBe(true);

  // the first time a visit is seen it runs its course: the skip key does nothing
  await hooks(page, (s) => { s.rules.phoneCall(s.game, 1); s.fastForward(5); });
  expect((await stub(page, 1)).starts).toBe(1);
  expect(await hooks(page, (s) => s.phone().skippable)).toBe(false);
  await page.keyboard.press('n');
  await play(page, 0.5);
  expect((await stub(page, 1)).skips).toBe(0);
  expect(await hooks(page, (s) => s.game.phone.visit)).toBe(1);
  await hooks(page, () => { window.__visits[1].t = 999; });
  await play(page, 0.5);
  expect(await hooks(page, (s) => s.game.phone.visit)).toBe(null);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('substitute.visitsSeen')))).toEqual({ seenTwice: 1 });

  // the second time, the game says so and the skip key sends them on their way
  await hooks(page, (s) => { s.rules.phoneCall(s.game, 2); s.fastForward(5); });
  expect((await stub(page, 2)).starts).toBe(1);
  await expect(lastLog(page)).toHaveText('You have seen this one before: N sends them on their way.');
  expect(await hooks(page, (s) => s.phone().skippable)).toBe(true);
  await page.keyboard.press('n');
  await expect(lastLog(page)).toHaveText('You wave them off. They take it well.');
  expect((await stub(page, 2)).skips).toBe(1);
  await play(page, 0.5);
  expect(await hooks(page, (s) => s.game.phone)).toEqual({ called: [3, 1, 2], ringing: null, visit: null });
});

test('the six lines fit a phone’s screen, in each language', async ({ page }) => {
  // (the game is loaded three times over)
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 375, height: 667 });
  await openGame(page);
  for (const lang of ['en', 'es', 'fr']) {
    await page.evaluate((code) => localStorage.setItem('substitute.language', code), lang);
    await page.reload();
    await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
    await startRound(page);
    await freezeRandomness(page);
    await faceThePhone(page);
    await page.keyboard.press('e');
    const panel = page.locator('#phoneOverlay .phonePanel');
    await expect(panel).toBeVisible();
    const fit = await panel.evaluate((n) => {
      const r = n.getBoundingClientRect();
      const wide = [...n.querySelectorAll('button')].every((b) => b.scrollWidth <= b.clientWidth + 1);
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, wide, h: window.innerHeight, w: window.innerWidth };
    });
    expect(fit.left, lang).toBeGreaterThanOrEqual(0);
    expect(fit.right, lang).toBeLessThanOrEqual(fit.w);
    expect(fit.top, lang).toBeGreaterThanOrEqual(0);
    expect(fit.bottom, lang).toBeLessThanOrEqual(fit.h);
    expect(fit.wide, lang + ': a line’s text is cut off').toBe(true);
    await page.keyboard.press('Escape');
  }
});

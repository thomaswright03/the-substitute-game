import { test, expect } from '@playwright/test';
import { faceStudent, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// Catching a student in the act of throwing no longer opens the discipline menu: the student is
// marked instead, outlined from head to foot, with "Culprit" over their head.

// A throw from `id` that the teacher sees coming: the rules count it as caught.
function catchThrowing(page, id) {
  return hooks(page, (s, who) => {
    const g = s.game;
    g.throw = { id: who, phase: 'flight', t: g.tuning.throwFlight, item: g.students[who].items[0], brazen: false };
    s.fastForward(0.1);
  }, id);
}

const outlines = (page, id) => hooks(page, (s, who) => {
  let n = 0;
  s.world.students[who].traverse((o) => { if (o.isMesh && o.material.side === s.THREE.BackSide && o.parent.isMesh) n++; });
  return n;
}, id);

test.beforeEach(async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
});

test('a student caught throwing is marked as the culprit, with no menu; F still disciplines them', async ({ page }) => {
  const tag = page.locator('#culpritTag');
  await expect(tag).toBeHidden();
  expect(await hooks(page, (s) => s.culprit())).toBe(null);
  expect(await outlines(page, 'gabeIches')).toBe(0);

  // from the front of the room, looking at the class
  await hooks(page, async (s) => { s.lookAt(0.99, 1.1, -0.45, 0, -5.4); await s.advance(100); });
  await catchThrowing(page, 'gabeIches');
  await hooks(page, (s) => s.advance(100));
  // what a catch always did: the item confiscated, the log, the thrower with something to say
  await expect(page.locator('#log')).toContainText('catch Gabe Iches red-handed');
  expect(await hooks(page, (s) => ({ catches: s.game.counters.catches, stash: s.game.stash.length, cue: s.audio.cues().includes('caught') }))).toEqual({ catches: 1, stash: 1, cue: true });
  // what it does not do any more: open the menu
  await expect(page.locator('#disciplineOverlay')).toBeHidden();
  expect(await hooks(page, (s) => ({ target: s.disciplineTarget, paused: s.paused }))).toEqual({ target: null, paused: false });

  // marked: every part of them outlined, and the word over their head
  const marked = await hooks(page, (s) => s.culprit());
  expect(marked).toMatchObject({ id: 'gabeIches', label: true });
  expect(marked.parts).toBeGreaterThan(10);
  expect(await outlines(page, 'gabeIches')).toBe(marked.parts);
  expect(await outlines(page, 'mikeOxlong')).toBe(0);
  await expect(tag).toBeVisible();
  await expect(tag).toHaveText('Culprit');
  // the label is over their head on screen (above it, and in line with it)
  const where = await hooks(page, (s) => {
    const head = s.world.students.gabeIches.userData.headWorld.clone().project(s.camera);
    const stage = document.getElementById('stage').getBoundingClientRect(), label = document.getElementById('culpritTag').getBoundingClientRect();
    return { headX: (head.x * 0.5 + 0.5) * stage.width + stage.left, headY: (-head.y * 0.5 + 0.5) * stage.height + stage.top, x: (label.left + label.right) / 2, bottom: label.bottom };
  });
  expect(Math.abs(where.x - where.headX)).toBeLessThan(12);
  expect(where.bottom).toBeLessThan(where.headY);

  // the mark lasts while the rules still let the teacher act on the catch
  await hooks(page, async (s) => { for (let i = 0; i < 4; i++) await s.advance(500); });
  expect(await hooks(page, (s) => s.culprit()?.id)).toBe('gabeIches');
  // ...which they do the ordinary way: up to them, and F
  await faceStudent(page, 'gabeIches');
  await expect(page.locator('#prompt')).toContainText('Discipline Gabe Iches');
  await page.keyboard.press('f');
  await expect(page.locator('#disciplineOverlay')).toBeVisible();
  await expect(page.locator('#discName')).toHaveText('Gabe Iches');
  await page.keyboard.press('2');
  await expect(page.locator('#disciplineOverlay')).toBeHidden();
  await hooks(page, (s) => s.advance(100));
  // dealt with: the mark comes off
  expect(await hooks(page, (s) => s.culprit())).toBe(null);
  await expect(tag).toBeHidden();
  expect(await outlines(page, 'gabeIches')).toBe(0);
});

test('a culprit nobody does anything about stops being one after a few seconds', async ({ page }) => {
  await hooks(page, async (s) => { s.lookAt(-0.99, 1.1, -3.0, 0, -5.4); await s.advance(100); });
  await catchThrowing(page, 'benDover');
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => s.culprit()?.id)).toBe('benDover');
  await expect(page.locator('#culpritTag')).toBeVisible();
  const window = await hooks(page, (s) => s.game.tuning.caughtWindow);
  expect(window).toBeGreaterThanOrEqual(3);
  await hooks(page, async (s, seconds) => { for (let i = 0; i < seconds * 2 + 2; i++) await s.advance(500); }, window);
  expect(await hooks(page, (s) => s.culprit())).toBe(null);
  await expect(page.locator('#culpritTag')).toBeHidden();
  expect(await outlines(page, 'benDover')).toBe(0);
  // (and the rules no longer count them as caught)
  expect(await hooks(page, (s) => s.rules.disciplineEligibility(s.game, 'benDover').ok)).toBe(false);

  // a second catch marks the new one, and only the new one
  await catchThrowing(page, 'steve');
  await hooks(page, (s) => s.advance(100));
  await catchThrowing(page, 'moeLester');
  await hooks(page, (s) => s.advance(100));
  expect(await hooks(page, (s) => s.culprit()?.id)).toBe('moeLester');
  expect(await outlines(page, 'steve')).toBe(0);
  expect(await outlines(page, 'moeLester')).toBeGreaterThan(10);
  // a new period starts with nobody marked
  await page.keyboard.press('Escape');
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused);
  expect(await hooks(page, (s) => s.culprit())).toBe(null);
  expect(await outlines(page, 'moeLester')).toBe(0);
});

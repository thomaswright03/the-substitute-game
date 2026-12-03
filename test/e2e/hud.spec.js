import { test, expect } from '@playwright/test';
import { faceStudent, fakeMicrophone, freezeRandomness, hooks, openGame, readyToCall, startRound } from './helpers.js';

test('during play only the log is announced to screen readers', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  const live = await page.evaluate(() => [...document.querySelectorAll('#stage [aria-live], #stage [role="alert"], #stage [role="status"], #stage [role="log"]')]
    .filter((n) => n.checkVisibility()).map((n) => n.id));
  expect(live).toEqual(['log']);
});

test('frames with a roll-call answer showing do not measure the page layout', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await readyToCall(page, 'moeLester');
  await page.keyboard.press('q');
  await expect.poll(() => hooks(page, (s) => !!s.speech)).toBe(true);
  await hooks(page, (s) => { s.speech.until = s.game.elapsed + 600; });
  await expect(page.locator('#dirArrow')).toBeVisible();
  await expect(page.locator('#attAnswer')).toBeVisible();
  // let the panels settle (a panel that changes size is measured again once), then count the
  // layout reads over the next frames
  const reads = await page.evaluate(() => new Promise((resolve) => {
    let count = 0;
    const proto = Element.prototype;
    const original = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function (...args) { count++; return original.apply(this, args); };
    let frames = -3;
    const tick = () => {
      if (frames === 0) count = 0;
      if (++frames < 10) { requestAnimationFrame(tick); return; }
      proto.getBoundingClientRect = original;
      resolve(count);
    };
    requestAnimationFrame(tick);
  }));
  expect(reads).toBe(0);
  expect(await hooks(page, (s) => s.speech && s.speech.id)).toBe('moeLester');
});

test('the chaos meter and the rings over the students change colour at the tuning table\'s thresholds', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const { warning, danger } = await hooks(page, (s) => s.game.tuning.hud);
  const steve = await hooks(page, (s) => Object.keys(s.world.students).indexOf('steve'));
  await faceStudent(page, 'steve');
  // the clock stops, so an escalation set just under a threshold stays there while it is checked
  await hooks(page, (s) => s.holdTime());
  const ring = page.locator('#studentLayer .tag').nth(steve);
  const cases = [
    [warning - 1, [], 'var(--calm-green-bright)'],
    [warning, ['mid'], 'var(--pencil-yellow)'],
    [danger - 1, ['mid'], 'var(--pencil-yellow)'],
    [danger, ['hot'], 'var(--marker-red-bright)'],
  ];
  for (const [pct, classes, stroke] of cases) {
    await hooks(page, (s, p) => {
      const st = s.game.students.steve;
      st.active = true;
      st.escalation = p;
      st.activatedAt = s.game.elapsed;
    }, pct);
    await expect(page.locator('#chaosBadge')).toHaveAttribute('aria-valuenow', String(pct));
    const badge = await page.locator('#chaosBadge').evaluate((n) => ['mid', 'hot'].filter((c) => n.classList.contains(c)));
    expect(badge, `${pct}%`).toEqual(classes);
    await expect(ring.locator('.ring .fill')).toHaveCSS('stroke', await page.evaluate((v) => {
      // the colour the token resolves to, as the browser reports a computed stroke
      const probe = document.createElement('div');
      probe.style.color = v;
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    }, stroke));
    expect(await ring.evaluate((n) => n.classList.contains('critical')), `${pct}%`).toBe(pct >= danger);
  }
});

test('on a desktop the screen is kept clear: a name over every head, a slot for each hand, and sound, fullscreen and the keys in the pause menu', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());

  // the top band is two chips and the pause button, with the job in hand on one line between them
  await expect(page.locator('#pauseBtn')).toBeVisible();
  await expect(page.locator('#muteBtn')).toBeHidden();
  await expect(page.locator('#fullscreenBtn')).toBeHidden();
  await expect(page.locator('.badge.title')).toBeHidden();
  await expect(page.locator('#hint')).toBeHidden();
  // (measured once the first frame of the period has drawn it)
  await expect(page.locator('#attendancePanel')).toBeVisible();
  const band = await page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    return { clock: box('.badge.clock'), panel: box('#attendancePanel'), chaos: box('#chaosBadge') };
  });
  expect(band.panel.left).toBeGreaterThan(band.clock.right);
  expect(band.panel.right).toBeLessThan(band.chaos.left);
  expect(band.panel.top).toBeLessThan(band.clock.bottom);
  expect(band.panel.height).toBeLessThan(60);

  // everybody in the room has their first name over their head, and the two Mikes can be told apart
  const names = await page.evaluate(() => [...document.querySelectorAll('#studentLayer .tag.show .name .short')].filter((n) => n.checkVisibility()).map((n) => n.textContent));
  expect(names.length).toBeGreaterThanOrEqual(6);
  expect(names).toEqual(expect.arrayContaining(['Mike H.', 'Mike O.', 'Steve']));
  // looked at, a student shows their whole name
  await faceStudent(page, 'steve');
  await expect(page.locator('#studentLayer .tag.target .name .full')).toHaveText('Steve');
  await expect(page.locator('#studentLayer .tag.target .name .short')).toBeHidden();

  // the hands, one thing in each: the sheet in the left, and in the right what is next to be thrown, or the pistol and its rounds
  await expect(page.locator('#handLeft')).toHaveText('Attendance sheet');
  await expect(page.locator('#handRight')).toBeHidden();
  await hooks(page, (s) => { s.game.stash.push('apple'); });
  await expect(page.locator('#handRight')).toHaveText('TApple');
  await hooks(page, (s) => { s.game.stash.length = 0; s.game.gun.held = true; s.game.gun.rounds = 5; });
  await expect(page.locator('#handRight')).toHaveText('XPistol 5/6');
  await expect(page.locator('#ammoPill')).toBeHidden();

  // the log keeps to two lines
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('#log div')].filter((n) => n.checkVisibility()).length)).toBeLessThanOrEqual(2);

  // paused: sound, fullscreen and the list of keys
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await expect(page.locator('#pauseOverlay #muteBtn')).toBeVisible();
  await expect(page.locator('#pauseOverlay #fullscreenBtn')).toBeVisible();
  await expect(page.locator('#pauseOverlay #hint')).toContainText('WASD move');
});

test('with a microphone, a pill at the bottom says what it is doing', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  const pill = page.locator('#heardPill');
  await expect(pill).toHaveText('Mic on · hold Q to mute');
  await expect(page.locator('#attQuestion')).toHaveText('Say a name from your sheet · 8 left');
  const at = await page.evaluate(() => {
    const p = document.getElementById('heardPill').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect();
    return { below: p.top > s.top + s.height * 0.8, centred: Math.abs((p.left + p.right) / 2 - (s.left + s.right) / 2) < 4 };
  });
  expect(at).toEqual({ below: true, centred: true });
  await page.keyboard.down('q');
  await expect(pill).toHaveText('Muted: the class can’t hear you.');
  await page.keyboard.up('q');
  await expect(pill).toHaveText('Mic on · hold Q to mute');
});

// The log in the bottom left (src/log.js): 45% bigger than the HUD's small print on a desktop, and
// a new line arrives where it can be seen to.
test('the log is 45% bigger on a desktop, and a new line slides in lit up while the one above it moves up', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, 'mikeOxlong', 1); });
  await expect(page.locator('#log')).toContainText('Mike Oxlong answered');
  await page.waitForTimeout(1200);
  // its words against the HUD's small print (the hand slots are one step up from it: 14 to its 12)
  const sizes = await page.evaluate(() => ({
    log: parseFloat(getComputedStyle(document.querySelector('#log div:last-child')).fontSize),
    hand: parseFloat(getComputedStyle(document.getElementById('handLeft')).fontSize),
  }));
  expect(sizes.log / (sizes.hand * 12 / 14)).toBeCloseTo(1.45, 2);
  expect(sizes.log).toBeGreaterThanOrEqual(17);

  // a new line: looked at the moment it is written, and again once it has settled
  const seen = await page.evaluate(async () => {
    const log = document.getElementById('log');
    const snap = () => [...log.children].filter((n) => n.checkVisibility()).map((n) => ({
      text: n.textContent.slice(0, 12), opacity: Number(getComputedStyle(n).opacity), top: Math.round(n.getBoundingClientRect().top), height: Math.round(n.getBoundingClientRect().height),
      playing: n.getAnimations().filter((a) => !(a instanceof CSSTransition) && a.playState === 'running' && !(a.effect.getComputedTiming().delay > 0 && a.currentTime < a.effect.getComputedTiming().delay)).map((a) => a.animationName || 'moved-up').sort(),
    }));
    const s = window.__substitute;
    s.game.attendance.callReadyAt = 0;
    s.rules.callName(s.game, 'dixieNormous', 1);
    await new Promise((r) => { const tick = () => (/Dixie/.test(log.lastElementChild.textContent) ? r() : requestAnimationFrame(tick)); tick(); });
    const arriving = snap();
    await new Promise((r) => setTimeout(r, 2600));
    return { arriving, settled: snap() };
  });
  // the new one slides in, lit; the one above it is moved up (not slid in again), and is there to be read throughout
  expect(seen.arriving.map((l) => l.text)).toEqual(['Mike Oxlong ', 'Dixie Normou']);
  expect(seen.arriving[1].playing).toEqual(['logFlash', 'logIn']);
  expect(seen.arriving[0].playing).toEqual(['moved-up']);
  expect(seen.arriving[0].opacity).toBe(1);
  // (it has its full size from the first frame: nothing is pushed about while it arrives)
  expect(seen.arriving[1].height).toBe(seen.settled[1].height);
  expect(seen.arriving[1].top).toBe(seen.settled[1].top);
  expect(seen.settled.map((l) => [l.opacity, l.playing])).toEqual([[1, []], [1, []]]);
});

test('with less motion asked for, a new line of the log is lit up where it stands and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, 'mikeOxlong', 1); });
  await expect(page.locator('#log')).toContainText('Mike Oxlong answered');
  await page.waitForTimeout(800);
  const playing = await page.evaluate(async () => {
    const log = document.getElementById('log');
    const s = window.__substitute;
    s.game.attendance.callReadyAt = 0;
    s.rules.callName(s.game, 'dixieNormous', 1);
    await new Promise((r) => { const tick = () => (/Dixie/.test(log.lastElementChild.textContent) ? r() : requestAnimationFrame(tick)); tick(); });
    return [...log.children].filter((n) => n.checkVisibility()).map((n) => n.getAnimations().filter((a) => a.playState === 'running' && !(a.effect.getComputedTiming().delay > 0 && a.currentTime < a.effect.getComputedTiming().delay)).filter((a) => !(a instanceof CSSTransition)).map((a) => a.animationName || 'moved-up').sort());
  });
  // (lit, and that is all: it does not slide in, and the line above it is not glided up)
  expect(playing).toEqual([[], ['logFlash']]);
});

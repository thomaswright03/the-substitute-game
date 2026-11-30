import { test, expect } from '@playwright/test';
import { activate, faceStudent, freezeRandomness, hooks, openGame, readyToCall, startRound } from './helpers.js';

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

test('every student in the room has their first name over their head, looked at or not', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  // from the back of the room, too far off to be looking at anybody in particular: the whole class is in view
  await hooks(page, async (s) => {
    s.holdTime();
    s.lookAt(0, 1.4, -6, 0, 4.5);
    await s.advance(100);
    await s.advance(100);
  });
  expect(await hooks(page, (s) => s.context())).toBeNull();
  const names = page.locator('#studentLayer .nameTag');
  await expect(names).toHaveText(['Dixie', 'Ben', 'Moe', 'Steve', 'Hugh', 'Mike H.', 'Gabe', 'Mike O.']);
  await expect(page.locator('#studentLayer .nameTag.show')).toHaveCount(8);
  // each one is small, sits over its own student's head, and stays clear of the face: its foot is
  // above the middle of the head by more than the head's own radius
  const placed = () => hooks(page, (s) => {
    const stage = document.getElementById('stage').getBoundingClientRect();
    return s.game.roster.map((r) => {
      const g = s.world.students[r.id];
      const node = document.querySelector(`.nameTag[data-student="${r.id}"]`);
      const box = node.getBoundingClientRect();
      const head = g.userData.headWorld;
      const at = (y) => {
        const p = new s.THREE.Vector3(head.x, y, head.z).project(s.camera);
        return { x: (p.x * 0.5 + 0.5) * stage.width + stage.left, y: (-p.y * 0.5 + 0.5) * stage.height + stage.top };
      };
      return {
        id: r.id, shown: node.classList.contains('show'), size: parseFloat(getComputedStyle(node).fontSize),
        left: box.left, right: box.right, top: box.top, bottom: box.bottom, tall: box.height,
        head: at(head.y), crown: at(head.y + g.userData.parts.headBall.radius),
      };
    });
  });
  for (const tag of await placed()) {
    expect(tag.size, tag.id).toBeGreaterThanOrEqual(12);
    expect(tag.size, tag.id).toBeLessThanOrEqual(16);
    expect(tag.tall, tag.id).toBeLessThan(26);
    expect(Math.abs((tag.left + tag.right) / 2 - tag.head.x), tag.id + ' is over their own head').toBeLessThan(3);
    expect(tag.bottom, tag.id + ' is clear of the face').toBeLessThanOrEqual(tag.crown.y + 1);
    expect(tag.head.y - tag.bottom, tag.id + ' is not far above it').toBeLessThan(90);
  }

  // one who is acting up has a ring over their head as before, and the name does not sit on it
  await activate(page, 'gabeIches', 30);
  await hooks(page, async (s) => { await s.advance(100); await s.advance(100); });
  const gabe = await hooks(page, (s) => Object.keys(s.world.students).indexOf('gabeIches'));
  const ring = page.locator('#studentLayer .tag').nth(gabe);
  await expect(ring).toHaveClass(/show/);
  const ringBox = await ring.locator('.ring-wrap').boundingBox();
  const nameBox = await page.locator('.nameTag[data-student="gabeIches"]').boundingBox();
  expect(nameBox.y + nameBox.height <= ringBox.y + 1 || nameBox.y >= ringBox.y + ringBox.height - 1, 'the name and the ring do not overlap').toBe(true);
  await expect(page.locator('#studentLayer .nameTag.show')).toHaveCount(8);

  // somebody who has left the room takes their name with them
  await hooks(page, async (s) => { s.game.students.benDover.removed = true; await s.advance(100); await s.advance(100); });
  await expect(page.locator('.nameTag[data-student="benDover"]')).toBeHidden();
  await expect(page.locator('#studentLayer .nameTag.show')).toHaveCount(7);

  // looked at, a student is shown with their full name as before, in place of the short one
  await faceStudent(page, 'steve');
  await hooks(page, async (s) => { await s.advance(100); });
  await expect(page.locator('.nameTag[data-student="steve"]')).toBeHidden();
  await expect(page.locator('#studentLayer .tag.target .name')).toHaveText('Steve');
  // ...and the one in view behind him keeps hers
  await expect(page.locator('.nameTag[data-student="mikeOxlong"]')).toBeVisible();
  await expect(page.locator('.nameTag[data-student="mikeOxlong"]')).toHaveText('Mike O.');
});

import { test, expect } from '@playwright/test';
import { freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// What navigator.keyboard.getLayoutMap() reports for a French AZERTY keyboard, for the keys
// the game binds (the browser's map is keyed by physical position, valued by the printed key).
const AZERTY_MAP = {
  KeyW: 'z', KeyA: 'q', KeyS: 's', KeyD: 'd', KeyE: 'e', KeyF: 'f', KeyR: 'r', KeyQ: 'a', KeyP: 'p', KeyM: ',',
};

// A real (trusted) key event with a physical position and a typed character that differ, the
// way an AZERTY keyboard sends them.
async function physicalKey(page, type, code, key) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchKeyEvent', {
    type, code, key, text: type === 'keyDown' ? key : undefined, unmodifiedText: type === 'keyDown' ? key : undefined,
    windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0),
  });
  await cdp.detach();
}

test.describe('on a French AZERTY keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((map) => {
      Object.defineProperty(Navigator.prototype, 'keyboard', {
        configurable: true,
        get: () => ({ getLayoutMap: () => Promise.resolve(new Map(Object.entries(map))) }),
      });
      localStorage.setItem('substitute.language', 'fr');
    }, AZERTY_MAP);
  });

  test('the controls, the hint bar and the prompts name the keys printed on it', async ({ page }) => {
    await openGame(page);
    const controls = page.locator('#helpOverlay .controls');
    await expect(controls).toContainText('ZQSD / ↑↓');
    await expect(controls.locator('div', { hasText: 'maintenir pour couper le micro' }).locator('dt')).toHaveText('A');
    await expect(page.locator('#hint')).toContainText('ZQSD se déplacer');
    await expect(page.locator('#hint')).toContainText('A couper le micro');
    await startRound(page);
    await freezeRandomness(page);
    await expect(page.locator('#actRollCall kbd')).toHaveText('A');
    await expect(page.locator('#attHint')).toContainText('Appuyez sur A pour appeler le suivant');
  });

  test('the key in the Q position strafes left and never calls the roll', async ({ page }) => {
    await openGame(page);
    await startRound(page);
    await freezeRandomness(page);
    await hooks(page, (s) => { Object.assign(s.player, { x: 0, z: 4.5, yaw: 0, pitch: 0 }); });
    // AZERTY's "Q" key sits where QWERTY has A: it types q, and is the strafe-left key
    await physicalKey(page, 'keyDown', 'KeyA', 'q');
    await page.waitForFunction(() => window.__substitute.player.x < -0.3, null, { timeout: 60_000 });
    await physicalKey(page, 'keyUp', 'KeyA', 'q');
    const after = await hooks(page, (s) => ({ z: s.player.z, called: s.game.attendance.lastCalled }));
    expect(after.called).toBe(null);
    expect(Math.abs(after.z - 4.5)).toBeLessThan(0.05);
    await expect(page.locator('#attAnswer')).toBeHidden();

    // and the key printed "A" (the Q position) calls the next name on the sheet
    await physicalKey(page, 'keyDown', 'KeyQ', 'a');
    await physicalKey(page, 'keyUp', 'KeyQ', 'a');
    await expect.poll(() => hooks(page, (s) => s.game.attendance.lastCalled)).toBe('dixieNormous');
    await expect(page.locator('#log div').last()).toContainText('Dixie Normous');
  });

  test('menu choices are the digit keys by position, which type & é " \' on AZERTY', async ({ page }) => {
    await openGame(page);
    await startRound(page);
    await freezeRandomness(page);
    await hooks(page, (s) => {
      const st = s.game.students.steve;
      st.active = true;
      st.escalation = 30;
      st.activatedAt = s.game.elapsed;
    });
    await hooks(page, (s) => {
      const g = s.world.students.steve;
      const head = g.userData.headWorld || g.position;
      s.lookAt(head.x, head.y, head.z, head.x, head.z - 1.6);
    });
    await page.waitForFunction(() => { const c = window.__substitute.context(); return c && c.id === 'steve'; });
    await physicalKey(page, 'keyDown', 'KeyF', 'f');
    await physicalKey(page, 'keyUp', 'KeyF', 'f');
    await expect(page.locator('#disciplineOverlay')).toBeVisible();
    await physicalKey(page, 'keyDown', 'Digit1', '&');
    await physicalKey(page, 'keyUp', 'Digit1', '&');
    await expect(page.locator('#disciplineOverlay')).toBeHidden();
    expect(await hooks(page, (s) => s.game.counters.talks)).toBe(1);
  });
});

test.describe('where the browser cannot tell the layout', () => {
  test.use({ locale: 'fr-FR' });

  test('a French browser starts from AZERTY names, and a key press corrects them', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'keyboard', { configurable: true, get: () => undefined });
    });
    await openGame(page);
    await expect(page.locator('#helpOverlay .controls')).toContainText('ZQSD / ↑↓');
    await startRound(page);
    await freezeRandomness(page);
    // this player's keyboard types w in the W position after all (a QWERTY keyboard)
    await physicalKey(page, 'keyDown', 'KeyW', 'w');
    await physicalKey(page, 'keyUp', 'KeyW', 'w');
    await expect(page.locator('#hint')).toContainText('WQSD');
  });
});

test('keyboard only: walk into the class and take attendance with the call key', async ({ page }) => {
  // small and at the cheapest graphics, so each frame draws quickly
  await page.setViewportSize({ width: 480, height: 320 });
  await page.addInitScript(() => localStorage.setItem('substitute.quality', 'minimum'));
  await openGame(page);
  await expect(page.locator('#helpOverlay .controls')).toContainText('look up / down');
  // the mouse rests mid-screen: the test's mouse starts in the corner, where hovering turns the
  // view until the pointer is captured
  await page.mouse.move(240, 160);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__substitute.running);
  await freezeRandomness(page);
  // The game's clock is the test's: each step is 50 ms of play however busy the machine is, so
  // a held key moves the teacher by the same amount every run.
  await hooks(page, (s) => s.holdTime());
  // from the back of the room the front row can't hear its names
  await page.keyboard.press('q');
  await page.evaluate(() => window.__substitute.advance(100));
  await expect(page.locator('#log')).toContainText('Dixie Normous can’t hear you');
  // walk up the middle aisle, in among the desks
  await page.keyboard.down('w');
  await page.evaluate(async () => {
    const s = window.__substitute;
    for (let i = 0; i < 400 && s.player.z >= -0.4; i++) await s.advance(50);
  });
  await page.keyboard.up('w');
  await page.evaluate(() => window.__substitute.advance(50));
  expect(await hooks(page, (s) => s.player.z)).toBeLessThan(-0.4);
  // now each press of the key calls the next name, and the students answer in turn
  for (let i = 0; i < 3; i++) {
    await page.evaluate(async () => { const s = window.__substitute; for (let k = 0; k < 60 && !s.rules.canCall(s.game); k++) await s.advance(50); });
    await page.keyboard.press('q');
    await page.evaluate(() => window.__substitute.advance(100));
  }
  const a = await hooks(page, (s) => ({ delivered: s.game.attendance.delivered, remaining: s.game.attendance.remaining }));
  expect(a.delivered).toBe(3);
  expect(a.remaining).not.toContain('benDover');
  await expect(page.locator('#attQuestion')).toHaveText('5 names left to call');
});

test('Shift with the arrow keys looks up and down instead of walking', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const before = await hooks(page, (s) => ({ z: s.player.z, pitch: s.player.pitch }));
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction((p0) => window.__substitute.player.pitch > p0 + 0.2, before.pitch, { timeout: 30_000 });
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('Shift');
  expect(Math.abs((await hooks(page, (s) => s.player.z)) - before.z)).toBeLessThan(0.01);
});

// A key held to walk when a text box takes the keyboard (src/input.js): its release goes to the
// box, so the game lets it go there and then, and the teacher does not walk on while the word is typed.
test('a walking key held when the hangman word is started is let go, and types nothing', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const play = (seconds) => hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(250); }, Math.round(seconds * 4));
  const stands = () => hooks(page, (s) => ({ x: s.player.x, z: s.player.z }));
  // the roll is taken and there is no solo to wait for: the plan asks for the hangman word
  await hooks(page, (s) => {
    s.holdTime();
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
  });
  await play(1);
  await hooks(page, (s) => { s.game.spawnTimer = Infinity; s.game.students.steve.detained = true; });
  await play(4);
  expect(await hooks(page, (s) => s.hangman().stage)).toBe('ask');
  await hooks(page, (s) => s.lookAt(0, 1.6, 4, 0, -3));

  // walking, with the key held down
  const from = await stands();
  await page.keyboard.down('w');
  await play(0.5);
  const walked = await stands();
  expect(walked.z).toBeGreaterThan(from.z + 0.2);
  // Enter, with the key still down: the box has the keyboard, and the teacher stops where they are
  await page.keyboard.press('Enter');
  await expect(page.locator('#hangmanWord')).toBeFocused();
  expect(await hooks(page, (s) => Object.values(s.keys).some(Boolean))).toBe(false);
  await play(1.5);
  expect(await stands()).toEqual(walked);
  // the key, still down, repeats: it is not a letter of the word
  await page.keyboard.down('w');
  await page.keyboard.down('w');
  await expect(page.locator('#hangmanWord')).toHaveValue('');
  // let go and pressed again, it is
  await page.keyboard.up('w');
  await page.keyboard.type('wow');
  await expect(page.locator('#hangmanWord')).toHaveValue('wow');
  await play(1);
  expect(await stands()).toEqual(walked);
  // the word is in: the box lets the keyboard go, and the keys walk again
  await page.keyboard.press('Enter');
  await play(0.5);
  expect(await hooks(page, (s) => s.hangman().stage)).toBe('toBoard');
  await page.keyboard.down('w');
  await play(0.5);
  await page.keyboard.up('w');
  expect((await stands()).z).toBeGreaterThan(walked.z + 0.2);
});

test('a walking key held when a dialog opens is let go', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await page.keyboard.down('d');
  await expect.poll(() => hooks(page, (s) => s.keys.KeyD)).toBe(true);
  await page.keyboard.press('p');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  expect(await hooks(page, (s) => Object.values(s.keys).some(Boolean))).toBe(false);
  await page.keyboard.up('d');
});

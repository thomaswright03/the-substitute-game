import { test, expect } from '@playwright/test';
import { activate, faceStudent, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// A stand-in for the browser's speech recognition: the test says what the microphone "hears".
function fakeMicrophone(page, { refuses = false } = {}) {
  return page.addInitScript((refuses) => {
    localStorage.setItem('substitute.callByVoice', '1');
    window.__mic = { listening: false, starts: 0 };
    class FakeRecognition {
      start() {
        window.__mic.starts++;
        if (refuses) {
          setTimeout(() => this.onerror && this.onerror({ error: 'not-allowed' }), 0);
          return;
        }
        window.__mic.listening = true;
        window.__mic.hear = (...readings) => this.onresult({ results: [readings.map((transcript) => ({ transcript }))] });
      }

      stop() {
        window.__mic.listening = false;
        if (this.onend) this.onend();
      }

      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
  }, refuses);
}

test('holding the call key and saying a name calls that student, however the microphone spells it', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect(page.locator('#attHint')).toHaveText('Hold Q and read a name off your sheet, out loud.');
  await faceStudent(page, 'benDover');

  await page.keyboard.down('q');
  await expect(page.locator('#attHint')).toHaveText('Listening… say a name.');
  expect(await page.evaluate(() => window.__mic.listening)).toBe(true);
  // the sheet comes up to be read from
  await expect.poll(() => hooks(page, (s) => s.calling().held)).toBe(true);
  await page.evaluate(() => window.__mic.hear('bend over'));
  await expect(page.locator('#attHint')).toHaveText('Heard: “bend over”');
  await expect(page.locator('#log')).toContainText('Ben Dover answered from');
  await page.keyboard.up('q');
  expect(await page.evaluate(() => window.__mic.listening)).toBe(false);
  expect(await hooks(page, (s) => s.game.attendance.remaining.includes('benDover'))).toBe(false);

  // two names in one breath are called one after the other
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await page.keyboard.down('q');
  await page.evaluate(() => window.__mic.hear('dixie enormous and molester'));
  await expect(page.locator('#log')).toContainText('Dixie Normous answered from');
  await expect(page.locator('#log')).toContainText('Moe Lester answered from', { timeout: 20_000 });
  await page.keyboard.up('q');
  expect(await hooks(page, (s) => s.game.attendance.delivered)).toBe(3);
});

test('a name that is nobody’s gets a retort from whoever it sounded like', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await page.keyboard.down('q');
  await page.evaluate(() => window.__mic.hear('Gary Inches'));
  await page.keyboard.up('q');
  await expect(lastLog(page)).toHaveText('Nobody answers to “Gary Inches”.');
  expect(await hooks(page, (s) => s.game.attendance.delivered)).toBe(0);
  expect((await hooks(page, (s) => s.shout())).id).toBe('gabeIches');
});

test('when the microphone is refused, the key calls the next name instead', async ({ page }) => {
  await fakeMicrophone(page, { refuses: true });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await faceStudent(page, 'dixieNormous');
  await page.keyboard.down('q');
  await expect(page.locator('#log')).toContainText('The microphone is switched off for this page, so press Q to call each name instead.');
  await expect(page.locator('#log')).toContainText('Dixie Normous answered from');
  await page.keyboard.up('q');
  await expect(page.locator('#attHint')).toContainText('Press Q to call the next name');
  expect(await hooks(page, (s) => s.calling().byVoice)).toBe(false);
  expect(await page.evaluate(() => window.__mic.starts)).toBe(1);
});

test('the teacher’s hands are in view during a period, with the attendance sheet in one of them', async ({ page }) => {
  await openGame(page);
  const hands = () => hooks(page, (s) => {
    const rig = s.camera.getObjectByName('hands');
    return rig ? { shown: rig.visible, meshes: rig.children.length } : null;
  });
  expect((await hands()).shown).toBe(false);
  await startRound(page);
  await expect.poll(async () => (await hands()).shown).toBe(true);
  expect((await hands()).meshes).toBe(2);
});

test('the lightning gathers, strikes and leaves its target scorched for a while', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await activate(page, 'gabeIches', 50);
  await faceStudent(page, 'gabeIches');
  await page.keyboard.press('f');
  await expect(page.locator('#disciplineOverlay')).toBeVisible();
  // from here the test keeps the clock, so a slow machine can't skip an act of the show
  await hooks(page, (s) => s.holdTime());
  await page.keyboard.press('4');
  await page.evaluate(() => window.__substitute.advance(100));
  await expect(page.locator('#log')).toContainText('a storm cloud gathers over Gabe Iches');
  expect(await hooks(page, (s) => s.storms())).toEqual([{ id: 'gabeIches', act: 'gathering' }]);
  // she is calm at once, frozen under the cloud; the bolt lands a moment later
  expect(await hooks(page, (s) => s.game.students.gabeIches.active)).toBe(false);
  await page.evaluate(async () => {
    const s = window.__substitute;
    for (let i = 0; i < 100 && !(s.storms()[0] && s.storms()[0].act === 'smoking'); i++) await s.advance(100);
  });
  await expect(page.locator('#log')).toContainText('CRACK! The bolt lands on Gabe Iches');
  expect((await hooks(page, (s) => s.storms()))[0].act).toBe('smoking');
  // scorched: her clothes are soot, her skeleton is put away again
  const look = await hooks(page, (s) => {
    const struck = s.world.students.gabeIches.userData.struck;
    return { sooty: struck.body.filter((m) => m.material.color.getHex() === 0x1b1a19).length, bones: struck.bones.some((b) => b.visible) };
  });
  expect(look.sooty).toBeGreaterThan(5);
  expect(look.bones).toBe(false);
  expect(await hooks(page, (s) => s.audio.cues())).toEqual(expect.arrayContaining(['zapCharge', 'zap']));
});

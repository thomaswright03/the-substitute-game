// Tries the desktop application for real: starts it from this checkout, plays the game's own
// recordings of the teacher calling the roll into it as the microphone, and checks that the
// class hears every name through the recogniser on this machine. Then the rest of what a
// desktop game owes: nothing asked of the network, the pointer locks, the window goes full
// screen and back, and a best grade is still there after quitting and starting again.
//
//   npm run desktop:check              (after `npm run desktop:model`)
//   npm run desktop:check -- --app "_desktop/The Substitute-darwin-arm64/The Substitute.app/Contents/MacOS/The Substitute"
//
// With --app it tries a packaged build (which has no test API: it is checked for starting,
// finding its speech model, hearing a name, full screen and keeping what is saved). It opens a window while it
// runs and brings it to the front (leave the machine alone for the minute it takes). Works the same on Windows, macOS and Linux; exits 1 if anything failed.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from '@playwright/test';
import { STUDENTS } from '../src/data.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const at = process.argv.indexOf('--app');
const PACKAGED = at >= 0 ? resolve(process.argv[at + 1]) : null;

const results = [];
/** @param {string} what @param {boolean} ok @param {string} [detail] */
function check(what, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${what}${detail ? '  (' + detail + ')' : ''}`);
}

/** Something that could not be tried here (the screen is locked, say): said, and not counted. @param {string} what @param {string} why */
function skip(what, why) {
  console.log(` skip  ${what}  (${why})`);
}

const userData = await mkdtemp(join(tmpdir(), 'substitute-check-'));
/** Starts the application on a throwaway settings folder. */
async function launch() {
  const app = PACKAGED
    ? await _electron.launch({ executablePath: PACKAGED, args: ['--windowed', '--user-data', userData] })
    : await _electron.launch({ cwd: ROOT, args: ['desktop/main.mjs', '--windowed', '--test', '--user-data', userData] });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // (closing mid-period, the page asks "leave?"; the application answers for it, and there is nothing to click)
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // A microphone made of recordings: whatever the check plays is what the game's microphone picks up.
  await page.addInitScript(() => {
    /** @type {AudioContext | undefined} */
    let context;
    /** @type {MediaStreamAudioDestinationNode | undefined} */
    let line;
    navigator.mediaDevices.getUserMedia = async () => {
      context = context || new AudioContext();
      line = context.createMediaStreamDestination();
      return line.stream;
    };
    /** @type {any} */ (window).__speak = async (/** @type {string} */ url) => {
      context = context || new AudioContext();
      const sound = await context.decodeAudioData(await (await fetch(url)).arrayBuffer());
      if (!line) throw new Error('the game has not opened the microphone');
      const source = context.createBufferSource();
      source.buffer = sound;
      source.connect(line);
      source.start();
      await new Promise((done) => { source.onended = done; });
    };
  });
  await page.reload();
  await page.locator('#startOverlay').waitFor({ state: 'visible', timeout: 90_000 });
  // (the pointer locks, and the window fills the screen, only for the application in front)
  await app.evaluate(({ app: a, BrowserWindow }) => {
    a.focus({ steal: true });
    BrowserWindow.getAllWindows()[0].focus();
  });
  return { app, page, errors };
}

try {
  let { app, page, errors } = await launch();
  // The pointer locks, and a window fills the screen, only for the application in front: with the
  // screen locked, or another program holding on to the front, neither can be tried.
  const inFront = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFocused());
  const NOT_IN_FRONT = 'the window could not come to the front: is the screen locked? Try again with it unlocked';
  const desk = await page.evaluate(() => /** @type {any} */ (window).substituteDesktop);
  check('the page is the application’s own, with the desktop bridge', page.url().startsWith('app://substitute/') && !!desk, page.url());
  check('there is a speech model for English', !!(desk && desk.speech && desk.speech.models.en), desk && desk.speech ? Object.values(desk.speech.models).join(', ') : 'none: npm run desktop:model');

  if (!PACKAGED) {
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => /** @type {any} */ (window).__substitute?.running);
    if (!inFront) skip('the pointer locks to the classroom when the period starts', NOT_IN_FRONT);
    else check('the pointer locks to the classroom when the period starts', await page.waitForFunction(() => document.pointerLockElement === document.getElementById('gl'), null, { timeout: 5000 }).then(() => true, () => false));
    // (the roll is heard from anywhere and nobody acts up: this is about the listening)
    await page.evaluate(() => {
      const s = /** @type {any} */ (window).__substitute;
      const t = s.game.tuning;
      Object.assign(t, { hearQuiet: 99, hearLoud: 99, throwChanceAttendance: 0, throwChanceLesson: 0, attendanceRateScale: 0.01, callCooldown: 0 });
      s.game.spawnTimer = Infinity;
    });
    await page.waitForFunction(() => /** @type {any} */ (window).__substitute.calling().open, null, { timeout: 30_000 }).catch(() => {});
    check('the microphone opens with the period', await page.evaluate(() => /** @type {any} */ (window).__substitute.calling().open));
    // the model takes a moment to load the first time: wait until the recogniser is taking sound
    await page.waitForTimeout(4000);

    let heardAll = true;
    for (const student of STUDENTS) {
      const started = Date.now();
      await page.evaluate((id) => /** @type {any} */ (window).__speak(`assets/voices/en/teacher/call.${id}.mp3`), student.id);
      const spoken = Date.now();
      let heard = '';
      const marked = await page.waitForFunction((id) => !(/** @type {any} */ (window).__substitute.game.attendance.remaining.includes(id)), student.id, { timeout: 6000 }).then(() => true, () => false);
      heard = await page.evaluate(() => /** @type {any} */ (window).__substitute.calling().heard);
      const after = ((Date.now() - spoken) / 1000).toFixed(1);
      check(`“${student.name}?” is heard and marked`, marked, marked ? `heard as “${heard}”, ${Date.now() - spoken < 150 ? 'before the name was finished' : after + ' s after it'}; the recording is ${((spoken - started) / 1000).toFixed(1)} s` : `heard “${heard}”`);
      heardAll = heardAll && marked;
      await page.waitForTimeout(1200);
    }
    check('the whole roll was taken by voice', heardAll && await page.evaluate(() => /** @type {any} */ (window).__substitute.game.attendance.remaining.length === 0));

    await page.evaluate(() => localStorage.setItem('substitute_best_grade', 'B'));
  } else {
    check('the packaged game starts and shows its menu', await page.locator('#startBtn').isVisible());
    // no test API here: a name is said, and the pill that shows what the microphone heard is read
    await page.locator('#startBtn').click();
    await page.locator('#heardPill').waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(5000);
    await page.evaluate(() => /** @type {any} */ (window).__speak('assets/voices/en/teacher/call.steve.mp3'));
    const pill = await page.waitForFunction(() => /steve/i.test(document.getElementById('heardPill')?.textContent || ''), null, { timeout: 8000 })
      .then(() => true, () => false);
    check('“Steve?” said into its microphone is heard', pill, await page.locator('#heardPill').textContent() || 'nothing heard');
    await page.evaluate(() => localStorage.setItem('substitute_best_grade', 'B'));
  }

  if (!inFront) skip('the window goes into full screen, and the page is told', NOT_IN_FRONT);
  else {
    const wasFull = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
    await page.evaluate(() => /** @type {any} */ (window).substituteDesktop.toggleFullscreen());
    const wentFull = await page.waitForFunction((was) => /** @type {any} */ (window).substituteDesktop.isFullscreen() !== was, wasFull, { timeout: 8000 }).then(() => true, () => false);
    check('the window goes into full screen, and the page is told', wentFull && await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()) !== wasFull);
    await page.evaluate(() => /** @type {any} */ (window).substituteDesktop.toggleFullscreen());
    await page.waitForFunction((was) => /** @type {any} */ (window).substituteDesktop.isFullscreen() === was, wasFull, { timeout: 8000 }).catch(() => {});
  }

  const blocked = await app.evaluate(() => /** @type {any} */ (globalThis).substituteBlocked);
  check('nothing was asked of the network', blocked.length === 0, blocked.slice(0, 3).join(' '));
  check('no errors on the page', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 300));
  const settingsIn = await app.evaluate(({ app: a }) => a.getPath('userData'));
  await app.close();

  // quit and start again: what was saved is still there
  ({ app, page, errors } = await launch());
  check('a best grade is kept between runs', await page.evaluate(() => localStorage.getItem('substitute_best_grade')) === 'B', 'in ' + settingsIn);
  await app.close();
} finally {
  await rm(userData, { recursive: true, force: true }).catch(() => {});
}

const failed = results.filter((ok) => !ok).length;
console.log(failed ? `\n${failed} of ${results.length} checks failed.` : `\nAll ${results.length} checks that could be tried passed.`);
process.exit(failed ? 1 : 0);

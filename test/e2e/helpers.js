import { expect } from '@playwright/test';

// Collects console errors, page errors and failed or cross-origin requests for a page.
export function watchPage(page) {
  const problems = { errors: [], failed: [], external: [] };
  page.on('pageerror', (e) => problems.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.errors.push(m.text()); });
  page.on('requestfailed', (r) => problems.failed.push(r.url()));
  page.on('response', (r) => { if (r.status() >= 400) problems.failed.push(r.status() + ' ' + r.url()); });
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol !== 'data:' && url.protocol !== 'blob:') {
      problems.external.push(r.url());
    }
  });
  return problems;
}

export async function openGame(page, query = '?test') {
  // The tests are about what the game does, not how it is drawn: unless a test has chosen a
  // graphics level, the classroom is drawn at the cheapest one, so that frames come quickly
  // under software rendering (a test of the graphics settings sets its own, quality.spec.js).
  await page.addInitScript(() => {
    if (localStorage.getItem('substitute.quality') === null) localStorage.setItem('substitute.quality', 'minimum');
  });
  // names are called by key in the tests (a test that wants the microphone sets this back to '1')
  await page.addInitScript(() => { if (localStorage.getItem('substitute.callByVoice') === null) localStorage.setItem('substitute.callByVoice', '0'); });
  // the menu opens on Free Play, the game with everything in it, which is what all but the
  // tests of the school week are about (week.spec.js chooses the week itself)
  await page.addInitScript(() => { if (localStorage.getItem('substitute.mode') === null) localStorage.setItem('substitute.mode', 'free'); });
  await page.goto('/' + query);
  await expect(page.locator('#startOverlay')).toBeVisible({ timeout: 90_000 });
}

export async function startRound(page) {
  await page.locator('#startBtn').click();
  await expect(page.locator('#startOverlay')).toBeHidden();
  await page.waitForFunction(() => window.__substitute && window.__substitute.running);
}

// The bell has gone and the game is asking ("Class finished!"): answers "See period summary".
export async function seeSummary(page) {
  await expect(page.locator('#bellOverlay')).toBeVisible({ timeout: 30_000 });
  await page.locator('#bellSummaryBtn').click();
  await expect(page.locator('#endOverlay')).toBeVisible();
}

// Runs a function inside the page with the test API as its first argument.
export function hooks(page, fn, arg) {
  return page.evaluate(([src, a]) => {
    const f = new Function('return ' + src)();
    return f(window.__substitute, a);
  }, [fn.toString(), arg]);
}

// Stops random events and slows time-based rules right down, so a test controls exactly what
// happens even when software rendering makes each frame take a long time.
export function freezeRandomness(page) {
  return hooks(page, (s) => {
    const t = s.game.tuning;
    s.game.spawnTimer = Infinity;
    t.throwChanceAttendance = 0;
    t.throwChanceLesson = 0;
    t.attendanceRateScale = 0.01;
    t.phoneWarnWindow = 600;
  });
}

export function activate(page, id, escalation = 30) {
  return hooks(page, (s, a) => {
    const st = s.game.students[a.id];
    st.active = true;
    st.escalation = a.escalation;
    st.activatedAt = s.game.elapsed;
  }, { id, escalation });
}

// Stand in front of a student's desk, facing them, and wait until they are the aim target.
export async function faceStudent(page, id) {
  await hooks(page, (s, sid) => {
    const g = s.world.students[sid];
    const head = g.userData.headWorld || g.position;
    s.lookAt(head.x, head.y, head.z, head.x, head.z - 1.6);
  }, id);
  await page.waitForFunction((sid) => {
    const c = window.__substitute.context();
    return c && c.id === sid;
  }, id);
}

// Stands the teacher at the board, back to the class, with `id` the next name on the sheet: the
// next press of the call key calls them, and they are close enough to hear and behind the teacher.
export async function readyToCall(page, id) {
  await hooks(page, (s, sid) => {
    const x = s.world.students[sid].position.x * 0.6;
    s.lookAt(x, 1.85, -6.2, x, -4.4);
    const order = s.game.roster.map((r) => r.id);
    s.game.attendance.lastCalled = order[(order.indexOf(sid) + order.length - 1) % order.length];
    s.game.attendance.callReadyAt = 0;
  }, id);
  await page.waitForFunction((sid) => {
    const s = window.__substitute;
    return s.rules.nextName(s.game) === sid && Math.abs(s.camera.position.z + 4.4) < 0.05;
  }, id);
}


// Opens the settings sheet from whichever of the start or pause screens is showing.
export async function openSettings(page) {
  await page.locator('#startOverlay:not([hidden]) #settingsBtn, #pauseOverlay:not([hidden]) #pauseSettingsBtn').click();
  await expect(page.locator('#settingsOverlay')).toBeVisible();
}

// Closes the sheet that is open on top of the start or pause screen (Escape does).
export async function closeSheet(page) {
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheetOverlay:visible')).toHaveCount(0);
}

export function lastLog(page) {
  return page.locator('#log div').last();
}

// Stands in for the browser's speech voices, recording what each utterance would have said.
export async function fakeSpeech(page) {
  await page.addInitScript(() => {
    const said = [];
    window.__said = said;
    // (`__speech` is what was asked of the voice, in order: 'speak', 'pause', 'resume', 'cancel')
    const asked = [];
    window.__speech = asked;
    const synth = {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [],
      addEventListener() {},
      cancel() { asked.push('cancel'); this.speaking = false; },
      pause() { asked.push('pause'); this.paused = true; },
      resume() { asked.push('resume'); this.paused = false; },
      speak(u) { asked.push('speak'); said.push({ text: u.text, pitch: u.pitch, rate: u.rate, lang: u.lang }); },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  });
}

// A stand-in for the browser's speech recognition: the test says what the microphone "hears".
// `__mic.say(...)` is a whole sentence (each argument one of the recogniser's readings of it,
// likeliest first); `__mic.hear(...)` is a sentence as far as it has got, with more to come.
export function fakeMicrophone(page, { refuses = false } = {}) {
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
        const send = (readings, isFinal) => this.onresult({ resultIndex: 0, results: [Object.assign(readings.map((transcript) => ({ transcript })), { isFinal })] });
        window.__mic.hear = (...readings) => send(readings, false);
        window.__mic.say = (...readings) => send(readings, true);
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

// Stand-ins for the microphones themselves (the level meter in Settings opens one with
// getUserMedia, apart from the speech recognition): the browser offers `devices`, and whichever
// is opened is as loud as `__input.level` says (the peak of a steady tone, 0 to 1; 0 is a dead
// microphone). `__input.asked` is every request made to open one; with `refuses`, the browser
// says no.
export function fakeMicInputs(page, { devices = [{ id: 'desk', label: 'Desk microphone' }, { id: 'headset', label: 'Headset' }], level = 0.2, refuses = false } = {}) {
  return page.addInitScript(({ devices, level, refuses }) => {
    window.__input = { level, asked: [], open: 0, allowed: false };
    const media = navigator.mediaDevices;
    // (a browser keeps the names of the microphones to itself until the page has been let listen)
    media.enumerateDevices = async () => devices.map((d) => ({ kind: 'audioinput', deviceId: d.id, groupId: 'g', label: window.__input.allowed ? d.label : '' }));
    media.getUserMedia = async (constraints) => {
      window.__input.asked.push(constraints);
      if (refuses) throw new DOMException('Permission denied', 'NotAllowedError');
      window.__input.allowed = true;
      window.__input.open++;
      const stream = new AudioContext().createMediaStreamDestination().stream;
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => { window.__input.open--; stop(); };
      }
      return stream;
    };
    // what the meter reads: a steady tone, as loud as the test says
    AnalyserNode.prototype.getFloatTimeDomainData = function (samples) {
      for (let i = 0; i < samples.length; i++) samples[i] = window.__input.level * Math.sin(i * 0.3);
    };
  }, { devices, level, refuses });
}

// The game as it is before anybody has recorded a line: none of the recordings that ship in
// assets/voices are found, so every line is the placeholder voice's (the tests of the Voice
// studio, and of the speech voices, start from there).
export function noShippedVoices(page) {
  return page.route('**/assets/voices/manifest.json', (route) => route.fulfill({ json: { version: 1, clips: {} } }));
}

// ...and the game with these recordings and no others: `clips` maps a line's key
// ('en/gunman/sure.0') to a file under assets/voices (any sound will do for a test).
export function shippedVoices(page, clips) {
  return page.route('**/assets/voices/manifest.json', (route) => route.fulfill({ json: { version: 1, clips } }));
}

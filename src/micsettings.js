// The "Microphone" part of Settings. The game is played by talking to the class, so a player
// has to be able to see, before a period starts, that the game can hear them:
//  - which microphone (of the inputs the browser offers), remembered;
//  - a level meter, live, and under it what the browser's recogniser made of what was said;
//  - for each student's name, the spellings this player's voice comes out as, which the player
//    can add to by typing or by "Teach it" (it listens once and adds what it heard).
// The browser's speech recognition cannot be told which microphone to use: it listens to the
// browser's (or the system's) default input. So the choice here is for the meter, and the
// section says so. Whatever is shown from the microphone has its rude words masked (mask.js).
import { STUDENTS } from './data.js';
import { name } from './session.js';
import { $, setMaskedText } from './dom.js';
import { maskRude } from './mask.js';
import { onLanguageChange, t } from './strings.js';
import { canListen, isListening, startListening, stopListening } from './listen.js';
import { listeningLocale, voiceCallsWanted } from './call.js';
import { whoWasCalled } from './hearing.js';
import { loudness, meterAfter, meterLevel } from './miccheck.js';
import { SPELLING_LETTERS, forgetSpelling, onSpellingsChange, spellingsFor, teachSpelling, tidySpelling } from './spellings.js';
import { onSheetClose } from './sheets.js';

const DEVICE_KEY = 'substitute.micDevice';
const WHO = 'settings'; // who is listening, as listen.js knows it (the class's own listening is somebody else's)
const DEAD_AFTER = 4; // seconds of a test with no sound at all before the section says so
const TEACH_WAITS = 7; // seconds "Teach it" waits for a name to be said

/** @typedef {{key: string, params?: () => Record<string, string>}} News a line to show, kept so it can be said again in another language */

/** The test that is running: the stream, what measures it, and what has come of it. */
/** @type {{stream: MediaStream, ctx: AudioContext, analyser: AnalyserNode, samples: Float32Array<ArrayBuffer>, shown: number, quiet: number, last: number, frame: number} | null} */
let testing = null;
let starting = false; // waiting for the browser (and the player) to say the microphone may be used
/** @type {News | null} what the test's status line says */
let testNews = null;
/** @type {string | null} what the recogniser last made out, during the test (null: nothing yet) */
let heard = null;
/** @type {{id: string, timer: ReturnType<typeof setTimeout>} | null} the student whose name is being taught */
let teaching = null;
/** @type {News | null} what the line under the names says */
let namesNews = null;
/** @type {MediaDeviceInfo[]} */
let devices = [];
let wanted = ''; // the microphone chosen ('' is the browser's own default)
/** @type {Map<string, {label: HTMLElement, chips: HTMLElement, input: HTMLInputElement, add: HTMLButtonElement, teach: HTMLButtonElement}>} */
const rows = new Map();

const media = () => (typeof navigator !== 'undefined' && navigator.mediaDevices ? navigator.mediaDevices : null);
const sheet = () => $('settingsOverlay');

/* ---------------- which microphone ---------------- */

function renderDevices() {
  const select = $('micDevice', HTMLSelectElement);
  select.textContent = '';
  const first = document.createElement('option');
  first.value = '';
  first.textContent = t('settings.mic.deviceDefault');
  select.append(first);
  devices.forEach((device, i) => {
    const option = document.createElement('option');
    option.value = device.deviceId;
    // (a browser keeps the names to itself until the page has been allowed to listen)
    option.textContent = device.label || t('settings.mic.deviceNumber', { n: String(i + 1) });
    select.append(option);
  });
  // (one that was chosen and has since been unplugged: back to the default, and the choice is kept for when it returns)
  select.value = devices.some((d) => d.deviceId === wanted) ? wanted : '';
  select.disabled = !media();
}

async function listDevices() {
  const m = media();
  if (!m || !m.enumerateDevices) return;
  try {
    devices = (await m.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  } catch {
    devices = [];
  }
  renderDevices();
}

/** @param {string} id */
function chooseDevice(id) {
  wanted = id;
  try { localStorage.setItem(DEVICE_KEY, id); } catch { /* lasts for this visit */ }
  // (a test that is running moves over to it)
  if (testing) {
    stopTest();
    startTest();
  }
}

/* ---------------- the test: a level meter, and what was recognised ---------------- */

function renderTest() {
  const button = $('micTest', HTMLButtonElement);
  button.textContent = t(testing || starting ? 'settings.mic.stop' : 'settings.mic.start');
  button.setAttribute('aria-pressed', String(!!testing));
  button.disabled = !media() || starting;
  const status = !media() ? t('settings.mic.noMedia') : testNews ? t(testNews.key, testNews.params ? testNews.params() : undefined) : '';
  $('micStatus').textContent = status;
  const line = $('micHeard');
  if (!testing) line.textContent = '';
  else if (!canListen()) line.textContent = t('settings.mic.noRecogniser');
  else if (!voiceCallsWanted()) line.textContent = t('settings.mic.voiceOff');
  else if (heard === null) line.textContent = t('settings.mic.saySomething');
  else setMaskedText(line, t('settings.mic.heard', { heard: maskRude(heard) }));
  $('micMeter').classList.toggle('live', !!testing);
}

/** @param {number} level 0 to 1 */
function drawMeter(level) {
  const percent = Math.round(level * 100);
  $('micMeterFill').style.width = percent + '%';
  $('micMeter').setAttribute('aria-valuenow', String(percent));
}

function measure() {
  const test = testing;
  if (!test) return;
  // (the settings have been closed, or the page put away: nobody is watching the meter)
  if (sheet().hidden || document.hidden) {
    stopTest();
    return;
  }
  const now = performance.now(), dt = Math.min(0.25, (now - test.last) / 1000);
  test.last = now;
  test.analyser.getFloatTimeDomainData(test.samples);
  const level = meterLevel(loudness(test.samples));
  test.shown = meterAfter(test.shown, level, dt);
  drawMeter(test.shown);
  // a microphone with nothing at all coming from it is switched off, muted or unplugged
  const was = test.quiet < DEAD_AFTER;
  test.quiet = level > 0 ? 0 : test.quiet + dt;
  if (level > 0 && testNews && testNews.key === 'settings.mic.silent') tellTest('settings.mic.listening');
  else if (was && test.quiet >= DEAD_AFTER) tellTest('settings.mic.silent');
  test.frame = requestAnimationFrame(measure);
}

/** @param {string | null} key @param {() => Record<string, string>} [params] */
function tellTest(key, params) {
  testNews = key ? { key, params } : null;
  renderTest();
}

// What the recogniser makes of what is said during the test (the same recogniser the class
// listens with): shown under the meter.
function listenForTest() {
  if (teaching || !testing || !canListen() || !voiceCallsWanted()) return;
  startListening(listeningLocale(), (readings) => {
    heard = readings[0];
    renderTest();
  }, () => {
    if (testing) tellTest('settings.mic.recogniserFailed');
  }, WHO);
}

async function startTest() {
  const m = media();
  if (!m || testing || starting) return;
  starting = true;
  heard = null;
  tellTest('settings.mic.asking');
  /** @type {MediaStream} */
  let stream;
  try {
    const exact = wanted && devices.some((d) => d.deviceId === wanted);
    stream = await m.getUserMedia({ audio: exact ? { deviceId: { exact: wanted } } : true });
  } catch (err) {
    starting = false;
    const refused = err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    tellTest(refused ? 'settings.mic.denied' : 'settings.mic.unavailable');
    return;
  }
  starting = false;
  // (closed while the browser was asking: nothing is wanted of it any more)
  if (sheet().hidden) {
    for (const track of stream.getTracks()) track.stop();
    tellTest(null);
    return;
  }
  const Ctx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
  const ctx = new Ctx();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  ctx.createMediaStreamSource(stream).connect(analyser);
  // (the button was a click: the browser lets sound run. Nothing is played: the meter only reads it)
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  testing = { stream, ctx, analyser, samples: new Float32Array(analyser.fftSize), shown: 0, quiet: 0, last: performance.now(), frame: 0 };
  tellTest('settings.mic.listening');
  // now that the page may listen, the browser gives the microphones their names
  listDevices();
  listenForTest();
  testing.frame = requestAnimationFrame(measure);
}

function stopTest() {
  const test = testing;
  testing = null;
  if (teaching) stopTeaching(null);
  if (isListening(WHO)) stopListening(WHO);
  if (test) {
    cancelAnimationFrame(test.frame);
    for (const track of test.stream.getTracks()) track.stop();
    test.ctx.close().catch(() => {});
  }
  heard = null;
  drawMeter(0);
  tellTest(null);
}

/* ---------------- the names it mishears ---------------- */

/** @param {string | null} key @param {() => Record<string, string>} [params] */
function tellNames(key, params) {
  namesNews = key ? { key, params } : null;
  renderNames();
}

function renderNames() {
  for (const [id, row] of rows) {
    row.label.textContent = name(id);
    row.input.placeholder = t('settings.mic.hears');
    row.input.setAttribute('aria-label', t('settings.mic.hearsFor', { name: name(id) }));
    row.add.textContent = t('settings.mic.add');
    const mine = !!teaching && teaching.id === id;
    row.teach.textContent = t(mine ? 'settings.mic.teaching' : 'settings.mic.teach');
    row.teach.classList.toggle('listening', mine);
    row.teach.setAttribute('aria-label', t('settings.mic.teachFor', { name: name(id) }));
    row.teach.disabled = !canListen() || (!!teaching && !mine);
    row.chips.textContent = '';
    for (const spelling of spellingsFor(id)) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      const text = document.createElement('span');
      setMaskedText(text, maskRude(spelling));
      const forget = document.createElement('button');
      forget.type = 'button';
      forget.className = 'chipX';
      forget.textContent = '×';
      forget.setAttribute('aria-label', t('settings.mic.forget', { name: name(id) }));
      forget.addEventListener('click', () => {
        forgetSpelling(id, spelling);
        tellNames('settings.mic.forgotten', () => ({ name: name(id) }));
      });
      chip.append(text, forget);
      row.chips.append(chip);
    }
  }
  const status = $('micNamesStatus');
  if (!canListen() && !namesNews) status.textContent = t('settings.mic.noRecogniser');
  else if (namesNews) setMaskedText(status, t(namesNews.key, namesNews.params ? namesNews.params() : undefined));
  else status.textContent = '';
}

/**
 * Another spelling for a student, typed or heard; and the line under the names says what came of it.
 * @param {string} id
 * @param {string} text
 */
function teach(id, text) {
  // (what already calls them, without having been taught, needs no teaching)
  const known = spellingsFor(id).includes(tidySpelling(text));
  if (!known && text.trim() && whoWasCalled(text, STUDENTS).ids.includes(id)) {
    tellNames('settings.mic.knewIt', () => ({ name: name(id), heard: maskRude(text.trim()) }));
    return true;
  }
  const result = teachSpelling(id, text);
  if (result.ok) tellNames('settings.mic.taught', () => ({ name: name(id), heard: maskRude(result.spelling) }));
  else tellNames('settings.mic.' + result.reason, () => ({ name: name(id) }));
  return result.ok;
}

/** @param {News | null} news what to say about how it went */
function stopTeaching(news) {
  const was = teaching;
  teaching = null;
  if (was) clearTimeout(was.timer);
  if (isListening(WHO)) stopListening(WHO);
  namesNews = news;
  renderNames();
  // (the test, if it is running, goes back to showing what it hears)
  listenForTest();
}

// "Teach it": the next thing the microphone makes out is how this player's voice says that name.
/** @param {string} id */
function startTeaching(id) {
  if (teaching && teaching.id === id) {
    stopTeaching(null);
    return;
  }
  if (teaching || !canListen()) return;
  teaching = { id, timer: setTimeout(() => stopTeaching({ key: 'settings.mic.heardNothing', params: () => ({ name: name(id) }) }), TEACH_WAITS * 1000) };
  tellNames('settings.mic.sayIt', () => ({ name: name(id) }));
  startListening(listeningLocale(), (readings, final) => {
    if (!final || !teaching || teaching.id !== id) return;
    const said = readings[0];
    stopTeaching(null);
    teach(id, said);
  }, (reason) => {
    stopTeaching({ key: reason === 'denied' ? 'settings.mic.denied' : 'settings.mic.recogniserFailed' });
  }, WHO);
}

function buildNames() {
  const list = $('micNames');
  for (const s of STUDENTS) {
    const row = document.createElement('div');
    row.className = 'micName';
    row.dataset.student = s.id;
    const label = document.createElement('span');
    label.className = 'micNameLabel';
    const chips = document.createElement('span');
    chips.className = 'chips';
    const form = document.createElement('span');
    form.className = 'micNameForm';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = SPELLING_LETTERS;
    input.autocomplete = 'off';
    input.spellcheck = false;
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn secondary small';
    add.dataset.add = s.id;
    const teachIt = document.createElement('button');
    teachIt.type = 'button';
    teachIt.className = 'btn secondary small keyBtn';
    teachIt.dataset.teach = s.id;
    const addTyped = () => {
      if (teach(s.id, input.value)) input.value = '';
    };
    add.addEventListener('click', addTyped);
    input.addEventListener('keydown', (e) => {
      // (the keys typed here are letters of a spelling, not the game's controls)
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        addTyped();
      }
    });
    input.addEventListener('keyup', (e) => e.stopPropagation());
    teachIt.addEventListener('click', () => startTeaching(s.id));
    form.append(input, add, teachIt);
    row.append(label, form, chips);
    list.append(row);
    rows.set(s.id, { label, chips, input, add, teach: teachIt });
  }
}

/** What the microphone part of Settings is doing (for the tests). */
export function micSettingsNow() {
  return { testing: !!testing, level: testing ? testing.shown : 0, heard, teaching: teaching ? teaching.id : null, device: wanted, devices: devices.map((d) => d.deviceId) };
}

export function setupMicSettings() {
  try { wanted = localStorage.getItem(DEVICE_KEY) || ''; } catch { /* storage blocked: the default */ }
  buildNames();
  $('micDevice', HTMLSelectElement).addEventListener('change', (e) => chooseDevice(/** @type {HTMLSelectElement} */ (e.currentTarget).value));
  $('micTest').addEventListener('click', () => (testing ? stopTest() : startTest()));
  const m = media();
  if (m && m.addEventListener) m.addEventListener('devicechange', listDevices);
  onSpellingsChange(renderNames);
  // (closed: the microphone is let go of, and nothing is left waiting for a name)
  onSheetClose('settingsOverlay', () => {
    if (teaching) stopTeaching(null);
    stopTest();
  });
  onLanguageChange(() => { renderDevices(); renderTest(); renderNames(); });
  renderDevices();
  listDevices();
  renderTest();
  renderNames();
}

/** The settings are being opened: what is current, and nothing left over from last time. */
export function openMicSettings() {
  namesNews = null;
  testNews = null;
  listDevices();
  renderTest();
  renderNames();
}

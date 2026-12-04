// The computer on the teacher's desk. Walk up to it, press the use key, and the teacher sits down
// at it: its screen comes up as a monitor over part of the view (turned a little to the left),
// with icons to click, windows that open and a taskbar along the bottom, and the class is still
// there to be seen past it. The class does not wait while the teacher is on it, which is the
// joke and the risk: the bar keeps the period's time and a meter of how loud the room has got.
// Esc, or "Log off", gets up from it. The first time, it asks who is there: the user and the
// password are on the sticky note stuck to the monitor (login.js), and once in, the teacher is in
// for good.
//
// This is the shell: opening and leaving, the desktop, the windows and the bar. What is in the
// windows is in the apps (app-*.js); what the game's own text says about it is in strings.js.
import * as R from '../rules.js';
import { S, TEST_MODE } from '../session.js';
import { $, el } from '../dom.js';
import { TEACHER_CHAIR } from '../data.js';
import { camera } from '../world.js';
import { player } from '../player.js';
import { sitDown } from '../deskside.js';
import { closeDialog, openDialog, topDialog } from '../dialogs.js';
import { releaseLook, requestLook, stopHoverLook } from '../pointer.js';
import { currentLanguage, formatPercent, onLanguageChange, t } from '../strings.js';
import { button, h } from './ui.js';
import { checkLogin, rememberLogin, rememberedLogin } from './login.js';
import { CHECKERS, checkersNow, checkersSet } from './app-checkers.js';
import { WORDS_APP, wordsNow, wordsSet } from './app-words.js';
import { FILES, MARKET, filesNow, marketNow } from './app-shop.js';
import { BROWSER, CALC, CALENDAR, WEATHER, WIFI, smallNow } from './app-small.js';
import { STAFF, staffNow, staffSet } from './app-staff.js';

/** @typedef {import('./ui.js').App} App */
/** @typedef {import('./ui.js').Running} Running */

/** Every app there is, in the order of their icons on the desktop. @type {App[]} */
const APPS = [CHECKERS, WORDS_APP, FILES, STAFF, WEATHER, CALC, WIFI, CALENDAR, BROWSER, MARKET];

/** A window that is open. @typedef {{app: App, node: HTMLElement, title: HTMLElement, running: Running, tab: HTMLButtonElement}} Win */
/** @type {Win[]} the open windows, the one on top last */
const wins = [];
let built = '';
/** @type {{monitor: HTMLElement, screen: HTMLElement, desktop: HTMLElement, layer: HTMLElement, tabs: HTMLElement, clock: HTMLElement, noise: HTMLElement, noiseFill: HTMLElement, logOff: HTMLButtonElement, toast: HTMLElement, toastText: HTMLElement, login: HTMLElement, user: HTMLInputElement, password: HTMLInputElement, wrong: HTMLElement} | null} */
let ui = null;
// Whether the teacher has got on to it: remembered from one day to the next. (In the tests it
// starts open, so that a test of what is on it does not have to type its way in.)
let signedIn = TEST_MODE || rememberedLogin();
const TOAST_FOR = 6; // seconds a line from the room stays up on the screen
/** The last line of the game's log that the screen has shown (or that was there when the teacher sat down), and when it goes. */
const heard = { line: '', until: 0 };

function overlay() {
  return $('computerOverlay');
}

/** @param {App} app */
function nameOf(app) {
  return app.fixedName ? app.name : t(app.name);
}

/* ---------------- windows ---------------- */

/** @param {Win} win */
function toFront(win) {
  const i = wins.indexOf(win);
  if (i < 0) return;
  wins.splice(i, 1);
  wins.push(win);
  wins.forEach((w, z) => {
    w.node.style.zIndex = String(z + 1);
    w.node.classList.toggle('top', w === win);
    w.tab.setAttribute('aria-pressed', String(w === win));
  });
}

/** @param {Win} win */
function closeWindow(win) {
  const i = wins.indexOf(win);
  if (i < 0) return;
  if (win.running.close) win.running.close();
  wins.splice(i, 1);
  win.node.remove();
  win.tab.remove();
  const next = wins[wins.length - 1];
  if (next) toFront(next);
  // (the keyboard goes to what is on top now, or back to the desktop)
  const focus = next ? next.node : ui && ui.desktop.querySelector('button');
  if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
}

/**
 * Opens an app's window, or brings it to the front if it is open already.
 * @param {string} id
 */
function openApp(id) {
  if (!ui) return;
  const app = APPS.find((a) => a.id === id);
  if (!app) return;
  const open = wins.find((w) => w.app === app);
  if (open) {
    toFront(open);
    open.node.focus({ preventScroll: true });
    return;
  }
  const node = h('section', 'pcWindow ' + (app.size || 'medium'));
  node.dataset.app = app.id;
  node.tabIndex = -1;
  node.setAttribute('role', 'group');
  const bar = h('header', 'pcTitle');
  const title = h('span', 'pcTitleText', nameOf(app));
  const icon = h('span', 'pcTitleIcon', app.icon);
  icon.setAttribute('aria-hidden', 'true');
  const body = h('div', 'pcBody');
  const tab = button('pcTab', app.icon + ' ' + nameOf(app), () => openApp(app.id));
  /** @type {Win} */
  const win = { app, node, title, running: {}, tab };
  const close = button('pcClose', '×', () => closeWindow(win));
  close.setAttribute('aria-label', t('computer.close', { name: nameOf(app) }));
  bar.append(icon, title, close);
  node.append(bar, body);
  node.setAttribute('aria-label', nameOf(app));
  node.addEventListener('pointerdown', () => toFront(win));
  // (each new window a little down and to the right of the last, so that none hides another's title)
  const step = (wins.length % 4) * 22;
  node.style.margin = step + 'px 0 0 ' + step + 'px';
  ui.layer.append(node);
  ui.tabs.append(tab);
  wins.push(win);
  win.running = app.build(body, {
    open: openApp,
    title: (text) => { title.textContent = text; node.setAttribute('aria-label', text); },
    day: () => (S.game.day ? S.game.day.id : null),
  });
  toFront(win);
  // (the keyboard is the window's: its first control, or the window itself)
  const first = body.querySelector('button:not([disabled])');
  (first instanceof HTMLElement ? first : node).focus({ preventScroll: true });
}

function closeAll() {
  for (const win of [...wins]) {
    if (win.running.close) win.running.close();
    win.node.remove();
    win.tab.remove();
  }
  wins.length = 0;
}

/* ---------------- getting on to it ---------------- */

/** What is on the sticky note: the one user and password that get in. */
function account() {
  return { user: t('computer.login.account'), password: t('computer.login.secret') };
}

/** The screen shows the login, or the desktop. */
function showLogin() {
  if (!ui) return;
  ui.screen.classList.toggle('locked', !signedIn);
  ui.login.hidden = signedIn;
  // (the note is read at the login. Once in, it is out of the way of the windows: it is still on the monitor in the room)
  const note = ui.monitor.querySelector('.pcSticky');
  if (note instanceof HTMLElement) note.hidden = signedIn;
}

// What was typed is tried: the right two get to the desktop, and anything else is told so and can try again.
function tryLogin() {
  if (!ui || signedIn) return;
  if (!checkLogin(ui.user.value, ui.password.value, account())) {
    ui.wrong.hidden = false;
    ui.password.value = '';
    (ui.user.value.trim() ? ui.password : ui.user).focus({ preventScroll: true });
    return;
  }
  signedIn = true;
  rememberLogin(true);
  ui.user.value = ui.password.value = '';
  ui.wrong.hidden = true;
  showLogin();
  const first = ui.desktop.querySelector('button');
  if (first instanceof HTMLElement) first.focus({ preventScroll: true });
}

/** The login: who is there, a password, and a way back out of the chair. */
function buildLogin() {
  const login = h('div', 'pcLogin');
  login.setAttribute('role', 'form');
  login.setAttribute('aria-label', t('computer.login.title'));
  /** @param {string} id @param {string} label @param {string} type */
  const field = (id, label, type) => {
    const input = document.createElement('input');
    input.id = id;
    input.type = type;
    input.className = 'pcField';
    // (nothing typed here is anybody's real anything: the browser is not to offer to keep it, or to correct it)
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'none');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('data-1p-ignore', '');
    input.setAttribute('data-lpignore', 'true');
    const row = h('label', 'pcFieldRow');
    row.append(h('span', 'pcFieldName', label), input);
    return { row, input };
  };
  const user = field('computerUser', t('computer.login.user'), 'text');
  const password = field('computerPassword', t('computer.login.password'), 'password');
  const wrong = h('p', 'pcLoginWrong', t('computer.login.wrong'));
  wrong.id = 'computerLoginWrong';
  wrong.setAttribute('role', 'alert');
  wrong.hidden = true;
  const submit = button('pcButton primary', t('computer.login.submit'), tryLogin);
  submit.id = 'computerSignIn';
  const back = button('pcButton', t('computer.login.back'), closeComputer);
  const buttons = h('div', 'pcLoginButtons');
  buttons.append(submit, back);
  const picture = h('span', 'pcLoginPicture', '🔒');
  picture.setAttribute('aria-hidden', 'true');
  login.append(picture, h('h2', 'pcLoginTitle', t('computer.login.title')), user.row, password.row, wrong, buttons);
  return { login, user: user.input, password: password.input, wrong };
}

/** The sticky note on the monitor's frame, in sight for as long as the computer is asking who is there. */
function buildNote() {
  const who = account();
  const note = h('aside', 'pcSticky');
  note.id = 'computerNote';
  note.setAttribute('aria-label', t('computer.login.note', who));
  for (const [label, value] of [[t('computer.login.noteUser'), who.user], [t('computer.login.notePassword'), who.password]]) {
    note.append(h('span', 'pcStickyLabel', label), h('span', 'pcStickyValue', value));
  }
  return note;
}

/* ---------------- the desktop ---------------- */

// Builds the screen (once, and again whenever the language changes: every word on it is the game's).
function build() {
  const sig = currentLanguage() || '';
  if (ui && built === sig) return;
  built = sig;
  closeAll();
  const root = overlay();
  root.textContent = '';
  root.setAttribute('aria-label', t('computer.label'));
  const screen = h('div', 'pcScreen');
  const desktop = h('div', 'pcDesktop');
  for (const app of APPS.filter((a) => a.desktop)) {
    const icon = button('pcIcon', '', () => openApp(app.id));
    icon.dataset.app = app.id;
    const picture = h('span', 'pcIconPicture', app.icon);
    picture.setAttribute('aria-hidden', 'true');
    icon.append(picture, h('span', 'pcIconName', nameOf(app)));
    desktop.append(icon);
  }
  const layer = h('div', 'pcWindows');
  const bar = h('footer', 'pcTaskbar');
  const logOff = button('pcLogOff', t('computer.logOff'), closeComputer);
  logOff.id = 'computerLogOff';
  const tabs = h('div', 'pcTabs');
  // what the room sounds like from behind the screen: the class has not stopped
  const noise = h('div', 'pcNoise');
  noise.setAttribute('role', 'meter');
  noise.setAttribute('aria-valuemin', '0');
  noise.setAttribute('aria-valuemax', '100');
  const noiseTrack = h('span', 'pcNoiseTrack');
  const noiseFill = h('span', 'pcNoiseFill');
  noiseTrack.append(noiseFill);
  const noiseText = h('span', 'pcNoiseText');
  noise.append(noiseText, noiseTrack);
  const wifi = button('pcTray', '📶', () => openApp('wifi'));
  wifi.setAttribute('aria-label', t('computer.wifi.name'));
  const clock = h('span', 'pcClock');
  bar.append(logOff, tabs, noise, wifi, clock);
  // what the room has just done comes up here, as a notice: the log itself is behind the screen
  const toast = h('aside', 'pcToast');
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  const toastText = h('span', 'pcToastText');
  toast.append(h('strong', '', t('computer.fromRoom')), toastText);
  const entry = buildLogin();
  screen.append(desktop, layer, bar, toast, entry.login);
  // the screen is a monitor standing in the view, not the whole of it: the class is beside it
  const monitor = h('div', 'pcMonitor');
  const stand = h('div', 'pcStand');
  stand.setAttribute('aria-hidden', 'true');
  monitor.append(screen, stand, buildNote());
  root.append(monitor);
  ui = { monitor, screen, desktop, layer, tabs, clock, noise: noiseText, noiseFill, logOff, toast, toastText, ...entry };
  showLogin();
}

/* ---------------- sitting down at it, and getting up ---------------- */

/** Whether the computer can be used now: a period is being played, and nothing has taken it over. */
function canUse() {
  return S.running && S.game.phase !== 'over' && S.cutscene === null;
}

// From the chair, the teacher looks at the class over the monitor: at the middle of the desks.
const CLASS_AT = { x: 0.2, y: 0.95, z: -1.9 };
const SEATED_EYE = 1.2;
let framed = ''; // how the view is shifted now, as a string that changes whenever it should

// The monitor takes the left of the view (or, on an upright phone, the bottom of it), so the
// picture of the room is shifted over: what the teacher is looking at, the middle of the class,
// is drawn in the middle of the part of the view the monitor leaves free.
function frameTheClass() {
  if (!ui) return;
  const w = el.stage.clientWidth, hgt = el.stage.clientHeight;
  if (!w || !hgt) return;
  const beside = w - (ui.monitor.offsetLeft + ui.monitor.offsetWidth), above = ui.monitor.offsetTop;
  let right = 0, up = 0;
  if (beside >= w * 0.18) right = w - beside / 2 - w / 2;
  else up = hgt / 2 - above / 2;
  const key = [w, hgt, Math.round(right), Math.round(up)].join(',');
  if (key === framed) return;
  framed = key;
  camera.setViewOffset(w, hgt, -right, up, w, hgt);
}

/** The view is the whole of the stage again. */
function unframe() {
  if (!framed) return;
  framed = '';
  camera.clearViewOffset();
}

/** The teacher sits down at the computer (if they were not sitting already) and looks at the class past it. The class carries on. */
export function openComputer() {
  if (S.computerOpen || !canUse()) return;
  build();
  // in the chair behind the desk, turned to the class
  sitDown();
  if (player.seated) {
    const dx = CLASS_AT.x - TEACHER_CHAIR.x, dz = CLASS_AT.z - TEACHER_CHAIR.z;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = Math.atan2(CLASS_AT.y - SEATED_EYE, Math.hypot(dx, dz));
  }
  S.computerOpen = true;
  S.checklistUp = false;
  // (what the log said before the teacher sat down is old news)
  heard.line = lastLogLine();
  heard.until = 0;
  releaseLook();
  stopHoverLook();
  tick();
  openDialog(overlay(), ui ? (signedIn ? ui.logOff : ui.user) : undefined);
  frameTheClass();
  // (a game that was left in the middle is where it was, and says so)
  for (const win of wins) if (win.running.resume) win.running.resume();
  // (the keyboard is where it was left: the window on top, or the first icon)
  const top = wins[wins.length - 1];
  const first = !signedIn && ui ? ui.user : top ? top.node.querySelector('.pcBody button:not([disabled])') || top.node : ui && ui.desktop.querySelector('button');
  if (first instanceof HTMLElement) first.focus({ preventScroll: true });
}

/**
 * ...and looks up from it (still in their chair: walking gets them out of that). What was open on
 * it is still open when they come back, this period, and a game that was being played is where
 * it was left.
 */
export function closeComputer() {
  if (!S.computerOpen) return;
  S.computerOpen = false;
  unframe();
  closeDialog(overlay());
  if (S.running) requestLook();
}

/** A new period: nobody is at the computer, and nothing is open on it. */
export function resetComputer() {
  closeComputer();
  closeAll();
  for (const fresh of [checkersSet, wordsSet]) fresh(null);
}

/** The newest line of the game's log. */
function lastLogLine() {
  const last = $('log').lastElementChild;
  return last ? last.textContent || '' : '';
}

function tick() {
  if (!ui) return;
  const game = S.game;
  // a new line in the log: the room has done something, and the screen says what
  const line = lastLogLine();
  if (line && line !== heard.line) {
    heard.line = line;
    heard.until = performance.now() + TOAST_FOR * 1000;
    ui.toastText.textContent = line;
  }
  const showing = performance.now() < heard.until;
  if (ui.toast.hidden === showing) ui.toast.hidden = !showing;
  // the time is the period's own, off the clock at the top of the game's screen: the same
  // minute, stopped when that one is stopped, and past the bell when that one is
  const clock = $('clockValue').textContent || '';
  if (ui.clock.textContent !== clock) ui.clock.textContent = clock;
  frameTheClass();
  const chaos = Math.round(Math.min(100, R.chaos(game)));
  const noise = t('computer.noise', { percent: formatPercent(chaos) });
  if (ui.noise.textContent !== noise) {
    ui.noise.textContent = noise;
    ui.noiseFill.style.width = chaos + '%';
    const meter = ui.noise.parentElement;
    if (meter) {
      meter.setAttribute('aria-valuenow', String(chaos));
      meter.classList.toggle('loud', chaos >= game.tuning.hud.warning);
      meter.classList.toggle('deafening', chaos >= game.tuning.hud.danger);
    }
  }
  for (const win of wins) if (win.running.tick) win.running.tick();
}

/** Every frame: whatever takes the period over takes the teacher off the computer; and the bar keeps the time and the noise. */
export function updateComputer() {
  if (!S.computerOpen) return;
  if (!canUse()) {
    closeComputer();
    return;
  }
  tick();
}

/**
 * A key pressed while the computer is up (input.js sends them): Esc gets up from it; anything
 * else is for the window on top.
 * @param {KeyboardEvent} e
 * @param {string} code the key's position
 */
export function computerKey(e, code) {
  if (topDialog() !== overlay()) return;
  if (code === 'Escape') {
    e.preventDefault();
    closeComputer();
    return;
  }
  if (!signedIn) {
    // (at the login every key is typing, and Enter tries what has been typed; a button under the keyboard is pressed by it as usual)
    if (code === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      tryLogin();
    }
    return;
  }
  const top = wins[wins.length - 1];
  if (top && top.running.key && top.running.key(e)) e.preventDefault();
}

/** What is on the screen (for the tests), and ways for a test to set a game up. */
export function computerNow() {
  return {
    open: S.computerOpen,
    signedIn,
    wrong: !!ui && !ui.wrong.hidden,
    seated: player.seated,
    clock: ui ? ui.clock.textContent : null,
    windows: wins.map((w) => w.app.id),
    notice: ui && !ui.toast.hidden ? ui.toastText.textContent : null,
    top: wins.length ? wins[wins.length - 1].app.id : null,
    checkers: checkersNow(),
    words: wordsNow(),
    files: filesNow(),
    staff: staffNow(),
    market: marketNow(),
    ...smallNow(),
  };
}
export const computerTest = {
  open: openComputer,
  close: closeComputer,
  app: openApp,
  checkers: checkersSet,
  words: wordsSet,
  staff: staffSet,
  // the teacher has got on to it already, or has still to (and whether that is remembered is put back as it was)
  login(/** @type {boolean} */ on) {
    signedIn = on;
    rememberLogin(on);
    showLogin();
  },
};

export function setupComputer() {
  onLanguageChange(() => {
    // (every word on the screen is rebuilt in the new language the next time it is looked at)
    if (S.computerOpen) closeComputer();
    built = '';
    closeAll();
  });
}

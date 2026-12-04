// The Substitute as a desktop application: Electron's main process. It opens one window on the
// very files the web page is made of (served to it under app://substitute/, never from the
// network), lets it use the microphone and lock the pointer, and refuses everything else.
//
//   npm run desktop              the game from this checkout, with dev tools (F12)
//   npm run desktop:build        a packaged application (scripts/desktop-build.mjs)
//
// Flags: --windowed starts in a window (the default is the way it was last left; full screen the
// first time), --site <dir> serves another folder (the built _site/, say), --test opens the game
// with its test API (?test) and --fake-microphone <wav> plays a recording into it in place of the
// microphone (over and over), neither of which a packaged build does. --user-data <dir> keeps
// the settings and best grades somewhere else (a throwaway folder, for a test).
import { app, BrowserWindow, ipcMain, Menu, protocol, session, shell, systemPreferences } from 'electron';
import { createReadStream, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { prepareSteam, siteUrl, startSteam, steamAppId } from './steam.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ORIGIN = 'app://substitute';
const PACKAGED = app.isPackaged;

/** @param {string} name */
function flag(name) {
  const at = process.argv.indexOf(name);
  return at < 0 ? null : (process.argv[at + 1] || '');
}

// Packaged, the site sits beside this file (scripts/desktop-build.mjs puts it there); from a
// checkout it is the checkout itself, and only the folders the page loads are served.
const SITE = resolve(flag('--site') || (existsSync(join(HERE, 'site', 'index.html')) ? join(HERE, 'site') : join(HERE, '..')));
const SERVED = ['index.html', 'css', 'src', 'lib', 'assets'];

// The recogniser that hears the teacher (src/listen-local.js), served to the page under
// /speech/: its script (the vosk-browser package: beside this file when packaged, in
// node_modules from a checkout) and a speech model for each language there is one for
// (desktop/speech/, fetched by `npm run desktop:model`; they are too big for the repository).
const SPEECH = join(HERE, 'speech');
const SPEECH_SCRIPT = [join(SPEECH, 'vosk.js'), join(HERE, '..', 'node_modules', 'vosk-browser', 'dist', 'vosk.js')].find((file) => existsSync(file)) || null;
/** The model files there are, by language: vosk-model-small-en-us-0.15.tar.gz is English's. */
function speechModels() {
  /** @type {Record<string, string>} */
  const models = {};
  let files = /** @type {string[]} */ ([]);
  try { files = readdirSync(SPEECH); } catch { /* none fetched yet */ }
  for (const file of files.sort()) {
    const named = /^vosk-model-small-([a-z]{2})\b.*\.tar\.gz$/.exec(file);
    if (named) models[named[1]] = 'speech/' + file;
  }
  return models;
}
const MODELS = speechModels();

const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
});

app.setName('The Substitute');
const userData = flag('--user-data');
if (userData) app.setPath('userData', resolve(userData));

// Steam, when the application has been given an app id (desktop/steam.mjs); otherwise none of it.
const STEAM_APP_ID = steamAppId();
/** @type {ReturnType<typeof startSteam>} */
let steam = null;
const steamRestarting = STEAM_APP_ID !== null && prepareSteam(STEAM_APP_ID, PACKAGED);

// Sound from the moment the window opens: the menu's music does not wait for a first click here,
// as it has to in a browser. (Before the app is ready, like every switch.)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// A recording for a microphone (for trying the listening without anybody speaking): Chromium's
// fake capture device, which can only read the file with the audio service out of its sandbox.
const fakeMicrophone = PACKAGED ? null : flag('--fake-microphone');
if (fakeMicrophone) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', resolve(fakeMicrophone));
  app.commandLine.appendSwitch('disable-features', 'AudioServiceSandbox');
}
// (before the app is ready: the scheme is as good as https to the page, so that modules, fetch,
// localStorage, the microphone and sound that is streamed all work on it)
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

/**
 * One of the site's files, or the part of it that was asked for.
 * @param {Request} request
 */
async function serve(request) {
  const url = new URL(request.url);
  if (url.host !== 'substitute') return new Response('Not found', { status: 404 });
  let path = decodeURIComponent(url.pathname);
  if (path === '/') path = '/index.html';
  const first = path.split('/')[1];
  let file = normalize(join(SITE, path));
  if (first === 'speech') {
    const name = path.slice('/speech/'.length);
    if (name === 'vosk.js' && SPEECH_SCRIPT) file = SPEECH_SCRIPT;
    else if (Object.values(MODELS).includes('speech/' + name)) file = join(SPEECH, name);
    else return new Response('Not found', { status: 404 });
  } else if (!file.startsWith(SITE + sep) || !SERVED.includes(first)) return new Response('Not found', { status: 404 });
  let size;
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    size = info.size;
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const headers = new Headers({
    'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  });
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  let start = 0, end = size - 1, status = 200;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else start = Math.max(0, size - Number(range[2]));
    if (start > end || start >= size) {
      headers.set('Content-Range', `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    status = 206;
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  if (request.method === 'HEAD' || size === 0) return new Response(null, { status, headers });
  const body = /** @type {ReadableStream} */ (Readable.toWeb(createReadStream(file, { start, end })));
  return new Response(body, { status, headers });
}

/* ---------------- the window, and how it was left ---------------- */

const statePath = () => join(app.getPath('userData'), 'window.json');

function savedState() {
  try {
    const s = JSON.parse(readFileSync(statePath(), 'utf8'));
    return { fullscreen: s.fullscreen !== false, width: Math.max(960, Number(s.width) || 1280), height: Math.max(540, Number(s.height) || 720) };
  } catch {
    return { fullscreen: true, width: 1280, height: 720 };
  }
}

/** @param {BrowserWindow} win */
function saveState(win) {
  try {
    const { width, height } = win.getNormalBounds();
    writeFileSync(statePath(), JSON.stringify({ fullscreen: win.isFullScreen(), width, height }));
  } catch { /* it opens the default way next time */ }
}

/** @param {BrowserWindow} win */
function toggleFullScreen(win) {
  win.setFullScreen(!win.isFullScreen());
}

function buildMenu() {
  // Windows and Linux: no menu bar at all. macOS always shows one, so it gets the least it can:
  // the application's own menu (About, Hide, Quit) and the window's.
  if (process.platform !== 'darwin') return null;
  return Menu.buildFromTemplate([
    { role: 'appMenu' },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'togglefullscreen' }, ...(PACKAGED ? [] : [/** @type {const} */ ({ role: 'toggleDevTools' })])] },
  ]);
}

function createWindow() {
  const state = savedState();
  const startFull = state.fullscreen && flag('--windowed') === null;
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    minWidth: 960,
    minHeight: 540,
    // (said only when it is wanted: on macOS a window told `fullscreen: false` can never be made full screen)
    ...(startFull ? { fullscreen: true } : {}),
    fullscreenable: true,
    backgroundColor: '#060b08',
    title: 'The Substitute',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(HERE, 'preload.cjs'),
      // (what the preload script tells the page about this application)
      additionalArguments: ['--substitute-desktop=' + JSON.stringify({
        speech: SPEECH_SCRIPT ? { script: 'speech/vosk.js', models: MODELS } : null,
        steam: !!steam,
        steamName: steam ? steam.name() : null,
        // (said only when it is wanted: on macOS a window told `fullscreen: false` can never be made full screen)
    ...(startFull ? { fullscreen: true } : {}),
    fullscreenable: true,
      })],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !PACKAGED,
      spellcheck: false,
      // the class carries on (and the microphone stays open) while another window is in front:
      // a streamer's chat, the Steam overlay
      backgroundThrottling: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('close', () => saveState(win));
  // (the game's own full-screen button shows which way it would go: src/platform.js)
  const tellFullscreen = () => { if (!win.isDestroyed()) win.webContents.send('substitute:fullscreen', win.isFullScreen()); };
  win.on('enter-full-screen', tellFullscreen);
  win.on('leave-full-screen', tellFullscreen);
  win.webContents.on('did-finish-load', tellFullscreen);

  const contents = win.webContents;
  // the page is the whole application: it never goes anywhere else, and a link opens in the
  // player's browser
  contents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN + '/')) event.preventDefault();
  });
  // (the web page asks "leave the period?" when its tab is closed in the middle of one; here that
  // question has nowhere to be shown, and would just leave a window that will not close)
  contents.on('will-prevent-unload', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    // F11 (and Alt+Enter, the habit on Windows) in and out of full screen
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) {
      toggleFullScreen(win);
      event.preventDefault();
    } else if (steam && input.key === 'Tab' && input.shift) {
      // Steam's overlay opens on Shift+Tab, over the game and without telling it: the game is
      // told here, and waits behind it (the player resumes when they are back)
      contents.send('substitute:overlay', true);
    } else if (!PACKAGED && input.key === 'F12') contents.toggleDevTools();
    // (a packaged game has no reload and no dev tools to stumble into)
    else if (PACKAGED && (((input.control || input.meta) && ['r', 'R'].includes(input.key)) || input.key === 'F5')) event.preventDefault();
  });
  win.loadURL(ORIGIN + '/index.html' + (!PACKAGED && flag('--test') !== null ? '?test' : ''));
  return win;
}

/* ---------------- what the page may do ---------------- */

/** @type {string[]} requests the page made for somewhere other than its own files */
const blocked = [];
/** @type {any} */ (globalThis).substituteBlocked = blocked;

function lockDown() {
  const ses = session.defaultSession;
  // the game is all on this machine: nothing is fetched from anywhere else, and nothing is sent
  ses.webRequest.onBeforeRequest((details, callback) => {
    const ok = details.url.startsWith(ORIGIN + '/') || details.url.startsWith('blob:' + ORIGIN + '/')
      || (!PACKAGED && details.url.startsWith('devtools:'));
    // (scripts/desktop-check.mjs asks what was turned away: nothing should have been)
    if (!ok) blocked.push(details.url.slice(0, 200));
    callback({ cancel: !ok });
  });
  /** @param {string} permission @param {string} origin */
  const allowed = (permission, origin) => origin.startsWith(ORIGIN)
    && ['media', 'pointerLock', 'fullscreen', 'keyboardLock'].includes(permission);
  ses.setPermissionCheckHandler((_contents, permission, origin) => allowed(permission, origin));
  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (!allowed(permission, contents.getURL())) return callback(false);
    if (permission !== 'media') return callback(true);
    // the microphone, and only the microphone (macOS asks the player the first time)
    const types = /** @type {{mediaTypes?: string[]}} */ (details).mediaTypes || [];
    if (types.includes('video')) return callback(false);
    if (process.platform !== 'darwin') return callback(true);
    return void systemPreferences.askForMediaAccess('microphone').then(callback, () => callback(false));
  });
}

/* ---------------- what the page asks of the application ---------------- */

/** Whether a message came from the game's own page. @param {Electron.IpcMainEvent} event */
const fromTheGame = (event) => !!event.senderFrame && event.senderFrame.url.startsWith(ORIGIN + '/');
const NAME = /^[A-Za-z0-9_]{1,64}$/;

ipcMain.on('substitute:toggle-fullscreen', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && fromTheGame(event)) toggleFullScreen(win);
});
// Roughly where the player is (a country, and its region), for the mentalist's act: asked of the
// game's own site, by the application and not by the page (which may ask nothing of anywhere),
// and only when the application has been told where that site is. Nothing is sent but the
// request itself, and nothing that comes back is kept.
ipcMain.handle('substitute:place', async (event) => {
  const site = siteUrl();
  if (!site || !event.senderFrame || !event.senderFrame.url.startsWith(ORIGIN + '/')) return null;
  try {
    const response = await fetch(new URL('api/place', site), { signal: AbortSignal.timeout(4000), headers: { accept: 'application/json' } });
    if (!response.ok) return null;
    const { country, region } = /** @type {{country?: unknown, region?: unknown}} */ (await response.json());
    return { country: typeof country === 'string' ? country.slice(0, 2) : null, region: typeof region === 'string' ? region.slice(0, 8) : null };
  } catch {
    return null;
  }
});
ipcMain.on('substitute:achieve', (event, id) => {
  if (steam && fromTheGame(event) && typeof id === 'string' && NAME.test(id)) steam.achieve(id);
});
ipcMain.on('substitute:score', (event, board, value) => {
  if (steam && fromTheGame(event) && typeof board === 'string' && NAME.test(board) && Number.isSafeInteger(value)) steam.score(board, value);
});

if (steamRestarting || !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    protocol.handle('app', serve);
    lockDown();
    if (STEAM_APP_ID !== null) steam = startSteam(STEAM_APP_ID);
    Menu.setApplicationMenu(buildMenu());
    createWindow();
  });
  // a game, not a document: closing the window is quitting, on macOS too
  app.on('window-all-closed', () => app.quit());
}

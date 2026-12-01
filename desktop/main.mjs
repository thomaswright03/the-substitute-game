// The Substitute as a desktop application: Electron's main process. It opens one window on the
// very files the web page is made of (served to it under app://substitute/, never from the
// network), lets it use the microphone and lock the pointer, and refuses everything else.
//
//   npm run desktop              the game from this checkout, with dev tools (F12)
//   npm run desktop:build        a packaged application (scripts/desktop-build.mjs)
//
// Flags: --windowed starts in a window (the default is the way it was last left; full screen the
// first time), --site <dir> serves another folder (the built _site/, say).
import { app, BrowserWindow, Menu, protocol, session, shell, systemPreferences } from 'electron';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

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
});

app.setName('The Substitute');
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
  const file = normalize(join(SITE, path));
  const first = path.split('/')[1];
  if (!file.startsWith(SITE + sep) || !SERVED.includes(first)) return new Response('Not found', { status: 404 });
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
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    minWidth: 960,
    minHeight: 540,
    fullscreen: state.fullscreen && flag('--windowed') === null,
    backgroundColor: '#060b08',
    title: 'The Substitute',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(HERE, 'preload.cjs'),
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

  const contents = win.webContents;
  // the page is the whole application: it never goes anywhere else, and a link opens in the
  // player's browser
  contents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN + '/')) event.preventDefault();
  });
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
    } else if (!PACKAGED && input.key === 'F12') contents.toggleDevTools();
    // (a packaged game has no reload and no dev tools to stumble into)
    else if (PACKAGED && (((input.control || input.meta) && ['r', 'R'].includes(input.key)) || input.key === 'F5')) event.preventDefault();
  });
  win.loadURL(ORIGIN + '/index.html');
  return win;
}

/* ---------------- what the page may do ---------------- */

function lockDown() {
  const ses = session.defaultSession;
  // the game is all on this machine: nothing is fetched from anywhere else, and nothing is sent
  ses.webRequest.onBeforeRequest((details, callback) => {
    const ok = details.url.startsWith(ORIGIN + '/') || (!PACKAGED && details.url.startsWith('devtools:'));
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

if (!app.requestSingleInstanceLock()) app.quit();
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
    Menu.setApplicationMenu(buildMenu());
    createWindow();
  });
  // a game, not a document: closing the window is quitting, on macOS too
  app.on('window-all-closed', () => app.quit());
}

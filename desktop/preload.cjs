// What the page can see of the desktop application around it: `window.substituteDesktop`
// (types/globals.d.ts says what is in it; src/platform.js and src/listen-local.js are what use
// it). Sandboxed and context-isolated: the page gets these few things and nothing of Node.
const { contextBridge, ipcRenderer } = require('electron');

/** What the main process had to say (desktop/main.mjs passes it on the command line). */
function told() {
  const arg = process.argv.find((a) => a.startsWith('--substitute-desktop='));
  try {
    return arg ? JSON.parse(arg.slice(arg.indexOf('=') + 1)) : {};
  } catch {
    return {};
  }
}

const info = told();
let fullscreen = !!info.fullscreen;
/** @type {((full: boolean) => void)[]} */
const fullscreenListeners = [];
ipcRenderer.on('substitute:fullscreen', (_event, full) => {
  fullscreen = !!full;
  for (const listener of fullscreenListeners) listener(fullscreen);
});

contextBridge.exposeInMainWorld('substituteDesktop', {
  os: process.platform,
  speech: info.speech || null,
  steam: !!info.steam,
  steamName: typeof info.steamName === 'string' ? info.steamName : null,
  place: () => ipcRenderer.invoke('substitute:place'),
  achieve: (id) => ipcRenderer.send('substitute:achieve', String(id)),
  score: (board, value) => ipcRenderer.send('substitute:score', String(board), Number(value)),
  onOverlay: (listener) => { ipcRenderer.on('substitute:overlay', (_event, open) => listener(!!open)); },
  isFullscreen: () => fullscreen,
  toggleFullscreen: () => ipcRenderer.send('substitute:toggle-fullscreen'),
  onFullscreen: (listener) => { fullscreenListeners.push(listener); },
});

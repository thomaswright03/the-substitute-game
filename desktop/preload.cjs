// What the page can see of the desktop application around it: `window.substituteDesktop`
// (types/globals.d.ts says what is in it). Sandboxed and context-isolated: the page gets these
// few things and nothing of Node.
const { contextBridge } = require('electron');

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
contextBridge.exposeInMainWorld('substituteDesktop', {
  platform: process.platform,
  speech: info.speech || null,
});

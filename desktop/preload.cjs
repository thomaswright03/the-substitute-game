// What the page can see of the desktop application around it: `window.substituteDesktop`.
// (Sandboxed and context-isolated: the page gets these few functions and nothing of Node.)
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('substituteDesktop', {
  platform: process.platform,
});

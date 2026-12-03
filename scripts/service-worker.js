// The Substitute's service worker, deployed as sw.js by scripts/build-site.mjs, which fills in
// BUILD with the build's id and a content hash for every file. It is only registered on a
// deployed build (see src/offline.js), never by `npm start`.
//
// - Models, fonts, three.js and every other file listed in BUILD are cached under their content
//   hash, so a repeat visit loads them from this cache and a redeploy only downloads the files
//   whose content changed.
// - The page itself is fetched from the network first, so a new deploy shows up on the next
//   visit; it comes from the cache only when the network fails.
// - A new deploy takes the page over on that same visit. Until this worker is in charge, the
//   one before it is, and it answers for every file it knows by name from its own cache: the
//   scripts, the stylesheet, every sound. So the first visit after a deploy was the build
//   before it, old sounds and all, under a new page. When this worker replaces an older one it
//   has every open page loaded again, at once, so that what is played is this build: a page
//   that says it can see to that itself (src/offline.js: it waits for a period in play to end)
//   is left to, and one that says nothing is simply navigated to where it already is.
const BUILD = /* BUILD */ { id: 'dev', files: {} } /* /BUILD */;
const CACHE = 'substitute';

const scope = new URL(self.registration.scope);

// the build-relative path of a request, or null if it isn't one of the site's files
function sitePath(request) {
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  const path = url.pathname.slice(scope.pathname.length) || 'index.html';
  return path.endsWith('/') ? path + 'index.html' : path;
}

function versionedKey(path) {
  return new URL(path + '?v=' + BUILD.files[path], scope).href;
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  // forget cached files that are not part of this build
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const keep = new Set(Object.keys(BUILD.files).map(versionedKey));
    // (anything in the cache that is not this build's was put there by the build before it)
    let replaced = false;
    for (const request of await cache.keys()) {
      if (keep.has(request.url)) continue;
      replaced = true;
      await cache.delete(request);
    }
    await self.clients.claim();
    if (replaced) await reloadPages();
  })());
});

const NEW_BUILD = 'substitute-new-build';
const ANSWER_WITHIN = 500; // ms a page has to say that it will reload itself

/** Asks a page to load this build; resolves to whether it said it would. @param {Client} client */
function tell(client) {
  return new Promise((resolve) => {
    const line = new MessageChannel();
    /** @param {boolean} answered */
    const done = (answered) => {
      clearTimeout(timer);
      line.port1.close();
      resolve(answered);
    };
    const timer = setTimeout(() => done(false), ANSWER_WITHIN);
    line.port1.onmessage = () => done(true);
    client.postMessage({ type: NEW_BUILD, build: BUILD.id }, [line.port2]);
  });
}

// Every page that is open was loaded by the build this one replaces: each is loaded again.
async function reloadPages() {
  for (const client of await self.clients.matchAll({ type: 'window' })) {
    try {
      if (await tell(client)) continue;
      if (typeof client.navigate === 'function') await client.navigate(client.url);
    } catch { /* a page that has gone, or will not be moved: it gets this build when it is next opened */ }
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  // (a request for part of a file is the browser streaming sound, the menu's music: the answer
  // is a piece of it, which this cache can't keep, so the browser's own cache sees to it)
  if (request.headers.has('range')) return;
  const path = sitePath(request);
  if (!path || !(path in BUILD.files)) return;
  const key = versionedKey(path);
  if (request.mode === 'navigate' || path === 'index.html') {
    event.respondWith(networkFirst(request, key));
  } else {
    event.respondWith(cacheFirst(request, key));
  }
});

async function cacheFirst(request, key) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(key, response.clone());
  return response;
}

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(key, response.clone());
    return response;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    return Response.error(err);
  }
}

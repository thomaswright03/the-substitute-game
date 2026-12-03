// The service worker (scripts/service-worker.js), run here with a made-up cache, network and
// set of open pages: what a returning player's browser is given on the visit after a deploy.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SOURCE = readFileSync(new URL('../../scripts/service-worker.js', import.meta.url), 'utf8');
const SCOPE = 'https://game.test/';

/** One cache, shared by every worker of the site (as the browser's is), keyed by address. */
function sharedCache() {
  /** @type {Map<string, any>} */
  const kept = new Map();
  return {
    kept,
    open: async () => ({
      match: async (key) => kept.get(String(key)),
      put: async (key, response) => { kept.set(String(key), response); },
      keys: async () => [...kept.keys()].map((url) => ({ url })),
      delete: async (request) => kept.delete(request.url),
    }),
  };
}

/** A page that is open: whether it answers the worker's message itself, and what was done to it. */
function page(answers) {
  const client = {
    url: SCOPE + '?from=menu',
    navigated: /** @type {string[]} */ ([]),
    told: /** @type {any[]} */ ([]),
    postMessage(message, ports) {
      client.told.push(message);
      if (answers) ports[0].postMessage('ok');
    },
    navigate: async (url) => { client.navigated.push(url); },
  };
  return client;
}

/**
 * A worker of one build, installed over the cache and the pages given. `network` is what the
 * site serves now: the body of each file, by path.
 */
function worker(build, caches, pages, network) {
  /** @type {Record<string, (event: any) => void>} */
  const on = {};
  const self = {
    registration: { scope: SCOPE },
    skipWaiting() {},
    addEventListener: (type, fn) => { on[type] = fn; },
    clients: { claim: async () => {}, matchAll: async () => pages },
  };
  const fetch = async (request) => {
    const path = new URL(request.url).pathname.slice(1) || 'index.html';
    return { ok: path in network, body: network[path], clone() { return this; } };
  };
  const filled = SOURCE.replace(/\/\* BUILD \*\/.*\/\* \/BUILD \*\//, () => JSON.stringify(build));
  new Function('self', 'caches', 'fetch', filled)(self, caches, fetch);
  return {
    async activate() {
      /** @type {Promise<unknown>[]} */
      const waits = [];
      on.install({});
      on.activate({ waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    },
    /** What the page is given for a file, or null when the worker leaves the request to the network. */
    async get(path) {
      /** @type {Promise<any> | null} */
      let answer = null;
      on.fetch({ request: { method: 'GET', url: SCOPE + path, mode: path === '' ? 'navigate' : 'cors', headers: new Map() }, respondWith: (p) => { answer = p; } });
      return answer ? (await answer).body : null;
    },
  };
}

const OLD = { id: 'aaa', files: { 'index.html': 'i1', 'src/main.js': 'j1', 'assets/sfx/manifest.json': 'm1', 'assets/sfx/spell.mp3': 's1' } };
const NEW = { id: 'bbb', files: { 'index.html': 'i2', 'src/main.js': 'j2', 'assets/sfx/manifest.json': 'm2', 'assets/sfx/spell.mp3': 's2', 'assets/sfx/lava.mp3': 'l2' } };
const SERVED_OLD = { 'index.html': 'page 1', 'src/main.js': 'game 1', 'assets/sfx/manifest.json': 'list 1', 'assets/sfx/spell.mp3': 'old spell' };
const SERVED_NEW = { 'index.html': 'page 2', 'src/main.js': 'game 2', 'assets/sfx/manifest.json': 'list 2', 'assets/sfx/spell.mp3': 'new spell', 'assets/sfx/lava.mp3': 'lava' };

describe('the service worker, across a deploy', () => {
  test('a first visit caches what it fetches and reloads nothing', async () => {
    const caches = sharedCache(), tab = page(false);
    const first = worker(OLD, caches, [tab], SERVED_OLD);
    await first.activate();
    assert.deepEqual(tab.navigated, []);
    assert.deepEqual(tab.told, []);
    assert.equal(await first.get('assets/sfx/spell.mp3'), 'old spell');
    assert.equal(await first.get('src/main.js'), 'game 1');
    assert.equal(caches.kept.size, 2);
  });

  test('while the old worker is still in charge, a file it knows by name comes out of its cache: the old sound, the old script (why the new one must take the page over)', async () => {
    const caches = sharedCache();
    const old = worker(OLD, caches, [], SERVED_OLD);
    await old.activate();
    for (const path of Object.keys(OLD.files)) await old.get(path);
    // the site is redeployed; the old worker goes on answering from what it has
    const stale = worker(OLD, caches, [], SERVED_NEW);
    assert.equal(await stale.get('assets/sfx/spell.mp3'), 'old spell');
    assert.equal(await stale.get('assets/sfx/manifest.json'), 'list 1');
    assert.equal(await stale.get('src/main.js'), 'game 1');
    // (only the page itself, and a file it has never heard of, come from the network)
    assert.equal(await stale.get(''), 'page 2');
    assert.equal(await stale.get('assets/sfx/lava.mp3'), null);
  });

  test('the new worker throws the old build’s files out, has every open page loaded again, and from then on a sound that kept its name is the new one', async () => {
    const caches = sharedCache();
    const old = worker(OLD, caches, [], SERVED_OLD);
    await old.activate();
    for (const path of Object.keys(OLD.files)) await old.get(path);
    assert.equal(caches.kept.size, 4);
    // one page that knows nothing of any of this (it was loaded by the old build), and one that says it will see to itself
    const silent = page(false), willing = page(true);
    const next = worker(NEW, caches, [silent, willing], SERVED_NEW);
    await next.activate();
    assert.equal(caches.kept.size, 0, 'nothing of the old build is kept');
    assert.deepEqual(silent.told, [{ type: 'substitute-new-build', build: 'bbb' }]);
    assert.deepEqual(silent.navigated, [SCOPE + '?from=menu'], 'loaded again where it was');
    assert.deepEqual(willing.told, [{ type: 'substitute-new-build', build: 'bbb' }]);
    assert.deepEqual(willing.navigated, [], 'left to load itself again when no period is in play');
    assert.equal(await next.get('assets/sfx/spell.mp3'), 'new spell');
    assert.equal(await next.get('assets/sfx/manifest.json'), 'list 2');
    assert.equal(await next.get('assets/sfx/lava.mp3'), 'lava');
    assert.equal(await next.get('src/main.js'), 'game 2');
    // ...and that same worker waking again later (nothing to replace) reloads nobody
    const again = page(false);
    await worker(NEW, caches, [again], SERVED_NEW).activate();
    assert.deepEqual(again.navigated, []);
  });

  test('the page’s side of it: it answers only a build that is not its own, and waits for the menu before it loads again', () => {
    const offline = readFileSync(new URL('../../src/offline.js', import.meta.url), 'utf8');
    assert.match(offline, /event\.data\.type !== NEW_BUILD/);
    assert.match(offline, /event\.data\.build === build\.getAttribute\('content'\)/);
    assert.match(offline, /return !S\.running && !!menu && !menu\.hidden;/);
    assert.match(offline, /const NEW_BUILD = 'substitute-new-build';/);
    assert.match(SOURCE, /const NEW_BUILD = 'substitute-new-build';/);
  });
});

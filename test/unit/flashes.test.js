// "Flashing lights" (src/flashes.js): the player's switch, and the device's own wish for less motion.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const lessMotion = { matches: false };
globalThis.window = { matchMedia: (query) => (query === '(prefers-reduced-motion: reduce)' ? lessMotion : { matches: false }) };

// (each import is the module read afresh, as a new visit to the page reads it)
const visit = (n) => import(`../../src/flashes.js?visit=${n}`);

describe('flashing lights', () => {
  test('they are on until the player says otherwise, and the choice is kept between visits', async () => {
    const first = await visit(1);
    assert.equal(first.flashesWanted(), true);
    assert.equal(first.gentleFlashes(), false);
    first.setFlashes(false);
    assert.equal(first.flashesWanted(), false);
    assert.equal(first.gentleFlashes(), true);
    assert.equal(store.get('substitute.flashes'), '0');

    const second = await visit(2);
    assert.equal(second.flashesWanted(), false);
    assert.equal(second.gentleFlashes(), true);
    second.setFlashes(true);
    assert.equal(store.get('substitute.flashes'), '1');
    assert.equal((await visit(3)).gentleFlashes(), false);
  });

  test('a device that asks for less motion gets the gentle version whatever the switch says', async () => {
    const flashes = await visit(4);
    assert.equal(flashes.flashesWanted(), true);
    lessMotion.matches = true;
    assert.equal(flashes.gentleFlashes(), true);
    lessMotion.matches = false;
    assert.equal(flashes.gentleFlashes(), false);
  });

  test('with storage blocked the switch still works, for the visit', async () => {
    globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    const flashes = await visit(5);
    assert.equal(flashes.flashesWanted(), true);
    flashes.setFlashes(false);
    assert.equal(flashes.gentleFlashes(), true);
  });
});

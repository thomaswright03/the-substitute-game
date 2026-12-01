// How fast the view turns (looking.js): what a slider's value means, and how it is kept.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_DEFAULT, LOOK_KINDS, LOOK_MAX, LOOK_MIN, LOOK_STEP, keyTurnFactor, lookFactor, lookLabel, lookSetting, lookValue, mouseFactor, onLookChange, setLook, setupLook } from '../../src/looking.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

beforeEach(() => setupLook(null));

describe('what a slider’s value means', () => {
  test('the middle is the speed the game always had', () => {
    assert.equal(LOOK_DEFAULT, 50);
    assert.equal(lookFactor(LOOK_DEFAULT), 1);
    assert.equal(mouseFactor(), 1);
    assert.equal(keyTurnFactor(), 1);
  });

  test('the ends are four times slower and four times faster', () => {
    near(lookFactor(LOOK_MIN), 0.25);
    near(lookFactor(LOOK_MAX), 4);
    // halfway to each end is twice
    near(lookFactor(25), 0.5);
    near(lookFactor(75), 2);
  });

  test('every step is the same change of speed to the hand: a ratio, not an amount', () => {
    const ratios = [];
    for (let v = LOOK_MIN; v < LOOK_MAX; v += LOOK_STEP) ratios.push(lookFactor(v + LOOK_STEP) / lookFactor(v));
    assert.equal(ratios.length, 20);
    for (const r of ratios) near(r, ratios[0]);
    assert.ok(ratios[0] > 1.1 && ratios[0] < 1.2, 'about a seventh faster each step');
    // ...so it only ever goes up, and the two halves mirror each other
    for (let v = LOOK_MIN; v <= LOOK_MAX; v += LOOK_STEP) near(lookFactor(v) * lookFactor(LOOK_MAX - v), 1);
  });

  test('a value is a whole step between the ends, whatever is asked for', () => {
    assert.equal(lookValue(50), 50);
    assert.equal(lookValue('75'), 75);
    assert.equal(lookValue(52), 50);
    assert.equal(lookValue(53), 55);
    assert.equal(lookValue(-20), LOOK_MIN);
    assert.equal(lookValue(1000), LOOK_MAX);
    for (const junk of [NaN, Infinity, 'fast', '', ' ', null, undefined, {}, [], true]) assert.equal(lookValue(junk), LOOK_DEFAULT, String(junk));
    assert.equal(lookFactor(1e9), 4);
    assert.equal(lookFactor(NaN), 1);
  });

  test('it is written as so many times the usual speed', () => {
    assert.equal(lookLabel(50), '1×');
    assert.equal(lookLabel(0), '0.25×');
    assert.equal(lookLabel(25), '0.5×');
    assert.equal(lookLabel(75), '2×');
    assert.equal(lookLabel(100), '4×');
    assert.equal(lookLabel(60), '1.32×');
    for (let v = LOOK_MIN; v <= LOOK_MAX; v += LOOK_STEP) assert.match(lookLabel(v), /^\d(\.\d{1,2})?×$/);
  });
});

describe('the two speeds', () => {
  test('the mouse and the keys are set apart from each other', () => {
    assert.deepEqual([...LOOK_KINDS], ['mouse', 'keys']);
    setLook('mouse', 75);
    assert.equal(lookSetting('mouse'), 75);
    assert.equal(lookSetting('keys'), 50);
    near(mouseFactor(), 2);
    assert.equal(keyTurnFactor(), 1);
    setLook('keys', 0);
    near(mouseFactor(), 2);
    near(keyTurnFactor(), 0.25);
  });

  test('a change is told to whoever is showing it, and something that is not a speed is not kept', () => {
    let told = 0;
    onLookChange(() => told++);
    setLook('mouse', 90);
    assert.equal(told, 1);
    setLook('mouse', 'sideways');
    assert.equal(lookSetting('mouse'), LOOK_DEFAULT);
    setLook('wheel', 80);
    assert.deepEqual([lookSetting('mouse'), lookSetting('keys')], [50, 50]);
    assert.equal(told, 2, 'a speed for something that does not turn the view is nobody’s news');
  });
});

describe('kept between visits', () => {
  test('a change is saved at once, and read back the next time', () => {
    const storage = fakeStorage();
    setupLook(storage);
    setLook('mouse', 80);
    setLook('keys', 30);
    assert.deepEqual(JSON.parse(storage.data['substitute.look']), { mouse: 80, keys: 30 });
    setupLook(fakeStorage(storage.data));
    assert.deepEqual([lookSetting('mouse'), lookSetting('keys')], [80, 30]);
  });

  test('nothing saved, or nothing that makes sense: the usual speeds', () => {
    for (const saved of [undefined, '', 'null', '{', '"fast"', '[]', '{"mouse":"quick","keys":null}', '{"other":5}']) {
      setupLook(fakeStorage(saved === undefined ? {} : { 'substitute.look': saved }));
      assert.deepEqual([lookSetting('mouse'), lookSetting('keys')], [50, 50], String(saved));
    }
    // (one of the two saved, and out of range: that one is kept, as near as the slider goes)
    setupLook(fakeStorage({ 'substitute.look': '{"mouse":400}' }));
    assert.deepEqual([lookSetting('mouse'), lookSetting('keys')], [100, 50]);
  });

  test('storage that refuses is no reason to stop: the choice lasts for the visit', () => {
    const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    setupLook(broken);
    assert.deepEqual([lookSetting('mouse'), lookSetting('keys')], [50, 50]);
    setLook('mouse', 100);
    near(mouseFactor(), 4);
  });
});

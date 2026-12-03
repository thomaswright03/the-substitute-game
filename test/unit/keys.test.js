// The keyboard bindings (keys.js): the game's own keys, giving an action another one, what
// happens when that key was somebody else's, where the choice is kept, and what the keys are
// called on screen.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIONS, BINDINGS, DEFAULT_BINDINGS, actionFor, bindingsChanged, canBind, heldKey, keyLabel, keyLabelsVersion, keyNames, nameKey,
  onKeyLabelsChange, rebind, resetBindings, setupBindings, setupKeyLabels,
} from '../../src/keys.js';
import { LANGUAGES, t } from '../../src/strings.js';

// A stand-in for the browser's storage.
function fakeStore(saved = {}) {
  const kept = { ...saved };
  return {
    kept,
    getItem: (key) => (key in kept ? kept[key] : null),
    setItem: (key, value) => { kept[key] = String(value); },
    removeItem: (key) => { delete kept[key]; },
  };
}

let store = fakeStore();
beforeEach(() => {
  store = fakeStore();
  setupBindings(store);
  // (an English keyboard, as far as anybody can tell)
  setupKeyLabels({ languages: ['en-US'] });
});

describe('the game’s own keys', () => {
  test('every action has one, no two share one, and none is a key the game keeps for itself', () => {
    assert.deepEqual([...ACTIONS].sort(), Object.keys(DEFAULT_BINDINGS).sort());
    const codes = ACTIONS.map((action) => DEFAULT_BINDINGS[action]);
    assert.equal(new Set(codes).size, codes.length);
    for (const code of codes) assert.equal(canBind(code), true, code);
    assert.deepEqual({ ...BINDINGS }, { ...DEFAULT_BINDINGS });
    assert.equal(bindingsChanged(), false);
  });

  test('every action has a name in the settings, in every language', () => {
    for (const [code, { table }] of Object.entries(LANGUAGES)) {
      assert.deepEqual(Object.keys(table.settings.keys.action).sort(), [...ACTIONS].sort(), code);
      for (const action of ACTIONS) assert.ok(table.settings.keys.action[action].length > 0, `${code}: ${action}`);
    }
  });

  test('walking is W A S D, turning the left and right arrows, throwing T', () => {
    assert.deepEqual(['forward', 'left', 'back', 'right', 'turnLeft', 'turnRight', 'pelt'].map((a) => BINDINGS[a]), ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'KeyT']);
    assert.equal(actionFor('KeyT'), 'pelt');
    assert.equal(actionFor('KeyZ'), null);
    assert.equal(keyNames().moveKeys, 'WASD');
    assert.equal(keyNames().turnKeys, '←/→');
  });

  test('the keys that are held down are the walking and turning ones, and the arrows, Shift and Page Up and Down', () => {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'ShiftLeft', 'ShiftRight']) assert.equal(heldKey(code), true, code);
    for (const code of ['KeyT', 'KeyE', 'Space', 'Escape', 'KeyO']) assert.equal(heldKey(code), false, code);
  });
});

describe('giving an action another key', () => {
  test('the space bar throws, and T no longer does', () => {
    assert.deepEqual(rebind('pelt', 'Space'), { ok: true, swapped: null });
    assert.equal(BINDINGS.pelt, 'Space');
    assert.equal(actionFor('Space'), 'pelt');
    assert.equal(actionFor('KeyT'), null);
    assert.equal(keyLabel('pelt'), 'Space');
    assert.equal(keyNames().peltKey, 'Space');
    assert.equal(bindingsChanged(), true);
  });

  test('walking can be O K L and ;: those keys are held now, and W A S D are free', () => {
    rebind('forward', 'KeyO');
    rebind('left', 'KeyK');
    rebind('back', 'KeyL');
    rebind('right', 'Semicolon');
    assert.equal(keyNames().moveKeys, 'OKL;');
    for (const code of ['KeyO', 'KeyK', 'KeyL', 'Semicolon']) assert.equal(heldKey(code), true, code);
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      assert.equal(heldKey(code), false, code);
      assert.equal(actionFor(code), null, code);
    }
    // a walking key with a name: the four are told apart
    rebind('forward', 'Space');
    assert.equal(keyNames().moveKeys, 'Space/K/L/;');
  });

  test('turning can be moved off the arrows, and an arrow given to something else', () => {
    rebind('turnLeft', 'KeyJ');
    rebind('turnRight', 'KeyL');
    assert.equal(keyNames().turnKeys, 'J/L');
    assert.equal(heldKey('KeyJ'), true);
    assert.equal(heldKey('ArrowLeft'), false);
    assert.deepEqual(rebind('pelt', 'ArrowLeft'), { ok: true, swapped: null });
    assert.equal(keyLabel('pelt'), '←');
    assert.equal(heldKey('ArrowLeft'), false, 'it is pressed to throw now, not held to turn');
  });

  test('a key another action has is swapped with it: no key does two things, and no action is left without one', () => {
    assert.deepEqual(rebind('help', 'KeyF'), { ok: true, swapped: 'discipline' });
    assert.equal(BINDINGS.help, 'KeyF');
    assert.equal(BINDINGS.discipline, 'KeyE');
    assert.equal(actionFor('KeyF'), 'help');
    assert.equal(actionFor('KeyE'), 'discipline');
    const codes = ACTIONS.map((action) => BINDINGS[action]);
    assert.equal(new Set(codes).size, codes.length);
    // its own key again changes nothing
    assert.deepEqual(rebind('help', 'KeyF'), { ok: true, swapped: null });
    assert.equal(BINDINGS.discipline, 'KeyE');
  });

  test('the keys the game keeps for itself are refused, and nothing changes', () => {
    for (const code of ['Escape', 'Enter', 'Tab', 'Digit1', 'Digit5', 'Numpad3', 'ShiftLeft', 'ArrowUp', 'ArrowDown', 'PageUp', 'F5', 'F11', 'ControlLeft', 'MetaLeft', '']) {
      assert.equal(canBind(code), false, code);
      assert.deepEqual(rebind('pelt', code), { ok: false }, code);
    }
    assert.deepEqual({ ...BINDINGS }, { ...DEFAULT_BINDINGS });
    // (a digit no menu uses is as good as any other key)
    assert.equal(canBind('Digit7'), true);
    assert.deepEqual(rebind('nonsense', 'KeyZ'), { ok: false });
  });

  test('“Reset to defaults” puts every action back', () => {
    rebind('pelt', 'Space');
    rebind('help', 'KeyF');
    resetBindings();
    assert.deepEqual({ ...BINDINGS }, { ...DEFAULT_BINDINGS });
    assert.equal(bindingsChanged(), false);
  });

  test('everything that shows a key is told when one changes', () => {
    let told = 0;
    onKeyLabelsChange(() => { told++; });
    const before = keyLabelsVersion();
    rebind('pelt', 'Space');
    assert.equal(told, 1);
    assert.ok(keyLabelsVersion() > before);
    resetBindings();
    assert.equal(told, 2);
    rebind('pelt', 'Escape');
    assert.equal(told, 2, 'a refused key changes nothing');
  });
});

describe('where the keys are kept', () => {
  test('a change is saved (only what differs from the game’s own), and read back by the next visit', () => {
    rebind('pelt', 'Space');
    rebind('forward', 'KeyO');
    assert.deepEqual(JSON.parse(store.kept['substitute.keys']), { forward: 'KeyO', pelt: 'Space' });
    // the page is opened again
    setupBindings(fakeStore(store.kept));
    assert.equal(BINDINGS.pelt, 'Space');
    assert.equal(BINDINGS.forward, 'KeyO');
    assert.equal(BINDINGS.help, 'KeyE');
    // a swap saves both
    rebind('help', 'KeyF');
    setupBindings(fakeStore({ 'substitute.keys': JSON.stringify({ help: 'KeyF', discipline: 'KeyE' }) }));
    assert.deepEqual([BINDINGS.help, BINDINGS.discipline], ['KeyF', 'KeyE']);
  });

  test('back on the defaults, nothing is left in the browser', () => {
    rebind('pelt', 'Space');
    resetBindings();
    assert.deepEqual(store.kept, {});
  });

  test('what was saved is not trusted: nonsense, kept keys and doubled keys are left out', () => {
    const cases = [
      'not json at all', '[]', '42', 'null',
      JSON.stringify({ pelt: 'Escape', forward: 5, nonsense: 'KeyZ' }),
      // (two actions on one key: T is still throwing, and help would be on it too)
      JSON.stringify({ help: 'KeyT' }),
    ];
    for (const saved of cases) {
      setupBindings(fakeStore({ 'substitute.keys': saved }));
      assert.deepEqual({ ...BINDINGS }, { ...DEFAULT_BINDINGS }, saved);
    }
    // storage that will not be read (a browser that blocks it) is the game's own keys, and still playable
    setupBindings({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} });
    assert.deepEqual({ ...BINDINGS }, { ...DEFAULT_BINDINGS });
    assert.deepEqual(rebind('pelt', 'Space'), { ok: true, swapped: null });
    assert.equal(BINDINGS.pelt, 'Space');
    // and no storage at all
    setupBindings(null);
    assert.deepEqual(rebind('pelt', 'Space'), { ok: true, swapped: null });
  });
});

describe('what the keys are called', () => {
  test('letters by their letter, the others by a name or a sign', () => {
    const labels = { KeyW: 'W', Space: 'Space', ArrowLeft: '←', ArrowRight: '→', Semicolon: ';', Comma: ',', Digit7: '7', Numpad7: 'Num 7', Backspace: '⌫', Minus: '-' };
    for (const [code, label] of Object.entries(labels)) assert.equal(keyLabel(code), label, code);
  });

  test('the space bar is called what the language calls it', () => {
    const before = keyLabelsVersion();
    nameKey('Space', 'Espacio');
    assert.equal(keyLabel('Space'), 'Espacio');
    assert.ok(keyLabelsVersion() > before);
    nameKey('Space', 'Space');
    for (const { table } of Object.values(LANGUAGES)) assert.equal(typeof table.settings.keys.space, 'string');
  });

  test('a keyboard that says what its keys are is believed, for every key and not only the game’s own', async () => {
    const layout = new Map([['KeyW', 'z'], ['KeyQ', 'a'], ['Semicolon', 'm'], ['KeyO', 'o']]);
    await setupKeyLabels({ languages: ['fr-FR'], keyboard: { getLayoutMap: () => Promise.resolve(layout) } });
    assert.equal(keyLabel('forward'), 'Z');
    assert.equal(keyLabel('Semicolon'), 'M');
    rebind('pelt', 'Semicolon');
    assert.equal(keyNames().peltKey, 'M');
  });

  test('the text on screen follows: the hint bar, the controls list, a prompt and a log line', () => {
    assert.match(t('hud.hintKeys'), /^WASD move · ←\/→ or mouse turn · .*T throw/);
    rebind('pelt', 'Space');
    rebind('forward', 'KeyO');
    rebind('left', 'KeyK');
    rebind('back', 'KeyL');
    rebind('right', 'Semicolon');
    rebind('turnLeft', 'KeyU');
    rebind('turnRight', 'KeyI');
    rebind('seats', 'KeyB');
    assert.match(t('hud.hintKeys'), /^OKL; move · U\/I or mouse turn · .*Space throw · .*B seats/);
    assert.doesNotMatch(t('hud.hintKeys'), /WASD|←|T throw/);
    assert.equal(t('log.handsFull'), 'Both your hands are full. Throw something (Space) to free one.');
    rebind('checklist', 'KeyV');
    assert.equal(t('checklist.putAway'), 'V puts it away, and brings it back whenever you want it. The class won’t wait while you read.');
    for (const { table } of Object.values(LANGUAGES)) {
      const rows = table.controls.keyboard.map(([key]) => key);
      assert.ok(rows.includes('{moveKeys} / ↑↓') && rows.some((key) => key.startsWith('{turnKeys}')) && rows.includes('{peltKey}'), rows.join(' | '));
    }
  });
});

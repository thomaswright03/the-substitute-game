// Keyboard bindings. Every key is bound by its physical position (KeyboardEvent.code), so
// walking uses the W/A/S/D positions on any layout: ZQSD on a French AZERTY keyboard, with
// nothing else bound to those keys. The letters shown in the controls, the hint bar and the
// prompts are the ones printed on the player's own keyboard.
//
// The player can give any action another key (the settings have the list: settings.js). The
// choice is kept in the browser, and everything on screen that names a key follows it.

/** @typedef {'forward' | 'left' | 'back' | 'right' | 'turnLeft' | 'turnRight' | 'help' | 'discipline' | 'seats' | 'rollCall' | 'slap' | 'pelt' | 'fire' | 'pause' | 'mute' | 'skip' | 'checklist'} Action */

// action -> the physical key it is bound to (named after the key in the US layout), as the game comes
/** @type {Readonly<Record<Action, string>>} */
export const DEFAULT_BINDINGS = Object.freeze({
  forward: 'KeyW',
  left: 'KeyA',
  back: 'KeyS',
  right: 'KeyD',
  turnLeft: 'ArrowLeft',
  turnRight: 'ArrowRight',
  help: 'KeyE',
  discipline: 'KeyF',
  seats: 'KeyR',
  rollCall: 'KeyQ',
  slap: 'KeyG',
  pelt: 'KeyT',
  fire: 'KeyX', // the pistol, once the teacher has it (gun.js)
  pause: 'KeyP',
  mute: 'KeyM',
  skip: 'KeyN', // "never mind": puts away a note the teacher was about to read out
  checklist: 'KeyC', // pulls the checklist up in front of the teacher's face, and puts it away (checklist.js)
});

/** Every action that has a key, in the order the settings list them. */
export const ACTIONS = /** @type {Action[]} */ ([
  'forward', 'back', 'left', 'right', 'turnLeft', 'turnRight', 'help', 'discipline', 'slap', 'pelt', 'fire', 'seats', 'checklist', 'rollCall', 'skip', 'pause', 'mute',
]);

// ...and as the player has it now. (Read it each time it is needed: it changes under rebind().)
/** @type {Record<Action, string>} */
const bound = { ...DEFAULT_BINDINGS };
/** @type {Readonly<Record<Action, string>>} */
export const BINDINGS = bound;

// The actions whose keys are held down, not pressed: walking and turning.
/** @type {readonly Action[]} */
const HELD_ACTIONS = ['forward', 'left', 'back', 'right', 'turnLeft', 'turnRight'];
// Keys that are held down whatever is bound: the up and down arrows walk as well, Shift turns
// them into looking up and down (so the whole game can be played from the arrow keys), and
// Page Up and Page Down look up and down too.
const FIXED_HELD = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'ShiftLeft', 'ShiftRight'];
// Keys that no action can be given: those, and the ones the game or the browser keeps for
// itself (Esc pauses and closes things, Enter and Tab work the menus, the digits choose in them).
const KEPT = new Set([
  ...FIXED_HELD, 'Escape', 'Enter', 'NumpadEnter', 'Tab',
  'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu',
]);

/**
 * Whether an action can be given this key.
 * @param {string} code
 */
export function canBind(code) {
  return !!code && !KEPT.has(code) && !Object.hasOwn(DIGITS, code) && !/^F\d+$/.test(code);
}

/**
 * Whether this key is one that is held down (to walk, turn or look) and not one that is pressed.
 * @param {string} code
 */
export function heldKey(code) {
  const action = actionFor(code);
  return action ? HELD_ACTIONS.includes(action) : FIXED_HELD.includes(code);
}

// The digit keys that choose an option in a menu, on the main row or the number pad. (On AZERTY
// the main row types & é " ' without Shift, so these go by position too.)
/** @type {Readonly<Record<string, number>>} */
export const DIGITS = {
  Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4,
  Digit5: 5, Numpad5: 5, Digit6: 6, Numpad6: 6,
};

// Without KeyboardEvent.code (some on-screen keyboards), a letter stands for its US position.
/** @param {{code?: string, key?: string}} e */
export function eventCode(e) {
  if (e.code) return e.code;
  const k = String(e.key || '');
  if (/^[a-z]$/i.test(k)) return 'Key' + k.toUpperCase();
  if (/^[1-5]$/.test(k)) return 'Digit' + k;
  return k;
}

/**
 * The action bound to a physical key, or null.
 * @param {string} code
 * @returns {Action | null}
 */
export function actionFor(code) {
  return ACTIONS.find((action) => bound[action] === code) || null;
}

/* ---------------- giving an action another key ---------------- */

const STORAGE_KEY = 'substitute.keys';
/** @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} Store */
/** @type {Store | null} where the player's choice is kept (the browser's storage, once setupBindings has run) */
let store = null;

function keep() {
  if (!store) return;
  try {
    // (only what differs from the game's own keys: a key the game changes later still reaches a player who never touched it)
    const own = Object.fromEntries(ACTIONS.filter((action) => bound[action] !== DEFAULT_BINDINGS[action]).map((action) => [action, bound[action]]));
    if (Object.keys(own).length) store.setItem(STORAGE_KEY, JSON.stringify(own));
    else store.removeItem(STORAGE_KEY);
  } catch { /* storage blocked: the choice lasts until the page is closed */ }
}

/**
 * Gives an action a key. A key that another action has is taken from it, and that action gets
 * the key this one had (they swap), so no key ever does two things and no action is left without
 * one. A key the game keeps for itself (Esc, Enter, the digits...) is refused.
 * @param {Action} action
 * @param {string} code
 * @returns {{ok: true, swapped: Action | null} | {ok: false}} `swapped`: the action that had the key, and now has this one's old key
 */
export function rebind(action, code) {
  if (!Object.hasOwn(DEFAULT_BINDINGS, action) || !canBind(code)) return { ok: false };
  const other = actionFor(code);
  if (other === action) return { ok: true, swapped: null };
  if (other) bound[other] = bound[action];
  bound[action] = code;
  keep();
  changed();
  return { ok: true, swapped: other };
}

/** Every action back on the key the game gave it. */
export function resetBindings() {
  Object.assign(bound, DEFAULT_BINDINGS);
  keep();
  changed();
}

/** Whether any action is on a key other than the game's own. */
export function bindingsChanged() {
  return ACTIONS.some((action) => bound[action] !== DEFAULT_BINDINGS[action]);
}

/**
 * Reads the player's keys from where they were kept, and keeps later changes there.
 * @param {Store | null} [storage]
 */
export function setupBindings(storage) {
  store = null;
  Object.assign(bound, DEFAULT_BINDINGS);
  try {
    store = storage === undefined ? localStorage : storage;
    const saved = store ? JSON.parse(store.getItem(STORAGE_KEY) || '{}') : {};
    /** @type {Record<string, string>} */
    const next = { ...DEFAULT_BINDINGS };
    for (const action of ACTIONS) if (saved && typeof saved[action] === 'string' && canBind(saved[action])) next[action] = saved[action];
    // (a saved set in which two actions share a key is not one this game wrote: leave it be)
    if (new Set(Object.values(next)).size === ACTIONS.length) Object.assign(bound, next);
  } catch { /* storage blocked, or what was saved is not what this game writes: the game's own keys */ }
  changed();
}

/* ---------------- what the keys are called on this keyboard ---------------- */

// Layouts whose letters differ from QWERTY on the bound keys. Used until the browser says what
// the keyboard is (navigator.keyboard.getLayoutMap) or the player presses one of the keys.
/** @type {Record<string, string>} */
const AZERTY = { KeyQ: 'A', KeyW: 'Z', KeyA: 'Q', KeyM: ',' };

// A guess from the browser's language: France and Belgium type on AZERTY. Canadian and Swiss
// French keyboards are QWERTY and QWERTZ, which label the bound keys as QWERTY does.
/**
 * @param {readonly (string | undefined)[] | null | undefined} languages
 * @returns {'azerty' | 'qwerty'}
 */
function guessLayout(languages) {
  const [lang, region] = String((languages && languages[0]) || '').split('-').map((p) => p.toUpperCase());
  if (lang === 'FR' && region !== 'CA' && region !== 'CH') return 'azerty';
  if (lang === 'NL' && region === 'BE') return 'azerty';
  return 'qwerty';
}

/** @type {Record<string, string>} code -> label, as far as it is known */
const labels = {};
/** @type {Record<string, string>} */
let fallback = {};
/** @type {(() => void)[]} */
const listeners = [];
let version = 0;

// What the keys that type nothing (or nothing that can be read) are called.
/** @type {Record<string, string>} */
const NAMED = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', Backspace: '⌫', Delete: 'Del', Insert: 'Ins',
  Home: 'Home', End: 'End', CapsLock: 'Caps', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/', Backquote: '`', IntlBackslash: '<',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};

/** @param {string} code */
function defaultLabel(code) {
  if (fallback[code]) return fallback[code];
  if (NAMED[code]) return NAMED[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

/**
 * What a key that has a name and no letter is called in the player's language (the space bar).
 * @param {string} code
 * @param {string} label
 */
export function nameKey(code, label) {
  if (!label || NAMED[code] === label) return;
  NAMED[code] = label;
  changed();
}

/**
 * The label printed on the key bound to `action` (or on the physical key `code`).
 * @param {Action | string} actionOrCode
 */
export function keyLabel(actionOrCode) {
  const code = Object.hasOwn(BINDINGS, actionOrCode) ? BINDINGS[/** @type {Action} */ (actionOrCode)] : actionOrCode;
  return labels[code] || defaultLabel(code);
}

// The four walking keys as the player sees them, e.g. "WASD" or "ZQSD" (or "Space/←/S/D", when
// one of them is a key with a name).
function moveKeysLabel() {
  const labels = ['forward', 'left', 'back', 'right'].map((action) => keyLabel(action));
  return labels.join(labels.every((label) => label.length === 1) ? '' : '/');
}

// Named labels for the text tables: "{moveKeys} move · {helpKey} help".
/** @returns {Record<string, string>} */
export function keyNames() {
  return {
    moveKeys: moveKeysLabel(),
    turnKeys: keyLabel('turnLeft') + '/' + keyLabel('turnRight'),
    helpKey: keyLabel('help'),
    disciplineKey: keyLabel('discipline'),
    seatsKey: keyLabel('seats'),
    rollCallKey: keyLabel('rollCall'),
    slapKey: keyLabel('slap'),
    peltKey: keyLabel('pelt'),
    fireKey: keyLabel('fire'),
    pauseKey: keyLabel('pause'),
    muteKey: keyLabel('mute'),
    skipKey: keyLabel('skip'),
    checklistKey: keyLabel('checklist'),
  };
}

// Changes with every change of label, so text drawn from them can tell when to redraw.
export function keyLabelsVersion() {
  return version;
}

/** @param {() => void} fn */
export function onKeyLabelsChange(fn) {
  listeners.push(fn);
}

/**
 * @param {string} code
 * @param {string} label
 */
function setLabel(code, label) {
  const upper = String(label).toUpperCase();
  if (!upper || labels[code] === upper) return false;
  // (learning that Z is called "Z" changes nothing anybody can see)
  const shown = labels[code] || defaultLabel(code);
  labels[code] = upper;
  return shown !== upper;
}

function changed() {
  version++;
  for (const fn of listeners) fn();
}

// A key press tells what that key is called: learn it when the browser couldn't say.
let fromLayoutMap = false;
/** @param {KeyboardEvent} e */
export function learnFromKeyEvent(e) {
  // (with Shift down a key types something else: "1" is not called "!")
  if (fromLayoutMap || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const code = e.code;
  // (any key that types something: one the player may yet give an action to)
  if (!code || code.startsWith('Numpad')) return;
  const key = e.key;
  if (typeof key !== 'string' || key.length !== 1 || key === ' ') return;
  if (setLabel(code, key)) changed();
}

// Reads the keyboard layout where the browser offers it (Chrome, Edge), else guesses from the
// browser's language. Returns a promise that settles once the labels are known.
/**
 * The parts of `navigator` this reads. The Keyboard API (`keyboard.getLayoutMap`) is only in
 * Chromium browsers.
 * @typedef {object} NavigatorLike
 * @property {readonly string[]} [languages]
 * @property {string} [language]
 * @property {{getLayoutMap?: () => Promise<{get(code: string): string | undefined, forEach?(fn: (label: string, code: string) => void): void}>}} [keyboard]
 */
/** @param {NavigatorLike} [nav] */
export function setupKeyLabels(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  fallback = guessLayout(nav.languages || [nav.language]) === 'azerty' ? AZERTY : {};
  // (starting afresh: what an earlier keyboard said its keys were is forgotten)
  for (const code of Object.keys(labels)) delete labels[code];
  fromLayoutMap = false;
  changed();
  const kb = nav.keyboard;
  if (!kb || typeof kb.getLayoutMap !== 'function') return Promise.resolve();
  let request;
  try {
    request = Promise.resolve(kb.getLayoutMap());
  } catch {
    return Promise.resolve();
  }
  return request.then((map) => {
    let any = false;
    // (every key it knows, where it will say: the player may give an action to any of them)
    if (map && typeof map.forEach === 'function') map.forEach((label, code) => { if (label) any = setLabel(code, label) || any; });
    for (const code of Object.values(BINDINGS)) {
      const label = map && typeof map.get === 'function' ? map.get(code) : null;
      if (label) any = setLabel(code, label) || any;
    }
    fromLayoutMap = true;
    if (any) changed();
  }, () => { /* not allowed here (e.g. in a frame): keep the guess */ });
}

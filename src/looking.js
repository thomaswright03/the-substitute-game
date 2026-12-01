// How fast the view turns: one setting for the mouse (and a finger dragged across a touch
// screen), and one for the keys that turn. Each is a slider from 0 to 100 in Settings, saved
// between visits, and takes effect at once. The middle of the slider is the speed the game
// always had; each end is four times slower or faster, and equal steps of the slider are equal
// changes of speed to the hand (so the steps are ratios, not amounts).

const KEY = 'substitute.look';
export const LOOK_MIN = 0;
export const LOOK_MAX = 100;
export const LOOK_STEP = 5;
export const LOOK_DEFAULT = 50;
const SPAN = 4; // times faster at the top of the slider, and slower at the bottom

/** @typedef {'mouse' | 'keys'} LookKind */
/** @type {readonly LookKind[]} */
export const LOOK_KINDS = ['mouse', 'keys'];

/** @type {Record<LookKind, number>} */
const settings = { mouse: LOOK_DEFAULT, keys: LOOK_DEFAULT };
/** @type {Pick<Storage, 'getItem' | 'setItem'> | null} */
let store = null;
/** @type {(() => void)[]} */
const listeners = [];

/**
 * A slider's value, as the slider can hold it: a whole step between its ends (anything that is
 * not a number is the middle).
 * @param {unknown} value
 */
export function lookValue(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return LOOK_DEFAULT;
  return Math.max(LOOK_MIN, Math.min(LOOK_MAX, Math.round(n / LOOK_STEP) * LOOK_STEP));
}

/**
 * How many times the usual speed a slider's value turns the view at: 1 in the middle, a quarter
 * at the bottom, four times at the top.
 * @param {number} value 0 to 100
 */
export function lookFactor(value) {
  const v = lookValue(value);
  return SPAN ** ((v - LOOK_DEFAULT) / (LOOK_MAX - LOOK_DEFAULT));
}

/**
 * The same, to read: "1×", "0.5×", "2.83×".
 * @param {number} value
 */
export function lookLabel(value) {
  return String(Math.round(lookFactor(value) * 100) / 100) + '×';
}

/** @param {LookKind} kind */
export function lookSetting(kind) {
  return settings[kind];
}

/** How many times the usual speed the mouse turns the view at. */
export function mouseFactor() {
  return lookFactor(settings.mouse);
}

/** ...and the keys that turn. */
export function keyTurnFactor() {
  return lookFactor(settings.keys);
}

/** @param {() => void} fn */
export function onLookChange(fn) {
  listeners.push(fn);
}

/**
 * @param {LookKind} kind
 * @param {unknown} value the slider's
 */
export function setLook(kind, value) {
  if (!LOOK_KINDS.includes(kind)) return;
  settings[kind] = lookValue(value);
  try {
    if (store) store.setItem(KEY, JSON.stringify(settings));
  } catch { /* storage blocked: the choice lasts until the page is closed */ }
  for (const fn of listeners) fn();
}

/**
 * Reads the saved speeds (whatever is saved that is not a speed is left at the usual one), and
 * keeps later changes in the same place: the browser's storage, unless another is given.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} [storage]
 */
export function setupLook(storage) {
  store = null;
  for (const kind of LOOK_KINDS) settings[kind] = LOOK_DEFAULT;
  try {
    store = storage === undefined ? localStorage : storage;
    const saved = store ? JSON.parse(store.getItem(KEY) || 'null') : null;
    if (saved && typeof saved === 'object') for (const kind of LOOK_KINDS) if (kind in saved) settings[kind] = lookValue(saved[kind]);
  } catch { /* storage blocked, or what is in it is not ours: the usual speeds */ }
  for (const fn of listeners) fn();
}

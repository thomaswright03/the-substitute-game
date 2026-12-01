// The player's settings on the start and pause screens (the keys among them), and the mute button
// in the HUD. Every copy of a control shows the same value.
import { setVoiceCalls, voiceCallsWanted } from './call.js';
import { canListen } from './listen.js';
import { audioPrefs, onAudioPrefsChange, setMusicVolume, setMuted, setVoices, setVolume } from './audio.js';
import { $, allInputs, allSelects } from './dom.js';
import { LANGUAGES, currentLanguage, onLanguageChange, setLanguage, t } from './strings.js';
import { DEFAULT_DIFFICULTY, isDifficulty } from './data.js';
import { LOW_GRAPHICS, QUALITY_SETTINGS, onQualityChange, qualityLevel, qualitySetting, setQualitySetting } from './quality.js';
import { LOOK_KINDS, LOOK_MAX, LOOK_MIN, LOOK_STEP, lookLabel, lookSetting, onLookChange, setLook } from './looking.js';
import { QUALITY_LEVELS } from './world.js';
import { flashesWanted, setFlashes } from './flashes.js';
import { ACTIONS, BINDINGS, bindingsChanged, eventCode, keyLabel, nameKey, onKeyLabelsChange, rebind, resetBindings } from './keys.js';
import { onSheetOpen } from './sheets.js';
import { openMicSettings, setupMicSettings } from './micsettings.js';

const DIFFICULTY_KEY = 'substitute.difficulty';
/** @typedef {import('./data.js').Difficulty} Difficulty */
/** @type {((value: Difficulty) => void)[]} */
const difficultyListeners = [];
/** @type {Difficulty | null} */
let current = null;

// The difficulty the next period is played at: the player's last choice, or Relaxed for a
// first visit.
/** @returns {Difficulty} */
export function difficulty() {
  if (current) return current;
  try {
    const saved = localStorage.getItem(DIFFICULTY_KEY);
    if (isDifficulty(saved)) return saved;
  } catch { /* storage blocked: use the default */ }
  return DEFAULT_DIFFICULTY;
}

/** @param {(value: Difficulty) => void} fn */
export function onDifficultyChange(fn) {
  difficultyListeners.push(fn);
}

/** @param {string} value */
function setDifficulty(value) {
  if (!isDifficulty(value)) return;
  try {
    localStorage.setItem(DIFFICULTY_KEY, value);
  } catch { /* storage blocked: the choice lasts until the page is closed */ }
  current = value;
  for (const fn of difficultyListeners) fn(value);
}

/** @param {import('./audio.js').AudioPrefs} prefs */
function renderSound(prefs) {
  allInputs('[data-sound]').forEach((box) => { box.checked = !prefs.muted; });
  allInputs('[data-voices]').forEach((box) => {
    box.checked = prefs.voices;
    box.disabled = prefs.muted;
  });
  allInputs('[data-volume]').forEach((range) => {
    range.value = String(Math.round(prefs.volume * 100));
    range.disabled = prefs.muted;
  });
  allInputs('[data-music]').forEach((range) => {
    range.value = String(Math.round(prefs.music * 100));
    range.disabled = prefs.muted;
  });
  const mute = $('muteBtn');
  mute.setAttribute('aria-pressed', String(prefs.muted));
  const icon = mute.querySelector('[data-sound-icon]');
  if (icon) icon.setAttribute('href', prefs.muted ? '#i-mute' : '#i-sound');
}

const LANGUAGE_KEY = 'substitute.language';

// The player's saved language, else the first of the browser's languages the game has.
function initialLanguage() {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved && Object.hasOwn(LANGUAGES, saved)) return saved;
  } catch { /* storage blocked: fall back to the browser's languages */ }
  for (const tag of navigator.languages || [navigator.language || 'en']) {
    const code = String(tag).slice(0, 2).toLowerCase();
    if (Object.hasOwn(LANGUAGES, code)) return code;
  }
  return 'en';
}

/** @param {string} code */
function chooseLanguage(code) {
  try {
    localStorage.setItem(LANGUAGE_KEY, code);
  } catch { /* storage blocked: the choice lasts until the page is closed */ }
  setLanguage(code);
}

/** @param {string} code */
function renderLanguage(code) {
  allSelects('[data-language]').forEach((select) => { select.value = code; });
}

// Called before anything draws text, so the page starts in the player's language.
export function setupLanguage() {
  allSelects('[data-language]').forEach((select) => {
    for (const [code, { name }] of Object.entries(LANGUAGES)) {
      const option = document.createElement('option');
      option.value = code;
      option.lang = code;
      option.textContent = name;
      select.append(option);
    }
    select.addEventListener('change', () => chooseLanguage(select.value));
  });
  onLanguageChange(renderLanguage);
  setLanguage(initialLanguage());
  renderLanguage(currentLanguage());
}

// The graphics choice on the start and pause screens. Automatic also says where it has got to.
function renderQuality() {
  const level = QUALITY_LEVELS[qualityLevel()].name;
  allSelects('[data-quality]').forEach((select) => {
    if (select.options.length !== QUALITY_SETTINGS.length) {
      select.textContent = '';
      for (const value of QUALITY_SETTINGS) {
        const option = document.createElement('option');
        option.value = value;
        select.append(option);
      }
    }
    for (const option of select.options) {
      option.textContent = option.value !== 'auto' ? t('settings.quality.' + option.value)
        : t('settings.quality.autoNow', { level: t('settings.quality.' + level) });
    }
    select.value = qualitySetting();
  });
  // "Low graphics mode" is the cheapest level, by its plain name: ticked while that is the choice
  allInputs('[data-lowgraphics]').forEach((box) => { box.checked = qualitySetting() === LOW_GRAPHICS; });
}

// The two sliders for how fast the view turns (looking.js), each with its speed written beside it.
function renderLook() {
  allInputs('[data-look]').forEach((range) => {
    const kind = /** @type {import('./looking.js').LookKind} */ (range.dataset.look);
    range.value = String(lookSetting(kind));
    range.setAttribute('aria-valuetext', lookLabel(lookSetting(kind)));
  });
  document.querySelectorAll('[data-look-value]').forEach((out) => {
    const kind = /** @type {import('./looking.js').LookKind} */ (/** @type {HTMLElement} */ (out).dataset.lookValue);
    out.textContent = lookLabel(lookSetting(kind));
  });
}

function setupLookSettings() {
  allInputs('[data-look]').forEach((range) => {
    const kind = /** @type {import('./looking.js').LookKind} */ (range.dataset.look);
    if (!LOOK_KINDS.includes(kind)) return;
    range.min = String(LOOK_MIN);
    range.max = String(LOOK_MAX);
    range.step = String(LOOK_STEP);
    range.addEventListener('input', () => setLook(kind, range.value));
  });
  onLookChange(renderLook);
  renderLook();
}

/* ---------------- the keys ---------------- */

/** @type {import('./keys.js').Action | null} the action that is waiting to be given its new key */
let listening = null;
/** @type {string | null} the key just given: its release is not a click on the button under it */
let swallow = null;
/** @type {Map<import('./keys.js').Action, {name: HTMLElement, button: HTMLButtonElement}>} */
const keyRows = new Map();
/** What the line under the list says: a string key and what goes in it, kept so that it can be said again in another language. @type {{key: string, params: () => Record<string, string>} | null} */
let keyNews = null;

/** @param {import('./keys.js').Action} action */
const actionName = (action) => t('settings.keys.action.' + action);

function renderKeys() {
  for (const [action, row] of keyRows) {
    const waiting = listening === action;
    row.name.textContent = actionName(action);
    row.button.textContent = waiting ? t('settings.keys.press') : keyLabel(action);
    row.button.classList.toggle('listening', waiting);
    row.button.setAttribute('aria-label', t('settings.keys.change', { action: actionName(action), key: keyLabel(action) }));
  }
  $('keyReset', HTMLButtonElement).disabled = !bindingsChanged();
  $('keyStatus').textContent = keyNews ? t(keyNews.key, keyNews.params()) : '';
}

/**
 * @param {string | null} key
 * @param {() => Record<string, string>} [params]
 */
function tellKeys(key, params = () => ({})) {
  keyNews = key ? { key, params } : null;
  renderKeys();
}

/** The next key pressed is this action's (Esc: never mind). @param {import('./keys.js').Action | null} action */
function listenFor(action) {
  listening = action;
  renderKeys();
}

/** @param {KeyboardEvent} e */
function onKeyForBinding(e) {
  const action = listening;
  if (!action) return;
  // (this key press is the answer: it is nobody else's)
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat) return;
  const code = eventCode(e);
  if (code === 'Escape') {
    listenFor(null);
    return;
  }
  const was = BINDINGS[action];
  const result = rebind(action, code);
  if (!result.ok) {
    // (still waiting: another key will do)
    tellKeys('settings.keys.refused', () => ({ key: keyLabel(code) }));
    return;
  }
  listening = null;
  swallow = code;
  const other = result.swapped;
  if (other) tellKeys('settings.keys.swapped', () => ({ action: actionName(action), key: keyLabel(action), other: actionName(other), otherKey: keyLabel(other) }));
  else if (was !== code) tellKeys('settings.keys.set', () => ({ action: actionName(action), key: keyLabel(action) }));
  else tellKeys(null);
}

// The list of keys in the settings: every action and the key it has. A click on one, and the next
// key pressed is its key (keys.js has the rules: who swaps with whom, and which keys are kept).
function setupKeySettings() {
  const list = $('keyList');
  for (const action of ACTIONS) {
    const row = document.createElement('div');
    row.className = 'field settingsRow';
    const name = document.createElement('span');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn secondary small keyBtn';
    button.dataset.action = action;
    button.addEventListener('click', () => listenFor(listening === action ? null : action));
    // (looking away from it is changing one's mind)
    button.addEventListener('blur', () => { if (listening === action) listenFor(null); });
    row.append(name, button);
    list.append(row);
    keyRows.set(action, { name, button });
  }
  // (before the game's own key handling, and before the sheet's: Esc here only stops the waiting)
  window.addEventListener('keydown', onKeyForBinding, true);
  window.addEventListener('keyup', (e) => {
    if (swallow === null || eventCode(e) !== swallow) return;
    swallow = null;
    e.preventDefault();
  }, true);
  $('keyReset').addEventListener('click', () => {
    listening = null;
    resetBindings();
    tellKeys('settings.keys.wereReset');
  });
  onSheetOpen('settingsOverlay', () => {
    listening = null;
    tellKeys(null);
  });
  // the space bar is called what the language calls it; and every label follows a change of key, of keyboard or of language
  const nameSpace = () => nameKey('Space', t('settings.keys.space'));
  onLanguageChange(() => { nameSpace(); renderKeys(); });
  onKeyLabelsChange(renderKeys);
  nameSpace();
  renderKeys();
}

export function setupSettings() {
  allInputs('[data-sound]').forEach((box) => {
    box.addEventListener('change', () => setMuted(!box.checked));
  });
  allInputs('[data-voices]').forEach((box) => {
    box.addEventListener('change', () => setVoices(box.checked));
  });
  allInputs('[data-volume]').forEach((range) => {
    range.addEventListener('input', () => setVolume(Number(range.value) / 100));
  });
  allInputs('[data-music]').forEach((range) => {
    range.addEventListener('input', () => setMusicVolume(Number(range.value) / 100));
  });
  // calling names by voice: on unless the player turns it off, and greyed out where the browser can't listen
  allInputs('[data-voicecalls]').forEach((box) => {
    box.checked = voiceCallsWanted() && canListen();
    box.disabled = !canListen();
    box.addEventListener('change', () => setVoiceCalls(box.checked));
  });
  allInputs('[data-flashes]').forEach((box) => {
    box.checked = flashesWanted();
    box.addEventListener('change', () => {
      setFlashes(box.checked);
      allInputs('[data-flashes]').forEach((other) => { other.checked = box.checked; });
    });
  });
  $('muteBtn').addEventListener('click', () => setMuted(!audioPrefs().muted));
  current = difficulty();
  allInputs('input[name="difficulty"]').forEach((radio) => {
    radio.checked = radio.value === current;
    radio.addEventListener('change', () => { if (radio.checked) setDifficulty(radio.value); });
  });
  onAudioPrefsChange(renderSound);
  renderSound(audioPrefs());
  setupLookSettings();
  setupKeySettings();
  setupMicSettings();
  onSheetOpen('settingsOverlay', openMicSettings);
}

// After the renderer exists: applies the saved graphics choice and wires up its controls.
export function setupGraphicsSettings() {
  allSelects('[data-quality]').forEach((select) => {
    select.addEventListener('change', () => setQualitySetting(select.value));
  });
  // (unticked, the game is left to find its own level again)
  allInputs('[data-lowgraphics]').forEach((box) => {
    box.addEventListener('change', () => setQualitySetting(box.checked ? LOW_GRAPHICS : 'auto'));
  });
  onQualityChange(renderQuality);
  onLanguageChange(renderQuality);
  renderQuality();
}

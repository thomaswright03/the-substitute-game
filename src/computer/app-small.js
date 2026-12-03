// The small things on the teacher's desktop: the weather, a calculator that works, the Wi-Fi,
// the calendar, and the one site the school's filter lets through.
import { t } from '../strings.js';
import { DAY_IDS } from '../week.js';
import { button, h } from './ui.js';
import { newCalc, pressKey } from './calc.js';

/** The day's own page of a small app: the day of the school week, or Free Play. @param {import('./ui.js').Shell} shell */
function today(shell) {
  return shell.day() || 'free';
}

/* ---------------- weather ---------------- */

// It is 72 degrees and sunny. It is always 72 degrees and sunny, whatever is going on outside the
// window; and so, the forecast says, will the days to come be. (Their words are in strings.js:
// computer.weather.forecast, one line for each of these, in this order.)
const FORECAST = ['☀️', '☀️', '🌞', '☀️', '😎'];

/** @type {import('./ui.js').App} */
export const WEATHER = {
  id: 'weather',
  icon: '🌤️',
  name: 'computer.weather.name',
  desktop: true,
  size: 'small',
  build(body) {
    body.classList.add('wxApp');
    const sky = h('div', 'wxSky', '☀️');
    sky.setAttribute('aria-hidden', 'true');
    const days = h('ul', 'wxDays');
    FORECAST.forEach((picture, i) => {
      const day = h('li', 'wxDay');
      const icon = h('span', 'wxDayIcon', picture);
      icon.setAttribute('aria-hidden', 'true');
      const text = h('span', 'wxDayText');
      text.append(h('strong', '', t('computer.weather.forecast.' + i + '.day')), h('small', '', t('computer.weather.forecast.' + i + '.outlook')));
      day.append(icon, text, h('span', 'wxDayTemp', t('computer.weather.temperature')));
      days.append(day);
    });
    body.append(
      h('p', 'wxPlace', t('computer.weather.place')),
      sky,
      h('p', 'wxTemp', t('computer.weather.temperature')),
      h('p', 'wxNow', t('computer.weather.now')),
      h('h4', 'wxAhead', t('computer.weather.ahead')),
      days,
      h('p', 'wxSmall', t('computer.weather.small')),
    );
    return {};
  },
};

/* ---------------- calculator ---------------- */

let calc = newCalc();
/** The keys, row by row: what is printed on each, and what it does. @type {[string, string][][]} */
const CALC_KEYS = [
  [['C', 'C'], ['±', 'sign'], ['%', '%'], ['÷', '/']],
  [['7', '7'], ['8', '8'], ['9', '9'], ['×', '*']],
  [['4', '4'], ['5', '5'], ['6', '6'], ['−', '-']],
  [['1', '1'], ['2', '2'], ['3', '3'], ['+', '+']],
  [['0', '0'], ['.', '.'], ['⌫', 'back'], ['=', '=']],
];

/** @type {import('./ui.js').App} */
export const CALC = {
  id: 'calc',
  icon: '🧮',
  name: 'computer.calc.name',
  desktop: true,
  size: 'small',
  build(body) {
    body.classList.add('clApp');
    const screen = h('output', 'clScreen', calc.display);
    screen.setAttribute('aria-live', 'polite');
    const keys = h('div', 'clKeys');
    /** @param {string} key */
    const press = (key) => {
      calc = pressKey(calc, key);
      screen.textContent = calc.error ? t('computer.calc.error') : calc.display;
    };
    for (const row of CALC_KEYS) {
      for (const [label, key] of row) {
        const b = button('clKey' + (/^\d$|^\.$/.test(key) ? '' : key === '=' ? ' equals' : ' op'), label, () => press(key));
        b.dataset.key = key;
        if (key === 'back') b.setAttribute('aria-label', t('computer.calc.back'));
        if (key === 'C') b.setAttribute('aria-label', t('computer.calc.clear'));
        keys.append(b);
      }
    }
    body.append(screen, keys);
    press('noop'); // (shows what it was left on)
    return {
      key(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return false;
        const k = e.key;
        const key = /^\d$/.test(k) || ['+', '-', '*', '/', '.', '%', '='].includes(k) ? k
          : k === ',' ? '.' : k === 'Enter' ? '=' : k === 'Backspace' ? 'back' : k === 'Delete' || k.toLowerCase() === 'c' ? 'C' : '';
        // (Enter is "equals" even with one of the calculator's own keys in focus; on any other button it presses that button)
        if (!key || (k === 'Enter' && e.target instanceof HTMLButtonElement && !e.target.classList.contains('clKey'))) return false;
        press(key);
        return true;
      },
    };
  },
};

/* ---------------- Wi-Fi ---------------- */

// The networks in range: how many bars each has (0 to 4), and whether it is locked. Their names,
// and what is the matter with each, are in strings.js (computer.wifi.networks, in this order).
const NETWORKS = /** @type {const} */ ([{ bars: 3, locked: false }, { bars: 4, locked: true }, { bars: 2, locked: true }, { bars: 1, locked: true }, { bars: 4, locked: false }]);

/** @type {import('./ui.js').App} */
export const WIFI = {
  id: 'wifi',
  icon: '📶',
  name: 'computer.wifi.name',
  desktop: true,
  size: 'small',
  build(body, shell) {
    body.classList.add('wfApp');
    const day = today(shell);
    body.dataset.day = day;
    body.append(h('p', 'wfStatus', t('computer.wifi.status.' + day)));
    const list = h('ul', 'wfList');
    NETWORKS.forEach((net, i) => {
      const li = h('li', 'wfNet' + (i === 0 ? ' joined' : ''));
      const bars = h('span', 'wfBars');
      bars.setAttribute('aria-hidden', 'true');
      for (let b = 1; b <= 4; b++) bars.append(h('i', b <= net.bars ? 'on' : ''));
      const text = h('span', 'wfText');
      text.append(h('strong', '', t('computer.wifi.networks.' + i + '.name') + (net.locked ? ' 🔒' : '')), h('small', '', t('computer.wifi.networks.' + i + '.note')));
      li.append(bars, text);
      list.append(li);
    });
    body.append(list);
    return {};
  },
};

/* ---------------- calendar ---------------- */

/** @type {import('./ui.js').App} */
export const CALENDAR = {
  id: 'calendar',
  icon: '📅',
  name: 'computer.calendar.name',
  desktop: true,
  size: 'medium',
  build(body, shell) {
    body.classList.add('cdApp');
    const now = shell.day();
    body.append(h('p', 'cdToday', now ? t('computer.calendar.today', { day: t('week.days.' + now) }) : t('computer.calendar.free')));
    const week = h('ol', 'cdWeek');
    for (const id of DAY_IDS) {
      const cell = h('li', 'cdDay' + (id === now ? ' today' : ''));
      cell.dataset.day = id;
      if (id === now) cell.setAttribute('aria-current', 'date');
      cell.append(h('strong', '', t('week.days.' + id)), h('span', '', t('computer.calendar.plan.' + id)));
      if (id === now) cell.append(h('em', '', t('computer.calendar.mark')));
      week.append(cell);
    }
    body.append(week, h('p', 'cdSmall', t('computer.calendar.weekend')));
    return {};
  },
};

/* ---------------- the browser ---------------- */

// The owner's own site. It will not be shown inside a frame (it says so itself, in its headers),
// so the "browser" here opens the real one: a new tab on the web, the system's own browser from
// the desktop application (desktop/main.mjs hands any https link it is asked to open to it).
const SITE = 'https://wright-ai-solutions.com/';
const SITE_NAME = 'wright-ai-solutions.com';
let visits = 0;

function visit() {
  visits++;
  try { window.open(SITE, '_blank', 'noopener'); } catch { /* blocked: the button on the page tries again */ }
}

/** @type {import('./ui.js').App} */
export const BROWSER = {
  id: 'browser',
  icon: '🌐',
  name: SITE_NAME,
  fixedName: true,
  desktop: true,
  size: 'medium',
  build(body) {
    body.classList.add('brApp');
    const bar = h('div', 'brBar');
    const address = h('span', 'brAddress', SITE);
    bar.append(h('span', 'brDots', '← → ⟳'), address);
    const page = h('div', 'brPage');
    const go = button('pcButton brGo', t('computer.browser.open', { site: SITE_NAME }), visit);
    page.append(h('h3', 'brTitle', SITE_NAME), h('p', 'brText', t('computer.browser.opened')), go, h('p', 'brSmall', t('computer.browser.small')));
    body.append(bar, page);
    // (it is what the icon is for: the site comes up as the window does)
    visit();
    return {};
  },
};

/** What the small apps are showing (for the tests). */
export function smallNow() {
  return { calc: calc.error ? 'Error' : calc.display, visits };
}

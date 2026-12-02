// The start menu's two ways in: the School Week, a day at a time (week.js has what a day is),
// and Free Play, which is the game with everything in it and is always there, however far the
// week has got. This is the switch between the two, the row of days with how each one stands,
// and what is kept between visits: which of the two was last chosen, and the days passed.
import { $ } from './dom.js';
import { formatClock, t } from './strings.js';
import { DAY_IDS, canPlay, clockAt, dayOf, dayToPlay, passDay, readProgress, weekNow } from './week.js';

/** @typedef {import('./week.js').DayId} DayId */
/** @typedef {'week' | 'free'} Mode */

const MODE_KEY = 'substitute.mode';
const WEEK_KEY = 'substitute.week';

/** @param {string} key */
function saved(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** @param {string} key @param {string} value */
function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable: it lasts for this visit */ }
}

// A first visit opens on the week: that is the game. Free Play is one click away, and the menu
// comes back to whichever was chosen last.
/** @type {Mode} */
let mode = saved(MODE_KEY) === 'free' ? 'free' : 'week';
let progress = readProgress(saved(WEEK_KEY));
/** @type {DayId} the day the week's start button starts */
let chosen = dayToPlay(progress);
/** @type {(id: DayId) => void} */
let startDay = () => {};

/** The name of a day, as it is written. @param {DayId} id */
export function dayName(id) {
  return t('week.days.' + id);
}

/** The best grade a day has been passed with, or null. @param {DayId} id */
export function dayGrade(id) {
  return progress.grades[id] || null;
}

/** Whether a day has its gold star: it has been passed with the whole class in the room and unharmed. @param {DayId} id */
export function dayStar(id) {
  return !!progress.stars[id];
}

/**
 * A day has been passed with this grade: it is kept (the next day is open from now on).
 * @param {DayId} id
 * @param {string} grade
 * @param {boolean} star whether the whole class was still in the room, and unharmed
 * @returns {boolean} whether that is the best the day has been passed with
 */
export function dayPassed(id, grade, star) {
  const before = progress.grades[id];
  progress = passDay(progress, id, grade, star);
  save(WEEK_KEY, JSON.stringify(progress));
  chosen = dayToPlay(progress);
  drawMenu();
  return progress.grades[id] !== before;
}

/** The day after this one, if it is there to be played now. @param {DayId} id @returns {DayId | null} */
export function nextDay(id) {
  const next = DAY_IDS[DAY_IDS.indexOf(id) + 1];
  return next && canPlay(progress, next) ? next : null;
}

/** Whether the week goes on past this day, in days still to be made. @param {DayId} id */
export function moreToCome(id) {
  const next = DAY_IDS[DAY_IDS.indexOf(id) + 1];
  return !!next && !dayOf(next);
}

/** The button that starts whatever the menu is showing: it takes the focus when the menu opens. */
export function menuStart() {
  return $(mode === 'week' ? 'weekStartBtn' : 'startBtn', HTMLButtonElement);
}

/** What a day's line under the row says. @param {{id: DayId, state: import('./week.js').DayState}} day */
function blurb(day) {
  if (day.state === 'soon') return t('week.blurb.soon');
  if (day.state === 'locked') return t('week.blurb.locked', { day: dayName(DAY_IDS[Math.max(0, DAY_IDS.indexOf(day.id) - 1)]) });
  const entry = dayOf(day.id);
  const booked = entry && entry.scheduled[0];
  const at = booked && entry ? clockAt(booked.at, entry.tuning.period || 1) : null;
  return t('week.blurb.' + day.id, { time: at ? formatClock(at.hours, at.minutes) : '' });
}

/** Draws the menu as it stands: which way in is showing, the row of days, and the start button. */
export function drawMenu() {
  const week = mode === 'week';
  $('weekPane').hidden = !week;
  $('freePane').hidden = week;
  $('weekStartBtn').hidden = !week;
  $('startBtn').hidden = week;
  for (const tab of [$('modeWeek'), $('modeFree')]) {
    const on = tab.dataset.mode === mode;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
  }
  const days = weekNow(progress);
  const row = $('weekDays');
  row.textContent = '';
  for (const day of days) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'weekDay ' + day.state;
    tile.dataset.day = day.id;
    tile.setAttribute('role', 'radio');
    tile.setAttribute('aria-checked', String(day.id === chosen));
    tile.setAttribute('aria-label', t('week.tile.' + (day.star ? 'starred' : day.state), { day: dayName(day.id), grade: day.grade || '' }));
    const name = document.createElement('strong');
    name.textContent = t('week.short.' + day.id);
    const note = document.createElement('small');
    note.textContent = day.grade || t('week.note.' + day.state);
    tile.append(name, note);
    if (day.star) {
      const star = document.createElement('span');
      star.className = 'star';
      star.textContent = '★';
      star.setAttribute('aria-hidden', 'true');
      tile.append(star);
    }
    tile.addEventListener('click', () => {
      chosen = day.id;
      drawMenu();
      const again = $('weekDays').querySelector('[aria-checked="true"]');
      if (again instanceof HTMLElement) again.focus({ preventScroll: true });
    });
    row.append(tile);
  }
  const day = days.find((d) => d.id === chosen) || days[0];
  $('weekBlurb').textContent = blurb(day);
  const playable = canPlay(progress, day.id);
  $('weekStartBtn', HTMLButtonElement).disabled = !playable;
  $('weekStartLabel').textContent = t(day.state === 'passed' ? 'week.again' : 'week.start', { day: dayName(day.id) });
}

/** @param {Mode} to */
function setMode(to) {
  mode = to;
  save(MODE_KEY, to);
  drawMenu();
}

/**
 * @param {(id: DayId) => void} onStartDay what starts a day of the week
 */
export function setupMenu(onStartDay) {
  startDay = onStartDay;
  for (const tab of [$('modeWeek'), $('modeFree')]) {
    tab.addEventListener('click', () => setMode(tab.dataset.mode === 'free' ? 'free' : 'week'));
    // (the two tabs are one stop for Tab: the arrow keys go between them)
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      setMode(mode === 'week' ? 'free' : 'week');
      $(mode === 'week' ? 'modeWeek' : 'modeFree').focus({ preventScroll: true });
    });
  }
  $('weekStartBtn').addEventListener('click', () => {
    if (canPlay(progress, chosen)) startDay(chosen);
  });
  drawMenu();
}

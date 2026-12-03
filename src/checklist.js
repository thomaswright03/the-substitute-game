// The checklist: what the regular teacher wants done today, on a paper the substitute carries
// from the first bell. A key (or, on a phone, a button) pulls it up in front of their face and
// puts it away again; the class does not wait while it is read. Each job on it is ticked and
// crossed out the moment it is done. What is on it is what there is that day: Free Play has the
// lot; on a day of the school week, a line about something that is not in the day is left off
// and the day's own lines (week.js) are added.
//
// A line is a job (it has a box, and is ticked), a warning (it has none, and never is), or a
// note (the choices of discipline, the code for the emergency button).
import { has } from './rules.js';
import { clockAt, dayOf } from './week.js';
import { S } from './session.js';
import { $, keyedLabel, restartAnimation, setText } from './dom.js';
import { keyLabel, keyLabelsVersion } from './keys.js';
import { currentLanguage, formatClock, lookup, t } from './strings.js';
import { pushLog } from './log.js';
import { alarmState } from './alarm.js';
import { soloNow } from './solo.js';
import { hangmanNow } from './hangman.js';
import { setSeatChart } from './seating.js';

/** @typedef {import('./rules.js').Game} Game */
/** @typedef {'task' | 'warning' | 'note'} Kind */
/**
 * A line of the list.
 * @typedef {object} Line
 * @property {string} id
 * @property {Kind} kind
 * @property {string} text
 * @property {string[]} [options] what is set in under it (the choices of discipline)
 * @property {boolean} done ticked (a job only)
 * @property {boolean} [loud] the last line: the one thing not to do, in capitals
 * @property {string} [lead] ...and the words that lead up to it
 */

/* ---------------- when a job is done ---------------- */

/** The visitor the day has booked (the day's own lines are about them), if there is one. @param {Game} game */
function booked(game) {
  const first = game.day ? game.day.scheduled[0] : null;
  return first && 'line' in first ? first : null;
}

/** Whether whoever is booked for today has been and gone. @param {Game} game */
function visitorGone(game) {
  const visit = booked(game);
  return !!visit && visit.done && game.phone.visit !== visit.line;
}

/**
 * The jobs, and how each is known to be done. (Once done, a job stays done: see `ticked`.)
 * @type {Record<string, (game: Game) => boolean>}
 */
const DONE = {
  // every name called
  roll: (game) => game.attendance.remaining.length === 0,
  // Steve has played, and is on his way back to his seat (solo.js)
  solo: () => soloNow().stage === 'done',
  // a game of hangman has been played to its end, won or lost (hangman.js)
  hangman: () => ['won', 'lost', 'wiped', 'done'].includes(hangmanNow().stage),
  lunch: visitorGone,
  speaker: visitorGone,
  // the bell has rung, and the room is still a classroom
  bell: (game) => game.bell !== null,
};

/** What a line of a day's own sheet (week.js) is: which job, or a warning. A line that is not here is a note. @type {Record<string, {id: string, kind: Kind}>} */
const DAY_LINES = {
  'week.sheet.lunch': { id: 'lunch', kind: 'task' },
  'week.sheet.speaker': { id: 'speaker', kind: 'task' },
  'week.sheet.hangman': { id: 'hangman', kind: 'task' },
  'week.sheet.pet': { id: 'pet', kind: 'warning' },
};

/** @param {string} key */
function listOf(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

/** @type {Set<string>} the jobs that have been done this period */
const ticked = new Set();

/**
 * The list as it stands: every line of it, in order, with what has been done ticked.
 * @returns {Line[]}
 */
function linesNow() {
  const game = S.game;
  const day = game.day ? dayOf(game.day.id) : null;
  const [roll, solo, discipline] = listOf('alarm.sheetItems');
  const [pit, lightning, ...others] = listOf('alarm.sheetOptions');
  const [peace, protest] = listOf('alarm.sheetMore');
  /** @type {Line[]} */
  const lines = [];
  /** @param {string} id @param {Kind} kind @param {string} text @param {string[]} [options] */
  const add = (id, kind, text, options) => lines.push({ id, kind, text, options, done: kind === 'task' && ticked.has(id) });
  add('roll', 'task', roll);
  if (has(game, 'solo')) add('solo', 'task', solo);
  // the day's own lines; and where the day has none for it (Free Play has no day), hangman and
  // the class pet are on the list whenever they are in the room
  const visit = booked(game);
  const at = visit ? clockAt(visit.at, game.tuning.period) : { hours: 9, minutes: 5 };
  const own = day ? [...day.sheet] : [];
  for (const [feature, key] of /** @type {const} */ ([['hangman', 'week.sheet.hangman'], ['pet', 'week.sheet.pet']])) {
    if (has(game, feature) && !own.includes(key)) own.push(key);
  }
  /** @type {Line[]} */
  const warnings = [];
  for (const key of own) {
    const what = DAY_LINES[key] || { id: key, kind: 'note' };
    const text = t(key, { time: formatClock(at.hours, at.minutes) });
    if (what.kind === 'warning') warnings.push({ id: what.id, kind: 'warning', text, done: false });
    else add(what.id, what.kind, text);
  }
  add('discipline', 'note', discipline, [...(has(game, 'pit') ? [pit] : []), ...(has(game, 'lightning') ? [lightning] : []), ...others]);
  // the bell: in Free Play the peace is kept until it; in the school week nobody has left before it
  add('bell', 'task', game.day ? t('week.sheetRule') : peace);
  if (has(game, 'protest')) add('protest', 'warning', protest);
  lines.push(...warnings);
  if (has(game, 'alarm')) add('code', 'note', t('alarm.sheetCode', { code: alarmState().code }));
  // the one thing not to do: his name, where he can be summoned by it; else the rule of the week
  const warned = has(game, 'tripleT');
  lines.push({ id: 'never', kind: 'warning', text: t(warned ? 'alarm.sheetNeverLoud' : 'week.sheetLoud'), lead: t('alarm.sheetNever'), loud: true, done: false });
  return lines;
}

/* ---------------- the paper ---------------- */

/** The page's own elements for it: the paper, what is written on it, the hint at its foot; and the two ways of raising it without the key. */
function page() {
  return {
    paper: $('checklist'), title: $('checklistTitle'), list: $('checklistList'), never: $('checklistNever'), loud: $('checklistLoud'), foot: $('checklistFoot'),
    chip: $('checklistChip', HTMLButtonElement), button: $('actChecklist', HTMLButtonElement),
  };
}

let drawn = ''; // everything the paper shows, as a string that changes whenever it does
let shownUp = false;
let firstLook = false; // the paper came up by itself, at the first bell, and has not been put away yet

/** A box for a job (with its tick drawn in when it is done), or the mark that stands for anything else. @param {Line} line */
function mark(line) {
  const span = document.createElement('span');
  span.className = 'checkMark';
  span.setAttribute('aria-hidden', 'true');
  if (line.kind === 'task') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M4 12.5l5.5 6L21 3.5');
    svg.append(path);
    span.append(svg);
  } else span.textContent = line.kind === 'warning' ? '!' : '•';
  return span;
}

/** @type {Set<string>} the jobs whose ticks the paper has drawn already (a new one is drawn in, not just there) */
const inked = new Set();

/** @param {Line[]} [lines] the list as it stands, if the caller has it */
function render(lines = linesNow()) {
  const { title, list, never, loud, foot, chip, button } = page();
  const sig = [currentLanguage(), keyLabelsVersion(), S.isTouch, S.checklistUp, ...lines.map((l) => l.id + (l.done ? '+' : '-') + l.text + (l.options || []).join('/'))].join('|');
  if (sig === drawn) return;
  drawn = sig;
  setText(title, t('alarm.sheetTitle'));
  list.textContent = '';
  for (const line of lines) {
    if (line.loud) {
      setText(never, line.lead || '');
      setText(loud, line.text);
      continue;
    }
    const li = document.createElement('li');
    // (a tick that was not there when the paper was last looked at is drawn in before the teacher's eyes)
    const fresh = line.done && !inked.has(line.id) && S.checklistUp;
    li.className = 'check ' + line.kind + (line.done ? ' done' : '') + (fresh ? ' fresh' : '');
    if (line.done && S.checklistUp) inked.add(line.id);
    li.dataset.line = line.id;
    const text = document.createElement('span');
    text.className = 'checkText';
    text.textContent = line.text;
    li.append(mark(line), text);
    if (line.kind === 'task') {
      // (said, for whoever cannot see the tick)
      const state = document.createElement('span');
      state.className = 'srOnly';
      state.textContent = ' ' + t(line.done ? 'checklist.done' : 'checklist.toDo');
      li.append(state);
    }
    if (line.options && line.options.length) {
      const options = document.createElement('ul');
      for (const option of line.options) {
        const item = document.createElement('li');
        item.textContent = option;
        options.append(item);
      }
      li.append(options);
    }
    list.append(li);
  }
  setText(foot, t('checklist.putAway', { checklistKey: keyLabel('checklist') }));
  keyedLabel(chip, keyLabel('checklist'), t('checklist.name'));
  keyedLabel(button, keyLabel('checklist'), t('checklist.name'));
}

/** Whether the paper can be looked at now: a period is being played, and nothing has taken it over. */
function canLook() {
  return S.running && S.game.phase !== 'over' && S.cutscene === null;
}

/**
 * Pulls the paper up in front of the teacher's face, or puts it away.
 * @param {boolean} up
 */
export function setChecklist(up) {
  if (up && !canLook()) return;
  firstLook = false;
  if (S.checklistUp === up) return;
  // (the paper and the seating chart are not looked at together)
  if (up && S.seatChartOpen) setSeatChart(false);
  S.checklistUp = up;
  show();
}

export function toggleChecklist() {
  setChecklist(!S.checklistUp);
}

/** The page follows `S.checklistUp` (whoever changed it). */
function show() {
  const { paper, chip, button } = page();
  // (not while the paper is out of the page: it comes up once it is in it, and is seen to)
  const up = S.checklistUp && !paper.hidden;
  if (shownUp === up && paper.classList.contains('up') === up) return;
  shownUp = up;
  paper.classList.toggle('up', up);
  paper.setAttribute('aria-hidden', String(!up));
  chip.setAttribute('aria-pressed', String(up));
  button.setAttribute('aria-pressed', String(up));
}

/**
 * A new period (or none: the menu): nothing is ticked, and the paper is away. `look`: it comes up
 * by itself, once, so that whoever has never seen it sees it before they know its key.
 * @param {boolean} [look]
 */
export function resetChecklist(look = false) {
  ticked.clear();
  inked.clear();
  drawn = '';
  firstLook = look;
  S.checklistUp = look;
  show();
}

/** Every frame: a job that has just been done is ticked (and the log says so), and the paper keeps up with what it shows. */
export function updateChecklist() {
  const { paper, chip, button } = page();
  const playing = S.running;
  // (the paper is in the page a frame before it comes up, so that it is seen to come up)
  const wasHidden = paper.hidden;
  if (paper.hidden === playing) paper.hidden = !playing;
  if (chip.hidden === playing) chip.hidden = !playing;
  if (button.hidden === playing) button.hidden = !playing;
  if (!playing || wasHidden) return;
  // (whatever takes the period over takes the paper out of the teacher's hands)
  if (S.checklistUp && !canLook()) S.checklistUp = false;
  const game = S.game;
  let lines = linesNow();
  if (game.phase !== 'over') {
    let changed = false;
    for (const line of lines) {
      if (line.kind !== 'task' || line.done || !DONE[line.id] || !DONE[line.id](game)) continue;
      ticked.add(line.id);
      changed = true;
      pushLog(t('log.checked', { line: line.text }));
      restartAnimation(chip, 'ticked');
    }
    if (changed) lines = linesNow();
  }
  render(lines);
  show();
}

/** What the paper shows (for the tests). */
export function checklistNow() {
  return {
    up: S.checklistUp,
    first: firstLook,
    lines: linesNow().map((l) => ({ id: l.id, kind: l.kind, text: l.text, done: l.done, options: l.options || [] })),
  };
}

export function setupChecklist() {
  const { paper, chip, button } = page();
  for (const control of [chip, button]) {
    control.addEventListener('click', toggleChecklist);
    control.addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  // (on a touch screen the paper itself is tapped to put it away)
  paper.addEventListener('click', () => setChecklist(false));
  resetChecklist();
}

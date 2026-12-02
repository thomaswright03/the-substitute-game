// The end of a period, by the numbers. The end screen reads the breakdown out one line at a
// time: each line slides in, its number counts up, and a rubber stamp comes down as it lands.
// The last line is the biggest loser. It gets a drum roll, a cymbal and a trombone, and it is
// always Steve.
// Any key, click or tap finishes the reading at once; the buttons under it work the whole time.
import * as R from './rules.js';
import { $ } from './dom.js';
import { name } from './session.js';
import { t } from './strings.js';
import { play } from './audio.js';

const START = 1100; // ms before the first line: the headline has the screen to itself first
const STEP = 560; // ...from one line to the next
const COUNT = 300; // ...a number takes to count up before it lands
const HUSH = 450; // ...of nothing before the drum roll
const ROLL = 3400; // ...the drum roll lasts (the length of the recording)
const WAH = 700; // ...after the cymbal before the trombone gives its opinion
const LOSER = 'steve';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** One line of the breakdown: its row on the page, where its figure goes, and what the figure ends up as. @typedef {{row: HTMLElement, figure: HTMLElement, count: number | null, text: string}} Line */
/** @type {Line[]} */
let lines = [];
/** @type {number[]} */
let timers = [];
let counting = 0; // the frame request of the number that is counting up
let reading = false;
/** @type {(() => void)[]} how to cut short each of the finale's sounds */
let sounding = [];
/** @type {string[]} the lines that have landed, in order (for tests and diagnostics) */
const landed = [];

/**
 * @param {() => void} fn
 * @param {number} ms
 */
function later(fn, ms) {
  timers.push(window.setTimeout(fn, ms));
}

/** @param {string} stat */
function lineFor(stat) {
  const row = /** @type {HTMLElement | null} */ ($('breakdownList').querySelector('[data-stat="' + stat + '"]'));
  const figure = row && row.querySelector('strong');
  if (!row || !figure) throw new Error('The breakdown has no line for ' + stat);
  return { row, figure };
}

/** The figure is in: the stamp comes down on it. @param {Line} line @param {number} i */
function land(line, i) {
  line.figure.textContent = line.text;
  line.row.classList.add('on', 'landed');
  landed.push(line.row.dataset.stat || '');
  // (each stamp a little higher than the one before)
  if (reading) play('statLand', { rate: 0.86 + i * 0.045 });
}

/** A line comes in, and its number counts up to where it lands. @param {Line} line @param {number} i */
function reveal(line, i) {
  line.row.classList.add('on');
  line.row.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  // (it lands on the clock, however slowly the frames in between are coming)
  later(() => land(line, i), COUNT);
  const count = line.count;
  if (!count || reducedMotion.matches) return;
  const began = performance.now();
  cancelAnimationFrame(counting);
  const frame = () => {
    const k = (performance.now() - began) / COUNT;
    if (k >= 1 || line.row.classList.contains('landed')) return;
    line.figure.textContent = String(Math.floor(count * k));
    counting = requestAnimationFrame(frame);
  };
  counting = requestAnimationFrame(frame);
}

/** The last line: its label, a drum roll, and then the name everybody knew was coming. @param {Line} line */
function finale(line) {
  line.row.classList.add('on', 'rolling');
  line.figure.textContent = t('end.stat.drumroll');
  line.row.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  sounding = [play('drumroll')];
  later(() => {
    line.row.classList.remove('rolling');
    line.figure.textContent = line.text;
    line.row.classList.add('landed');
    landed.push(line.row.dataset.stat || '');
    sounding = [play('reveal'), play('sadTrombone', { delay: WAH / 1000 })];
    reading = false;
    $('breakdownSkip').hidden = true;
    // the way out takes the focus, unless the player has already put it somewhere
    if (document.activeElement === $('breakdown')) wayOut();
  }, ROLL);
}

/** The buttons under the breakdown come into view (with the last line still above them) and take the focus. */
function wayOut() {
  // (the first of them: on to the next day, when a day of the week has just opened one)
  const button = $('endNextBtn').hidden ? $('restartBtn') : $('endNextBtn');
  button.focus({ preventScroll: true });
  $('endMenuBtn').scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}

/** Stops the reading where it is: nothing more is due, and whatever was sounding is cut short. */
function halt() {
  for (const id of timers) clearTimeout(id);
  timers = [];
  cancelAnimationFrame(counting);
  for (const stop of sounding) stop();
  sounding = [];
  reading = false;
  $('breakdownSkip').hidden = true;
}

/** Skipped: every line is up at once, with the figure it was going to land on. */
function finish() {
  halt();
  for (const line of lines) {
    if (line.row.classList.contains('landed')) continue;
    line.row.classList.remove('rolling');
    line.row.classList.add('on', 'landed');
    line.figure.textContent = line.text;
    landed.push(line.row.dataset.stat || '');
  }
}

/**
 * Reads the breakdown of a period out on the end screen (which is already showing).
 * @param {import('./rules.js').Game} game
 */
export function showBreakdown(game) {
  cancelBreakdown();
  const b = R.breakdown(game);
  lines = [
    ...b.counts.map((c) => ({ ...lineFor(c.kind), count: c.count, text: String(c.count) })),
    { ...lineFor('nuisance'), count: null, text: b.nuisance ? name(b.nuisance) : t('end.stat.nobody') },
    // (whatever happened)
    { ...lineFor('loser'), count: null, text: name(LOSER) },
  ];
  landed.length = 0;
  for (const line of lines) {
    line.row.classList.remove('on', 'landed', 'rolling');
    line.figure.textContent = line.count === null ? '' : '0';
  }
  reading = true;
  $('breakdownSkip').hidden = false;
  const last = lines.length - 1;
  lines.forEach((line, i) => {
    if (i < last) later(() => reveal(line, i), START + i * STEP);
    else later(() => finale(line), START + i * STEP + HUSH);
  });
}

/** Stops the reading where it is, without a sound (a new period is starting). */
export function cancelBreakdown() {
  halt();
  lines = [];
}

/** What the breakdown is showing (for the tests). */
export function breakdownNow() {
  return { reading, landed: [...landed] };
}

export function setupBreakdown() {
  const overlay = $('endOverlay');
  // any click or tap that isn't on a button...
  overlay.addEventListener('pointerdown', (e) => {
    if (!reading || (e.target instanceof Element && e.target.closest('button'))) return;
    finish();
    wayOut();
  });
  // ...and any key (but Tab still walks to the buttons, and a button that has the focus still gets its key)
  document.addEventListener('keydown', (e) => {
    if (!reading || overlay.hidden || e.key === 'Tab' || e.key === 'Shift' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.activeElement instanceof HTMLButtonElement) return;
    e.preventDefault();
    finish();
    // the focus moves to the way out once the key is up again, so that the key that skipped
    // the reading doesn't also press the button
    document.addEventListener('keyup', () => {
      if (!overlay.hidden) wayOut();
    }, { once: true });
  });
}

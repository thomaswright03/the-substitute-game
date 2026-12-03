// The calculator on the teacher's computer: four functions, a percent key and a sign key, and it
// works. Nothing in here touches the page.

/**
 * @typedef {object} Calc
 * @property {string} display what the screen shows
 * @property {number | null} held the number waiting for the one being typed
 * @property {'+' | '-' | '*' | '/' | null} op what is to be done with them
 * @property {boolean} fresh the next digit starts a new number
 * @property {boolean} error it has been asked to divide by nothing
 */

const DIGITS = 12;

/** @returns {Calc} */
export function newCalc() {
  return { display: '0', held: null, op: null, fresh: true, error: false };
}

/** A number as the screen shows it: no more digits than the screen has, and no stray rounding. @param {number} n */
function show(n) {
  if (!Number.isFinite(n)) return 'Error';
  const rounded = Number(n.toPrecision(DIGITS));
  const size = Math.abs(rounded);
  // (too big for the screen, or too small to see on it: written short)
  if (size >= 10 ** DIGITS || (size !== 0 && size < 1e-9)) return rounded.toExponential(6).replace(/\.?0+e/, 'e');
  return String(rounded);
}

/** @param {number} a @param {number} b @param {NonNullable<Calc['op']>} op */
function apply(a, b, op) {
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  if (op === '*') return a * b;
  return b === 0 ? NaN : a / b;
}

/**
 * A key of the calculator: a digit, '.', one of + - * /, '=', 'C' (clear), 'back' (rubs out the
 * last digit), '%' (a hundredth of what is shown) or 'sign' (the other side of zero).
 * @param {Calc} calc
 * @param {string} key
 * @returns {Calc} the calculator after it (the one given is left alone)
 */
export function pressKey(calc, key) {
  if (key === 'C') return newCalc();
  if (calc.error) return calc;
  const c = { ...calc };
  const shown = Number(c.display);
  if (/^\d$/.test(key)) {
    if (c.fresh) c.display = key;
    else if (c.display.replace(/[-.]/g, '').length < DIGITS) c.display = c.display === '0' ? key : c.display + key;
    c.fresh = false;
  } else if (key === '.') {
    if (c.fresh) c.display = '0.';
    else if (!c.display.includes('.')) c.display += '.';
    c.fresh = false;
  } else if (key === 'back') {
    if (!c.fresh) c.display = c.display.length > 1 && c.display !== '-0' ? c.display.slice(0, -1) : '0';
    if (c.display === '-' || c.display === '') c.display = '0';
  } else if (key === 'sign') {
    if (shown !== 0) c.display = show(-shown);
  } else if (key === '%') {
    c.display = show(shown / 100);
    c.fresh = true;
  } else if (key === '+' || key === '-' || key === '*' || key === '/' || key === '=') {
    // (an operator pressed straight after another one changes what is to be done)
    if (c.op && c.held !== null && !c.fresh) {
      const out = apply(c.held, shown, c.op);
      c.display = show(out);
      c.error = !Number.isFinite(out);
      c.held = c.error ? null : out;
    } else if (c.held === null || key !== '=') c.held = shown;
    c.op = key === '=' ? null : key;
    if (key === '=') c.held = null;
    c.fresh = true;
  }
  return c;
}

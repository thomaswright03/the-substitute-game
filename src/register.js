// The attendance sheet itself: the page on the teacher's clipboard, as it stands. A box and a
// name for each of the class, ticked off as they answer. The two who share a first name are gone
// over with a highlighter, with a note at the top in the regular teacher's hand saying why; and
// anybody who has been shot, or eaten by the class pet, is crossed out in red, with what became of
// them written beside it. One who has been sent to the principal's office is crossed out in blue
// pen, with "sent to office" beside the name.
//
// One page, drawn once and shown in two places: on the clipboard in the teacher's left hand
// (hands.js) and on the one lying on their desk (deskside.js).
import { STUDENTS, sharesFirstName } from './data.js';
import { S, name } from './session.js';
import { canvasTexture, redrawTexture } from './textures.js';
import { currentLanguage, t } from './strings.js';

// The page is laid out 512 wide and 704 tall, whatever size it is drawn at.
const W = 512, H = 704;
const LEFT = 76; // where the boxes start, clear of the margin line
const NAME_X = 132;
const INK = '#1d2a3a', FADED = '#8d98a5', RED = '#c8341f', PEN = '#23408f';
const HIGHLIGHTER = 'rgba(255, 226, 52, 0.78)';
const NAME_FONT = '600 42px Fredoka, sans-serif';
const STRIKE = 0.45; // seconds the red line takes to cross a name
const HELD_UP = 2.6; // seconds the teacher holds the sheet up to cross somebody off

/** @type {Map<string, number>} how far across each crossed-off student's name the line has got, 0 to 1 */
const struck = new Map();
let heldUp = 0; // seconds the sheet is still to be held up for
/** @type {import('three').Texture | null} */
let page = null;
let drawn = '';

/**
 * What became of a student who is crossed off: shot ("slimed out"), eaten, or sent to the
 * principal's office (out of the room, and not by getting out of it themselves). Null for
 * anybody who is not.
 * @param {string} id
 */
function fate(id) {
  const st = S.game.students[id];
  if (!st) return null;
  if (st.shot) return 'attendance.slimedOut';
  if (st.eaten) return 'attendance.eaten';
  if (st.thrown) return 'attendance.thrownOut';
  return st.removed && !st.escaped ? 'attendance.sentToOffice' : null;
}

/** The pen a name is crossed out with: blue for the office, red for anything worse. @param {string} out */
function penFor(out) {
  return out === 'attendance.sentToOffice' ? PEN : RED;
}

/** Whether there is a note to write at the top: somebody shares a first name. */
function someShare() {
  return STUDENTS.some((s) => sharesFirstName(s.id));
}

/** Where the rows start, and how tall each is (the note at the top takes room when there is one). */
function rows() {
  const top = someShare() ? 142 : 108;
  return { top, tall: (H - top - 12) / STUDENTS.length };
}

/**
 * Something written by hand: slanted, not quite level, and shrunk to fit `room` pixels.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @param {string} colour
 * @param {number} room
 */
function scrawl(ctx, text, x, y, size, colour, room) {
  ctx.save();
  ctx.font = '600 ' + size + 'px Fredoka, sans-serif';
  const wide = ctx.measureText(text).width;
  const fit = Math.min(1, room / Math.max(1, wide));
  ctx.translate(x, y);
  ctx.rotate(-0.035);
  ctx.transform(fit, 0, -0.2 * fit, fit, 0, 0);
  ctx.fillStyle = colour;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/**
 * A swipe of highlighter: a band with rounded, not quite square ends.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x0
 * @param {number} x1
 * @param {number} y the middle of it
 * @param {number} tall
 */
function highlight(ctx, x0, x1, y, tall) {
  ctx.save();
  ctx.fillStyle = HIGHLIGHTER;
  ctx.beginPath();
  ctx.moveTo(x0 + 6, y - tall / 2 + 2);
  ctx.lineTo(x1 - 2, y - tall / 2 - 1);
  ctx.quadraticCurveTo(x1 + 7, y, x1 - 4, y + tall / 2 + 1);
  ctx.lineTo(x0 + 3, y + tall / 2 - 2);
  ctx.quadraticCurveTo(x0 - 6, y, x0 + 6, y - tall / 2 + 2);
  ctx.fill();
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx @param {string} id @returns {number} how wide their name is on the page */
function nameWidth(ctx, id) {
  ctx.font = NAME_FONT;
  return ctx.measureText(name(id)).width;
}

/** @type {import('./textures.js').Draw} */
function draw(ctx, w, h) {
  const a = S.game.attendance;
  ctx.save();
  ctx.scale(w / W, h / H);
  ctx.fillStyle = '#fbf8ee';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = RED;
  ctx.fillRect(56, 0, 3, H);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineCap = 'round';
  ctx.fillStyle = INK;
  ctx.font = '700 40px Fredoka, sans-serif';
  ctx.fillText(t('attendance.kicker'), LEFT, 46);
  if (someShare()) {
    // the regular teacher's note: a dab of the same highlighter, and what it is for
    highlight(ctx, LEFT, LEFT + 40, 104, 30);
    scrawl(ctx, t('attendance.twoMikes'), LEFT + 52, 106, 30, PEN, W - 16 - (LEFT + 52));
  }
  const { top, tall } = rows();
  STUDENTS.forEach((s, i) => {
    const y = top + i * tall + tall / 2;
    const done = !a.remaining.includes(s.id);
    const out = fate(s.id), shot = !!out;
    ctx.strokeStyle = '#9fb4c8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, y + tall / 2 - 4);
    ctx.lineTo(W - 20, y + tall / 2 - 4);
    ctx.stroke();
    // the box, and its tick
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.strokeRect(LEFT, y - 17, 34, 34);
    if (done && !shot) {
      ctx.strokeStyle = '#2f8f44';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(80, y - 2);
      ctx.lineTo(92, y + 12);
      ctx.lineTo(118, y - 22);
      ctx.stroke();
    }
    const wide = nameWidth(ctx, s.id);
    // two with the same first name: highlighted, so that both get their last names read out
    if (sharesFirstName(s.id)) highlight(ctx, NAME_X - 8, NAME_X + wide + 8, y + 2, 46);
    ctx.fillStyle = done || shot ? FADED : INK;
    ctx.font = NAME_FONT;
    ctx.fillText(name(s.id), NAME_X, y + 2);
    if (out) {
      // crossed out (in red; in blue, for the office), and what became of them written beside it
      const k = struck.get(s.id) ?? 1;
      const x0 = NAME_X - 12, x1 = NAME_X + wide + 12;
      const pen = penFor(out);
      ctx.strokeStyle = pen;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x0, y + 7);
      ctx.lineTo(x0 + (x1 - x0) * k, y + 7 - 9 * k);
      ctx.stroke();
      if (k >= 1) scrawl(ctx, t(out), x1 + 10, y - 2, 30, pen, W - 10 - (x1 + 10));
    }
  });
  ctx.restore();
}

/** Everything the page shows, as a string that changes whenever it does. */
function key() {
  const a = S.game.attendance;
  return currentLanguage() + '|' + STUDENTS.map((s) => {
    const out = fate(s.id);
    return (a.remaining.includes(s.id) ? '-' : 'x') + (out ? out + Math.round((struck.get(s.id) ?? 1) * 20) : '');
  }).join(',');
}

/** The page, as a texture to put on a clipboard (the same one for every clipboard). */
export function registerTexture() {
  if (!page) {
    page = canvasTexture(draw, W, H);
    drawn = key();
  }
  return page;
}

/** Whether the teacher has the sheet up in front of them to cross a name off it. */
export function registerHeldUp() {
  return heldUp > 0;
}

/**
 * Every frame: a student who has just been shot, eaten or sent to the office is crossed off (the line takes a moment to
 * draw, and the sheet is held up for it), and the page is drawn again when anything on it has
 * changed.
 * @param {number} dt seconds of play since the last frame
 */
export function updateRegister(dt) {
  heldUp = S.running ? Math.max(0, heldUp - dt) : 0;
  for (const s of STUDENTS) {
    if (!fate(s.id)) {
      struck.delete(s.id);
      continue;
    }
    if (!struck.has(s.id)) {
      struck.set(s.id, 0);
      if (S.running) heldUp = HELD_UP;
    }
    struck.set(s.id, Math.min(1, (struck.get(s.id) || 0) + dt / STRIKE));
  }
  if (page && drawn !== key()) {
    drawn = key();
    redrawTexture(page);
  }
}

/**
 * What the page shows, row by row, and where on it (for the tests): `y` is the middle of each
 * row and `x0` to `x1` the name, as shares of the page's height and width.
 */
export function registerNow() {
  const tex = registerTexture();
  const canvas = /** @type {HTMLCanvasElement} */ (tex.image);
  const ctx = canvas.getContext('2d');
  const { top, tall } = rows();
  return {
    canvas,
    heldUp: heldUp > 0,
    note: someShare() ? { text: t('attendance.twoMikes'), y: 104 / H, x: (LEFT + 20) / W } : null,
    rows: STUDENTS.map((s, i) => {
      const out = fate(s.id);
      const wide = ctx ? nameWidth(ctx, s.id) : 0;
      return {
        id: s.id,
        name: name(s.id),
        ticked: !S.game.attendance.remaining.includes(s.id) && !out,
        highlighted: sharesFirstName(s.id),
        struck: out ? struck.get(s.id) ?? 1 : 0,
        label: out ? t(out) : '',
        pen: out ? (penFor(out) === PEN ? 'blue' : 'red') : null,
        y: (top + i * tall + tall / 2) / H,
        x0: NAME_X / W,
        x1: (NAME_X + wide) / W,
      };
    }),
  };
}

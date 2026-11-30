// Attendance answers: the speech bubble of the student who answers to their name, or an arrow
// toward them when they are off screen. Floating hints are kept inside the part of the stage the HUD doesn't cover.
import * as THREE from 'three';
import { STUDENTS, TWIN_LINE } from './data.js';
import { lookup, t } from './strings.js';
import { el } from './dom.js';
import { S, name, studentNumber } from './session.js';
import { project, world } from './world.js';
import { player } from './player.js';
import { characterData } from './characters.js';
import { pushLog } from './log.js';
import { speak } from './voice.js';
import { slotOf } from './clips.js';

const ANSWER_SECONDS = 4.5; // of play: a pause doesn't use them up
/** @type {number} the roll-call line used last, so the next answer is a different one */
let lastRollLine = -1;

// One answer is not left to chance. Every period, somebody answers to their name with the line
// at TWIN_LINE ("Start diggin in yo butt twin"): one student, picked at random from those who are
// there to answer, and nobody else says it. If whoever was going to is gone before their name
// comes up, it falls to another; and if the roll is finished without it (the last one who could
// have said it never answered), one of the class says it then, late.
const twin = {
  /** @type {import('./rules.js').Game | null} the period this is the state of */
  period: null,
  /** @type {string | null} who is to say it */
  who: null,
  said: false,
};
/** @type {() => number} the dice (the tests load them) */
let luck = Math.random;

/** @param {string[]} list */
function oneOf(list) {
  return list[Math.min(list.length - 1, Math.floor(luck() * list.length))];
}

/** A new period: nobody has said it, and nobody is picked yet. */
function twinPeriod() {
  if (twin.period === S.game) return;
  twin.period = S.game;
  twin.who = null;
  twin.said = false;
}

/**
 * Whether this student, answering to their name now, is the one who says it.
 * @param {string} id
 */
function twinAnswers(id) {
  twinPeriod();
  if (twin.said) return false;
  const game = S.game;
  const waiting = game.attendance.remaining.filter((other) => other !== id && !game.students[other].removed);
  // nobody picked yet, or the one picked will never answer now: one of those who still can, this one included
  if (!twin.who || (twin.who !== id && !waiting.includes(twin.who))) twin.who = oneOf([id, ...waiting]);
  if (twin.who !== id) return false;
  twin.said = true;
  return true;
}

/**
 * The roll is done, names were answered, and nobody said it (whoever was picked never got to
 * answer): one of the class who is still in the room says it now.
 */
function twinLate() {
  twinPeriod();
  if (twin.said || !twin.who || !S.running || S.game.phase !== 'lesson' || S.cutscene !== null || S.show) return;
  twin.said = true;
  const here = STUDENTS.map((s) => s.id).filter((id) => {
    const st = S.game.students[id];
    return !!st && !st.removed && !S.lifted.has(id) && !!characterData(world.students[id]).headWorld;
  });
  if (here.length) answer(twin.who = oneOf(here), TWIN_LINE);
}

/** Who is to say it this period, and whether they have (for the tests). */
export function twinNow() {
  twinPeriod();
  return { who: twin.who, said: twin.said };
}

/** Loads the dice (for the tests); null gives them back. @param {(() => number) | null} rng */
export function rollCallLuck(rng) {
  luck = rng || Math.random;
}

/**
 * Angle to a world point from where the teacher faces: 0 ahead, +PI/2 right, +-PI behind.
 * @param {THREE.Vector3} worldPos
 */
function relativeDirection(worldPos) {
  const dx = worldPos.x - player.x, dz = worldPos.z - player.z;
  const f = dx * -Math.sin(player.yaw) + dz * -Math.cos(player.yaw);
  const r = dx * Math.cos(player.yaw) + dz * -Math.sin(player.yaw);
  return Math.atan2(r, f);
}

/**
 * Where the voice came from, as a key of the `where` texts.
 * @param {number} angle
 */
function directionKey(angle) {
  const a = Math.abs(angle) * 180 / Math.PI;
  const side = angle >= 0 ? 'Right' : 'Left';
  if (a < 25) return 'where.ahead';
  if (a < 70) return 'where.ahead' + side;
  if (a < 110) return 'where.' + side.toLowerCase();
  if (a < 155) return 'where.behind' + side;
  return 'where.behind';
}

/** The roll-call answers in the current language. */
function rollCallLines() {
  const table = lookup('rollCall.lines');
  return Array.isArray(table) ? table.filter((line) => typeof line === 'string') : [];
}

/**
 * Writes an answer's text in the current language: the line the student says (in the bubble)
 * and the sentence the attendance panel shows.
 * @param {import('./session.js').Speech} speech
 */
function writeSpeech(speech) {
  const line = rollCallLines()[speech.line] || '';
  speech.answer = t('attendance.answered', { name: name(speech.id), where: t(speech.where), line });
  el.bubbleText.textContent = line;
  el.speechBubble.dataset.who = String(studentNumber(speech.id));
  // the bubble is measured again, the next frame it shows
  delete speech.bw;
  delete speech.bh;
}

// After a change of language: the answer on screen is written again in the new language.
export function refreshSpeech() {
  if (S.speech) writeSpeech(S.speech);
}

/** @param {string} id who answers */
export function showRollCallAnswer(id) {
  const count = rollCallLines().length;
  if (twinAnswers(id) && TWIN_LINE < count) {
    answer(id, TWIN_LINE);
    return;
  }
  // any of the other lines, and not the one used last
  const others = [...Array(count).keys()].filter((i) => i !== TWIN_LINE);
  let at = Math.min(others.length - 1, Math.floor(luck() * others.length));
  if (others.length > 1 && others[at] === lastRollLine) at = (at + 1) % others.length;
  answer(id, others[at] ?? 0);
}

/**
 * A student answers the roll with one of the roll-call lines: in a bubble, aloud, and in the log.
 * @param {string} id
 * @param {number} line
 */
function answer(id, line) {
  lastRollLine = line;
  const g = world.students[id];
  const where = directionKey(relativeDirection(characterData(g).headWorld || g.position));
  /** @type {import('./session.js').Speech} */
  const speech = { id, until: S.game.elapsed + ANSWER_SECONDS, line, where, answer: '' };
  writeSpeech(speech);
  S.speech = speech;
  pushLog(speech.answer);
  // the answer matters most: nothing else a student says cuts it off
  speak(id, rollCallLines()[line] || '', { priority: 3, slot: slotOf('rollcall', line), from: g.position });
}

export function clearSpeech() {
  S.speech = null;
  el.speechBubble.hidden = true;
  el.dirArrow.hidden = true;
}

// The bubble (or the arrow toward the speaker) lasts ANSWER_SECONDS of play.
const bubbleAnchor = new THREE.Vector3();
export function updateSpeech() {
  twinLate();
  const speech = S.speech;
  if (!speech) return;
  // (whatever takes the period over takes the last answer down with it)
  if (!S.running || S.game.elapsed > speech.until || S.cutscene !== null || S.show) {
    clearSpeech();
    return;
  }
  const head = characterData(world.students[speech.id]).headWorld;
  if (!head) return;
  const pos = project(bubbleAnchor.copy(head).setY(head.y + 0.3));
  const safe = freeArea();
  if (S.seatChartOpen) {
    // the chart covers the middle of the screen; the answer stays readable in the log
    el.speechBubble.hidden = true;
    el.dirArrow.hidden = true;
  } else if (pos.onScreen) {
    el.dirArrow.hidden = true;
    placeBubble(el.speechBubble, speech, pos, safe);
  } else {
    el.speechBubble.hidden = true;
    // an arrow at the edge of the free play area, pointing toward the student
    const ang = relativeDirection(head);
    const dx = Math.sin(ang), dy = -Math.cos(ang);
    const cx = (safe.left + safe.right) / 2, cy = (safe.top + safe.bottom) / 2;
    const hx = Math.max(0, (safe.right - safe.left) / 2 - 26), hy = Math.max(0, (safe.bottom - safe.top) / 2 - 26);
    const k = Math.min(dx ? hx / Math.abs(dx) : Infinity, dy ? hy / Math.abs(dy) : Infinity);
    el.dirArrow.hidden = false;
    el.dirArrow.style.left = cx + dx * k + 'px';
    el.dirArrow.style.top = cy + dy * k + 'px';
    el.dirArrowGlyph.style.display = 'inline-block';
    el.dirArrowGlyph.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  }
}

/**
 * Shows a speech bubble over a point on screen, kept whole on screen and below the HUD, with its
 * tail still pointing at the speaker. `state` remembers the bubble's size (measured once, the
 * first frame it shows: it only changes with the text) and where it was last put.
 * @param {HTMLElement} bubble
 * @param {{bw?: number, bh?: number, x?: number, y?: number, tail?: number}} state
 * @param {{x: number, y: number}} pos
 * @param {{left: number, right: number, top: number}} safe
 */
export function placeBubble(bubble, state, pos, safe) {
  bubble.hidden = false;
  if (!state.bw || !state.bh) {
    state.bw = bubble.offsetWidth;
    state.bh = bubble.offsetHeight;
  }
  const bw = state.bw, bh = state.bh;
  const x = Math.round(Math.max(safe.left + bw / 2, Math.min(safe.right - bw / 2, pos.x)));
  const y = Math.round(Math.max(safe.top + bh, pos.y));
  const tail = Math.round(Math.max(-(bw / 2 - 16), Math.min(bw / 2 - 16, pos.x - x)));
  if (x !== state.x || y !== state.y || tail !== state.tail) {
    state.x = x;
    state.y = y;
    state.tail = tail;
    bubble.style.left = x + 'px';
    bubble.style.top = y + 'px';
    bubble.style.setProperty('--tail', tail + 'px');
  }
}

// The part of the stage not covered by HUD panels (top band, attendance panel, seating chart,
// log and buttons), in stage pixels. Floating hints are kept inside it. It is measured again
// only when the stage or one of those panels changes size (including appearing or hiding).
const free = { left: 0, right: 0, top: 0, bottom: 0 };
let freeStale = true;
/** @type {ResizeObserver | null} */
let freeObserver = null;
export function freeArea() {
  if (!freeObserver) {
    freeObserver = new ResizeObserver(() => { freeStale = true; });
    for (const node of [el.stage, el.hud, el.attPanel, el.banner, el.seatChart, el.log, el.actions]) freeObserver.observe(node);
  }
  if (freeStale) {
    measureFreeArea();
    freeStale = false;
  }
  return free;
}

function measureFreeArea() {
  const stage = el.stage.getBoundingClientRect();
  const margin = 8;
  let top = 0, bottom = stage.height;
  for (const node of [el.hud, el.attPanel, el.banner, el.seatChart]) {
    if (node.hidden || !node.offsetParent) continue;
    const r = node.getBoundingClientRect();
    if (r.height) top = Math.max(top, r.bottom - stage.top);
  }
  for (const node of [el.log, el.actions]) {
    if (!node.offsetParent) continue;
    const r = node.getBoundingClientRect();
    if (r.height) bottom = Math.min(bottom, r.top - stage.top);
  }
  if (bottom - top < 80) bottom = Math.min(stage.height, top + 80);
  free.left = margin;
  free.right = stage.width - margin;
  free.top = top + margin;
  free.bottom = bottom - margin;
}

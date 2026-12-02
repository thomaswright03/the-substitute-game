// The protest, heard (protest.js is the protest, seen). The crowd outside the windows can be
// heard all through the period: a murmur with the top taken off it through the glass, from the
// far side of the room, and louder with every step toward the window wall.
// And a window can be opened. The teacher looks at one from close by and lifts the sash: now
// the crowd is in the room, and every few seconds one of the men out there reads his sign out
// at the top of his voice. A window with no glass left in it (somebody went through it, or it was
// shot out: getaway.js) lets as much in.
// When the crowd turns into Triple T (triplet.js), it stops chanting.
// And it is only as loud as there are men left to shout: each one who is shot (gun.js) takes
// his share of the noise down with him, and with nobody left standing there is nothing to hear
// (turnout.js).
import * as THREE from 'three';
import './three-setup.js';
import { ROOM } from './data.js';
import { S, frozen } from './session.js';
import { camera } from './world.js';
import { WINDOWS, windowPane, windowSash } from './decor.js';
import { windowBroken } from './getaway.js';
import { partOfWall } from './sightline.js';
import { chanting, holdProtest, protesterCount, signHolderNear } from './protest.js';
import { has } from './rules.js';
import { settle, turnout } from './turnout.js';
import { heard, loopNow, play, setLoop, stopLoop } from './audio.js';
import { heckle } from './voice.js';
import { PROTESTER_VOICES, protesterLines } from './clips.js';
import { t } from './strings.js';
import { pushLog } from './log.js';

const LOOP = 'crowd';
const OUTSIDE = ROOM.halfWidth + 0.9; // metres: where the crowd is heard from, just beyond the glass
// How it comes through: `gain` at its loudest (right at the wall, looked at), and everything
// above `cutoff` Hz taken off.
const SHUT = { gain: 0.11, cutoff: 520 };
const OPEN = { gain: 0.32, cutoff: 9000 };
const FALL_OFF = 1.5; // through the glass it dies away faster than a sound in the room would
const LIFT = 0.6; // metres an open sash is pushed up
const SLIDE = 0.55; // seconds it takes
const FIRST_SIGN = [2.2, 3.6]; // seconds from a window opening to the first sign read out
const NEXT_SIGN = [7, 12]; // ...and from one to the next
const SIGN_LOUD = 1.5; // they are shouting
const READER_REACH = 1.6; // metres along the wall from a window's middle that a man can be and still be read out through it

const ALONG = { from: WINDOWS[0].z0, to: WINDOWS[WINDOWS.length - 1].z1 };
/** @type {{open: boolean, lift: number, at: THREE.Vector3, mid: number}[]} each window: whether it is open, how far up its sash is (0 to 1), and where to look to use it */
const windows = WINDOWS.map((o) => ({ open: false, lift: 0, at: new THREE.Vector3(o.x + 0.16, o.y0 + 0.55, (o.z0 + o.z1) / 2), mid: (o.z0 + o.z1) / 2 }));
/** What the teacher hears of the crowd right now. */
const mix = { gain: 0, pan: 0, cutoff: SHUT.cutoff };
/** @type {{text: string, voice: number, window: number}[]} the signs read out this period, newest last (for tests and diagnostics) */
const readings = [];
let nextSign = Infinity; // seconds until somebody reads one
let lastSign = -1, lastVoice = -1;
let left = 1; // the share of the crowd still standing, as it is heard: it follows the count over a moment

const THROUGH_SHUT = 0.4; // how much of the crowd's noise shut windows let through, as far as being heard over it goes

/** @param {number} index */
function lets(index) {
  // how much of the crowd a window lets in: an open one all of it, and so does one with no glass
  return windowBroken(index) ? 1 : windows[index].lift;
}

/** @param {number[]} range from, to */
function within([a, b]) {
  return a + Math.random() * (b - a);
}

/* ---------------- the windows ---------------- */

/** @type {{id: 'window', index: number, position: THREE.Vector3}[]} */
const THINGS = windows.map((w, index) => ({ id: 'window', index, position: w.at }));

/**
 * The windows the teacher can look at. (One with no glass left in it is past opening and
 * shutting, but there is still a man outside it to talk to: gun.js.)
 */
export function windowThings() {
  return THINGS;
}

/** Whether a window has no glass left in it: somebody went through it, or it was shot out. @param {number} index */
export function windowGone(index) {
  return windowBroken(index);
}

/** @param {number} index */
export function windowOpen(index) {
  return !!windows[index] && windows[index].open;
}

/**
 * The window nearest a point along the wall: which one, where its middle is, and whether anything
 * can be passed through it (open, or with no glass left in it because a student went that way).
 * @param {number} z
 * @returns {{index: number, z: number, open: boolean}}
 */
export function windowNear(z) {
  const index = windows.reduce((best, w, i) => (Math.abs(w.mid - z) < Math.abs(windows[best].mid - z) ? i : best), 0);
  return { index, z: windows[index].mid, open: lets(index) > 0.5 };
}

/**
 * How much of the protest is in the room: 0 with nobody out there (or nobody still at it), a
 * good part of it through shut windows with all of them on their feet, and 1 with a window wide
 * open on the lot. (It is what drowns the teacher's voice, on a day when it does: rules.js.)
 */
export function din() {
  const count = protesterCount();
  const standing = count.all ? count.standing / count.all : 0;
  return chanting() * standing * (THROUGH_SHUT + (1 - THROUGH_SHUT) * lettingIn());
}

/** Which of the windows are a way out as they stand: open, or with no glass left in them. */
export function openWindows() {
  return windows.map((w, index) => w.open || windowBroken(index));
}

/** How much of what is outside the windows are letting in: 0 with every one of them shut, 1 with one wide open (or gone). */
export function lettingIn() {
  return windows.reduce((most, _, index) => Math.max(most, lets(index)), 0);
}

/**
 * What there is at a point on the window wall, `y` metres up and `z` along it: 'open' (the gap
 * under a raised sash, or a window with no glass left in it), 'glass', or 'wall'; and which
 * window it is part of.
 * @param {number} y
 * @param {number} z
 */
export function wallAt(y, z) {
  return partOfWall(WINDOWS, (index) => (windowBroken(index) ? Infinity : windows[index].lift * LIFT), y, z);
}

/** Lifts a window's sash, or pulls it down again. @param {number} index */
export function toggleWindow(index) {
  const w = windows[index];
  if (!w || !S.running || windowBroken(index)) return;
  w.open = !w.open;
  play(w.open ? 'windowOpen' : 'windowShut', { from: { x: ROOM.halfWidth, z: w.mid } });
  pushLog(t(w.open ? 'log.windowOpened' : 'log.windowShut'));
}

/** Puts a window's sash and glass where its `lift` says they are. @param {number} index */
function place(index) {
  const o = WINDOWS[index], tall = o.y1 - o.y0;
  const up = windows[index].lift * LIFT;
  const sash = windowSash(index), pane = windowPane(index);
  if (sash) sash.position.y = up;
  // (the lower sash's glass goes up behind the upper one: what is left closed is the part above the gap)
  if (pane) {
    pane.scale.y = (tall - up) / tall;
    pane.position.y = o.y1 - (tall - up) / 2;
  }
}

/* ---------------- the signs ---------------- */

// One of the men at an open window reads his sign out: a different sign and a different man
// from the last time. (Any of them can read any sign: clips.js has his recording of it, if he
// has made one.) It takes a man with a sign, on his feet, at that window: where they have all
// been shot, nobody reads anything.
function readSign() {
  const list = protesterLines();
  const ways = windows.map((_, i) => i).filter((i) => lets(i) > 0.5 && signHolderNear(windows[i].mid, READER_REACH));
  if (!list.length || !ways.length) return;
  let which = Math.floor(Math.random() * list.length);
  if (which === lastSign) which = (which + 1) % list.length;
  let voice = Math.floor(Math.random() * PROTESTER_VOICES.length);
  if (voice === lastVoice) voice = (voice + 1) % PROTESTER_VOICES.length;
  lastSign = which;
  lastVoice = voice;
  const through = ways[Math.floor(Math.random() * ways.length)];
  const line = list[which];
  readings.push({ text: line.sign, voice, window: through });
  if (readings.length > 50) readings.shift();
  pushLog(t('log.crowdReads', { sign: line.sign }));
  heckle(PROTESTER_VOICES[voice], line.text, { slot: line.slot, from: { x: OUTSIDE, z: windows[through].mid }, loud: SIGN_LOUD });
}

/* ---------------- every frame ---------------- */

/**
 * The crowd as it is heard from where the teacher stands, and the windows as they slide.
 * @param {number} dt seconds since the last frame
 */
export function updateCrowd(dt) {
  if (!S.running) {
    stopLoop(LOOP);
    mix.gain = 0;
    return;
  }
  const held = S.paused || S.disciplineTarget !== null;
  windows.forEach((w, i) => {
    const want = w.open ? 1 : 0;
    if (w.lift === want || held) return;
    const step = dt / SLIDE;
    w.lift = want > w.lift ? Math.min(1, w.lift + step) : Math.max(0, w.lift - step);
    place(i);
  });

  // through the wall: from the nearest point of it, and quieter with distance than a sound indoors
  const wall = heard({ x: OUTSIDE, z: Math.max(ALONG.from, Math.min(ALONG.to, camera.position.z)) }, null);
  let gain = SHUT.gain * wall.gain ** FALL_OFF, pan = wall.pan, through = 0;
  const shut = gain;
  // ...and through whatever is open: as if the crowd were in the room
  windows.forEach((w, i) => {
    const k = lets(i);
    if (k <= 0) return;
    const gap = heard({ x: OUTSIDE, z: w.mid }, null);
    const level = shut + k * Math.max(0, OPEN.gain * gap.gain - shut);
    through = Math.max(through, k);
    if (level > gain) {
      gain = level;
      pan = gap.pan;
    }
  });
  // the fewer of them still standing, the less there is to hear: down to nothing at all
  const count = protesterCount();
  left = settle(left, turnout(count.standing, count.all), held ? 0 : dt);
  // (the men who have turned into him have stopped chanting; a pause stops everybody)
  mix.gain = S.paused ? 0 : Math.min(1, gain) * chanting() * left;
  mix.pan = pan;
  mix.cutoff = SHUT.cutoff * (OPEN.cutoff / SHUT.cutoff) ** through;
  setLoop(LOOP, mix);

  // somebody reads his sign out, while there is a window to hear him through and a crowd to do it
  if (through <= 0.5) nextSign = Infinity;
  else if (nextSign === Infinity) nextSign = within(FIRST_SIGN);
  else if (!frozen() && chanting() >= 1) {
    nextSign -= dt;
    if (nextSign <= 0) {
      nextSign = within(NEXT_SIGN);
      readSign();
    }
  }
}

/** A new period: every window shut, and nobody has read anything out yet. */
export function resetCrowd() {
  holdProtest(has(S.game, 'protest'));
  windows.forEach((w, i) => {
    w.open = false;
    w.lift = 0;
    place(i);
  });
  readings.length = 0;
  nextSign = Infinity;
  lastSign = lastVoice = -1;
  left = 1;
}

/** What the crowd sounds like and which windows are open (for the tests). */
export function crowdNow() {
  return { ...mix, open: windows.map((w) => w.open), lift: windows.map((w) => w.lift), readings: readings.map((r) => ({ ...r })), loop: loopNow(LOOP), left, men: protesterCount() };
}

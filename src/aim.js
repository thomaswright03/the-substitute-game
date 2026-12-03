// What the teacher is looking at, and what the main action (E) and discipline (F) do with it.
import * as THREE from 'three';
import { STUDENTS } from './data.js';
import * as R from './rules.js';
import { S, frozen, handsFree } from './session.js';
import { camera, world } from './world.js';
import { camForward, player } from './player.js';
import { characterData } from './characters.js';
import { emit } from './bus.js';
import { pickSeat } from './seating.js';
import { openDiscipline } from './discipline.js';
import { alarmState, alarmThings, openKeypad, pressAlarm } from './alarm.js';
import { deskAction, deskContext, deskThings } from './deskside.js';
import { toggleWindow, windowThings } from './crowd.js';
import { boardThings, callOn, drawItUp, handUp } from './hangman.js';
import { openPhone, phoneThings } from './phone.js';
import { petThings } from './monster.js';
import { openComputer } from './computer/computer.js';
import { soloThrow } from './solo.js';

const INTERACT_RANGE = 3.3;
const INTERACT_COS = 0.82;
const THING_RANGE = 2.3; // what is on the desk and the panel on the wall are used from close by
const THING_COS = 0.9;
const SEATED_COS = 0.985;
const tmpV = new THREE.Vector3();

let aimedDistance = Infinity;
function nearestStudent() {
  let best = null, bestScore = INTERACT_COS;
  aimedDistance = Infinity;
  for (const s of STUDENTS) {
    const st = S.game.students[s.id];
    const head = characterData(world.students[s.id]).headWorld;
    if (st.removed || !head) continue;
    const d = tmpV.copy(head).sub(camera.position);
    const dist = d.length();
    if (dist >= INTERACT_RANGE) continue;
    const dot = d.normalize().dot(camForward);
    if (dot > bestScore) { bestScore = dot; best = s.id; aimedDistance = dist; }
  }
  return best;
}

// The panel, the teacher's chair, something on the desk or a window, when the teacher is close and looking straight at it.
let aimedWindow = -1; // which window, when it is one
function nearestThing() {
  // (sitting behind the desk, everything on it is close and in front: from there only what is
  // looked at squarely counts, or the desk would never stop offering)
  let best = null, bestScore = player.seated ? SEATED_COS : THING_COS;
  aimedWindow = -1;
  for (const thing of [...alarmThings(), ...deskThings(), ...phoneThings(), ...windowThings(), ...boardThings(), ...petThings()]) {
    const d = tmpV.copy(thing.position).sub(camera.position);
    if (d.length() > THING_RANGE) continue;
    const dot = d.normalize().dot(camForward);
    if (dot > bestScore) {
      bestScore = dot;
      best = thing.id;
      aimedWindow = 'index' in thing && typeof thing.index === 'number' ? thing.index : -1;
    }
  }
  return best;
}

// The students the teacher can't see: the ones well behind them. Those are the ones who dare to
// throw something (rules.js).
const UNSEEN_COS = -0.25;
/** @type {string[]} */
const unseen = [];
export function unseenStudents() {
  unseen.length = 0;
  for (const s of STUDENTS) {
    const g = world.students[s.id];
    const dx = g.position.x - camera.position.x, dz = g.position.z - camera.position.z;
    const len = Math.hypot(dx, dz) || 1;
    if ((dx * camForward.x + dz * camForward.z) / len < UNSEEN_COS) unseen.push(s.id);
  }
  return unseen;
}

// The student the teacher is looking straight at, however far off: watching a thrower is how
// what they throw gets caught (rules.js).
const WATCH_COS = 0.93;
export function watchedStudent() {
  let best = null, bestDot = WATCH_COS;
  for (const s of STUDENTS) {
    const head = characterData(world.students[s.id]).headWorld;
    if (!head || S.game.students[s.id].removed) continue;
    const dot = tmpV.copy(head).sub(camera.position).normalize().dot(camForward);
    if (dot > bestDot) { bestDot = dot; best = s.id; }
  }
  return best;
}

export function updateAim() {
  // (a thing looked straight at, from close by, is what the teacher means, not the student behind it)
  S.aim.thing = S.running && !S.seatChartOpen ? nearestThing() : null;
  S.aim.studentId = S.running && !S.aim.thing ? nearestStudent() : null;
  S.aim.distance = S.aim.studentId ? aimedDistance : Infinity;
}

// What E / F would act on right now, or null. The same object is reused on every call (this
// runs every frame), so read it straight away.
/** @typedef {'swap' | 'help' | 'caught' | 'detained' | 'calm' | 'panel' | 'chair' | 'window' | 'board' | 'guess' | 'seated' | 'coming' | 'visitor' | 'take' | 'show' | 'phone' | 'computer' | 'pet'} ContextKind */
/** @type {{kind: ContextKind, id: string}} */
const context = { kind: 'calm', id: '' };
/**
 * @param {ContextKind} kind
 * @param {string} id
 */
function ctx(kind, id) {
  context.kind = kind;
  context.id = id;
  return context;
}

export function currentContext() {
  const game = S.game;
  if (!S.running || game.phase === 'over') return null;
  const id = S.aim.studentId;
  if (S.seatChartOpen && id) return ctx('swap', id);
  // sitting at their desk, the teacher has the desk's business to mind and nothing else
  const desk = deskContext();
  const thing = S.aim.thing;
  // something on the teacher's desk, there for the taking ('take' and its place on the desk)
  if (thing && thing.startsWith('take')) return ctx('take', thing.slice(4));
  // (the phone on the desk, from the chair or standing by it)
  if (thing === 'phone') return ctx('phone', '');
  // (the computer on it, too)
  if (thing === 'computer') return ctx('computer', '');
  if (desk && !S.seatChartOpen) return ctx(desk.kind, desk.id);
  // (a window's id is which one it is, counting from the board)
  if (thing === 'window') return ctx('window', String(aimedWindow));
  if (thing === 'panel' || thing === 'chair' || thing === 'board' || thing === 'pet') return ctx(thing, '');
  if (!id) return null;
  // a hand up in a game of hangman: they have a guess, and are waiting to be called on
  if (handUp(id)) return ctx('guess', id);
  const st = game.students[id];
  if (st.active && R.canMisbehave(game, id)) return ctx('help', id);
  if (R.disciplineEligibility(game, id).ok) return ctx('caught', id);
  return ctx(st.detained ? 'detained' : 'calm', id);
}

export function primaryAction() {
  if (!S.running || !handsFree()) return;
  const ctx = currentContext();
  if (!ctx) return;
  // (with a visitor loose in the room there is no teaching to be done: only things to pick up, to throw at him)
  if (frozen() && ctx.kind !== 'take') return;
  switch (ctx.kind) {
    case 'swap': pickSeat(ctx.id); break;
    case 'help': R.help(S.game, ctx.id); break;
    case 'caught': openDiscipline(ctx.id); break;
    // a student in the timeout corner: let out, and sent back to their desk
    case 'detained': R.endTimeout(S.game, ctx.id); break;
    case 'panel':
      if (alarmState().unlocked) pressAlarm();
      else openKeypad();
      break;
    case 'chair': case 'seated': case 'coming': case 'visitor': case 'take': case 'show': deskAction(ctx.kind, ctx.id); break;
    case 'window': toggleWindow(Number(ctx.id)); break;
    case 'board': drawItUp(); break;
    case 'phone': openPhone(); break;
    case 'computer': openComputer(); break;
    case 'guess': callOn(ctx.id); break;
    // the class pet, in its tank: it gets the first thing the teacher is carrying
    case 'pet': R.feedPet(S.game); break;
    default: break;
  }
  emit('rulesChanged');
}

/** Whether the student in the crosshairs is close enough to slap. */
export function inSlapRange() {
  return S.aim.distance <= S.game.tuning.slapRange;
}

/** The student the teacher can slap now, or null: anyone in the crosshairs, outside the seating chart. */
function touchTarget() {
  if (!S.running || frozen() || S.seatChartOpen) return null;
  return S.aim.studentId;
}

export function slapAction() {
  const id = touchTarget();
  if (!id || !inSlapRange()) return;
  if (R.slap(S.game, id)) emit('rulesChanged');
}

/** Whether the throw key would throw something now: there is something in a hand to throw, and nothing has the teacher's attention. */
export function canThrow() {
  return S.running && handsFree() && !S.seatChartOpen && R.nextThrown(S.game) !== null;
}

/** The throw key: what the teacher is carrying goes wherever they are looking, student or no student (effects.js). */
export function peltAction() {
  // (while Steve is being pelted, what the teacher throws is a tomato out of their own box: solo.js)
  if (soloThrow()) return;
  if (canThrow() && R.throwItem(S.game)) emit('rulesChanged');
}

export function disciplineAction() {
  if (!S.running || frozen()) return;
  const ctx = currentContext();
  if (!ctx || !['help', 'caught', 'calm', 'detained', 'swap'].includes(ctx.kind)) return;
  openDiscipline(ctx.id);
}

// What the teacher is looking at, and what the main action (E) and discipline (F) do with it.
import * as THREE from 'three';
import { STUDENTS } from './data.js';
import * as R from './rules.js';
import { S, frozen } from './session.js';
import { camera, world } from './world.js';
import { camForward } from './player.js';
import { characterData } from './characters.js';
import { emit } from './bus.js';
import { pickSeat } from './seating.js';
import { openDiscipline } from './discipline.js';

const INTERACT_RANGE = 3.3;
const INTERACT_COS = 0.82;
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

export function updateAim() {
  S.aim.studentId = S.running ? nearestStudent() : null;
  S.aim.distance = S.aim.studentId ? aimedDistance : Infinity;
}

// What E / F would act on right now, or null. The same object is reused on every call (this
// runs every frame), so read it straight away.
/** @typedef {'swap' | 'help' | 'caught' | 'detained' | 'calm'} ContextKind */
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
  if (!id) return null;
  const st = game.students[id];
  if (st.active && R.canMisbehave(game, id)) return ctx('help', id);
  if (R.disciplineEligibility(game, id).ok) return ctx('caught', id);
  return ctx(st.detained ? 'detained' : 'calm', id);
}

export function primaryAction() {
  if (!S.running || frozen()) return;
  const ctx = currentContext();
  if (!ctx) return;
  switch (ctx.kind) {
    case 'swap': pickSeat(ctx.id); break;
    case 'help': R.help(S.game, ctx.id); break;
    case 'caught': openDiscipline(ctx.id); break;
    default: break;
  }
  emit('rulesChanged');
}

/** Whether the student in the crosshairs is close enough to slap. */
export function inSlapRange() {
  return S.aim.distance <= S.game.tuning.slapRange;
}

/** The student the teacher can slap or throw at now, or null: anyone in the crosshairs, outside the seating chart. */
function touchTarget() {
  if (!S.running || frozen() || S.seatChartOpen) return null;
  return S.aim.studentId;
}

export function slapAction() {
  const id = touchTarget();
  if (!id || !inSlapRange()) return;
  if (R.slap(S.game, id)) emit('rulesChanged');
}

export function peltAction() {
  const id = touchTarget();
  if (!id) return;
  if (R.pelt(S.game, id)) emit('rulesChanged');
}

export function disciplineAction() {
  if (!S.running || frozen()) return;
  const ctx = currentContext();
  if (!ctx || !['help', 'caught', 'calm', 'detained', 'swap'].includes(ctx.kind)) return;
  openDiscipline(ctx.id);
}

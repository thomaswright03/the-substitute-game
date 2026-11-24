// A word at the teacher's desk. The teacher sits down in the chair behind their desk; from
// there, a student's name (said aloud, or the call key with the student in view) calls that
// student up to the front. Once they are standing at the desk the two can talk: whatever the
// teacher says (held call key and a microphone, or typed) gets an answer in the student's own
// character, written by a model on the host (api/talk.js). Where there is no host to ask (the
// game run from a folder, or the host without a key) the student has a few stock answers.
// "Go sit down", or getting up, sends them back.
import * as THREE from 'three';
import * as R from './rules.js';
import { STUDENTS, TEACHER_CHAIR } from './data.js';
import { S, frozen, name } from './session.js';
import { scene, world } from './world.js';
import { camForward, player, wantsToWalk } from './player.js';
import { reachedDesk } from './roam.js';
import { onCallKey, onName, onPhrase, onSpoken } from './call.js';
import { saidAnyOf } from './hearing.js';
import { characterData } from './characters.js';
import { studentSays, studentSaysText } from './shout.js';
import { pushLog } from './log.js';
import { currentLanguage, lookup, t } from './strings.js';
import { emit } from './bus.js';
import { el } from './dom.js';

const MAX_SAID = 240; // characters of one thing the teacher says
const REMEMBERED = 8; // lines of the conversation the student is reminded of
const PATIENCE = 10_000; // ms to wait for an answer before a stock one
const IN_VIEW = 0.9; // how squarely a student must be looked at to be called up by key
const STAND_ASIDE = 0.8; // metres to the side of the chair the teacher gets up to

/** One line of the conversation. @typedef {{who: 'teacher' | 'student', text: string}} Turn */
/**
 * The student who has been called up.
 * @typedef {object} Visit
 * @property {string} id
 * @property {boolean} here standing at the desk (until then, on their way)
 * @property {Turn[]} history
 * @property {boolean} waiting the teacher has spoken and the answer hasn't come yet
 * @property {number} stock which stock answer comes next
 */
/** @type {Visit | null} */
let visit = null;
/** What was last sent to the host, and what came back (for tests and diagnostics). @type {{asked: number, answered: number}} */
const tally = { asked: 0, answered: 0 };

const CHAIR_AT = new THREE.Vector3(TEACHER_CHAIR.x, 0.8, TEACHER_CHAIR.z);
/** @type {{id: 'chair', position: THREE.Vector3}[]} */
const THINGS = [{ id: 'chair', position: CHAIR_AT }];

/* ---------------- the chair ---------------- */

export function buildChair() {
  const cloth = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.85 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.4, metalness: 0.7 });
  const g = new THREE.Group();
  g.name = 'teacherChair';
  /** @param {THREE.BufferGeometry} geometry @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
  const part = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  part(new THREE.BoxGeometry(0.48, 0.07, 0.46), cloth, 0, 0.47, 0);
  // the back is on the board side: whoever sits here faces the class
  part(new THREE.BoxGeometry(0.46, 0.52, 0.06), cloth, 0, 0.82, -0.22).rotation.x = -0.08;
  part(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10), metal, 0, 0.25, 0);
  for (let i = 0; i < 5; i++) {
    const leg = part(new THREE.BoxGeometry(0.3, 0.03, 0.045), metal, 0, 0.06, 0);
    leg.rotation.y = (i / 5) * Math.PI * 2;
    leg.position.set(Math.cos(leg.rotation.y) * 0.15, 0.06, -Math.sin(leg.rotation.y) * 0.15);
  }
  g.position.set(TEACHER_CHAIR.x, 0, TEACHER_CHAIR.z);
  scene.add(g);
}

/** The chair, while there is nobody in it: something the teacher can look at and use. */
export function deskThings() {
  return player.seated ? [] : THINGS;
}

function sitDown() {
  if (!S.running || frozen() || player.seated || S.game.phase === 'over') return;
  player.seated = true;
  player.x = TEACHER_CHAIR.x;
  player.z = TEACHER_CHAIR.z;
  // facing the class
  player.yaw = Math.PI;
  player.pitch = -0.05;
  emit('rulesChanged');
}

function standUp() {
  if (!player.seated) return;
  player.seated = false;
  // out of the chair on the side away from the wall
  player.x = TEACHER_CHAIR.x + STAND_ASIDE;
  sendBack();
  blurBox();
  emit('rulesChanged');
}

/* ---------------- calling a student up ---------------- */

// The student most squarely in the teacher's view, however far off: the one the call key means
// when there is no microphone.
function studentInView() {
  let best = null, bestDot = IN_VIEW;
  for (const s of STUDENTS) {
    const head = characterData(world.students[s.id]).headWorld;
    if (!head || S.game.students[s.id].removed) continue;
    const dx = head.x - player.x, dy = head.y - player.eye, dz = head.z - player.z;
    const dot = (dx * camForward.x + dy * camForward.y + dz * camForward.z) / (Math.hypot(dx, dy, dz) || 1);
    if (dot > bestDot) { bestDot = dot; best = s.id; }
  }
  return best;
}

/** @param {string} id @returns {Visit} */
function visitBy(id) {
  return { id, here: false, history: [], waiting: false, stock: Math.floor(Math.random() * stockLines().length) };
}

/** @param {string} id */
function callUp(id) {
  if (!R.summon(S.game, id)) return false;
  visit = visitBy(id);
  return true;
}

function sendBack() {
  const v = visit;
  visit = null;
  if (!v) return;
  if (R.dismiss(S.game, v.id) && v.here) studentSays(v.id, 'desk.leave', Math.floor(Math.random() * lines('desk.leave').length), { priority: 2 });
  emit('rulesChanged');
}

/* ---------------- talking ---------------- */

/** @param {string} key */
function lines(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

function stockLines() {
  return lines('desk.stock');
}

/**
 * Asks the host what the student says. Resolves to null when there is nobody to ask, or no answer.
 * @param {string} id
 * @param {string} heard
 * @param {Turn[]} history
 * @returns {Promise<string | null>}
 */
async function ask(id, heard, history) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PATIENCE);
  try {
    const res = await fetch('api/talk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ student: id, heard, history, language: currentLanguage() }),
      signal: stop.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The teacher says something to the student at their desk.
 * @param {string} said
 */
export function tellVisitor(said) {
  const v = visit;
  const text = said.trim().slice(0, MAX_SAID);
  if (!v || !v.here || v.waiting || !text || !S.running || frozen()) return false;
  if (saidAnyOf(text, lines('desk.dismissals'))) {
    sendBack();
    return true;
  }
  pushLog(t('log.deskSaid', { name: name(v.id), heard: text }));
  const history = v.history.slice(-REMEMBERED);
  v.history.push({ who: 'teacher', text });
  v.waiting = true;
  tally.asked++;
  // (thinking about it)
  studentSaysText(v.id, '…', { silent: true });
  ask(v.id, text, history).then((reply) => {
    if (visit !== v) return;
    v.waiting = false;
    if (reply) tally.answered++;
    const line = reply || stockLines()[v.stock++ % stockLines().length] || '…';
    v.history.push({ who: 'student', text: line });
    if (S.running) studentSaysText(v.id, line);
    emit('rulesChanged');
  });
  emit('rulesChanged');
  return true;
}

/* ---------------- typing instead of speaking ---------------- */

function blurBox() {
  if (document.activeElement === el.deskSay) el.deskSay.blur();
}

function showBox() {
  const show = !!visit && visit.here && S.running && !frozen();
  if (el.deskSayBox.hidden === show) el.deskSayBox.hidden = !show;
  if (!show) blurBox();
}

/* ---------------- the game's hooks ---------------- */

/**
 * What E does now, as far as the desk goes, or null when the desk has no say in it.
 * @returns {{kind: 'seated' | 'coming' | 'visitor', id: string} | null}
 */
export function deskContext() {
  if (!player.seated) return null;
  if (!visit) return { kind: 'seated', id: '' };
  return { kind: visit.here ? 'visitor' : 'coming', id: visit.id };
}

/** The main action, looked at the chair or sitting in it. @param {'chair' | 'seated' | 'coming' | 'visitor'} kind */
export function deskAction(kind) {
  if (kind === 'chair') sitDown();
  else if (visit) sendBack();
  else standUp();
}

/** For tests and diagnostics. */
export function deskNow() {
  return {
    seated: player.seated,
    visitor: visit ? visit.id : null,
    here: !!visit && visit.here,
    waiting: !!visit && visit.waiting,
    history: visit ? visit.history.map((turn) => ({ ...turn })) : [],
    ...tally,
  };
}

export function resetDeskside() {
  visit = null;
  showBox();
}

// Every frame.
export function updateDeskside() {
  if (!S.running) {
    showBox();
    return;
  }
  const game = S.game;
  // whatever takes the period over takes the teacher out of their chair too
  if (player.seated && (S.cutscene !== null || game.phase === 'over')) {
    player.seated = false;
    sendBack();
  }
  if (player.seated && !frozen() && wantsToWalk() && document.activeElement !== el.deskSay) standUp();
  // (the rules may have sent them off without asking: the period ending, say)
  const called = R.atTheDesk(game);
  if (visit && called !== visit.id) visit = null;
  if (!visit && called) visit = visitBy(called);
  if (visit && !visit.here && reachedDesk(visit.id)) {
    visit.here = true;
    studentSays(visit.id, 'desk.arrive', Math.floor(Math.random() * lines('desk.arrive').length), { priority: 2 });
    emit('rulesChanged');
  }
  showBox();
}

export function setupDeskside() {
  // a name, said from the chair, calls that student up (when nobody is up already)
  onName((id) => {
    if (!player.seated) return false;
    if (visit) return true;
    return callUp(id);
  });
  // while someone is at the desk, what the teacher says is said to them: nobody's name in it is
  // a shout, and the whole of it is theirs once the call key comes up
  onPhrase(() => !!visit && visit.here);
  onSpoken((heard) => {
    if (!visit || !visit.here) return false;
    tellVisitor(heard);
    return true;
  });
  // without a microphone: the call key calls up whoever the teacher is looking at
  onCallKey(() => {
    if (!player.seated) return false;
    if (visit) {
      if (visit.here) el.deskSay.focus();
      return true;
    }
    const id = studentInView();
    if (id) callUp(id);
    emit('rulesChanged');
    return true;
  });
  el.deskSay.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      if (tellVisitor(el.deskSay.value)) el.deskSay.value = '';
      el.deskSay.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      el.deskSay.blur();
    }
  });
  el.deskSay.addEventListener('keyup', (e) => e.stopPropagation());
  // Enter starts typing to whoever is at the desk
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !visit || !visit.here || !S.running || frozen() || document.activeElement === el.deskSay) return;
    e.preventDefault();
    el.deskSay.focus();
  });
}

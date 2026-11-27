// Caught in the act. A student the teacher catches throwing something is not handed a menu of
// punishments any more: they are marked. Their whole body is outlined in red, bright enough to
// pick out from the other end of the room, with a label over their head that says who they are:
// the culprit. It lasts for as long as the rules give the teacher to do something about it (F,
// from close by, as for anybody acting up).
import * as THREE from 'three';
import './three-setup.js';
import { S } from './session.js';
import { project, world } from './world.js';
import { characterData } from './characters.js';
import { $ } from './dom.js';
import { shoutTop } from './shout.js';
import { t } from './strings.js';

const THICK = 0.045; // metres the outline stands off the body
const LIFT = 0.42; // metres over the head the label sits

/** @type {{id: string, hulls: THREE.Mesh[]} | null} who is marked, and the shells that outline them */
let marked = null;
let clock = 0;
const over = new THREE.Vector3();

// The outline: every part of them drawn again, a little bigger and inside out, in one flat colour,
// so that only the rim of it shows round the part itself.
const rim = new THREE.MeshBasicMaterial({ color: 0xff2a10, side: THREE.BackSide });
rim.onBeforeCompile = (/** @type {{vertexShader: string}} */ shader) => {
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normalize(normal) * ' + THICK.toFixed(3) + ';');
};

function label() {
  return $('culpritTag');
}

/** Takes the mark off whoever has it. */
export function clearCulprit() {
  if (marked) for (const hull of marked.hulls) hull.removeFromParent();
  marked = null;
  label().hidden = true;
}

/**
 * Marks a student as the one who threw it.
 * @param {string} id
 */
export function markCulprit(id) {
  const g = world.students[id];
  if (!g) return;
  clearCulprit();
  const skip = new Set();
  const parts = characterData(g).parts;
  // (not what is on their desk, nor what they are holding)
  for (const extra of [parts.deskItems, parts.prop]) if (extra) extra.traverse((o) => skip.add(o));
  /** @type {THREE.Mesh[]} */
  const meshes = [];
  g.traverse((o) => {
    const mesh = /** @type {THREE.Mesh} */ (o);
    if (!mesh.isMesh || skip.has(o) || !mesh.geometry.attributes.normal) return;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    // (nothing as small as an eye or a button: an outline round those is a blob)
    if ((mesh.geometry.boundingSphere?.radius || 0) < 0.05) return;
    meshes.push(mesh);
  });
  const hulls = meshes.map((mesh) => {
    const hull = new THREE.Mesh(mesh.geometry, rim);
    hull.raycast = () => {};
    hull.userData.noAO = true;
    mesh.add(hull);
    return hull;
  });
  marked = { id, hulls };
  const tag = label();
  tag.textContent = t('hud.culprit');
  clock = 0;
}

/** Every frame: the mark pulses, the label stays over their head, and both go when the moment has passed. @param {number} dt */
export function updateCulprit(dt) {
  if (!marked) return;
  const game = S.game, st = game.students[marked.id];
  // (the rules give a few seconds to act on a catch: disciplining them, or letting it pass, ends it)
  if (!S.running || game.phase === 'over' || !st || st.removed || game.elapsed >= st.caughtUntil) {
    clearCulprit();
    return;
  }
  clock += dt;
  const beat = 0.5 + 0.5 * Math.sin(clock * 9);
  rim.color.setRGB(1.6 + beat * 0.8, 0.12 + beat * 0.25, 0.04);
  const tag = label();
  const head = characterData(world.students[marked.id]).headWorld;
  const pos = head && !S.seatChartOpen ? project(over.copy(head).setY(head.y + LIFT)) : null;
  const show = !!pos && pos.onScreen;
  if (tag.hidden === show) tag.hidden = !show;
  if (pos && show) {
    // (whatever they are saying for themselves has its bubble over their head too: the label goes above it)
    const said = shoutTop(marked.id);
    tag.style.translate = Math.round(pos.x) + 'px ' + Math.round(said === null ? pos.y : Math.min(pos.y, said - 6)) + 'px';
  }
}

/** Who is marked (for the tests). */
export function culpritNow() {
  return marked ? { id: marked.id, parts: marked.hulls.length, label: !label().hidden } : null;
}

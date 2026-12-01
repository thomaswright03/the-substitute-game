// Paper confetti off the chalkboard, for when the class gets the hangman word (hangman.js): a
// burst of it out over the front of the room, fluttering down, and gone a little after it lands.
// Where each piece is at any moment is worked out in reactions.js; this draws them.
import * as THREE from 'three';
import './three-setup.js';
import { ROOM } from './data.js';
import { scene } from './world.js';
import { confettiAt, confettiBurst } from './reactions.js';
import { leanGraphics } from './lean.js';

const PIECES = 170;
const PIECES_LEAN = 60; // ...with the graphics turned right down
const FADE = 1.2; // seconds it takes to fade away at the end
const COLOURS = [0xff8f6b, 0x6bc5ff, 0xf6d065, 0x8be28f, 0xc79bff, 0xff7fb0, 0x5fe0d0, 0xffb55e, 0xf6f1e4];
/** The face of the chalkboard (scene.js), a little in from its frame. @type {import('./reactions.js').Board} */
const BOARD = { halfWidth: 2.2, bottom: 1.0, top: 2.8, z: ROOM.frontZ + 0.08, ceiling: ROOM.height };

/** @type {THREE.InstancedMesh | null} */
let mesh = null;
/** @type {import('./reactions.js').Piece[]} */
let pieces = [];
let age = 0, lasts = 0, bursts = 0;
const dummy = new THREE.Object3D();
dummy.rotation.order = 'YXZ';
const colour = new THREE.Color();

function build() {
  const made = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.07, 0.04),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }),
    PIECES,
  );
  made.name = 'confetti';
  made.frustumCulled = false;
  made.visible = false;
  scene.add(made);
  return made;
}

/**
 * A burst of confetti off the board, in the air and on the floor for `seconds` in all.
 * @param {number} seconds
 */
export function burstConfetti(seconds) {
  if (!mesh) mesh = build();
  bursts++;
  mesh.count = leanGraphics() ? PIECES_LEAN : PIECES;
  pieces = confettiBurst(mesh.count, BOARD, COLOURS.length, bursts);
  pieces.forEach((piece, i) => /** @type {THREE.InstancedMesh} */ (mesh).setColorAt(i, colour.setHex(COLOURS[piece.colour])));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  age = 0;
  lasts = seconds;
  mesh.visible = true;
  place();
}

function place() {
  if (!mesh) return;
  pieces.forEach((piece, i) => {
    const at = confettiAt(piece, age, BOARD);
    dummy.position.set(at.x, at.y, at.z);
    dummy.rotation.set(at.tip, at.turn, 0);
    dummy.scale.setScalar(at.shown ? 1 : 0);
    dummy.updateMatrix();
    /** @type {THREE.InstancedMesh} */ (mesh).setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  /** @type {THREE.MeshBasicMaterial} */ (mesh.material).opacity = Math.max(0, Math.min(1, (lasts - age) / FADE));
}

/** @param {number} dt seconds of play since the last frame */
export function updateConfetti(dt) {
  if (!mesh || !mesh.visible) return;
  age += dt;
  if (age >= lasts) {
    mesh.visible = false;
    pieces = [];
    return;
  }
  place();
}

/** A new period: none in the air, none on the floor. */
export function resetConfetti() {
  pieces = [];
  if (mesh) mesh.visible = false;
}

/** How much confetti there is, and how much of it is still in the air (for the tests). */
export function confettiNow() {
  const shown = mesh && mesh.visible ? pieces.map((piece) => confettiAt(piece, age, BOARD)).filter((at) => at.shown) : [];
  return { bursts, pieces: shown.length, flying: shown.filter((at) => !at.landed).length, highest: shown.reduce((top, at) => Math.max(top, at.y), 0) };
}

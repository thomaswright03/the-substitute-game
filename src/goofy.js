// The goofy heads: every student gets huge googly eyes, whose pupils slosh about as the head
// moves, and a big bulbous nose. They ride on the head bone, so they follow every nod and turn.
import * as THREE from 'three';
import './three-setup.js';

const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.2 });
const EYE_RADIUS = 0.034; // metres: a real eye is about half of this
const EYE_SPREAD = 0.014; // each eye sits this much further from the middle than a real one
const PUPIL_RATIO = 0.46;

/**
 * One googly eye: a white ball with a loose black pupil on its front.
 * @typedef {object} GooglyEye
 * @property {THREE.Object3D} group
 * @property {THREE.Object3D} pupil
 * @property {number} phase makes the two eyes (and every student) wobble differently
 */

/**
 * The goofy features of one head.
 * @typedef {object} Goofy
 * @property {GooglyEye[]} eyes
 * @property {THREE.Object3D} nose
 * @property {number} unit one metre, in the head bone's own units
 * @property {number} spin how far a hit has spun the pupils
 */

/**
 * Builds the eyes and nose on a head.
 * @param {THREE.Object3D} head the head bone
 * @param {import('./face.js').Sockets} sockets world-space positions measured on the built head
 * @param {THREE.Vector3} forward which way the face points, in world space
 * @param {number} skin the student's skin colour
 * @param {number} seed
 * @returns {Goofy}
 */
export function addGoofy(head, sockets, forward, skin, seed) {
  head.updateWorldMatrix(true, true);
  const toHead = (/** @type {THREE.Vector3} */ world) => head.worldToLocal(world.clone());
  // pushes `world` out along the face direction, so the big eyes sit on the face, not in it
  const out = (/** @type {THREE.Vector3} */ p, /** @type {number} */ d) => p.clone().addScaledVector(forward, d);
  const across = sockets.right.clone().sub(sockets.left).normalize();
  const localForward = forward.clone().transformDirection(head.matrixWorld.clone().invert()).normalize();
  const scale = head.getWorldScale(new THREE.Vector3()).x || 1;
  const radius = EYE_RADIUS / scale;

  /** @type {GooglyEye[]} */
  const eyes = [sockets.left, sockets.right].map((socket, i) => {
    const group = new THREE.Group();
    const apart = across.clone().multiplyScalar(i ? EYE_SPREAD : -EYE_SPREAD);
    group.position.copy(toHead(out(socket.clone().add(apart), EYE_RADIUS * 0.6)));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 10), whiteMat);
    const pupil = new THREE.Group();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(radius * PUPIL_RATIO, 10, 8), pupilMat);
    // sits against the front of the ball
    dot.position.copy(localForward).multiplyScalar(radius * (1 - PUPIL_RATIO * 0.55));
    pupil.add(dot);
    group.add(ball, pupil);
    group.userData.base = group.scale.clone();
    head.add(group);
    return { group, pupil, phase: seed * 1.7 + i * 2.1 };
  });

  const noseMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(skin).lerp(new THREE.Color(0xff7a7a), 0.28), roughness: 0.5 });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03 / scale, 12, 10), noseMat);
  nose.position.copy(toHead(out(sockets.nose, 0.022)));
  head.add(nose);
  return { eyes, nose, unit: 1 / scale, spin: 0 };
}

/**
 * Moves the pupils for this frame: they drift and sloshing about, faster while the student acts
 * up, and spin when they have just been hit.
 * @param {Goofy | null} goofy
 * @param {'calm' | 'active' | 'smacked'} mood
 * @param {number} t seconds of animation
 * @param {number} dt
 * @param {THREE.Vector3} forward the face direction in the head's own space
 */
export function animateGoofy(goofy, mood, t, dt, forward) {
  if (!goofy) return;
  const speed = mood === 'active' ? 7 : 2.2;
  const amount = mood === 'active' ? 0.62 : 0.34;
  goofy.spin = mood === 'smacked' ? goofy.spin + dt * 22 : 0;
  // two directions that are across the face: any pair at right angles to `forward` will do
  const a = new THREE.Vector3(0, 1, 0).cross(forward).normalize();
  const b = new THREE.Vector3().crossVectors(forward, a).normalize();
  for (const eye of goofy.eyes) {
    const w = mood === 'smacked' ? goofy.spin + eye.phase : t * speed + eye.phase;
    const reach = mood === 'smacked' ? 0.7 : amount;
    const x = Math.sin(w) * reach, y = Math.cos(w * 0.83) * reach;
    const r = EYE_RADIUS * goofy.unit * 0.4;
    eye.pupil.position.set(0, 0, 0).addScaledVector(a, x * r).addScaledVector(b, y * r);
    // a hit makes the eyes bulge
    const bulge = mood === 'smacked' ? 1.45 : 1;
    eye.group.scale.setScalar(eye.group.scale.x + (bulge - eye.group.scale.x) * Math.min(1, dt * 18));
  }
}

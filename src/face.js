// The faces. Every character has the same kind of face, built here on the front of the head:
// two big googly eyes with loose pupils and lids, brows, a round nose and a mouth that bends and
// opens. An expression is a set of weights with the names of the ARKit blend shapes (eyeBlink_L,
// mouthSmile_R, jawOpen...), which characters.js chooses for each behaviour.
//
// "Left" and "right" are the character's own. The head faces +z in its own space.
import * as THREE from 'three';
import './three-setup.js';

const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.15 });
const mouthMat = new THREE.MeshStandardMaterial({ color: 0x4a1418, roughness: 0.6, side: THREE.DoubleSide });

const EYE_SHAPES = ['eyeBlink_L', 'eyeBlink_R', 'eyeSquint_L', 'eyeSquint_R', 'eyeWide_L', 'eyeWide_R', 'eyeLookDown_L', 'eyeLookDown_R'];
const BROW_SHAPES = ['browDown_L', 'browDown_R', 'browInnerUp'];
const MOUTH_SHAPES = ['mouthSmile_L', 'mouthSmile_R', 'mouthFrown_L', 'mouthFrown_R', 'jawOpen', 'mouthLeft'];

const MOUTH_COLUMNS = 12;
// a mouth at rest is a line with the hint of a smile
const REST_SMILE = 0.22;

/**
 * One eye: the white, the pupil that sloshes about in it, and the lid that comes down over it.
 * @typedef {object} Eye
 * @property {THREE.Group} group
 * @property {THREE.Object3D} pupil
 * @property {THREE.Mesh} lid
 * @property {number} phase makes the two eyes (and every character) wobble differently
 * @property {number} closed how far the lid is down, 0 to 1, as drawn
 */

/**
 * A character's face.
 * @typedef {object} Face
 * @property {Record<string, number>} weights the expression it wears now, by shape name
 * @property {Eye[]} eyes left, then right
 * @property {THREE.Mesh[]} brows left, then right
 * @property {THREE.Mesh} mouth
 * @property {THREE.Mesh} nose
 * @property {{eyeY: number, mouthY: number, eyeX: number, eyeR: number, width: number, front: (x: number, y: number) => number}} at where things sit on the head, in its own space (metres)
 * @property {number} spin how far a hit has spun the pupils
 */

/**
 * Builds a face onto a head.
 * @param {THREE.Object3D} head the head bone; the head is a ball `radius` across its middle, centred `centreY` above the bone
 * @param {{radius: number, centreY: number, skin: THREE.Material, brow: THREE.Material, seed: number}} opts
 * @returns {Face}
 */
export function buildFace(head, { radius, centreY, skin, brow, seed }) {
  const eyeR = radius * 0.3;
  const eyeX = radius * 0.42;
  const eyeY = centreY + radius * 0.14;
  const mouthY = centreY - radius * 0.4;
  // how far forward the head's surface is at (x, y): things on the face sit on it
  /** @param {number} x @param {number} y */
  const front = (x, y) => Math.sqrt(Math.max(0, radius * radius - x * x - (y - centreY) * (y - centreY))) * 0.97;

  /** @type {Eye[]} */
  const eyes = [1, -1].map((side, i) => {
    const group = new THREE.Group();
    group.position.set(side * eyeX, eyeY, front(eyeX, eyeY) - eyeR * 0.25);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 18, 14), whiteMat);
    const pupil = new THREE.Group();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.46, 12, 10), pupilMat);
    dot.position.z = eyeR * 0.74;
    pupil.add(dot);
    // the lid: the top half of a ball a little bigger than the eye, hinged at its middle
    const lid = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 1.07, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    group.add(ball, pupil, lid);
    for (const m of [ball, dot, lid]) m.castShadow = true;
    head.add(group);
    return { group, pupil, lid, phase: seed * 1.7 + i * 2.1, closed: 0 };
  });

  const brows = [1, -1].map((side) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.045, radius * 0.3, 3, 8), brow);
    mesh.rotation.z = Math.PI / 2;
    mesh.userData.side = side;
    head.add(mesh);
    return mesh;
  });

  const nose = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.17, 14, 12), new THREE.MeshStandardMaterial({
    color: /** @type {THREE.MeshStandardMaterial} */ (skin).color.clone().lerp(new THREE.Color(0xff6f6f), 0.3), roughness: 0.45,
  }));
  nose.position.set(0, centreY - radius * 0.1, front(0, centreY - radius * 0.1) + radius * 0.08);
  nose.castShadow = true;
  head.add(nose);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MOUTH_COLUMNS + 1) * 2 * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((MOUTH_COLUMNS + 1) * 2 * 3).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  /** @type {number[]} */
  const index = [];
  for (let c = 0; c < MOUTH_COLUMNS; c++) {
    const a = c * 2;
    index.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  geo.setIndex(index);
  const mouth = new THREE.Mesh(geo, mouthMat);
  mouth.frustumCulled = false;
  head.add(mouth);

  /** @type {Face} */
  const face = { weights: {}, eyes, brows, mouth, nose, at: { eyeY, mouthY, eyeX, eyeR, width: radius * 0.4, front }, spin: 0 };
  applyExpression(face, null);
  return face;
}

/**
 * The mouth's outline for an expression: its top and bottom edge at each column, in head space.
 * @param {Face} face
 */
function mouthOutline(face) {
  const w = face.weights, at = face.at;
  const smile = ((w.mouthSmile_L || 0) + (w.mouthSmile_R || 0)) / 2, frown = ((w.mouthFrown_L || 0) + (w.mouthFrown_R || 0)) / 2;
  const open = w.jawOpen || 0, shift = (w.mouthLeft || 0) * at.width * 0.35;
  const bend = REST_SMILE + smile - frown * 1.3;
  const thick = at.width * 0.1;
  /** @type {{x: number, top: number, bottom: number}[]} */
  const columns = [];
  for (let c = 0; c <= MOUTH_COLUMNS; c++) {
    const k = (c / MOUTH_COLUMNS) * 2 - 1; // -1 at one corner, 1 at the other
    const x = k * at.width * (1 + smile * 0.18 - open * 0.1) + shift;
    const mid = at.mouthY + bend * k * k * at.width * 0.42 - open * at.width * 0.15;
    const gape = open * at.width * 0.62 * (1 - k * k);
    const lip = thick * (1 - k * k * 0.7);
    columns.push({ x, top: mid + lip + gape * 0.25, bottom: mid - lip - gape });
  }
  return columns;
}

/**
 * Sets the face to one expression: every shape named in `weights` (0..1), all others back to 0.
 * @param {Face | null} face
 * @param {Record<string, number> | null} weights
 */
export function applyExpression(face, weights) {
  if (!face) return;
  /** @type {Record<string, number>} */
  const w = {};
  if (weights) for (const name in weights) w[name] = Math.min(1, Math.max(0, weights[name]));
  face.weights = w;
  const at = face.at;

  face.eyes.forEach((eye, i) => {
    const side = i ? 'R' : 'L';
    const blink = w['eyeBlink_' + side] || 0, squint = w['eyeSquint_' + side] || 0, wide = w['eyeWide_' + side] || 0, down = w['eyeLookDown_' + side] || 0;
    // the lid swings from tucked back over the top of the eye to right down over its front
    eye.closed = Math.max(blink, squint * 0.5, down * 0.4) * (1 - wide * 0.5);
    eye.lid.rotation.x = -1.3 - wide * 0.3 + eye.closed * 2.8;
    eye.group.userData.wide = 1 + wide * 0.14;
    eye.group.userData.down = down;
  });

  const inner = w.browInnerUp || 0;
  face.brows.forEach((brow, i) => {
    const side = /** @type {number} */ (brow.userData.side), lower = w['browDown_' + (i ? 'R' : 'L')] || 0;
    const y = at.eyeY + at.eyeR * (1.42 - lower * 0.42 + inner * 0.28);
    const x = side * at.eyeX * (1 - lower * 0.08);
    brow.position.set(x, y, at.front(x, y) + at.eyeR * 0.5);
    // frowning tips the inner ends down; worry lifts them
    brow.rotation.z = Math.PI / 2 + side * (lower * 0.42 - inner * 0.36 + 0.06);
  });

  const columns = mouthOutline(face);
  const pos = /** @type {THREE.BufferAttribute} */ (face.mouth.geometry.attributes.position);
  columns.forEach((c, i) => {
    pos.setXYZ(i * 2, c.x, c.top, at.front(c.x, c.top) + 0.004);
    pos.setXYZ(i * 2 + 1, c.x, c.bottom, at.front(c.x, c.bottom) + 0.004);
  });
  pos.needsUpdate = true;
}

/**
 * Moves the pupils for this frame: they drift and slosh about, faster while the character acts
 * up, and spin (as the eyes bulge) when they have just been hit.
 * @param {Face | null} face
 * @param {'calm' | 'active' | 'smacked'} mood
 * @param {number} t seconds of animation
 * @param {number} dt
 */
export function animateEyes(face, mood, t, dt) {
  if (!face) return;
  const speed = mood === 'active' ? 7 : 2.2;
  const amount = mood === 'active' ? 0.62 : 0.34;
  face.spin = mood === 'smacked' ? face.spin + dt * 22 : 0;
  const r = face.at.eyeR * 0.4;
  for (const eye of face.eyes) {
    const w = mood === 'smacked' ? face.spin + eye.phase : t * speed + eye.phase;
    const reach = mood === 'smacked' ? 0.7 : amount;
    const down = /** @type {number} */ (eye.group.userData.down || 0);
    eye.pupil.position.set(Math.sin(w) * reach * r, (Math.cos(w * 0.83) * reach * (1 - down) - down * 0.9) * r, 0);
    // a hit makes the eyes bulge
    const size = (mood === 'smacked' ? 1.45 : 1) * /** @type {number} */ (eye.group.userData.wide || 1);
    eye.group.scale.setScalar(eye.group.scale.x + (size - eye.group.scale.x) * Math.min(1, dt * 18));
  }
}

/* ---------------- for tests and diagnostics ---------------- */

// How far the mouth sits below the eyes, in metres, as the character stands now. Both ride on
// the head, so this stays the same however the head moves.
/** @param {Face | null} face */
export function faceOffsetFromHead(face) {
  if (!face) return null;
  const head = face.mouth.parent;
  if (!head) return null;
  head.updateWorldMatrix(true, false);
  const eye = new THREE.Vector3(0, face.at.eyeY, 0).applyMatrix4(head.matrixWorld);
  const mouth = new THREE.Vector3(0, face.at.mouthY, 0).applyMatrix4(head.matrixWorld);
  return eye.distanceTo(mouth);
}

/**
 * What the face is made of, and where its mouth sits.
 * @param {Face | null} face
 */
export function faceReport(face) {
  if (!face) return null;
  const columns = mouthOutline(face);
  const middle = (columns[0].x + columns[columns.length - 1].x) / 2;
  const head = face.mouth.parent;
  const scale = head ? head.getWorldScale(new THREE.Vector3()).y : 1;
  let hidden = 0;
  for (const part of [...face.eyes.map((e) => e.group), ...face.brows, face.mouth, face.nose]) if (!part.visible) hidden++;
  return {
    hiddenHeadParts: hidden,
    eyeShapes: [...EYE_SHAPES],
    browShapes: [...BROW_SHAPES],
    mouthShapes: [...MOUTH_SHAPES],
    mouthBelowEyes: (face.at.eyeY - face.at.mouthY) * scale,
    mouthOffCentre: Math.abs(middle) * scale,
  };
}

/**
 * The size of the face's parts as they are drawn now, in the head's own space (metres).
 * @param {Face | null} face
 */
export function faceMeasure(face) {
  if (!face) return null;
  const columns = mouthOutline(face);
  const top = Math.max(...columns.map((c) => c.top)), bottom = Math.min(...columns.map((c) => c.bottom));
  const open = 1 - Math.max(...face.eyes.map((e) => e.closed));
  return {
    mouth: { top, bottom, height: top - bottom },
    eyes: { height: face.at.eyeR * 2 * open },
    brows: { bottom: Math.min(...face.brows.map((b) => b.position.y)) },
  };
}

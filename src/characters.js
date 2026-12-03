// The characters: the eight students and the principal, built here out of rounded shapes (no
// model files), each with their own colouring, hair and clothes, and the per-frame body language.
// The face is in face.js and the behaviour props in props.js.
//
// A character is a small skeleton of joints (named like a rig's bones: Hips, UpperArmR, Head...)
// with solid parts hanging off each one, so posing it is just turning joints. Students are built
// sitting; the principal stands and can walk. Gameplay "tells" (nodding off, leaning back, raising
// a hand...) are applied each frame as offsets from the rest pose.

import * as THREE from 'three';
import './three-setup.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DESK_ITEMS_AT, PROP_BUILDERS, TELL_POSES } from './props.js';
import { CHAIR } from './scene.js';
import { ON_THEIR_FEET, leap } from './reactions.js';
import { animateEyes, applyExpression, buildFace } from './face.js';

/** @typedef {import('./face.js').Face} Face */
/** @typedef {import('./data.js').Behaviour} Behaviour */

/**
 * The parts of a character that its poses move.
 * @typedef {object} CharacterParts
 * @property {THREE.Object3D} head the head joint, at the top of the neck
 * @property {{radius: number, centreY: number}} headBall the head's size, and how far above its joint its middle is
 * @property {THREE.Object3D} headMark a point in the middle of the head, which name tags and speech bubbles hang over
 * @property {THREE.Object3D} arm the right upper arm
 * @property {THREE.Object3D} hand the right wrist
 * @property {THREE.Object3D | null} prop the behaviour's prop, if it has one
 * @property {THREE.Object3D | null} deskItems where the things on the student's desk are put (items.js); null for the standing
 * @property {Face} face
 * @property {{update: (dt: number) => void}} mixer plays the walk, for a character that can
 * @property {THREE.Object3D[]} armBones upper and lower arm, right then left
 * @property {THREE.Quaternion[]} armRestQ their rest pose
 * @property {THREE.Quaternion[] | null} tellPose their pose while acting up, if the behaviour has one
 * @property {Record<'clapApart' | 'clapTogether' | 'headDesk' | 'facepalm', THREE.Quaternion[]> | null} reactionArms arm poses for the class's reactions at hangman (a seated student's)
 * @property {THREE.Vector3} hipsRest where the hips are, in the character's own space, when no pose has moved them
 * @property {THREE.Vector3} headForwardLocal where the face points, in the head joint's space
 * @property {THREE.Euler} headRest
 * @property {Record<string, THREE.Object3D>} joints every joint, by name
 */

/**
 * What a character keeps in its group's userData.
 * @typedef {object} CharacterData
 * @property {CharacterParts} parts
 * @property {THREE.Vector3} seatOffset from the seat's top-centre to the group's origin
 * @property {THREE.Vector3 | null} [headWorld] where the head is this frame (world.js); null while not drawn
 * @property {THREE.Vector3} [headVec] the vector headWorld is kept in
 * @property {{fromX: number, fromZ: number, toX: number, toZ: number, t0: number, dur: number}} [seatAnim] a slide to a new desk
 * @property {number} [spinYaw] how far a spinning student has turned
 * @property {boolean} [walking] the walk is playing
 * @property {number} [stride] how far through its stride the walk is
 * @property {{held: THREE.Object3D, loose: THREE.Object3D}} [pencil] a pencil to throw down (made the first time they do)
 */

/**
 * The data buildCharacter() keeps on a character.
 * @param {THREE.Object3D} group
 * @returns {CharacterData}
 */
export function characterData(group) {
  if (!group.userData.parts) throw new Error((group.name || 'this object') + ' is not a character');
  return /** @type {CharacterData} */ (group.userData);
}

/** @param {THREE.Object3D} group a character from buildCharacter() */
export function partsOf(group) {
  return characterData(group).parts;
}

const CHAR = {
  // a character's own forward is +Z; the class faces the board at -Z
  forwardYaw: Math.PI,
  // Where the hip joint rests relative to the top-centre of the chair seat, in metres: above the
  // seat by half the thickness of the thigh, and a touch toward the backrest.
  hipAboveSeat: 0.07,
  hipBehindSeatCentre: 0.03,
};

// A student's measurements, in metres. The head is big for the body, as a toy's is.
const BODY = {
  ankle: 0.07, shin: 0.4, thigh: 0.38, hipHalf: 0.085, leg: 0.062,
  torso: 0.34, chest: 0.15, shoulder: 0.175,
  upperArm: 0.19, foreArm: 0.18, arm: 0.043, hand: 0.05,
  neck: 0.025, head: 0.185,
};

/* ---------------- who looks like what ---------------- */

/**
 * @typedef {object} Look
 * @property {number} skin
 * @property {number} hair
 * @property {'bun' | 'flat' | 'messy' | 'short' | 'mohawk' | 'afro' | 'spiky' | 'pony' | 'balding' | 'bald' | 'long'} style ('bald': none at all)
 * @property {number} shirt
 * @property {boolean} [sleeves] long sleeves
 * @property {number} pants
 * @property {boolean} [shorts]
 * @property {number} shoes
 * @property {'bow' | 'headphones' | 'hood' | 'hardhat' | 'glasses' | null} [extra]
 * @property {number} [tie] a tie of this colour (and a jacket's lapels)
 * @property {number} [headScale] the head's size, as a share of a student's
 */

/** The students wear the colour of their name tag (css/game.css --student-1 to 8). @type {Record<string, Look>} */
const LOOKS = {
  dixieNormous: { skin: 0xf2c6a0, hair: 0x5a3320, style: 'bun', extra: 'bow', shirt: 0xff8f6b, pants: 0x4b5a8a, shorts: true, shoes: 0xf2f2f2 },
  benDover: { skin: 0xd9a679, hair: 0x23201f, style: 'flat', extra: 'headphones', shirt: 0x6bc5ff, pants: 0x3c4756, shoes: 0xe14b34 },
  moeLester: { skin: 0xf3d2b0, hair: 0x8a5a2b, style: 'messy', extra: 'hood', shirt: 0xf6d065, sleeves: true, pants: 0x5a6b7d, shoes: 0x2f6a93 },
  steve: { skin: 0xc68b5c, hair: 0x3a2a1a, style: 'short', extra: 'hardhat', shirt: 0x8be28f, pants: 0x6b5a45, shoes: 0x5a3d22 },
  hughJass: { skin: 0xf0c6a0, hair: 0xc4338a, style: 'mohawk', shirt: 0xc79bff, pants: 0x25262b, shoes: 0x1d1f22 },
  mikeHunt: { skin: 0x8a5a3c, hair: 0x1b1b1b, style: 'afro', shirt: 0xff7fb0, sleeves: true, pants: 0x4b5a8a, shoes: 0xf2f2f2 },
  gabeIches: { skin: 0x6b4530, hair: 0x1a1614, style: 'short', shirt: 0x5fe0d0, pants: 0x25262b, shorts: true, shoes: 0x7a4fa3 },
  mikeOxlong: { skin: 0xe0b48a, hair: 0xe8a33d, style: 'pony', shirt: 0xffb55e, pants: 0x3f8f44, shoes: 0xf2b93b },
  principal: { skin: 0xe0b08a, hair: 0x9a9da3, style: 'balding', extra: 'glasses', shirt: 0x2f3b52, sleeves: true, tie: 0xc8341f, pants: 0x262d3d, shoes: 0x15161a, headScale: 0.84 },
};

/** @type {Map<string, THREE.MeshStandardMaterial>} one material for each colour and finish */
const materials = new Map();
/**
 * @param {number} colour
 * @param {number} [roughness]
 * @param {number} [metalness]
 */
function mat(colour, roughness = 0.6, metalness = 0) {
  const key = colour + '/' + roughness + '/' + metalness;
  let m = materials.get(key);
  if (!m) materials.set(key, m = new THREE.MeshStandardMaterial({ color: colour, roughness, metalness }));
  return m;
}

/* ---------------- building ---------------- */

/**
 * A joint.
 * @param {string} name
 * @param {THREE.Object3D} parent
 * @param {number} x
 * @param {number} y
 * @param {number} z
 */
function joint(name, parent, x, y, z) {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

/**
 * A solid part hanging off a joint. Welded into its joint's other parts by weld().
 * @param {THREE.Object3D} parent
 * @param {THREE.BufferGeometry} geo
 * @param {THREE.Material} material
 * @param {number} [x]
 * @param {number} [y]
 * @param {number} [z]
 */
function part(parent, geo, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.userData.part = true;
  parent.add(mesh);
  return mesh;
}

/** A rounded limb `length` long, hanging down from the joint. */
function limb(/** @type {number} */ radius, /** @type {number} */ length) {
  return new THREE.CapsuleGeometry(radius, length, 5, 12).translate(0, -length / 2, 0);
}

// Joins a joint's solid parts into one mesh for each material: a character is then a few dozen
// meshes, not a few hundred.
/** @param {THREE.Object3D} root */
function weld(root) {
  root.traverse((bone) => {
    /** @type {Map<THREE.Material, THREE.BufferGeometry[]>} */
    const groups = new Map();
    for (const child of [...bone.children]) {
      const mesh = /** @type {THREE.Mesh} */ (child);
      if (!mesh.isMesh || !mesh.userData.part || Array.isArray(mesh.material)) continue;
      mesh.updateMatrix();
      const geo = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrix);
      for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
      const list = groups.get(mesh.material) || [];
      list.push(geo);
      groups.set(mesh.material, list);
      bone.remove(mesh);
    }
    for (const [material, list] of groups) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bone.add(mesh);
    }
  });
}

/**
 * Hair, and what is worn on the head. The head is a ball of radius `r` centred `cy` above its joint.
 * @param {THREE.Object3D} head
 * @param {Look} look
 * @param {number} r
 * @param {number} cy
 */
function addHair(head, look, r, cy) {
  const hair = mat(look.hair, 0.75);
  // a cap of hair over the top and back of the head, clear of the face
  /** @param {number} down how far down the head it comes (radians from the crown) @param {number} back how far it is tipped back */
  const cap = (down, back, scale = 1.04) => {
    const geo = new THREE.SphereGeometry(r * scale, 24, 14, 0, Math.PI * 2, 0, down);
    geo.rotateX(-back);
    return part(head, geo, hair, 0, cy, 0);
  };
  /** @param {number} radius @param {number} x @param {number} y @param {number} z */
  const tuft = (radius, x, y, z, material = hair) => part(head, new THREE.SphereGeometry(radius, 12, 10), material, x, cy + y, z);
  /** A spike of hair pointing out from the head's middle through (x, y, z). */
  const spike = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ length, /** @type {number} */ width) => {
    const dir = new THREE.Vector3(x, y, z).normalize();
    const geo = new THREE.ConeGeometry(width, length, 8).translate(0, length / 2, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    return part(head, geo, hair, dir.x * r * 0.9, cy + dir.y * r * 0.9, dir.z * r * 0.9);
  };

  switch (look.style) {
    case 'bun':
      cap(1.6, 0.8);
      tuft(r * 0.42, 0, r * 0.98, -r * 0.42);
      // a fringe swept to one side
      tuft(r * 0.34, r * 0.36, r * 0.82, r * 0.52).scale.set(1.5, 0.6, 0.8);
      tuft(r * 0.3, -r * 0.34, r * 0.86, r * 0.48).scale.set(1.3, 0.55, 0.8);
      break;
    case 'flat':
      cap(1.5, 0.75);
      part(head, new THREE.CylinderGeometry(r * 0.8, r * 0.92, r * 0.22, 20), hair, 0, cy + r * 0.9, -r * 0.08);
      break;
    case 'messy':
      cap(1.6, 0.8);
      for (const [x, y, z] of [[0.5, 0.8, 0.5], [-0.4, 0.9, 0.45], [0.05, 1, 0.3], [-0.75, 0.6, 0.2], [0.8, 0.55, 0.1], [0.2, 0.9, -0.3], [-0.3, 0.85, -0.2]]) spike(x, y, z, r * 0.5, r * 0.22);
      break;
    case 'short':
      cap(1.45, 0.75, 1.03);
      break;
    case 'mohawk':
      cap(1.4, 0.75, 1.015).material = mat(0x3a2f33, 0.8);
      for (let i = 0; i < 6; i++) {
        const a = -0.75 + i * 0.42; // from the forehead over the crown to the nape
        spike(0, Math.cos(a), -Math.sin(a) * 0.999, r * (0.72 - Math.abs(i - 2) * 0.07), r * 0.2);
      }
      break;
    case 'afro':
      tuft(r * 1.2, 0, r * 0.32, -r * 0.22);
      for (const [x, y, z] of [[0.75, 0.75, 0.2], [-0.75, 0.75, 0.2], [0, 1.15, 0.25], [1.05, 0.2, -0.1], [-1.05, 0.2, -0.1], [0.5, 1.05, -0.3], [-0.5, 1.05, -0.3]]) tuft(r * 0.5, x * r, y * r, z * r);
      break;
    case 'spiky':
      cap(1.55, 0.8);
      for (const [x, y, z] of [[0, 1, 0.1], [0.6, 0.8, 0.1], [-0.6, 0.8, 0.1], [0.3, 0.9, 0.5], [-0.3, 0.9, 0.5], [0.9, 0.4, -0.1], [-0.9, 0.4, -0.1], [0, 0.8, -0.6], [0.5, 0.6, -0.6], [-0.5, 0.6, -0.6]]) spike(x, y, z, r * 0.62, r * 0.2);
      break;
    case 'pony': {
      cap(1.6, 0.8);
      tuft(r * 0.36, r * 0.2, r * 0.84, r * 0.5).scale.set(1.7, 0.55, 0.8);
      tuft(r * 0.3, -r * 0.42, r * 0.84, r * 0.46).scale.set(1.2, 0.55, 0.8);
      const tail = part(head, new THREE.CapsuleGeometry(r * 0.2, r * 0.75, 5, 10), hair, 0, cy + r * 0.2, -r * 1.1);
      tail.rotation.x = -0.45;
      tuft(r * 0.15, 0, r * 0.62, -r * 0.98, mat(0xe14b34, 0.6));
      break;
    }
    case 'long':
      // down past the shoulders, parted in the middle
      cap(1.75, 0.55, 1.05);
      part(head, new THREE.CapsuleGeometry(r * 0.5, r * 1.0, 5, 12).scale(1.5, 1, 0.55), hair, 0, cy - r * 0.75, -r * 0.62);
      for (const side of [-1, 1]) part(head, new THREE.CapsuleGeometry(r * 0.2, r * 1.15, 5, 10), hair, side * r * 0.98, cy - r * 0.62, -r * 0.05);
      break;
    case 'balding': {
      // grey round the sides and back, a bare crown, and a moustache
      const band = new THREE.SphereGeometry(r * 1.03, 24, 8, 0, Math.PI * 2, 1.05, 0.75);
      band.rotateX(-0.6);
      part(head, band, hair, 0, cy, 0);
      const tache = part(head, new THREE.CapsuleGeometry(r * 0.075, r * 0.34, 4, 8), hair, 0, cy - r * 0.27, r * 0.93);
      tache.rotation.z = Math.PI / 2;
      break;
    }
  }

  switch (look.extra) {
    case 'bow': {
      const red = mat(0xe14b34, 0.5);
      for (const side of [-1, 1]) {
        const loop = part(head, new THREE.ConeGeometry(r * 0.2, r * 0.36, 10), red, r * 0.42 + side * r * 0.17, cy + r * 0.98, r * 0.15);
        loop.rotation.z = side * Math.PI / 2;
      }
      part(head, new THREE.SphereGeometry(r * 0.09, 10, 8), mat(0xb5341f, 0.5), r * 0.42, cy + r * 0.98, r * 0.15);
      break;
    }
    case 'headphones': {
      const band = part(head, new THREE.TorusGeometry(r * 1.08, r * 0.06, 8, 24, Math.PI), mat(0x2b2d31, 0.4), 0, cy + r * 0.05, 0);
      band.rotation.y = 0;
      for (const side of [-1, 1]) {
        const cup = part(head, new THREE.CylinderGeometry(r * 0.3, r * 0.3, r * 0.2, 16), mat(0x3f6fb5, 0.4), side * r * 1.05, cy, 0);
        cup.rotation.z = Math.PI / 2;
      }
      break;
    }
    case 'hood': {
      const cloth = mat(look.shirt, 0.85);
      // pushed back, in a heap behind the neck
      part(head, new THREE.SphereGeometry(r * 0.62, 16, 12).scale(1.25, 0.75, 0.9), cloth, 0, cy - r * 0.95, -r * 0.62);
      break;
    }
    case 'hardhat': {
      const yellow = mat(0xf2b93b, 0.35);
      part(head, new THREE.SphereGeometry(r * 1.08, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), yellow, 0, cy + r * 0.52, -r * 0.05);
      part(head, new THREE.CylinderGeometry(r * 1.3, r * 1.3, r * 0.07, 24), yellow, 0, cy + r * 0.54, r * 0.08);
      part(head, new THREE.BoxGeometry(r * 0.2, r * 0.14, r * 1.9), mat(0xe0a61f, 0.35), 0, cy + r * 1.54, -r * 0.05);
      break;
    }
    case 'glasses': {
      const wire = mat(0x25262b, 0.3, 0.6);
      const eyeX = r * 0.4, eyeY = cy + r * 0.14, z = r * 1.02;
      for (const side of [-1, 1]) part(head, new THREE.TorusGeometry(r * 0.31, r * 0.03, 6, 20), wire, side * eyeX, eyeY, z);
      const bridge = part(head, new THREE.CylinderGeometry(r * 0.025, r * 0.025, r * 0.2, 6), wire, 0, eyeY, z);
      bridge.rotation.z = Math.PI / 2;
      break;
    }
    default: break;
  }
}

/**
 * A character, posed and ready to place: seated at a desk unless opts.seated is false.
 * @param {{id: string, type: Behaviour | null, seated?: boolean, look?: Look}} opts `id` picks the look, for one of the class or the principal; a visitor brings their own (`look`)
 */
export function buildCharacter(opts) {
  const seated = opts.seated !== false;
  const look = opts.look || LOOKS[opts.id] || LOOKS.principal;
  const B = BODY;
  const skin = mat(look.skin, 0.5), shirt = mat(look.shirt, 0.7), pants = mat(look.pants, 0.75);
  const g = new THREE.Group();
  // turned to face first, then tipped: a lean is always the character's own forward or back
  g.rotation.order = 'YXZ';
  g.rotation.y = CHAR.forwardYaw;
  /** @type {Record<string, THREE.Object3D>} */
  const J = {};

  // hips and legs
  J.Hips = joint('Hips', g, 0, B.ankle + B.shin + B.thigh, 0);
  part(J.Hips, new THREE.SphereGeometry(B.chest * 0.98, 16, 12).scale(1, 0.7, 0.8), pants, 0, 0.02, 0);
  for (const [side, x] of /** @type {[string, number][]} */ ([['L', B.hipHalf], ['R', -B.hipHalf]])) {
    const thigh = J['UpperLeg' + side] = joint('UpperLeg' + side, J.Hips, x, 0, 0);
    part(thigh, limb(B.leg, B.thigh), pants);
    const shin = J['LowerLeg' + side] = joint('LowerLeg' + side, thigh, 0, -B.thigh, 0);
    part(shin, limb(B.leg * 0.86, B.shin), look.shorts ? skin : pants);
    const foot = J['Foot' + side] = joint('Foot' + side, shin, 0, -B.shin, 0);
    if (look.shorts) part(foot, new THREE.CylinderGeometry(B.leg * 0.9, B.leg * 0.9, 0.05, 12), mat(0xf4f4f0, 0.8), 0, 0.045, 0);
    part(foot, new THREE.CapsuleGeometry(0.05, 0.11, 5, 10).rotateX(Math.PI / 2).scale(1, 0.85, 1), mat(look.shoes, 0.5), 0, -B.ankle + 0.045, 0.05);
    part(foot, new THREE.BoxGeometry(0.1, 0.018, 0.2), mat(0xf4f4f0, 0.6), 0, -B.ankle + 0.009, 0.05);
  }

  // torso
  J.Spine = joint('Spine', J.Hips, 0, 0, 0);
  part(J.Spine, new THREE.CapsuleGeometry(B.chest, B.torso - B.chest, 6, 16).scale(1, 1, 0.78), shirt, 0, B.torso * 0.52, 0);
  if (look.tie !== undefined) {
    // a jacket: a white shirt front and a tie down it
    part(J.Spine, new THREE.BoxGeometry(0.09, B.torso * 0.62, 0.02), mat(0xf4f4f0, 0.7), 0, B.torso * 0.66, B.chest * 0.75);
    part(J.Spine, new THREE.BoxGeometry(0.036, B.torso * 0.5, 0.02), mat(look.tie, 0.55), 0, B.torso * 0.64, B.chest * 0.77);
    part(J.Spine, new THREE.OctahedronGeometry(0.03, 0), mat(look.tie, 0.55), 0, B.torso * 0.93, B.chest * 0.76);
  } else {
    // a collar round the neck
    part(J.Spine, new THREE.TorusGeometry(0.07, 0.022, 8, 18).rotateX(Math.PI / 2), mat(0xf4f4f0, 0.8), 0, B.torso + 0.005, 0);
  }

  // arms
  for (const [side, x] of /** @type {[string, number][]} */ ([['L', B.shoulder], ['R', -B.shoulder]])) {
    const upper = J['UpperArm' + side] = joint('UpperArm' + side, J.Spine, x, B.torso - 0.045, 0);
    part(upper, limb(B.arm * 1.12, B.upperArm), shirt);
    const lower = J['LowerArm' + side] = joint('LowerArm' + side, upper, 0, -B.upperArm, 0);
    part(lower, limb(B.arm, B.foreArm), look.sleeves ? shirt : skin);
    const wrist = J['Wrist' + side] = joint('Wrist' + side, lower, 0, -B.foreArm, 0);
    part(wrist, new THREE.SphereGeometry(B.hand, 12, 10).scale(1, 1.1, 0.85), skin, 0, -B.hand * 0.5, 0);
  }

  // head
  const r = B.head * (look.headScale || 1), cy = r * 0.86;
  J.Head = joint('Head', J.Spine, 0, B.torso + B.neck, 0);
  part(J.Head, new THREE.CylinderGeometry(0.045, 0.05, 0.06, 12), skin, 0, -0.01, 0);
  part(J.Head, new THREE.SphereGeometry(r, 28, 20).scale(1, 0.96, 0.98), skin, 0, cy, 0);
  for (const side of [-1, 1]) part(J.Head, new THREE.SphereGeometry(r * 0.2, 10, 8).scale(0.55, 1, 0.9), skin, side * r * 0.97, cy - r * 0.02, 0);
  addHair(J.Head, look, r, cy);
  weld(g);
  const face = buildFace(J.Head, { radius: r, centreY: cy, skin, brow: mat(look.hair === 0xc4338a ? 0x3a2f33 : look.hair, 0.75), seed: g.id });

  if (seated) {
    // thighs forward along the seat, shins straight down, feet flat
    for (const side of ['L', 'R']) {
      J['UpperLeg' + side].rotation.x = -Math.PI / 2;
      J['LowerLeg' + side].rotation.x = Math.PI / 2;
    }
  }

  const head = J.Head, arm = J.UpperArmR, hand = J.WristR;
  const headMark = new THREE.Object3D();
  headMark.position.set(0, cy * 0.55, 0);
  head.add(headMark);
  const armBones = [J.UpperArmR, J.LowerArmR, J.UpperArmL, J.LowerArmL];

  // Where the hips are decides where the character goes, so that they rest on the seat.
  const seatOffset = new THREE.Vector3();
  if (seated) {
    g.updateMatrixWorld(true);
    const at = J.Hips.getWorldPosition(new THREE.Vector3());
    seatOffset.set(-at.x, CHAR.hipAboveSeat - at.y, CHAR.hipBehindSeatCentre - at.z);
  }
  // with the group at the origin, the top-centre of the seat is at -seatOffset
  /** @param {readonly number[]} offset */
  const seatSpace = (offset) => new THREE.Vector3().fromArray(offset).sub(seatOffset);

  // The arms at rest: a seated student's hands lie on the desk; a standing character's hang.
  g.updateMatrixWorld(true);
  if (seated) {
    reach(J.UpperArmR, J.LowerArmR, J.WristR, seatSpace(REST_HANDS.R));
    reach(J.UpperArmL, J.LowerArmL, J.WristL, seatSpace(REST_HANDS.L));
  } else {
    J.UpperArmR.rotation.z = -0.12;
    J.UpperArmL.rotation.z = 0.12;
    J.LowerArmR.rotation.x = J.LowerArmL.rotation.x = -0.15;
  }
  const armRestQ = armBones.map((b) => b.quaternion.clone());

  // Arm poses for this behaviour's tell, solved against the character's own proportions.
  /** @type {THREE.Quaternion[] | null} */
  let tellPose = null;
  /** @type {THREE.Object3D | null} */
  let prop = null;
  const tell = seated && opts.type ? TELL_POSES[opts.type] : undefined;
  if (tell) {
    g.updateMatrixWorld(true);
    reach(J.UpperArmR, J.LowerArmR, J.WristR, seatSpace(tell.R));
    reach(J.UpperArmL, J.LowerArmL, J.WristL, seatSpace(tell.L));
    tellPose = armBones.map((b) => b.quaternion.clone());
    armBones.forEach((b, i) => b.quaternion.copy(armRestQ[i]));
    g.updateMatrixWorld(true);
  }
  // ...and for the class's reactions at hangman (reactions.js): clapping (the hands apart, and
  // together), a head down on the desk, and a face in a hand.
  /** @type {CharacterParts['reactionArms']} */
  let reactionArms = null;
  if (seated) {
    /** @param {THREE.Vector3} right @param {THREE.Vector3} left @param {number} [bend] how far forward they are bent @param {number} [nod] ...and the head */
    const solved = (right, left, bend = 0, nod = 0) => {
      J.Spine.rotation.x = bend;
      J.Head.rotation.x = nod;
      g.updateMatrixWorld(true);
      // (a point on the face: where the head has got to, bent like this)
      const face = J.Head.localToWorld(new THREE.Vector3(0, cy - r * 0.3, r * 0.92));
      reach(J.UpperArmR, J.LowerArmR, J.WristR, nod ? face : right);
      reach(J.UpperArmL, J.LowerArmL, J.WristL, left);
      const pose = armBones.map((b) => b.quaternion.clone());
      armBones.forEach((b, i) => b.quaternion.copy(armRestQ[i]));
      J.Spine.rotation.x = J.Head.rotation.x = 0;
      g.updateMatrixWorld(true);
      return pose;
    };
    const [, deskY, deskZ] = DESK_ITEMS_AT;
    reactionArms = {
      clapApart: solved(seatSpace([0.16, deskY + 0.12, deskZ - 0.02]), seatSpace([-0.16, deskY + 0.12, deskZ - 0.02])),
      clapTogether: solved(seatSpace([0.035, deskY + 0.14, deskZ - 0.03]), seatSpace([-0.035, deskY + 0.14, deskZ - 0.03])),
      headDesk: solved(seatSpace([0.1, deskY + 0.035, deskZ - 0.1]), seatSpace([-0.1, deskY + 0.035, deskZ - 0.1]), HEAD_DOWN.bend),
      facepalm: solved(seatSpace(REST_HANDS.R), seatSpace(REST_HANDS.L), FACEPALM.bend, FACEPALM.nod),
    };
  }

  const buildProp = opts.type ? PROP_BUILDERS[opts.type] : undefined;
  if (tell && buildProp) {
    const built = buildProp();
    built.name = 'prop-' + opts.type;
    built.position.copy(seatSpace(tell.prop));
    built.traverse((o) => { if (/** @type {THREE.Mesh} */ (o).isMesh) o.castShadow = true; });
    built.updateMatrixWorld(true);
    g.updateMatrixWorld(true);
    g.attach(built); // keeps the seat-space placement, now riding along with the student
    built.visible = false;
    prop = built;
  }

  // the things on the desk ride along with the student, so they stay on whichever desk they sit at
  /** @type {THREE.Object3D | null} */
  let deskItems = null;
  if (seated) {
    deskItems = new THREE.Object3D();
    deskItems.name = 'deskItems';
    deskItems.position.copy(seatSpace(DESK_ITEMS_AT));
    g.updateMatrixWorld(true);
    g.attach(deskItems);
    // (where they lie while the student sits still: world.js keeps them there whatever the student does)
    deskItems.userData.rest = { position: deskItems.position.clone(), quaternion: deskItems.quaternion.clone() };
  }

  /** @type {CharacterData} */
  const data = {
    seatOffset,
    parts: {
      head, headMark, headBall: { radius: r, centreY: cy }, arm, hand, prop, deskItems, face, armBones, armRestQ, tellPose, reactionArms, joints: J,
      hipsRest: J.Hips.position.clone(),
      mixer: { update: (dt) => stride(g, dt) },
      headForwardLocal: new THREE.Vector3(0, 0, 1),
      headRest: head.rotation.clone(),
    },
  };
  Object.assign(g.userData, data);
  return g;
}

/** How far a student bends to put their head down on the desk, and to put their face in a hand: the spine, and the head on it (radians). */
const HEAD_DOWN = { bend: 0.55, nod: 0.85 };
const FACEPALM = { bend: 0.15, nod: 0.5 };

/** Where a seated student's hands lie at rest, from the top-centre of the chair seat (see props.js). */
const REST_HANDS = {
  R: [0.17, DESK_ITEMS_AT[1] + 0.05, DESK_ITEMS_AT[2] + 0.07],
  L: [-0.17, DESK_ITEMS_AT[1] + 0.05, DESK_ITEMS_AT[2] + 0.07],
};

/* ---------------- arm poses ---------------- */

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _qb = new THREE.Quaternion();

// Cyclic-coordinate-descent IK: turns the forearm, then the upper arm, so that the wrist reaches
// `target` (world space). Runs once per pose when a character is built, not every frame.
/**
 * @param {THREE.Object3D} upper
 * @param {THREE.Object3D} lower
 * @param {THREE.Object3D} wrist
 * @param {THREE.Vector3} target
 * @param {number} [iterations]
 */
function reach(upper, lower, wrist, target, iterations = 16) {
  // start with the elbow a little bent and out from the body, so it bends the natural way
  upper.rotation.set(-0.3, 0, upper.position.x > 0 ? 0.35 : -0.35);
  lower.rotation.set(-0.9, 0, 0);
  upper.updateMatrixWorld(true);
  for (let it = 0; it < iterations; it++) {
    for (const bone of [lower, upper]) {
      bone.getWorldPosition(_a);
      wrist.getWorldPosition(_b);
      const toWrist = _b.sub(_a).normalize();
      const toTarget = _c.copy(target).sub(_a).normalize();
      _q.setFromUnitVectors(toWrist, toTarget);
      /** @type {THREE.Object3D} */ (bone.parent).getWorldQuaternion(_qp);
      bone.getWorldQuaternion(_qb);
      bone.quaternion.copy(_qp.invert().multiply(_q).multiply(_qb));
      bone.updateMatrixWorld(true);
    }
  }
}

/**
 * World-space direction the character's face points (for tests and diagnostics).
 * @param {THREE.Object3D} group
 * @param {THREE.Vector3} [target]
 */
export function headForward(group, target = new THREE.Vector3()) {
  const p = partsOf(group);
  group.updateMatrixWorld(true);
  return target.copy(p.headForwardLocal).applyQuaternion(p.head.getWorldQuaternion(_qb)).normalize();
}

/* ---------------- walking ---------------- */

/**
 * Switches a standing character between standing still and walking.
 * @param {THREE.Object3D} group
 * @param {boolean} walking
 */
export function setWalking(group, walking) {
  const data = characterData(group);
  data.walking = walking;
  if (!walking) {
    data.stride = 0;
    stride(group, 0);
  }
}

// Plays `dt` seconds of the walk: the legs swing against each other, the knees bend as each leg
// comes forward, the arms swing against the legs and the body bobs.
/**
 * @param {THREE.Object3D} group
 * @param {number} dt
 */
function stride(group, dt) {
  const data = characterData(group);
  const J = data.parts.joints;
  data.stride = data.walking ? (data.stride || 0) + dt * 7.5 : 0;
  const swing = data.walking ? Math.sin(data.stride) : 0;
  for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
    const s = swing * way;
    J['UpperLeg' + side].rotation.x = -s * 0.55;
    J['LowerLeg' + side].rotation.x = Math.max(0, -s) * 0.7 + (data.walking ? 0.1 : 0);
    J['UpperArm' + side].rotation.x = s * 0.5;
    J['LowerArm' + side].rotation.x = -0.15 - Math.max(0, s) * 0.35;
  }
  J.Hips.position.y = BODY.ankle + BODY.shin + BODY.thigh - (data.walking ? Math.abs(Math.cos(data.stride)) * 0.025 : 0);
  J.Spine.rotation.x = data.walking ? 0.06 : 0;
}

/* ---------------- body language ---------------- */

// A calm student blinks every few seconds, each on their own rhythm: how closed the eyes are
// at time t (0 open, 1 shut).
const BLINK_S = 0.16;
/**
 * @param {number} t
 * @param {number} seed
 */
function blinkAt(t, seed) {
  const every = 3.6 + (seed % 7) * 0.45;
  const into = (t + seed * 1.37) % every;
  return into < BLINK_S ? Math.sin((into / BLINK_S) * Math.PI) : 0;
}

/**
 * How a student is posed this frame. kind 'shake' is a wrong card, 'hand' is marked present,
 * 'deflated' the class groaning at a wrong guess (for `span` seconds, `age` of them gone); and
 * the rest of the class's reactions at hangman (reactions.js) last `span` seconds too, with
 * `side` the way they step out of the seat or reach (1 toward the room's +x, -1 the other way)
 * and `beat` their own time in it. 'tranced' and 'chicken' are what a hypnotist makes of them;
 * 'queasy' is what the buffet does, and 'recoil' what that does to whoever is `side` of them.
 * 'gawk' is turned round to look at one of the class (`toward`, who is `yaw` radians round from the
 * way this one faces: anticlockwise seen from above), and with `laugh`, laughing at them.
 * @typedef {{kind: 'calm' | 'shake' | 'hand' | 'active' | 'detained' | 'throwing' | 'smacked' | 'dread' | 'fried' | 'tranced' | 'chicken' | 'queasy' | 'recoil' | 'after' | 'gawk' | import('./reactions.js').Reaction, type: Behaviour | null, argueReady: boolean, age: number, span?: number, side?: number, beat?: number, standing?: boolean, moving?: boolean, lean?: number, toward?: string | null, yaw?: number, laugh?: boolean}} PoseState
 */

/**
 * How far gone a deflating student is, 0 to 1: down in the first third of a second, held, and
 * back up over the last half second of the `span`.
 * @param {number} age seconds since it began
 * @param {number} span seconds it lasts
 */
function deflation(age, span) {
  const smooth = (/** @type {number} */ k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
  return Math.min(smooth(age / 0.32), smooth((span - age) / 0.5));
}

/** @param {number} k */
function smooth(k) {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
}

/**
 * How far into a short pose a student is, 0 to 1: into it over `into` seconds, and out of it
 * again over the last `out` seconds of the `span`.
 * @param {number} age @param {number} span @param {number} into @param {number} out
 */
function inAndOut(age, span, into, out) {
  return Math.min(smooth(age / into), smooth((span - age) / out));
}

const _e = new THREE.Euler();
const _qt = new THREE.Quaternion();
const _qu = new THREE.Quaternion();

// Turns one arm bone `k` of the way from where it rests to an angle of its own: 0 is the right
// upper arm, 1 the right forearm, 2 and 3 the left.
/**
 * @param {CharacterParts} p @param {number} i
 * @param {number} x @param {number} y @param {number} z
 * @param {number} k
 * @param {boolean} [fromRest] false to turn it from wherever the pose has it already
 */
function swingArm(p, i, x, y, z, k, fromRest = true) {
  if (fromRest) p.armBones[i].quaternion.copy(p.armRestQ[i]);
  p.armBones[i].quaternion.slerp(_qt.setFromEuler(_e.set(x, y, z)), k);
}

// Both arms up over the head (`k` of the way there), a little apart.
/** @param {CharacterParts} p @param {number} k @param {number} [lift] @param {number} [apart] */
function armsUp(p, k, lift = 2.75, apart = 0.32) {
  swingArm(p, 0, -lift, 0, -apart, k);
  swingArm(p, 1, -0.12, 0, 0, k);
  swingArm(p, 2, -lift, 0, apart, k);
  swingArm(p, 3, -0.12, 0, 0, k);
}

// The arms `k` of the way from rest to a pose solved when the character was built (or to
// somewhere between two of them: `mix` of the way from the first to the second).
/** @param {CharacterParts} p @param {THREE.Quaternion[] | undefined} pose @param {number} k @param {THREE.Quaternion[]} [other] @param {number} [mix] */
function armsTo(p, pose, k, other, mix = 0) {
  if (!pose) return;
  p.armBones.forEach((b, i) => {
    _qu.copy(pose[i]);
    if (other) _qu.slerp(other[i], mix);
    b.quaternion.copy(p.armRestQ[i]).slerp(_qu, k);
  });
}

// Down onto the desk: bent forward over it, the head on the arms, eyes shut.
/** @param {CharacterParts} p @param {number} k @param {number} turned which cheek, a little */
function headOnDesk(p, k, turned) {
  p.joints.Spine.rotation.x = HEAD_DOWN.bend * k;
  p.head.rotation.x = p.headRest.x + HEAD_DOWN.nod * k;
  p.head.rotation.y = p.headRest.y + turned * 0.35 * k;
  armsTo(p, p.reactionArms?.headDesk, k);
  applyExpression(p.face, { eyeBlink_L: k, eyeBlink_R: k, mouthFrown_L: 0.8 * k, mouthFrown_R: 0.8 * k, browInnerUp: 0.7 * k });
}

/* ---------------- a pencil, thrown down ---------------- */

const PENCIL = { long: 0.2, thick: 0.011 };
const pencilMats = [new THREE.MeshStandardMaterial({ color: 0xf2b93b, roughness: 0.6 }), new THREE.MeshStandardMaterial({ color: 0xe9c9a0, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0xe5798f, roughness: 0.8 })];

function buildPencil() {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(PENCIL.thick, PENCIL.thick, PENCIL.long, 6), pencilMats[0]);
  const point = new THREE.Mesh(new THREE.ConeGeometry(PENCIL.thick, 0.03, 6), pencilMats[1]);
  point.position.y = PENCIL.long / 2 + 0.015;
  const rubber = new THREE.Mesh(new THREE.CylinderGeometry(PENCIL.thick * 1.05, PENCIL.thick * 1.05, 0.018, 6), pencilMats[2]);
  rubber.position.y = -PENCIL.long / 2 - 0.009;
  g.add(shaft, point, rubber);
  g.traverse((o) => { o.castShadow = true; });
  g.visible = false;
  return g;
}

// One in the fist and one loose: the first is seen until it is let go of, the second after.
/** @param {THREE.Object3D} group */
function pencilOf(group) {
  const data = characterData(group);
  if (!data.pencil) {
    const held = buildPencil(), loose = buildPencil();
    held.name = 'pencil-held';
    loose.name = 'pencil-thrown';
    held.position.set(0, -0.04, 0);
    held.rotation.x = Math.PI / 2;
    data.parts.joints.WristR.add(held);
    group.add(loose);
    data.pencil = { held, loose };
  }
  return data.pencil;
}

const PENCIL_UP = 0.3; // seconds the arm takes to go up with it
const PENCIL_GONE = 0.4; // ...when it leaves the hand
const PENCIL_HITS = 0.52; // ...and when it hits the desk, to skip across it and lie there
const PENCIL_LIES = 0.95;

/**
 * Where the thrown pencil is, in the character's own space: from the hand down onto the desk,
 * one skip, and still.
 * @param {THREE.Object3D} group
 * @param {THREE.Object3D} pencil
 * @param {number} age seconds since the pose began
 */
function throwPencilDown(group, pencil, age) {
  const o = characterData(group).seatOffset, [, deskY, deskZ] = DESK_ITEMS_AT;
  const top = deskY + PENCIL.thick;
  // (from the top-centre of the seat: +x the student's right, -z toward the board)
  const from = [0.2, deskY + 0.42, deskZ + 0.1], hit = [0.15, top, deskZ - 0.1], lies = [0.03, top, deskZ - 0.24];
  /** @type {number[]} */
  let at;
  let roll = 0;
  if (age < PENCIL_HITS) {
    const k = (age - PENCIL_GONE) / (PENCIL_HITS - PENCIL_GONE);
    at = from.map((v, i) => v + (hit[i] - v) * (i === 1 ? k * k : k));
    roll = 1.2 - k * 1.2;
  } else {
    const k = Math.min(1, (age - PENCIL_HITS) / (PENCIL_LIES - PENCIL_HITS));
    at = hit.map((v, i) => v + (lies[i] - v) * k);
    at[1] += 0.12 * Math.sin(Math.PI * k);
    roll = Math.sin(Math.PI * k) * 2.5;
  }
  // (the character faces the other way from the room's own +x and +z)
  pencil.position.set(-(at[0] - o.x), at[1] - o.y, -(at[2] - o.z));
  pencil.rotation.set(roll, 0.5, Math.PI / 2);
  pencil.visible = true;
}

// An arm held up: the upper arm swung forward and up by `lift` radians, the forearm bent by `bend`.
/**
 * @param {CharacterParts} p
 * @param {number} lift
 * @param {number} bend
 */
function raiseRightArm(p, lift, bend) {
  p.arm.rotation.set(-lift, 0, -0.18);
  p.armBones[1].rotation.set(-bend, 0, 0);
}

// t is the animation clock and dt the time since the last pose, both in seconds.
const SPIN_SPEED = 4.8; // radians a second
// turned to look at somebody (radians): as far round as anybody gets, and how much of it is the back
const GAWK = { most: 2.2, back: 1.25 };
const FOLD = 0.4; // radians each arm is swung in from where it rests, to bring the hands together
const _fold = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const _qa = new THREE.Quaternion(), _qb2 = new THREE.Quaternion(); // an arm as it was, and as a pose would have it
const STEP_ASIDE = 0.45; // metres from the middle of a seat to where its owner stands beside it
/**
 * @param {THREE.Object3D} group
 * @param {PoseState} state
 * @param {number} t
 * @param {number} dt
 */
export function poseCharacter(group, state, t, dt) {
  const data = characterData(group);
  const p = data.parts;
  const face = p.face;
  const showTell = state.kind === 'active';
  if (p.prop) p.prop.visible = showTell;
  animateEyes(face, state.kind === 'smacked' || state.kind === 'fried' ? 'smacked' : showTell || state.kind === 'dread' ? 'active' : 'calm', t, dt);
  const standing = !!state.standing;
  group.rotation.x = standing ? state.lean || 0 : 0;
  group.rotation.z = 0;
  // (celebrating on their feet: up out of the seat to stand beside it, and jumping there. It is
  // the hips that move, not the character: what is on their desk stays on it)
  const up = !standing && ON_THEIR_FEET.includes(/** @type {import('./reactions.js').Reaction} */ (state.kind)) ? leap(state.age || 0, state.span || 1, state.beat || 0) : null;
  const rise = up ? up.rise : 0;
  p.joints.Hips.position.copy(p.hipsRest);
  p.joints.Hips.rotation.y = 0;
  if (up) {
    // (the character faces the other way from the room's own +x)
    p.joints.Hips.position.x -= (state.side || 0) * STEP_ASIDE * rise;
    p.joints.Hips.position.y += (up.hop - (data.seatOffset.y + CHAIR.seatTop)) * rise;
  }
  if (data.pencil) data.pencil.held.visible = data.pencil.loose.visible = false;
  // legs: under the desk when seated; straight, and striding when on the move, when up
  data.stride = standing && state.moving ? (data.stride || 0) + dt * 10 : 0;
  const pace = Math.sin(data.stride);
  for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
    p.joints['UpperLeg' + side].rotation.x = standing ? -pace * way * 0.6 : (-Math.PI / 2) * (1 - rise);
    p.joints['LowerLeg' + side].rotation.x = standing ? Math.max(0, -pace * way) * 0.8 : (Math.PI / 2) * (1 - rise);
  }
  p.head.rotation.copy(p.headRest);
  p.armBones.forEach((b, i) => b.quaternion.copy(p.armRestQ[i]));
  const tellPose = p.tellPose;
  if (showTell && tellPose) p.armBones.forEach((b, i) => b.quaternion.copy(tellPose[i]));
  // (a student who is up faces wherever world.js has turned them)
  if (!standing && (state.kind !== 'active' || state.type !== 'spin')) group.rotation.y = CHAR.forwardYaw;
  // everyone breathes
  p.joints.Spine.scale.y = 1 + Math.sin(t * 1.6 + group.id) * 0.012;
  p.joints.Spine.rotation.x = 0;
  p.joints.Spine.rotation.y = 0;
  p.joints.Spine.rotation.z = 0;

  switch (state.kind) {
    case 'after': {
      // shouting after somebody who is leaving by the back of the room (chief.js): turned
      // round in the seat, over the shoulder on that `side`, half out of it, an arm flung out
      const age = state.age || 0, k = inAndOut(age, state.span || 1, 0.18, 0.4), side = state.side || 1;
      p.joints.Spine.rotation.y = side * 1.3 * k;
      p.joints.Spine.rotation.x = 0.18 * k;
      p.joints.Hips.position.y += 0.05 * k;
      p.head.rotation.y = p.headRest.y + side * 0.9 * k;
      // (the arm on that side, out level and well round behind them, and shaking)
      const arm = side > 0 ? 2 : 0;
      swingArm(p, arm, -1.5 + Math.sin(age * 15) * 0.07, 0, side * 0.9, k);
      swingArm(p, arm + 1, -0.12, 0, 0, k);
      applyExpression(face, { jawOpen: 0.75 * k, browDown_L: 0.8 * k, browDown_R: 0.8 * k, mouthFrown_L: 0.4 * k, mouthFrown_R: 0.4 * k, eyeWide_L: 0.3 * k, eyeWide_R: 0.3 * k });
      return;
    }
    case 'gawk': {
      // turned to look at one of the class, wherever they are (asides.js): round in the seat as
      // far as a back goes, and the head the rest of the way; laughing at them, or just looking
      const age = state.age || 0, k = inAndOut(age, state.span || 1, 0.3, 0.4);
      const yaw = Math.max(-GAWK.most, Math.min(GAWK.most, state.yaw || 0));
      const back = Math.max(-GAWK.back, Math.min(GAWK.back, yaw * 0.6));
      p.joints.Spine.rotation.y = back * k;
      p.head.rotation.y = p.headRest.y + (yaw - back) * k;
      if (state.laugh) {
        // (shaking with it)
        const ha = Math.sin(age * 13 + group.id);
        p.joints.Spine.rotation.x = (0.1 + ha * 0.05) * k;
        p.head.rotation.x = p.headRest.x - (0.1 + ha * 0.06) * k;
        applyExpression(face, { mouthSmile_L: k, mouthSmile_R: k, jawOpen: (0.55 + ha * 0.25) * k, eyeSquint_L: 0.7 * k, eyeSquint_R: 0.7 * k });
      } else applyExpression(face, { browDown_L: 0.7 * k, browDown_R: 0.7 * k, mouthFrown_L: 0.6 * k, mouthFrown_R: 0.6 * k, eyeSquint_L: 0.3 * k, eyeSquint_R: 0.3 * k });
      return;
    }
    case 'shake':
      p.head.rotation.y = p.headRest.y + Math.sin(t * 22) * 0.3;
      applyExpression(face, { browDown_L: 0.7, browDown_R: 0.7, mouthFrown_L: 0.6, mouthFrown_R: 0.6 });
      return;
    case 'hand':
      raiseRightArm(p, 2.85, 0.1);
      p.head.rotation.x = p.headRest.x - 0.08;
      applyExpression(face, { mouthSmile_L: 0.7, mouthSmile_R: 0.7, browInnerUp: 0.4, jawOpen: 0.25 });
      return;
    case 'throwing': {
      // state.age runs 0 to 1 as they wind up (leaning back, the arm cocked behind the head,
      // quivering at the top), then 1 to 2 as it comes through and drops
      const k = state.age;
      const back = Math.min(1, k / 0.7), ease = back * back * (3 - 2 * back);
      const through = Math.max(0, Math.min(1, (k - 1) / 0.25)), settle = Math.max(0, Math.min(1, (k - 1.4) / 0.6));
      p.joints.Spine.rotation.x = (-0.5 * ease) * (1 - through) + 0.5 * through * (1 - settle);
      // cocked: the elbow up and out to the side, the hand back by the ear, where it can be seen
      const cocked = 0.9 + 1.5 * ease + (k > 0.7 && k < 1 ? Math.sin(t * 40) * 0.05 : 0);
      raiseRightArm(p, cocked * (1 - through) + 0.9 * through * (1 - settle), 1.7 * ease * (1 - through) + 0.15 * through);
      p.arm.rotation.z = -0.18 - 0.75 * ease * (1 - through);
      p.head.rotation.x = p.headRest.x + 0.2 * ease * (1 - through);
      applyExpression(face, k < 1
        ? { mouthSmile_L: 0.9, mouthSmile_R: 0.9, eyeSquint_L: 0.6, eyeSquint_R: 0.6, browDown_L: 0.4, browDown_R: 0.4 }
        : { jawOpen: 0.6, eyeWide_L: 0.5, eyeWide_R: 0.5, mouthSmile_L: 0.6, mouthSmile_R: 0.6 });
      return;
    }
    case 'smacked':
      // the head snaps sideways and rings like a bell, the face scrunched
      p.head.rotation.y = p.headRest.y + Math.sin(t * 38) * 0.55 * Math.exp(-(state.age || 0) * 3);
      p.head.rotation.z = p.headRest.z + 0.18 * Math.sin(t * 30);
      applyExpression(face, { eyeWide_L: 1, eyeWide_R: 1, jawOpen: 0.7, browInnerUp: 0.9 });
      return;
    case 'dread':
      // a storm is gathering right overhead: looking up at it, shaking, as the hair starts to rise
      p.head.rotation.x = p.headRest.x - 0.42;
      p.head.rotation.z = p.headRest.z + Math.sin(t * 34) * 0.035;
      group.rotation.z = Math.sin(t * 41) * 0.012 * Math.min(1, (state.age || 0) * 1.5);
      applyExpression(face, { eyeWide_L: 1, eyeWide_R: 1, browInnerUp: 1, jawOpen: 0.25 + Math.min(0.5, (state.age || 0) * 0.4), mouthFrown_L: 0.6, mouthFrown_R: 0.6 });
      return;
    case 'fried': {
      // just struck: rigid, swaying, eyes spinning, coughing smoke
      const age = state.age || 0;
      p.head.rotation.z = p.headRest.z + Math.sin(t * 5) * 0.14;
      p.head.rotation.x = p.headRest.x - 0.1;
      p.armBones.forEach((b, i) => { if (i % 2 === 0) b.rotation.set(-0.9, 0, i ? 0.9 : -0.9); else b.rotation.set(-0.3, 0, 0); });
      const cough = Math.max(0, Math.sin(age * 7));
      applyExpression(face, { jawOpen: 0.25 + cough * 0.5, browInnerUp: 0.7, eyeWide_L: 0.6, eyeWide_R: 0.6 });
      return;
    }
    case 'queasy': {
      // the buffet has caught up with them: doubled over a little, both hands to the stomach,
      // shifting in the seat, and very much alarmed by it
      const k = deflation(state.age || 0, state.span || 2);
      p.joints.Spine.rotation.x = 0.26 * k + Math.sin(t * 6.5 + group.id) * 0.04 * k;
      group.rotation.z = Math.sin(t * 8.3 + group.id) * 0.045 * k;
      p.head.rotation.x = p.headRest.x + 0.12 * k;
      p.head.rotation.y = p.headRest.y + Math.sin(t * 3.1 + group.id) * 0.3 * k;
      for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
        const upper = p.joints['UpperArm' + side], lower = p.joints['LowerArm' + side];
        _qa.copy(upper.quaternion);
        upper.rotation.set(-0.3, 0, way * -0.3);
        upper.quaternion.slerpQuaternions(_qa, _qb2.copy(upper.quaternion), k);
        _qa.copy(lower.quaternion);
        lower.rotation.set(-1.7, 0, 0);
        lower.quaternion.slerpQuaternions(_qa, _qb2.copy(lower.quaternion), k);
      }
      applyExpression(face, { eyeWide_L: 0.9 * k, eyeWide_R: 0.9 * k, browInnerUp: k, mouthFrown_L: 0.7 * k, mouthFrown_R: 0.7 * k, jawOpen: 0.2 * k });
      return;
    }
    case 'recoil': {
      // the student beside them has gone off: leaning well away from it, the head turned, and a
      // hand over the nose
      const k = deflation(state.age || 0, state.span || 1.6), away = state.side || 1;
      p.joints.Spine.rotation.z = -away * 0.3 * k;
      p.head.rotation.y = p.headRest.y - away * 0.55 * k;
      p.head.rotation.x = p.headRest.x - 0.08 * k;
      const upper = p.joints.UpperArmR, lower = p.joints.LowerArmR;
      _qa.copy(upper.quaternion);
      upper.rotation.set(-1.25, 0, 0.4);
      upper.quaternion.slerpQuaternions(_qa, _qb2.copy(upper.quaternion), k);
      _qa.copy(lower.quaternion);
      lower.rotation.set(-2.15, 0, 0);
      lower.quaternion.slerpQuaternions(_qa, _qb2.copy(lower.quaternion), k);
      applyExpression(face, { browDown_L: 0.9 * k, browDown_R: 0.9 * k, eyeSquint_L: 0.8 * k, eyeSquint_R: 0.8 * k, mouthFrown_L: k, mouthFrown_R: k });
      return;
    }
    case 'tranced':
      // under: bolt upright, hands folded on the desk in front of them, eyes wide and seeing nothing
      p.joints.Spine.rotation.x = -0.05;
      p.joints.Spine.scale.y = 1;
      p.head.rotation.set(p.headRest.x - 0.05, p.headRest.y, p.headRest.z);
      if (!standing) {
        p.armBones[0].quaternion.premultiply(_fold.setFromAxisAngle(_up, FOLD));
        p.armBones[2].quaternion.premultiply(_fold.setFromAxisAngle(_up, -FOLD));
      }
      applyExpression(face, { eyeWide_L: 0.85, eyeWide_R: 0.85 });
      return;
    case 'chicken': {
      // a chicken: elbows out and flapping, hands tucked up under their arms; the head jabs
      // forward and down at the desk, twice, and then looks sharply about
      const seed = group.id * 1.7;
      const flap = Math.sin(t * 13 + seed) * 0.32;
      for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
        p.joints['UpperArm' + side].rotation.set(-0.2, 0, way * (1.05 + flap));
        p.joints['LowerArm' + side].rotation.set(-2.4, 0, 0);
      }
      const beat = (t * 1.3 + seed) % 1;
      const peck = beat < 0.5 ? Math.max(0, Math.sin(beat * 4 * Math.PI)) : 0;
      p.head.rotation.x = p.headRest.x + peck * (standing ? 0.45 : 0.8);
      p.head.rotation.y = p.headRest.y + (beat >= 0.5 ? Math.sin((beat - 0.5) * 4 * Math.PI) * 0.5 : 0);
      p.joints.Spine.rotation.x = peck * (standing ? 0.25 : 0.45);
      applyExpression(face, { eyeWide_L: 0.8, eyeWide_R: 0.8, jawOpen: 0.15 + peck * 0.5 });
      return;
    }
    case 'detained': {
      // in timeout, and crying about it: bent over, face in their hands, shoulders going with each sob
      const sob = Math.max(0, Math.sin(t * 7.5 + group.id)) ** 2;
      p.head.rotation.x = p.headRest.x + 0.38 + sob * 0.07;
      p.joints.Spine.rotation.x = 0.2 + sob * 0.06;
      for (const [side, way] of /** @type {[string, number][]} */ ([['L', 1], ['R', -1]])) {
        p.joints['UpperArm' + side].rotation.set(-1.2 - sob * 0.05, 0, way * -0.42);
        p.joints['LowerArm' + side].rotation.set(-2.05, 0, 0);
      }
      applyExpression(face, { mouthFrown_L: 0.9, mouthFrown_R: 0.9, browInnerUp: 0.9, eyeSquint_L: 0.8, eyeSquint_R: 0.8, eyeBlink_L: 0.7, eyeBlink_R: 0.7, jawOpen: 0.25 + sob * 0.25 });
      return;
    }
    case 'deflated': {
      // a wrong guess at hangman: the air goes out of them. Shoulders and head drop and they
      // slide back in the chair, stay slumped while the groan lasts, and sit up again at the end
      const k = deflation(state.age || 0, state.span || 1.5);
      // (the spine sinks and tips back against the chair; the chin goes down onto the chest)
      p.head.rotation.x = p.headRest.x + 0.72 * k;
      p.head.rotation.z = p.headRest.z + Math.sin(group.id * 2.1) * 0.14 * k;
      p.joints.Spine.rotation.x = -0.14 * k;
      p.joints.Spine.scale.y *= 1 - 0.08 * k;
      applyExpression(face, { mouthFrown_L: 0.9 * k, mouthFrown_R: 0.9 * k, browInnerUp: 0.9 * k, eyeLookDown_L: 0.7 * k, eyeLookDown_R: 0.7 * k, jawOpen: 0.35 * k * Math.max(0, 1 - (state.age || 0) / 0.9) });
      return;
    }
    case 'headDesk':
      // ...or right down onto the desk with it
      headOnDesk(p, deflation(state.age || 0, state.span || 1.5), Math.sin(group.id * 2.1) > 0 ? 1 : -1);
      return;
    case 'facepalm': {
      // ...or a face in a hand, and a slow shake of the head inside it
      const k = deflation(state.age || 0, state.span || 1.5);
      p.joints.Spine.rotation.x = FACEPALM.bend * k;
      p.head.rotation.x = p.headRest.x + FACEPALM.nod * k;
      armsTo(p, p.reactionArms?.facepalm, k);
      applyExpression(face, { eyeBlink_L: k, eyeBlink_R: k, mouthFrown_L: 0.9 * k, mouthFrown_R: 0.9 * k, browDown_L: 0.5 * k, browDown_R: 0.5 * k });
      return;
    }
    case 'despair': {
      // ...or both arms thrown up at the ceiling, and the head back to ask it why; then (when
      // the game is lost, and it goes on) they drop, and the head with them
      const age = state.age || 0, span = state.span || 1.5;
      const held = span > 3 ? 1.9 : span;
      const sunk = smooth((age - held) / 0.5) * smooth((span - age) / 0.5);
      const k = inAndOut(age, span, 0.22, 0.4) * (1 - smooth((age - held) / 0.5));
      armsUp(p, k, 2.45 + Math.sin(t * 17 + group.id) * 0.05, 0.75);
      p.head.rotation.x = p.headRest.x - 0.5 * k + 0.6 * sunk;
      p.joints.Spine.rotation.x = -0.12 * k - 0.12 * sunk;
      applyExpression(face, { jawOpen: 0.65 * k, browInnerUp: Math.max(k, sunk), mouthFrown_L: 0.8 * Math.max(k, sunk), mouthFrown_R: 0.8 * Math.max(k, sunk), eyeSquint_L: 0.5 * k, eyeSquint_R: 0.5 * k, eyeLookDown_L: 0.7 * sunk, eyeLookDown_R: 0.7 * sunk });
      return;
    }
    case 'pencilDown': {
      // the game is lost: the pencil goes up in a fist, is thrown down onto the desk, and the head follows it
      const age = state.age || 0, pencil = pencilOf(group);
      const raised = smooth(age / PENCIL_UP), down = smooth((age - PENCIL_UP) / (PENCIL_HITS - PENCIL_UP - 0.04));
      const lying = deflation(Math.max(0, age - 0.6), Math.max(0.9, (state.span || 1.5) - 0.6));
      headOnDesk(p, lying, -1);
      if (lying < 1) {
        // (the arm: up by the ear, and whipped down at the desk)
        swingArm(p, 0, -(2.5 * raised - 1.6 * down), 0, -0.2, 1 - lying, false);
        swingArm(p, 1, -(1.2 * raised - 0.9 * down), 0, 0, 1 - lying, false);
        applyExpression(face, { browDown_L: 0.9, browDown_R: 0.9, mouthFrown_L: 0.9, mouthFrown_R: 0.9, jawOpen: 0.4 * (1 - lying), eyeBlink_L: lying, eyeBlink_R: lying });
      }
      if (age < PENCIL_GONE) pencil.held.visible = true;
      else throwPencilDown(group, pencil.loose, age);
      return;
    }
    case 'pump': {
      // a right letter: "yes!" (a fist up by the ear, pulled down hard, and again)
      const age = state.age || 0, k = inAndOut(age, state.span || 1, 0.14, 0.25);
      const pull = 0.5 - 0.5 * Math.cos(age * 13);
      swingArm(p, 0, -(2.3 - 0.95 * pull), 0, -0.25, k);
      swingArm(p, 1, -(1.6 + 0.6 * pull), 0, 0, k);
      p.head.rotation.x = p.headRest.x - 0.1 * k;
      p.joints.Spine.rotation.x = -0.06 * k;
      applyExpression(face, { mouthSmile_L: 0.9 * k, mouthSmile_R: 0.9 * k, eyeSquint_L: 0.5 * k, eyeSquint_R: 0.5 * k, jawOpen: 0.45 * k, browDown_L: 0.2 * k, browDown_R: 0.2 * k });
      return;
    }
    case 'bounce': {
      // ...or a bounce in the seat, both fists going
      const age = state.age || 0, k = inAndOut(age, state.span || 1, 0.12, 0.22);
      const air = Math.abs(Math.sin(age * 9.5));
      p.joints.Hips.position.y += 0.055 * air * k;
      for (const [i, way] of [[0, -1], [2, 1]]) {
        swingArm(p, i, -(1.45 + 0.3 * air), 0, way * 0.45, k);
        swingArm(p, i + 1, -1.95, 0, 0, k);
      }
      p.head.rotation.z = p.headRest.z + Math.sin(age * 9.5) * 0.09 * k;
      applyExpression(face, { mouthSmile_L: k, mouthSmile_R: k, jawOpen: 0.5 * k, eyeWide_L: 0.3 * k, eyeWide_R: 0.3 * k, browInnerUp: 0.3 * k });
      return;
    }
    case 'clap': {
      // ...or clapping, quick and small, in front of the chest
      const age = state.age || 0, k = inAndOut(age, state.span || 1, 0.14, 0.22);
      armsTo(p, p.reactionArms?.clapApart, k, p.reactionArms?.clapTogether, 0.5 + 0.5 * Math.sin(age * 24));
      p.head.rotation.x = p.headRest.x - 0.06 * k;
      applyExpression(face, { mouthSmile_L: 0.9 * k, mouthSmile_R: 0.9 * k, jawOpen: 0.3 * k, browInnerUp: 0.3 * k });
      return;
    }
    case 'handsUp': {
      // both hands up where they sit, and held there (what a jump is when less motion is wanted)
      const k = inAndOut(state.age || 0, state.span || 1, 0.3, 0.4);
      armsUp(p, k);
      p.head.rotation.x = p.headRest.x - 0.08 * k;
      applyExpression(face, { mouthSmile_L: 0.9 * k, mouthSmile_R: 0.9 * k, jawOpen: 0.35 * k, browInnerUp: 0.4 * k });
      return;
    }
    case 'jump': {
      // the word is solved: out of the seat, arms up, jumping
      const age = state.age || 0;
      armsUp(p, rise, 2.75 + Math.sin(age * 11 + group.id) * 0.14, 0.34 + Math.sin(age * 7 + group.id) * 0.1);
      p.head.rotation.x = p.headRest.x - 0.16 * rise;
      p.joints.Spine.rotation.x = -0.05 * rise;
      p.joints.Hips.rotation.y = Math.sin(age * 5 + group.id) * 0.22 * rise;
      applyExpression(face, { mouthSmile_L: rise, mouthSmile_R: rise, jawOpen: 0.7 * rise, eyeWide_L: 0.3 * rise, eyeWide_R: 0.3 * rise, browInnerUp: 0.4 * rise });
      return;
    }
    case 'highFive': {
      // ...and for two neighbours, a high five across the aisle between them: half turned to each
      // other, the near arm swung out and up to meet the other's (at `beat` seconds, and again later)
      const age = state.age || 0, side = state.side || 1, beat = state.beat || 1;
      const slap = (/** @type {number} */ at) => Math.min(smooth((age - (at - 0.2)) / 0.2), 1 - smooth((age - at - 0.1) / 0.3));
      const again = beat + 1.5 < (state.span || 0) - 1 ? slap(beat + 1.5) : 0;
      const meet = Math.max(0, slap(beat), again) * rise;
      armsUp(p, rise, 2.75, 0.34);
      // (the room's +x is the character's own right: the arm on that side, or the other)
      const near = side > 0 ? 0 : 2, way = side > 0 ? -1 : 1;
      p.armBones[near].quaternion.slerp(_qt.setFromEuler(_e.set(0.8, 0, way * (Math.PI / 2 + 0.45))), meet);
      p.joints.Hips.rotation.y = -side * 0.5 * rise;
      p.head.rotation.y = p.headRest.y - side * 0.35 * rise;
      p.head.rotation.x = p.headRest.x - 0.1 * rise;
      applyExpression(face, { mouthSmile_L: rise, mouthSmile_R: rise, jawOpen: 0.6 * rise, eyeSquint_L: 0.3 * rise, eyeSquint_R: 0.3 * rise });
      return;
    }
    case 'active':
      break;
    default: {
      const blink = blinkAt(t, group.id);
      // a calm student looks about a little
      p.head.rotation.y = p.headRest.y + Math.sin(t * 0.5 + group.id * 1.3) * 0.1;
      applyExpression(face, blink ? { eyeBlink_L: blink, eyeBlink_R: blink } : null);
      return;
    }
  }

  switch (state.type) {
    case 'tip':
      if (!standing) group.rotation.x = -0.16;
      applyExpression(face, { browDown_L: 0.3, browDown_R: 0.3, mouthLeft: 0.6, mouthSmile_L: 0.5, mouthSmile_R: 0.5 });
      break;
    case 'spin':
      data.spinYaw = (data.spinYaw || 0) + SPIN_SPEED * dt;
      if (!standing) group.rotation.y = CHAR.forwardYaw + data.spinYaw;
      applyExpression(face, { mouthSmile_L: 0.9, mouthSmile_R: 0.9, jawOpen: 0.4, eyeWide_L: 0.3, eyeWide_R: 0.3 });
      break;
    case 'sleep':
      p.head.rotation.x = p.headRest.x - 0.32 + Math.sin(t * 2.4) * 0.06;
      applyExpression(face, { eyeBlink_L: 1, eyeBlink_R: 1, jawOpen: 0.3 + Math.sin(t * 2.4) * 0.12 });
      break;
    case 'phone':
    case 'notes':
      // head bowed over the desk (+x pitches the head forward and down)
      p.head.rotation.x = p.headRest.x + 0.42 + Math.sin(t * 1.7) * 0.03;
      applyExpression(face, { eyeLookDown_L: 0.7, eyeLookDown_R: 0.7, mouthSmile_L: 0.5, mouthSmile_R: 0.5 });
      break;
    case 'snack':
      p.head.rotation.x = p.headRest.x + Math.sin(t * 5) * 0.12;
      applyExpression(face, { jawOpen: 0.3 + Math.sin(t * 5) * 0.25, mouthSmile_L: 0.3, mouthSmile_R: 0.3 });
      break;
    case 'argue':
      if (!state.argueReady) raiseRightArm(p, 1.9, 1.3 + Math.sin(t * 9) * 0.25);
      p.head.rotation.y = p.headRest.y + (state.argueReady ? 0 : Math.sin(t * 9) * 0.12);
      applyExpression(face, state.argueReady
        ? { browInnerUp: 0.4, jawOpen: 0.05 }
        : { browDown_L: 0.8, browDown_R: 0.8, jawOpen: 0.45 + Math.sin(t * 12) * 0.25 });
      break;
    case 'plane':
      p.head.rotation.x = p.headRest.x + 0.3;
      applyExpression(face, { mouthSmile_L: 0.8, mouthSmile_R: 0.4, eyeSquint_L: 0.4 });
      break;
  }
}

/* ---------------- struck by lightning ---------------- */

const boneMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.4, 4) });
const socketMat = new THREE.MeshBasicMaterial({ color: 0x05060a });
const sootMat = new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 1 });

/**
 * One small thing in each of the materials a strike puts on a character (bone, the dark of a
 * socket, soot), to be drawn once ahead of time: a material's shader is built the first time
 * something wearing it is drawn, and that is better done before the bolt than under it
 * (lightning.js). Nothing of it can be seen.
 */
export function struckSamples() {
  const samples = new THREE.Group();
  const speck = new THREE.BoxGeometry(1, 1, 1);
  for (const material of [boneMat, socketMat, sootMat]) {
    const mesh = new THREE.Mesh(speck, material);
    mesh.scale.setScalar(1e-5);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    samples.add(mesh);
  }
  return samples;
}

/**
 * What a character needs for the lightning gag, made the first time they are struck.
 * @typedef {object} Struck
 * @property {THREE.Mesh[]} body every solid part of the character, as built
 * @property {THREE.Material[]} dressed their own materials, in the same order
 * @property {THREE.Mesh[]} bones the skeleton, hidden until the flash
 */

/** @param {THREE.Object3D} group */
function struckParts(group) {
  if (group.userData.struck) return /** @type {Struck} */ (group.userData.struck);
  const p = partsOf(group), J = p.joints, B = BODY;
  /** @type {THREE.Mesh[]} */
  const body = [];
  J.Hips.traverse((o) => { if (/** @type {THREE.Mesh} */ (o).isMesh) body.push(/** @type {THREE.Mesh} */ (o)); });
  /** @type {THREE.Mesh[]} */
  const bones = [];
  /** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo */
  const bone = (parent, geo, material = boneMat) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.visible = false;
    parent.add(mesh);
    bones.push(mesh);
    return mesh;
  };
  for (const side of ['L', 'R']) {
    bone(J['UpperLeg' + side], limb(0.016, B.thigh));
    bone(J['LowerLeg' + side], limb(0.014, B.shin));
    bone(J['Foot' + side], new THREE.BoxGeometry(0.05, 0.02, 0.14).translate(0, -B.ankle + 0.03, 0.05));
    bone(J['UpperArm' + side], limb(0.013, B.upperArm));
    bone(J['LowerArm' + side], limb(0.011, B.foreArm));
    bone(J['Wrist' + side], new THREE.SphereGeometry(0.03, 8, 6).translate(0, -0.025, 0));
  }
  // pelvis, spine, shoulders and a cage of ribs
  bone(J.Hips, new THREE.TorusGeometry(0.075, 0.016, 6, 14).rotateX(Math.PI / 2).translate(0, 0.02, 0));
  bone(J.Spine, new THREE.CylinderGeometry(0.014, 0.014, B.torso + B.neck, 6).translate(0, (B.torso + B.neck) / 2, 0));
  bone(J.Spine, new THREE.CylinderGeometry(0.012, 0.012, B.shoulder * 2, 6).rotateZ(Math.PI / 2).translate(0, B.torso - 0.045, 0));
  for (let i = 0; i < 4; i++) bone(J.Spine, new THREE.TorusGeometry(0.1 - i * 0.008, 0.009, 5, 14).rotateX(Math.PI / 2).translate(0, B.torso * (0.42 + i * 0.13), 0).scale(1, 1, 0.75));
  // the skull: sockets, a nose hole and a grin of teeth
  const r = p.headBall.radius, cy = p.headBall.centreY;
  bone(J.Head, new THREE.SphereGeometry(r * 0.82, 16, 12).scale(1, 1.02, 1).translate(0, cy + r * 0.08, 0));
  bone(J.Head, new THREE.BoxGeometry(r * 0.8, r * 0.36, r * 0.7).translate(0, cy - r * 0.62, r * 0.25));
  for (const side of [-1, 1]) bone(J.Head, new THREE.SphereGeometry(r * 0.2, 10, 8).translate(side * r * 0.32, cy + r * 0.12, r * 0.68), socketMat);
  bone(J.Head, new THREE.ConeGeometry(r * 0.07, r * 0.14, 3).translate(0, cy - r * 0.18, r * 0.8), socketMat);
  for (let i = -3; i <= 3; i++) bone(J.Head, new THREE.BoxGeometry(r * 0.012, r * 0.2, r * 0.02).translate(i * r * 0.1, cy - r * 0.55, r * 0.61), socketMat);
  /** @type {Struck} */
  const struck = { body, dressed: body.map((m) => /** @type {THREE.Material} */ (m.material)), bones };
  group.userData.struck = struck;
  return struck;
}

/**
 * The flash of a strike: the character shows as their skeleton (true), or as themselves again.
 * @param {THREE.Object3D} group
 * @param {boolean} on
 */
export function setXray(group, on) {
  const s = struckParts(group);
  for (const m of s.body) m.visible = !on;
  for (const m of s.bones) m.visible = on;
}

/**
 * Afterwards: scorched black from head to foot (only the eyes still white), or cleaned up again.
 * @param {THREE.Object3D} group
 * @param {boolean} on
 */
export function setSooty(group, on) {
  const s = struckParts(group);
  const eyes = new Set();
  for (const eye of partsOf(group).face.eyes) eye.group.traverse((o) => { if (o !== eye.lid) eyes.add(o); });
  s.body.forEach((m, i) => { m.material = on && !eyes.has(m) ? sootMat : s.dressed[i]; });
}

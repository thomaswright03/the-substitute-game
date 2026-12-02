// What is going on outside the windows: a protest. A very large one. Every one of the people at
// it is a man, every other one has a sign, and the cause is period cramps, which they are
// against. Nobody in the classroom mentions it.
//
// The crowd is drawn cheaply: a handful of meshes drawn once for each man (instancing), the
// signs all cut from one sheet of slogans, and the whole lot bobbing in three groups, so that
// nothing has to be moved one figure at a time.
//
// And when Triple T is in the house (triplet.js), he is out here as well. Every man of them
// becomes him: the signs are gone, the chanting stops, there is a bat in every hand, and every
// pair of eyes is on the teacher.
//
// And they can be shot, by a teacher with a pistol and a window open (gun.js): the man who is hit
// drops where he stands, flat on his back, and lies there for the rest of the period.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import './three-setup.js';
import { ROOM } from './data.js';
import { canvasTexture, redrawTexture, seeded } from './textures.js';
import { lookup, onLanguageChange, t } from './strings.js';
import { meetsUpright } from './sightline.js';

const ROWS = 8; // deep
const FIRST_ROW = ROOM.halfWidth + 1.7; // metres: just beyond the wall
const ROW_GAP = 0.78;
const ALONG = [-8.4, 8.4]; // the length of the school wall they stand along
const SPACING = 0.6;
const GROUPS = 3; // the crowd bobs in this many groups, out of step with each other
const SHEET = { cols: 2, rows: 6 }; // the sheet the signs are cut from
const BANNER_Y = 2.42; // metres up: over their heads
const ARMED_AT = 1.0; // how far along the wall the man with the pistol stands: in front of the third window from the board
const HEAD_TOP = 1.77; // metres to the top of a man's head, for one of ordinary height (`tall` 1)
const ACROSS = 0.42; // ...and how wide he is, for a bullet's purposes
const DROP = 0.4; // seconds a man who has been shot takes to go down
const LYING = 0.19; // metres the middle of him is off the ground, flat on his back

const SKIN = [0xf1c9a5, 0xe0ac7e, 0xc68642, 0x8d5524, 0x5c3a21, 0xf6d6bd];
// (no pink and no purple out there: not on a shirt, a card or in the ink)
const SHIRTS = [0x2f6fb5, 0xd9482b, 0x3d9b54, 0xf2b93b, 0x6b8f3a, 0xe9e6dc, 0x2b2d31, 0x1f8a8a, 0x8fb3c9, 0x8a6a1f, 0x4a6fa5, 0xb5651d];
const TROUSERS = [0x2b3a55, 0x3b3b3b, 0x5a4a3a, 0x6b6f76, 0x1d2a3a];
const HAIR = [0x2a1d14, 0x4a3221, 0x6b4a2b, 0x111111, 0x9a9a9a, 0xb5892f, 0xd9d9d9];

/** Everything out there that is drawn in flat colour, and how bright each was made. @type {{material: THREE.MeshBasicMaterial, colour: THREE.Color}[]} */
const paints = [];
/**
 * @typedef {{x: number, z: number, tall: number, group: number, sign: boolean, fist: boolean, beard: boolean, bald: boolean, cap: boolean, armed?: boolean, down?: number, parts?: {mesh: THREE.InstancedMesh, index: number, base: THREE.Matrix4}[], card?: {geometry: THREE.BufferGeometry, first: number}}} Man
 *   (`down`: seconds since he was shot, when he has been; `parts`: each mesh he is drawn in, which of its copies is his, and how it stands; `card`: his sign's four corners in his group's sheet of them)
 * @typedef {object} Band one of the groups the crowd moves in
 * @property {THREE.Group} group
 * @property {THREE.Group} people the men, and their signs
 * @property {THREE.Object3D} signs
 * @property {THREE.Group} logs what they turn into
 * @property {THREE.InstancedMesh[]} logMeshes
 * @property {Man[]} men
 * @property {number} phase
 * @property {{x: number, z: number} | null} faced where the logs were last turned to look
 */
/** @type {Band[]} */
const groups = [];
/** @type {Man[]} every man out there */
const everyone = [];
/** @type {Man[]} ...and those of them who have been shot */
const fallen = [];
/** @type {THREE.Group | null} */
let root = null;
/** @type {THREE.Mesh | null} */
let banner = null;
let time = 0;
let light = 1;

// Triple T, out here: what the crowd is made of once it has turned.
const WOODS = [0x9a6a3c, 0x8a5c33, 0xa87646, 0x7d532e];
const EMBER = new THREE.Color(0.1, 0.02, 0.016); // all the light there is on them in the dark: their own eyes
const DAY = new THREE.Color(1, 1, 1);
const wooden = new THREE.MeshBasicMaterial({ color: 0xffffff });
const coals = new THREE.MeshBasicMaterial({ color: 0xff0000 });
/** How many of the groups have turned, how brightly their eyes burn, and who they are looking at. */
const haunting = { turned: 0, eyes: 1, x: 0, z: 0 };
const dummy = new THREE.Object3D();
const colour = new THREE.Color();

/** A flat colour that the dark can still put out (see setProtestLight). @param {THREE.MeshBasicMaterialParameters} options */
function paint(options) {
  const material = new THREE.MeshBasicMaterial(options);
  paints.push({ material, colour: material.color.clone() });
  return material;
}

/** @returns {string[]} what the signs say, in the current language */
function slogans() {
  const list = lookup('protest.signs');
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

/**
 * Text broken over as many lines as it needs to fit a width.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 */
function wrapped(ctx, text, maxWidth) {
  /** @type {string[]} */
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? line + ' ' + word : word;
    if (line && ctx.measureText(longer).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  if (line) lines.push(line);
  return lines;
}

// Every slogan, each on its own piece of card: hand-lettered, in whatever marker was to hand.
function sheetTexture() {
  const INKS = ['#c8341f', '#1d2a3a', '#1f6f3b', '#3a3a3a', '#b3541e', '#0f4c81'];
  const CARDS = ['#fffdf5', '#fff3a8', '#ffe9c7', '#e3f4ff', '#f1ffe0', '#ffffff'];
  return canvasTexture((ctx, w, h) => {
    const cw = w / SHEET.cols, ch = h / SHEET.rows;
    const lines = slogans();
    for (let i = 0; i < SHEET.cols * SHEET.rows; i++) {
      const x = (i % SHEET.cols) * cw, y = Math.floor(i / SHEET.cols) * ch;
      ctx.fillStyle = CARDS[i % CARDS.length];
      ctx.fillRect(x, y, cw, ch);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 3, y + 3, cw - 6, ch - 6);
      const text = lines[i % Math.max(1, lines.length)] || '';
      ctx.fillStyle = INKS[i % INKS.length];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // the biggest lettering that fits the card
      for (let size = 64; size >= 22; size -= 4) {
        ctx.font = '700 ' + size + 'px Fredoka, sans-serif';
        const fitted = wrapped(ctx, text, cw - 44);
        if (fitted.length * size * 1.08 <= ch - 30 && fitted.every((line) => ctx.measureText(line).width <= cw - 40)) {
          fitted.forEach((line, n) => ctx.fillText(line, x + cw / 2, y + ch / 2 + (n - (fitted.length - 1) / 2) * size * 1.08));
          break;
        }
      }
    }
  }, 1024, 1536);
}

function bannerTexture() {
  return canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#fffdf5';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c8341f';
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 14, w, 14);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = t('protest.banner');
    let size = 150;
    ctx.font = '700 ' + size + 'px Fredoka, sans-serif';
    const wide = ctx.measureText(text).width;
    if (wide > w - 80) size = Math.floor(size * (w - 80) / wide);
    ctx.font = '700 ' + size + 'px Fredoka, sans-serif';
    ctx.fillText(text, w / 2, h / 2 + 4);
  }, 2048, 256);
}

/**
 * One card off the sheet, on its stick: the card's face is toward the school.
 * @param {number} which
 * @param {number} x
 * @param {number} y the middle of the card
 * @param {number} z
 * @param {number} tilt
 */
function signGeometry(which, x, y, z, tilt) {
  const card = new THREE.PlaneGeometry(0.86, 0.6);
  const uv = card.attributes.uv;
  const col = which % SHEET.cols, row = Math.floor(which / SHEET.cols) % SHEET.rows;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (col + uv.getX(i)) / SHEET.cols, 1 - (row + 1 - uv.getY(i)) / SHEET.rows);
  }
  const place = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, -Math.PI / 2, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
  return card.applyMatrix4(place);
}

// A log on legs, the same as the one who comes through the door (triplet.js), with the bat up.
function logParts() {
  const sides = [-1, 1];
  return {
    wood: mergeGeometries([
      new THREE.CylinderGeometry(0.2, 0.23, 0.95, 14).translate(0, 1.0, 0),
      new THREE.SphereGeometry(0.2, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.475, 0),
    ]),
    face: new THREE.SphereGeometry(0.17, 14, 10).scale(1, 1.25, 0.6).translate(0, 1.2, 0.09),
    eyes: mergeGeometries(sides.map((side) => new THREE.SphereGeometry(0.052, 10, 8).translate(side * 0.07, 1.27, 0.19))),
    limbs: mergeGeometries([
      ...sides.map((side) => new THREE.CapsuleGeometry(0.03, 0.46, 4, 6).translate(side * 0.09, 0.3, 0)),
      ...sides.map((side) => new THREE.CapsuleGeometry(0.045, 0.1, 4, 6).rotateX(Math.PI / 2).translate(side * 0.09, 0.03, 0.04)),
      ...sides.map((side) => new THREE.SphereGeometry(0.024, 8, 6).translate(side * 0.07, 1.27, 0.235)),
      new THREE.BoxGeometry(0.07, 0.014, 0.02).translate(0, 1.12, 0.2),
      new THREE.CapsuleGeometry(0.026, 0.42, 4, 6).translate(0, -0.22, 0).rotateZ(-0.25).translate(-0.22, 1.2, 0),
      new THREE.CapsuleGeometry(0.026, 0.42, 4, 6).translate(0, 0.22, 0).rotateZ(-0.2).translate(0.22, 1.2, 0),
    ]),
    bat: new THREE.CylinderGeometry(0.055, 0.022, 0.8, 10).translate(0, 0.36, 0).rotateX(-0.35).translate(0.31, 1.65, 0),
  };
}

/** Turns a group's logs to face whoever they are watching. @param {Band} g */
function faceLogs(g) {
  g.men.forEach((m, i) => {
    dummy.position.set(m.x, 0, m.z);
    dummy.rotation.set(0, Math.atan2(haunting.x - m.x, haunting.z - m.z), 0);
    // (a man who was shot is not there to turn into anybody)
    dummy.scale.setScalar(m.down === undefined ? m.tall * 1.06 : 0);
    dummy.updateMatrix();
    for (const mesh of g.logMeshes) mesh.setMatrixAt(i, dummy.matrix);
  });
  for (const mesh of g.logMeshes) mesh.instanceMatrix.needsUpdate = true;
  g.faced = { x: haunting.x, z: haunting.z };
}

// What the dark leaves of them: the men go out with the daylight, the logs are lit by their eyes.
function repaint() {
  for (const { material, colour: was } of paints) material.color.copy(was).multiplyScalar(light);
  wooden.color.copy(EMBER).multiplyScalar(haunting.eyes).lerp(DAY, light);
  coals.color.setRGB(haunting.eyes, 0, 0);
}

/**
 * Builds the protest outside the windows.
 * @param {THREE.Scene} scene
 */
export function buildProtest(scene) {
  const rnd = seeded(204);
  /** @param {number[]} from */
  const pick = (from) => from[Math.floor(rnd() * from.length)];
  root = new THREE.Group();
  root.name = 'protest';
  const logs = logParts();

  // the ground they are standing on (the painted view starts well behind them)
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 40), paint({ color: 0x6fae4f }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(ROOM.halfWidth + 4.75, -0.03, 0);
  root.add(grass);

  // who is here: rows of men along the wall, as far back as the eye can make out
  /** @type {Man[]} */
  const men = [];
  for (let row = 0; row < ROWS; row++) {
    for (let z = ALONG[0] + (row % 2) * SPACING / 2; z <= ALONG[1]; z += SPACING) {
      const sign = rnd() < 0.42;
      men.push({
        x: FIRST_ROW + row * ROW_GAP + (rnd() - 0.5) * 0.25, z: z + (rnd() - 0.5) * 0.22, tall: 0.92 + rnd() * 0.18,
        group: Math.floor(rnd() * GROUPS), sign, fist: !sign && rnd() < 0.5, beard: rnd() < 0.5, bald: rnd() < 0.22, cap: rnd() < 0.2,
      });
    }
  }

  // one of them, in the front row and in plain sight through a window, has a pistol in his raised
  // hand where the others have a sign or a fist (gun.js puts it there, and has the teacher ask for it)
  everyone.push(...men);
  const armed = men.filter((m) => m.x < FIRST_ROW + ROW_GAP / 2).reduce((best, m) => (Math.abs(m.z - ARMED_AT) < Math.abs(best.z - ARMED_AT) ? m : best));
  Object.assign(armed, { armed: true, sign: false, fist: true });

  const crowd = paint({ color: 0xffffff });
  const parts = {
    legs: new THREE.BoxGeometry(0.3, 0.8, 0.22).translate(0, 0.4, 0),
    torso: new THREE.CapsuleGeometry(0.2, 0.34, 4, 10).translate(0, 1.12, 0),
    head: new THREE.SphereGeometry(0.15, 14, 10).translate(0, 1.62, 0),
    hair: new THREE.SphereGeometry(0.158, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52).translate(0, 1.63, -0.012),
    cap: new THREE.CylinderGeometry(0.16, 0.165, 0.09, 14).translate(0, 1.73, 0),
    beard: new THREE.SphereGeometry(0.152, 14, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45).translate(0, 1.61, 0.022),
    arm: new THREE.CapsuleGeometry(0.05, 0.5, 4, 8).translate(0, 1.62, 0),
    // two eyes and a mouth, open: every one of them is shouting
    face: mergeGeometries([
      new THREE.SphereGeometry(0.022, 8, 6).translate(-0.055, 1.655, 0.135),
      new THREE.SphereGeometry(0.022, 8, 6).translate(0.055, 1.655, 0.135),
      new THREE.SphereGeometry(0.04, 10, 8).scale(1, 0.8, 0.5).translate(0, 1.565, 0.14),
    ]),
    stick: new THREE.BoxGeometry(0.03, 1.05, 0.03).translate(0, 2.1, 0),
  };
  const sheet = sheetTexture();
  const cards = paint({ map: sheet, side: THREE.FrontSide });
  const backs = paint({ color: 0xf2ead8, side: THREE.BackSide });

  for (let g = 0; g < GROUPS; g++) {
    const mine = men.filter((m) => m.group === g);
    const group = new THREE.Group();
    const people = new THREE.Group();
    /**
     * One mesh drawn for each of `who`.
     * @param {THREE.BufferGeometry} geometry
     * @param {Man[]} who
     * @param {(m: Man) => number} tint
     * @param {(m: Man) => void} [pose]
     */
    const each = (geometry, who, tint, pose) => {
      if (!who.length) return;
      const mesh = new THREE.InstancedMesh(geometry, crowd, who.length);
      who.forEach((m, i) => {
        dummy.position.set(m.x, 0, m.z);
        dummy.rotation.set(0, -Math.PI / 2, 0); // facing the school
        dummy.scale.set(1, m.tall, 1);
        if (pose) pose(m);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, colour.setHex(tint(m)));
        (m.parts || (m.parts = [])).push({ mesh, index: i, base: dummy.matrix.clone() });
      });
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      mesh.userData.noAO = true;
      people.add(mesh);
    };
    /** @type {Map<Man, {skin: number, shirt: number, hair: number, trousers: number}>} */
    const looks = new Map(mine.map((m) => [m, { skin: pick(SKIN), shirt: pick(SHIRTS), hair: pick(HAIR), trousers: pick(TROUSERS) }]));
    /** @param {Man} m */
    const look = (m) => /** @type {{skin: number, shirt: number, hair: number, trousers: number}} */ (looks.get(m));
    each(parts.legs, mine, (m) => look(m).trousers);
    each(parts.torso, mine, (m) => look(m).shirt);
    each(parts.head, mine, (m) => look(m).skin);
    each(parts.hair, mine.filter((m) => !m.bald && !m.cap), (m) => look(m).hair);
    each(parts.cap, mine.filter((m) => m.cap), (m) => look(m).shirt);
    each(parts.beard, mine.filter((m) => m.beard), (m) => look(m).hair);
    each(parts.face, mine, () => 0x1a1210);
    // an arm up: holding the stick of a sign, or just a fist
    each(parts.arm, mine.filter((m) => m.sign || m.fist), (m) => look(m).shirt, (m) => {
      dummy.position.z += 0.24;
      // (a fist is shaken at the school; a sign, or a pistol, is held straight up)
      dummy.rotation.x = m.sign || m.armed ? 0 : 0.25;
    });
    each(parts.stick, mine.filter((m) => m.sign), () => 0xb08a5c, () => { dummy.position.z += 0.24; });

    // their signs: all of this group's cut from the one sheet, and waved together
    const holders = mine.filter((m) => m.sign);
    const signs = new THREE.Group();
    if (holders.length) {
      const made = holders.map((m) => signGeometry(Math.floor(rnd() * SHEET.cols * SHEET.rows), m.x - 0.02, 2.45 * m.tall + 0.25, m.z + 0.24, (rnd() - 0.5) * 0.3));
      const geometry = mergeGeometries(made);
      // (each card is four corners of it, in the order of the men who hold them)
      geometry.userData.rest = Float32Array.from(geometry.attributes.position.array);
      holders.forEach((m, i) => { m.card = { geometry, first: i * 4 }; });
      for (const material of [cards, backs]) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.raycast = () => {};
        mesh.userData.noAO = true;
        signs.add(mesh);
      }
    }
    people.add(signs);

    // ...and what each of them is going to be, kept out of sight until it is wanted
    const turned = new THREE.Group();
    turned.visible = false;
    /** @type {[THREE.BufferGeometry, THREE.Material, ((m: Man) => number) | null][]} */
    const made = [
      [logs.wood, wooden, () => pick(WOODS)], [logs.face, wooden, () => 0xd9b07a], [logs.limbs, wooden, () => 0x3a2416],
      [logs.bat, wooden, () => 0xe2c08a], [logs.eyes, coals, null],
    ];
    const logMeshes = made.map(([geometry, material, tint]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, mine.length));
      mesh.count = mine.length;
      if (tint) mine.forEach((m, i) => mesh.setColorAt(i, colour.setHex(tint(m))));
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      mesh.userData.noAO = true;
      turned.add(mesh);
      return mesh;
    });
    group.add(people, turned);
    root.add(group);
    // (his hand: the top of that arm. What he holds moves with the men of his group, and goes when they turn)
    if (mine.includes(armed)) armedHand = { parent: people, at: new THREE.Vector3(armed.x, 1.93 * armed.tall, armed.z + 0.24), index: men.indexOf(armed) };
    /** @type {Band} */
    const band = { group, people, signs, logs: turned, logMeshes, men: mine, phase: g * 2.1, faced: null };
    faceLogs(band);
    groups.push(band);
  }

  // and across the front of it all, so that nobody inside can be in any doubt
  const cloth = bannerTexture();
  // (held high, over the two middle windows: the faces under it are part of the point)
  banner = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.7), paint({ map: cloth, side: THREE.DoubleSide }));
  banner.rotation.y = -Math.PI / 2;
  banner.position.set(FIRST_ROW - 0.55, BANNER_Y, -0.35);
  banner.raycast = () => {};
  banner.userData.noAO = true;
  root.add(banner);
  for (const z of [-3.1, 2.4]) {
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.8, 0.05), paint({ color: 0xb08a5c }));
    pole.position.set(FIRST_ROW - 0.55, 1.4, z);
    pole.userData.noAO = true;
    root.add(pole);
    poles.push(pole);
  }

  onLanguageChange(() => {
    redrawTexture(sheet);
    redrawTexture(cloth);
  });
  root.userData.men = men.length;
  root.userData.signs = men.filter((m) => m.sign).length;
  scene.add(root);
}

/** The chant goes on: the crowd bobs, the signs pump, the banner sways. @param {number} dt seconds */
export function updateProtest(dt) {
  time += dt;
  for (const g of groups) {
    if (g.logs.visible) continue; // (those ones have stopped chanting)
    const beat = Math.abs(Math.sin(time * 3.1 + g.phase));
    g.group.position.y = beat * 0.07;
    g.signs.position.y = Math.max(0, Math.sin(time * 3.1 + g.phase)) * 0.16;
  }
  if (banner) banner.position.y = BANNER_Y + Math.sin(time * 1.6) * 0.04;
  // the ones who have been shot: going down, and then lying still while the men round them bob
  for (const m of fallen) {
    m.down = Math.min(DROP, (m.down || 0) + dt);
    lay(m, m.down / DROP);
  }
}

/* ---------------- shot ---------------- */

const laid = new THREE.Matrix4(), over = new THREE.Matrix4(), from = new THREE.Matrix4(), placed = new THREE.Matrix4();

/**
 * Draws a man as far over as `k` says: 0 standing, 1 flat on his back with his head away from the school.
 * @param {Man} m
 * @param {number} k
 */
function lay(m, k) {
  const c = Math.max(0, Math.min(1, k)), eased = c * c * (3 - 2 * c);
  // (about his own feet; and once he is down he does not rise and fall with the chanting)
  const bob = groups[m.group] ? groups[m.group].group.position.y : 0;
  laid.makeTranslation(m.x, (LYING - bob) * eased, m.z).multiply(over.makeRotationZ(-eased * Math.PI / 2)).multiply(from.makeTranslation(-m.x, 0, -m.z));
  for (const part of m.parts || []) {
    part.mesh.setMatrixAt(part.index, placed.multiplyMatrices(laid, part.base));
    part.mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * His sign: gone from over the crowd when he goes down, and back in his hand for a new period.
 * @param {Man} m
 * @param {boolean} held
 */
function showCard(m, held) {
  if (!m.card) return;
  const position = m.card.geometry.attributes.position;
  /** @type {Float32Array} */
  const rest = m.card.geometry.userData.rest;
  for (let i = m.card.first; i < m.card.first + 4; i++) {
    if (held) position.setXYZ(i, rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
    else position.setXYZ(i, m.x, -50, m.z);
  }
  position.needsUpdate = true;
}

/**
 * The man a line meets first, of those still standing out there as protesters: which one (for
 * dropProtester), or -1 when it meets none of them. The line starts at (ox, oy, oz) and goes
 * (dx, dy, dz), a unit vector.
 * @param {number} ox @param {number} oy @param {number} oz
 * @param {number} dx @param {number} dy @param {number} dz
 */
export function protesterOnLine(ox, oy, oz, dx, dy, dz) {
  let best = -1, nearest = Infinity;
  everyone.forEach((m, i) => {
    // (not one who is down already, and not one who has turned into somebody else)
    if (m.down !== undefined || (groups[m.group] && groups[m.group].logs.visible)) return;
    const far = meetsUpright(ox, oy, oz, dx, dy, dz, m.x, m.z, HEAD_TOP * m.tall, ACROSS);
    if (far !== null && far < nearest) {
      nearest = far;
      best = i;
    }
  });
  return best;
}

/**
 * One of them has been shot: he drops, and stays down for the rest of the period.
 * @param {number} index which man (from protesterOnLine)
 */
export function dropProtester(index) {
  const m = everyone[index];
  if (!m || m.down !== undefined) return false;
  m.down = 0;
  fallen.push(m);
  showCard(m, false);
  // (should his group turn into Triple T later, there is one fewer of them to turn)
  if (groups[m.group]) groups[m.group].faced = null;
  if (root) root.userData.down = fallen.length;
  return true;
}

/** Whether a man has been shot. @param {number} index */
export function protesterDown(index) {
  return !!everyone[index] && everyone[index].down !== undefined;
}

/** How many of them there are, and how many are still on their feet (crowd.js: the fewer, the quieter). */
export function protesterCount() {
  return { all: everyone.length, standing: everyone.length - fallen.length };
}

/**
 * Whether there is a man with a sign still standing near a point along the wall, to read it out
 * (one who is down reads nothing to anybody).
 * @param {number} z
 * @param {number} reach how far along the wall counts as near, in metres
 */
export function signHolderNear(z, reach) {
  return everyone.some((m) => m.sign && m.down === undefined && Math.abs(m.z - z) <= reach);
}

/** A new period: every one of them is back on his feet, sign in hand. */
export function resetProtesters() {
  for (const m of fallen) {
    delete m.down;
    lay(m, 0);
    showCard(m, true);
    if (groups[m.group]) groups[m.group].faced = null;
  }
  fallen.length = 0;
  if (root) root.userData.down = 0;
}

/** The men in the front row: where each stands, and whether he is down and how far over (for the tests). */
export function frontRow() {
  return everyone.map((m, index) => ({ index, x: m.x, z: m.z, tall: m.tall * HEAD_TOP, down: m.down !== undefined, over: (m.down || 0) / DROP, armed: !!m.armed }))
    .filter((m) => m.x < FIRST_ROW + ROW_GAP / 2);
}

/**
 * How much daylight there is on them: 1 as built, 0 none (when the lights go out, they go out
 * for the protest too).
 * @param {number} k
 */
export function setProtestLight(k) {
  light = k;
  repaint();
}

/** @type {{parent: THREE.Group, at: THREE.Vector3, index: number} | null} */
let armedHand = null;

/** The raised hand of the man with the pistol: the group of men it moves with, where in that group it is, and which man he is. Null before the protest is built. */
export function armedProtester() {
  return armedHand;
}

/** How much of the crowd is still a protest, and still chanting: 1 all of it, 0 none (crowd.js is the sound of them). */
export function chanting() {
  return away ? 0 : 1 - haunting.turned / GROUPS;
}

/** @type {THREE.Object3D[]} the poles the banner hangs between */
const poles = [];
let away = false; // there is no protest this period: nobody is out there

/**
 * Whether there is a protest outside this period. (On the days of the school week before it
 * starts there is none: the grass is empty, and there is nothing to hear.)
 * @param {boolean} on
 */
export function holdProtest(on) {
  away = !on;
  for (const g of groups) g.group.visible = on;
  for (const part of [banner, ...poles]) if (part) part.visible = on;
}

/**
 * Triple T is in the house, and so the crowd turns into him. Called every frame he is about.
 * @param {number} share how much of the crowd has turned, 0 (nobody) to 1 (every one of them)
 * @param {number} eyes how brightly their eyes burn, 0 to 1 (they go out when his do)
 * @param {number} x who they are all looking at
 * @param {number} z
 */
export function hauntProtest(share, eyes, x, z) {
  haunting.turned = Math.round(Math.max(0, Math.min(1, share)) * GROUPS);
  haunting.eyes = eyes;
  haunting.x = x;
  haunting.z = z;
  groups.forEach((g, i) => {
    const turned = i < haunting.turned;
    if (g.logs.visible !== turned) {
      g.logs.visible = turned;
      g.people.visible = !turned;
      g.group.position.y = 0; // they stand quite still
    }
    if (turned && (!g.faced || Math.hypot(g.faced.x - x, g.faced.z - z) > 0.04)) faceLogs(g);
  });
  if (root) root.userData.turned = haunting.turned;
  repaint();
}

// The classroom itself: walls, floor, windows, chalkboard and desks.
import * as THREE from 'three';
import './three-setup.js';
import { onLanguageChange, t } from './strings.js';
import { PIT, ROOM, TEACHER_DESK } from './data.js';
import { canvasTexture, ceilingTexture, drawSlate, floorTextures, redrawTexture, wallTexture } from './textures.js';
import { RAIL_Y, WINDOWS, box, buildDecor, mergeStatic, shadows } from './decor.js';
import { buildProtest } from './protest.js';
import { buildAtmosphere } from './atmosphere.js';


// Each desk has its chair behind it (toward the back of the room). Metres, relative to the desk.
export const CHAIR = {
  z: 0.5, // centre of the chair seat behind the desk
  seatY: 0.46, // centre of the seat board, which is 0.05 thick
  seatTop: 0.485,
  backZ: 0.72,
};

// The top-centre of the chair seat for a given seat in the seating chart.
// The student desk's top surface, relative to the desk's centre on the floor.
export const DESK = {
  topY: 0.745,
  halfDepth: 0.357,
};

/** @typedef {import('./rules.js').Seat} Seat */

/** @param {Seat} seat */
export function seatPosition(seat) {
  return { x: ROOM.colsX[seat.col], y: CHAIR.seatTop, z: ROOM.rowsZ[seat.row] + CHAIR.z };
}

/** @param {Seat} seat */
export function deskPosition(seat) {
  return { x: ROOM.colsX[seat.col], z: ROOM.rowsZ[seat.row] };
}

const deskTopMat = new THREE.MeshStandardMaterial({ color: 0xd8b07a, roughness: 0.42 });
const deskEdgeMat = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.6 });
const trayMat = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.45, metalness: 0.6 });
const legMat = new THREE.MeshStandardMaterial({ color: 0x8d949b, roughness: 0.28, metalness: 0.9 });
const seatMat = new THREE.MeshStandardMaterial({ color: 0x3f5c76, roughness: 0.5 });
const footMat = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.8 });
const legGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 10);
const footGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10);

// Four tubular legs with rubber feet, `height` tall, at the corners of a rectangle.
/**
 * @param {number} height
 * @param {number} hw
 * @param {number} hd
 */
function legSet(height, hw, hd) {
  const g = new THREE.Group();
  for (const [x, z] of [[hw, hd], [-hw, hd], [hw, -hd], [-hw, -hd]]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.scale.y = height;
    leg.position.set(x, height / 2, z);
    const foot = new THREE.Mesh(footGeo, footMat);
    foot.position.set(x, 0.01, z);
    g.add(leg, foot);
  }
  return g;
}

// A school desk and its chair: a laminate top on a tubular frame with a tray for books, and a
// moulded chair behind it (toward the back of the room).
/** One desk and chair, standing at the origin. Many of them are welded together by buildDesks(). */
function buildDesk() {
  const g = new THREE.Group();
  g.add(box(1.105, 0.03, 0.715, deskTopMat, 0, 0.73, 0));
  g.add(box(1.085, 0.022, 0.695, deskEdgeMat, 0, 0.706, 0));
  g.add(legSet(0.7, 0.468, 0.286));
  // the tray, under the far half of the top (the student's knees have the near half)
  g.add(box(0.9, 0.012, 0.36, trayMat, 0, 0.6, -0.14), box(0.9, 0.09, 0.012, trayMat, 0, 0.645, -0.32));
  g.add(box(0.012, 0.09, 0.36, trayMat, -0.45, 0.645, -0.14), box(0.012, 0.09, 0.36, trayMat, 0.45, 0.645, -0.14));
  // side rails between the legs
  g.add(box(0.02, 0.02, 0.572, legMat, -0.468, 0.16, 0), box(0.02, 0.02, 0.572, legMat, 0.468, 0.16, 0));

  g.add(box(0.44, 0.035, 0.44, seatMat, 0, CHAIR.seatY + 0.007, CHAIR.z));
  const back = box(0.44, 0.3, 0.03, seatMat, 0, 0.8, CHAIR.backZ + 0.012);
  back.rotation.x = 0.1;
  g.add(back);
  for (const x of [-0.18, 0.18]) {
    const post = new THREE.Mesh(legGeo, legMat);
    post.scale.y = 0.42;
    post.position.set(x, 0.66, CHAIR.backZ + 0.02);
    post.rotation.x = 0.1;
    g.add(post);
  }
  const seatLegs = legSet(CHAIR.seatY - 0.01, 0.19, 0.19);
  seatLegs.position.z = CHAIR.z;
  g.add(seatLegs);
  return shadows(g);
}

/**
 * Every student's desk and chair, as one object.
 * @param {{x: number, z: number}[]} places
 */
export function buildDesks(places) {
  const all = new THREE.Group();
  all.name = 'desks';
  for (const p of places) {
    const desk = buildDesk();
    desk.position.set(p.x, 0, p.z);
    all.add(desk);
  }
  return mergeStatic(all);
}

// The way the afternoon sun travels: in through the windows, down and across the room.
const SUN_DIR = new THREE.Vector3(-1, -0.74, -0.2).normalize();

const SUN_BRIGHT = 5.6;
/** @type {THREE.DirectionalLight | null} */
let sunLight = null;

// Without shadows nothing keeps the sun to the windows: it would flood the whole room, so with
// them switched off it is turned well down.
/** @param {boolean} shadows */
export function setSunShadows(shadows) {
  if (sunLight) sunLight.intensity = shadows ? SUN_BRIGHT : SUN_BRIGHT * 0.3;
}

/** @param {THREE.Scene} scene */
function addLights(scene) {
  // the sky through the windows from above, the warm floor from below
  scene.add(new THREE.HemisphereLight(0xcfe2ff, 0xb08a5c, 0.5));
  // the ceiling lights: a soft fill down the middle of the room
  for (const z of [-4.2, 0, 4.2]) {
    const light = new THREE.PointLight(0xfff0d8, 4, 12, 1.4);
    light.position.set(0, ROOM.height - 1.0, z);
    scene.add(light);
  }
  const sun = new THREE.DirectionalLight(0xffdcae, SUN_BRIGHT);
  sunLight = sun;
  const target = new THREE.Vector3(0, 0, -0.5);
  sun.position.copy(target).addScaledVector(SUN_DIR, -16);
  sun.target.position.copy(target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = 9;
  sun.shadow.camera.left = -reach;
  sun.shadow.camera.right = reach;
  sun.shadow.camera.top = reach;
  sun.shadow.camera.bottom = -reach;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 34;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
}

// Sets the board font at `size` px, or smaller if the text would be wider than `maxWidth`.
/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} size
 * @param {number} maxWidth
 */
function fitText(ctx, text, size, maxWidth) {
  ctx.font = '600 ' + size + 'px Fredoka, sans-serif';
  const width = ctx.measureText(text).width;
  if (width > maxWidth) ctx.font = '600 ' + Math.floor(size * maxWidth / width) + 'px Fredoka, sans-serif';
}

/** @type {THREE.Texture | null} */
let boardTexture = null;
let scrawled = false;

/**
 * Something has been at the chalkboard: the lesson is wiped, and its name is all over it.
 * @param {boolean} on
 */
export function setBoardScrawl(on) {
  if (scrawled === on) return;
  scrawled = on;
  if (boardTexture) redrawTexture(boardTexture);
}

/** @type {((ctx: CanvasRenderingContext2D, w: number, h: number) => void) | null} what is chalked on the board in place of the room's own writing */
let chalked = null;

/**
 * Gives the board over to whoever wants to draw on it (hangman.js), or, with null, back to what
 * the regular teacher left there. Call it again with the same painter to have it paint again.
 * @param {((ctx: CanvasRenderingContext2D, w: number, h: number) => void) | null} painter draws on the clean slate
 */
export function chalkOnBoard(painter) {
  if (!painter && !chalked) return;
  chalked = painter;
  if (boardTexture) redrawTexture(boardTexture);
}

/** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h */
function drawScrawl(ctx, w, h) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = t('board.scrawl1'), under = t('board.scrawl2');
  // the same three words, over and over, by a hand that pressed too hard
  for (let i = 0; i < 9; i++) {
    const size = 34 + ((i * 37) % 60);
    ctx.save();
    ctx.translate(w * (0.14 + ((i * 0.29) % 0.74)), h * (0.1 + ((i * 0.37) % 0.8)));
    ctx.rotate(((i * 53) % 40 - 20) * 0.012);
    ctx.font = '700 ' + size + 'px Fredoka, sans-serif';
    ctx.fillStyle = i % 3 ? 'rgba(246,241,228,0.55)' : 'rgba(214,60,44,0.8)';
    ctx.fillText(words, 0, 0);
    ctx.restore();
  }
  ctx.font = '700 84px Fredoka, sans-serif';
  ctx.fillStyle = '#e8402c';
  ctx.fillText(under, w / 2, h * 0.5, w * 0.92);
  ctx.textBaseline = 'alphabetic';
}

/** @param {THREE.Scene} scene */
function buildChalkboard(scene) {
  const W = 4.6, H = 2.1, CY = 1.85;
  const boardTex = canvasTexture((ctx, w, h) => {
    drawSlate(ctx, w, h);
    if (scrawled) {
      drawScrawl(ctx, w, h);
      return;
    }
    if (chalked) {
      chalked(ctx, w, h);
      return;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f6f1e4';
    fitText(ctx, t('board.room'), 64, w * 0.6);
    ctx.fillText(t('board.room'), w / 2, h * 0.14);
    ctx.strokeStyle = 'rgba(246,241,228,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.3, h * 0.18);
    ctx.lineTo(w * 0.7, h * 0.18);
    ctx.stroke();
    // the regular teacher's note to the class, in the middle of the board
    ctx.fillStyle = 'rgba(246,241,228,0.92)';
    const lines = [t('board.note1'), t('board.note2')];
    lines.forEach((line, i) => {
      fitText(ctx, line, 54, w * 0.8);
      ctx.fillText(line, w / 2, h * (0.42 + i * 0.16));
    });
    ctx.fillStyle = 'rgba(150,215,245,0.85)';
    fitText(ctx, t('board.signed'), 38, w * 0.5);
    ctx.fillText(t('board.signed'), w * 0.66, h * 0.74);
    ctx.fillStyle = '#f2b93b';
    fitText(ctx, t('board.motto'), 34, w * 0.9);
    ctx.fillText(t('board.motto'), w / 2, h * 0.94);
  }, 1024, 512);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.9 }));
  board.name = 'chalkboard';
  boardTexture = boardTex;
  onLanguageChange(() => redrawTexture(boardTex));
  board.position.set(0, CY, ROOM.frontZ + 0.03);
  board.receiveShadow = true;
  scene.add(board);

  // a frame made of four rails AROUND the board, so nothing sits in front of the slate
  const rail = 0.13, depth = 0.08;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.7 });
  const rails = [
    [W + rail * 2, rail, 0, CY + H / 2 + rail / 2],
    [W + rail * 2, rail, 0, CY - H / 2 - rail / 2],
    [rail, H, -W / 2 - rail / 2, CY],
    [rail, H, W / 2 + rail / 2, CY],
  ];
  for (const [w, h, x, y] of rails) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), frameMat);
    m.position.set(x, y, ROOM.frontZ + depth / 2);
    m.castShadow = true;
    scene.add(m);
  }
  const tray = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.04, 0.12), frameMat);
  tray.position.set(0, CY - H / 2 - rail - 0.01, ROOM.frontZ + 0.09);
  tray.castShadow = true;
  scene.add(tray);
  // chalk in the tray, and the eraser
  [0xf6f1e4, 0xf2d36b, 0xf2a0a0, 0xf6f1e4].forEach((c, i) => {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.075, 8), new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
    stick.rotation.z = Math.PI / 2;
    stick.rotation.y = (i - 1.5) * 0.3;
    stick.position.set(-1.2 + i * 0.16, CY - H / 2 - rail + 0.02, ROOM.frontZ + 0.1);
    stick.castShadow = true;
    scene.add(stick);
  });
  const eraser = box(0.14, 0.04, 0.06, new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 1 }), 1.3, CY - H / 2 - rail + 0.03, ROOM.frontZ + 0.1);
  eraser.castShadow = true;
  scene.add(eraser, box(0.14, 0.012, 0.06, new THREE.MeshStandardMaterial({ color: 0xa87748, roughness: 0.7 }), 1.3, CY - H / 2 - rail + 0.056, ROOM.frontZ + 0.1));
}

// The wall the windows are in: one flat face with the openings cut out of it, so the sun comes in
// through them and nowhere else.
/**
 * @param {THREE.Material} mat
 * @param {number} depth the wall's length
 */
function windowWall(mat, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(ROOM.frontZ, 0);
  shape.lineTo(ROOM.backZ, 0);
  shape.lineTo(ROOM.backZ, ROOM.height);
  shape.lineTo(ROOM.frontZ, ROOM.height);
  shape.closePath();
  for (const o of WINDOWS) {
    const hole = new THREE.Path();
    hole.moveTo(o.z0, o.y0);
    hole.lineTo(o.z0, o.y1);
    hole.lineTo(o.z1, o.y1);
    hole.lineTo(o.z1, o.y0);
    hole.closePath();
    shape.holes.push(hole);
  }
  const geo = new THREE.ShapeGeometry(shape);
  // the shape was drawn in (z, y): give it the wall's texture coordinates, then stand it up
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - ROOM.frontZ) / depth, pos.getY(i) / ROOM.height);
  const wall = new THREE.Mesh(geo, mat);
  // turned to face into the room, the shape's x runs along +z: each opening is where its window is
  wall.rotation.y = -Math.PI / 2;
  wall.position.x = ROOM.halfWidth;
  return wall;
}

/** @type {THREE.MeshStandardMaterial | null} */
let floorMat = null;

// Where a point of the floor is on its boards.
/** @param {number} x @param {number} z @returns {[number, number]} */
function floorUV(x, z) {
  const width = ROOM.halfWidth * 2, depth = ROOM.backZ - ROOM.frontZ, midZ = (ROOM.frontZ + ROOM.backZ) / 2;
  return [(x + width / 2) / width, (midZ - z + depth / 2) / depth];
}

/**
 * A rectangle of the floor's own boards, to lay where the floor has a hole: lying flat at y = 0
 * between the given edges, with its origin on the edge `hinge` (so it can swing down from there).
 * @param {number} x0
 * @param {number} x1
 * @param {number} z0
 * @param {number} z1
 * @param {number} hinge the x of the edge it hangs from
 */
export function floorPatch(x0, x1, z0, z1, hinge) {
  const geo = new THREE.BufferGeometry();
  const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  geo.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([x, z]) => [x - hinge, 0, z]), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(corners.flatMap(([x, z]) => floorUV(x, z)), 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  const patch = new THREE.Mesh(geo, /** @type {THREE.MeshStandardMaterial} */ (floorMat));
  patch.receiveShadow = true;
  patch.position.x = hinge;
  return patch;
}

/** @param {THREE.Scene} scene */
export function buildRoom(scene) {
  scene.background = new THREE.Color(0xbcd9f5);
  scene.fog = null;
  addLights(scene);

  const depth = ROOM.backZ - ROOM.frontZ, width = ROOM.halfWidth * 2;
  const midZ = (ROOM.frontZ + ROOM.backZ) / 2;

  // the floor: one sheet of boards, with a square cut out of it in the back corner. Two flaps of
  // the same boards fill the square (floorPatch), and nobody would know, until they open.
  floorMat = new THREE.MeshStandardMaterial({ ...floorTextures(width, depth), bumpScale: 0.6, roughness: 0.42, envMapIntensity: 1.6 });
  const sheet = new THREE.Shape();
  sheet.moveTo(-width / 2, ROOM.frontZ);
  sheet.lineTo(width / 2, ROOM.frontZ);
  sheet.lineTo(width / 2, ROOM.backZ);
  sheet.lineTo(-width / 2, ROOM.backZ);
  sheet.closePath();
  const cut = new THREE.Path();
  cut.moveTo(PIT.x0, PIT.z0);
  cut.lineTo(PIT.x0, PIT.z1);
  cut.lineTo(PIT.x1, PIT.z1);
  cut.lineTo(PIT.x1, PIT.z0);
  cut.closePath();
  sheet.holes.push(cut);
  // (the sheet was drawn in (x, z): lay it down, and give it the boards a plain rectangle would have)
  const boards = new THREE.ShapeGeometry(sheet);
  const at = boards.attributes.position, uv = boards.attributes.uv;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getY(i);
    uv.setXY(i, ...floorUV(x, z));
    at.setXYZ(i, x, 0, z);
  }
  // (laid down like that its triangles face the cellar: turn each one over, to face the room)
  const index = /** @type {THREE.BufferAttribute} */ (boards.index);
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
  const normal = boards.attributes.normal;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  const floor = new THREE.Mesh(boards, floorMat);
  floor.receiveShadow = true;
  scene.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: ceilingTexture(width, depth), roughness: 1 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, ROOM.height, midZ);
  ceil.receiveShadow = true;
  ceil.castShadow = true; // it keeps the sun out from above
  ceil.name = 'ceiling'; // (it can come off: aliens.js)
  scene.add(ceil);

  const PAINT = '#efe5cb', PANEL = '#6f9c94';
  const railShare = RAIL_Y / ROOM.height;
  /** @param {number} length */
  const wallMat = (length) => new THREE.MeshStandardMaterial({ map: wallTexture(length, PAINT, PANEL, railShare), roughness: 0.9, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  /** @type {[number, number, number, number, string][]} */
  const walls = [
    [width, 0, ROOM.frontZ, 0, 'wallFront'],
    [width, 0, ROOM.backZ, Math.PI, 'wallBack'], // (something can come through this one: breach.js)
    [depth, -ROOM.halfWidth, midZ, Math.PI / 2, 'wallLeft'],
  ];
  for (const [w, x, z, ry, name] of walls) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, ROOM.height), wallMat(w));
    wall.name = name;
    wall.position.set(x, ROOM.height / 2, z);
    wall.rotation.y = ry;
    wall.receiveShadow = true;
    wall.castShadow = true;
    scene.add(wall);
  }
  const lit = windowWall(wallMat(depth), depth);
  lit.receiveShadow = true;
  lit.castShadow = true;
  scene.add(lit);

  buildChalkboard(scene);
  buildDecor(scene);
  buildProtest(scene);
  buildAtmosphere(scene, WINDOWS, SUN_DIR);

  const teacherDesk = buildTeacherDesk();
  teacherDesk.position.set(TEACHER_DESK.x, 0, TEACHER_DESK.z);
  scene.add(mergeStatic(teacherDesk));
}


const teacherWood = new THREE.MeshStandardMaterial({ color: 0x6e4526, roughness: 0.6 });
const teacherWoodDark = new THREE.MeshStandardMaterial({ color: 0x54331b, roughness: 0.65 });
const handleMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b0, roughness: 0.35, metalness: 0.6 });

function buildTeacherDesk() {
  const { halfWidth: hw, halfDepth: hd } = TEACHER_DESK;
  const g = new THREE.Group();
  const topY = 0.76;
  g.add(box(hw * 2, 0.05, hd * 2, teacherWood, 0, topY - 0.025, 0));
  // a solid end on the left, a pedestal of drawers on the right, and a modesty panel facing
  // the class (+z), so no chair or knees show from the room
  g.add(box(0.04, topY - 0.05, hd * 2 - 0.04, teacherWoodDark, -hw + 0.04, (topY - 0.05) / 2, 0));
  const pedW = 0.44;
  g.add(box(pedW, topY - 0.05, hd * 2 - 0.04, teacherWoodDark, hw - pedW / 2 - 0.02, (topY - 0.05) / 2, 0));
  g.add(box(hw * 2 - 0.08, 0.5, 0.03, teacherWoodDark, 0, topY - 0.3, hd - 0.04));
  // drawer fronts and handles, on the teacher's side (toward the board, -z)
  for (let i = 0; i < 3; i++) {
    const y = 0.14 + i * 0.22;
    g.add(box(pedW - 0.06, 0.18, 0.015, teacherWood, hw - pedW / 2 - 0.02, y, -hd + 0.01));
    g.add(box(0.12, 0.02, 0.02, handleMat, hw - pedW / 2 - 0.02, y + 0.04, -hd - 0.005));
  }
  // (what is on it, the teacher can pick up: deskside.js puts those there)
  g.name = 'teacherDesk';
  return shadows(g);
}

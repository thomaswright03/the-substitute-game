// Line 4 of the phone: the mentalist. A tall man in a tailcoat, a cape and a top hat lets himself
// in at the door, goes to the front, and does five things nobody can explain:
//  1. He has one of the class think of a number and whisper it to another, says it (417), has
//     the door shut, and it is painted across the back of the door, where it has been all week
//     (decor.js paints it: it is there every day).
//  2. He has the teacher think of a number, double it, add eight, halve it and take away what
//     they started with, and holds up four fingers. (It is always four: mentalist.js.)
//  3. Six cards hang in the air. The teacher is to think of one. He sweeps them up and lays five
//     back, and theirs is gone: so is every other, since none of the five was among the six.
//  4. He chalks on the board the time it really is where the player is, and where that is: a
//     state of the United States, or a country. Never nearer (whereabouts.js).
//  5. In the desktop application, where Steam says what the player is called, he chalks that up
//     too. On the web page there is no name to know, and he goes straight on.
// Then he chalks a row of numbers under it all and leaves. They are the code to the folder marked
// "staff only" on the teacher's computer (computer/app-staff.js, login.js).
//
// What is said aloud is the same for every player (it is recorded): the time, the place and the
// name are only ever written.
//
// On his way out he snaps his fingers (SNAP, below), and what that leaves behind is the rules'
// business (rules.js: hypnotise): for half a minute every student in the room is a perfect
// student, in their seat, bolt upright, hands folded, eyes glazed. Then they come out of it as
// chickens, for about twenty seconds. Then they shake it off, and are exactly as rowdy as they
// were before he came. The teacher is not hypnotised at any point.
import * as THREE from 'three';
import './three-setup.js';
import * as R from './rules.js';
import { ROOM, STUDENTS } from './data.js';
import { S, name } from './session.js';
import { camera, flashPose, scene, world } from './world.js';
import { buildCharacter, characterData, partsOf, setWalking } from './characters.js';
import { applyExpression } from './face.js';
import { walkAlong } from './principal.js';
import { setDoorOpen } from './decor.js';
import { chalkOnBoard } from './scene.js';
import { canvasTexture } from './textures.js';
import { studentSays, visitorSays } from './shout.js';
import { isRoaming } from './roam.js';
import { pushLog } from './log.js';
import { currentLanguage, lookup, t } from './strings.js';
import { play } from './audio.js';
import { speaking, voicePitch } from './voice.js';
import { mindAskSlot } from './clips.js';
import { playerName } from './platform.js';
import { askWhereabouts, whereabouts } from './whereabouts.js';
import { MIND_CAST, clockText, dayPart, dealSix, forced, replacementCards, sanitizeName } from './mentalist.js';
import { STAFF_CODE } from './computer/login.js';

const SECONDS = { snap: 1.1 };
const GLIDE = 2.6; // metres a second: he does not hurry, and he does not dawdle
const FRONT = { x: 0, z: -4.75 };
const AISLE = (ROOM.colsX[0] + ROOM.colsX[1]) / 2;
const DOOR = { x: ROOM.doorX, z: ROOM.backZ - 0.5 };
const OUTSIDE = { x: ROOM.doorX, z: ROOM.backZ + 1.4 };
const DOOR_AT = new THREE.Vector3(ROOM.doorX, 1.1, ROOM.backZ);
const BOARD_AT = new THREE.Vector3(0, 1.6, -5.2);

/** @typedef {'in' | 'act' | 'out' | 'snap' | 'exit' | 'gone'} Phase */
/** @typedef {'class' | 'player' | 'board'} Look */
/** @typedef {'rest' | 'point' | 'think' | 'four' | 'present' | 'sweep' | 'write'} Hand */
/**
 * @type {{
 *   phase: Phase, t: number, path: {x: number, z: number}[],
 *   beats: Beat[], at: number, on: {seconds: number, voice?: string, t: number, waited: number} | null,
 *   said: number[], heard: {line: number, who: string}[],
 *   look: Look, hand: Hand, door: number, shut: boolean, spread: number, cards: import('./mentalist.js').Card[],
 *   knows: {part: import('./mentalist.js').DayPart, time: string, where: string, name: string} | null,
 * } | null}
 */
let visit = null;
/** @type {{man: THREE.Object3D, watch: THREE.Object3D, cape: THREE.Object3D, fingers: THREE.Object3D, cards: THREE.Group} | null} */
let cast = null;
let cluck = 0; // seconds until the next cluck, while the class is chickens
const headAt = new THREE.Vector3();
/** @type {Date | null} the time a test has him read */
let clockOverride = null;
/** @type {string | null | undefined} the name a test has him know */
let nameOverride;

/* ---------------- the man ---------------- */

/** @param {number} colour @param {number} [roughness] @param {number} [metalness] */
const paint = (colour, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness });

/** @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} material @param {number} x @param {number} y @param {number} z */
function add(parent, geo, material, x, y, z) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

// Tall and thin, in a black tailcoat with a purple tie, a cape lined in red, a top hat, a
// pointed beard and a moustache waxed to two points; and in his right hand, a gold watch on a
// chain. (He is nobody: a stage mind-reader out of a hundred old posters, and none of them in particular.)
function build() {
  const man = buildCharacter({
    id: 'hypnotist', type: null, seated: false,
    look: { skin: 0xd6b196, hair: 0x15121a, style: 'short', shirt: 0x15161a, sleeves: true, tie: 0x7a3fa3, pants: 0x15161a, shoes: 0x0f0f11, headScale: 0.8 },
  });
  man.name = 'hypnotist';
  man.scale.set(1.12, 1.3, 1.12);
  const parts = partsOf(man), J = parts.joints;
  const { radius: r, centreY: cy } = parts.headBall;
  const black = paint(0x15161a, 0.6), red = paint(0xa8201f, 0.75), gold = paint(0xe0b23a, 0.3, 0.85), hair = paint(0x15121a, 0.8);
  // the hat
  add(J.Head, new THREE.CylinderGeometry(r * 0.72, r * 0.68, r * 1.15, 20), black, 0, cy + r * 1.42, 0);
  add(J.Head, new THREE.CylinderGeometry(r * 1.15, r * 1.15, r * 0.06, 24), black, 0, cy + r * 0.86, 0);
  add(J.Head, new THREE.CylinderGeometry(r * 0.73, r * 0.73, r * 0.16, 20), red, 0, cy + r * 0.98, 0);
  // the moustache, in two points, and the beard, in one
  for (const side of [-1, 1]) add(J.Head, new THREE.ConeGeometry(r * 0.07, r * 0.5, 8), hair, side * r * 0.3, cy - r * 0.26, r * 0.93).rotation.z = side * -1.25;
  add(J.Head, new THREE.ConeGeometry(r * 0.16, r * 0.42, 8), hair, 0, cy - r * 0.98, r * 0.72).rotation.x = Math.PI;
  // the tails of his coat, and the cape over them: black outside, red within
  for (const side of [-1, 1]) add(J.Hips, new THREE.BoxGeometry(0.1, 0.34, 0.02), black, side * 0.07, -0.16, -0.11);
  const cape = new THREE.Group();
  cape.position.set(0, 0.33, -0.1);
  add(cape, new THREE.BoxGeometry(0.44, 0.74, 0.015), black, 0, -0.37, -0.012);
  add(cape, new THREE.BoxGeometry(0.42, 0.72, 0.012), red, 0, -0.37, 0);
  add(cape, new THREE.TorusGeometry(0.11, 0.03, 6, 16, Math.PI).rotateX(-Math.PI / 2), red, 0, 0.0, 0.08);
  J.Spine.add(cape);
  // the watch: a chain from his fingers, and the watch on the end of it
  const watch = new THREE.Group();
  watch.position.set(0, -0.06, 0.02);
  add(watch, new THREE.CylinderGeometry(0.003, 0.003, 0.22, 5), gold, 0, -0.11, 0).castShadow = false;
  add(watch, new THREE.CylinderGeometry(0.045, 0.045, 0.014, 18).rotateX(Math.PI / 2), gold, 0, -0.26, 0);
  add(watch, new THREE.CylinderGeometry(0.036, 0.036, 0.016, 18).rotateX(Math.PI / 2), paint(0xfbf8ee, 0.4), 0, -0.26, 0);
  J.WristR.add(watch);
  // four fingers, for the one time he holds them up (his hands are mittens the rest of the time).
  // Four, since that is what the sum he sets always comes to
  const fingers = new THREE.Group();
  const skin = paint(0xd6b196, 0.75);
  for (let i = 0; i < forced(0); i++) add(fingers, new THREE.CapsuleGeometry(0.011, 0.07, 3, 8), skin, (i - 1.5) * 0.027, -0.105 - (i === 1 || i === 2 ? 0.008 : 0), 0).rotation.z = (i - 1.5) * 0.09;
  fingers.visible = false;
  J.WristL.add(fingers);
  // ...and the cards, which are nowhere until he wants them
  const cards = new THREE.Group();
  cards.name = 'mindCards';
  cards.visible = false;
  scene.add(cards);
  // (he has done this a thousand times, and enjoys it every time)
  applyExpression(parts.face, { mouthSmile_L: 0.45, mouthSmile_R: 0.45, browDown_L: 0.5, browDown_R: 0.5, eyeSquint_L: 0.35, eyeSquint_R: 0.35 });
  man.visible = false;
  scene.add(man);
  return { man, watch, cape, fingers, cards };
}

function theCast() {
  if (!cast) cast = build();
  return cast;
}

/* ---------------- the act ---------------- */

// Whether he puts the class under on his way out, as the hypnotist he used to be did (the half
// minute of perfect students, and then the chickens: rules.js). One switch: false, and he tips
// his hat and goes, and the class is left as he found it.
const SNAP = true;

/** Who is talking, for the bubble over his head. @type {import('./shout.js').Speaker} */
const SPEAKER = {
  id: 'hypnotist',
  label: 'phone.lines.hypnotist',
  head() {
    if (!cast || !cast.man.visible) return null;
    return partsOf(cast.man).headMark.getWorldPosition(headAt);
  },
};

/** @param {string} key */
function lines(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

/** Who of the class is in their seat, and able to take part. */
function inSeats() {
  return STUDENTS.filter((s) => {
    const st = S.game.students[s.id];
    return !st.removed && !st.detained && !st.atDesk && world.students[s.id].visible && !S.floored.has(s.id) && !isRoaming(s.id);
  }).map((s) => s.id);
}

/**
 * Who says line `n` of `mind.class`: the student whose line it is, if they are in their seat,
 * and if not somebody who is (and has no line of their own, if there is anybody like that).
 * @param {number} n
 * @returns {string | null}
 */
function speakerOf(n) {
  const there = inSeats();
  if (there.includes(MIND_CAST[n])) return MIND_CAST[n];
  const spare = there.filter((id) => !MIND_CAST.some((who) => who === id));
  return spare[n % Math.max(1, spare.length)] || there[n % Math.max(1, there.length)] || null;
}

/**
 * One step of the act. `say`: a line of his (`mind.act`); `cls`: a line of the class's
 * (`mind.class`), with what whoever says it does; `wait`: seconds; `run`: something done at once;
 * `anim`: something that takes `seconds`, and is told how far through them it is; `write`: a
 * line chalked on the board, a letter at a time.
 * @typedef {{say: number} | {cls: number, pose?: import('./characters.js').PoseState['kind']} | {wait: number} | {run: () => void} | {anim: (k: number) => void, seconds: number} | {write: string, row: number}} Beat
 */

const WRITE_SPEED = 8; // letters a second, in chalk
const PATIENCE = 8; // seconds a line is waited for past its time, when its voice has not said it is done
const CARD = { w: 0.32, h: 0.46, gap: 0.37, out: 0.7, y: 1.25 };
const SUITS = /** @type {const} */ ({ spades: ['♠', '#1c1c22'], clubs: ['♣', '#1c1c22'], hearts: ['♥', '#c0261d'], diamonds: ['♦', '#c0261d'] });

/** @type {Map<string, THREE.Texture>} */
const faces = new Map();
/** A card's face. @param {import('./mentalist.js').Card} card */
function faceOf(card) {
  const key = card.rank + card.suit;
  let tex = faces.get(key);
  if (!tex) {
    const [pip, ink] = SUITS[card.suit];
    tex = canvasTexture((ctx, w, h) => {
      ctx.fillStyle = '#fbf8ee';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(h * 0.4) + 'px Fredoka, Georgia, serif';
      ctx.fillText(card.rank, w / 2, h * 0.34);
      ctx.font = Math.round(h * 0.36) + 'px Georgia, "Times New Roman", serif';
      ctx.fillText(pip, w / 2, h * 0.72);
    }, 160, 232);
    faces.set(key, tex);
  }
  return tex;
}

/** Lays the cards out in the air in front of him (none: the air is empty). @param {import('./mentalist.js').Card[]} hand */
function showCards(hand) {
  const c = theCast();
  for (const mesh of [...c.cards.children]) c.cards.remove(mesh);
  hand.forEach((card, i) => {
    const mesh = new THREE.Mesh(CARD_GEO, new THREE.MeshStandardMaterial({ map: faceOf(card), roughness: 0.6, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: faceOf(card), emissiveIntensity: 0.25 }));
    mesh.position.set((i - (hand.length - 1) / 2) * CARD.gap, 0, 0);
    mesh.rotation.z = (i - (hand.length - 1) / 2) * -0.04;
    mesh.raycast = () => {}; // (they are his: nothing the teacher does picks one up)
    mesh.userData.card = card.rank + ' ' + card.suit;
    c.cards.add(mesh);
  });
  if (visit) visit.cards = hand;
}
const CARD_GEO = new THREE.PlaneGeometry(CARD.w, CARD.h);

/** What is chalked on the board: each row its words, and how many letters of them are up. @type {{text: string, row: number, shown: number, done: boolean}[]} */
let chalked = [];
const ROWS = [{ y: 120, size: 92 }, { y: 216, size: 66 }, { y: 312, size: 66 }, { y: 432, size: 92 }];

/** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h */
function paintBoard(ctx, w, h) {
  ctx.save();
  ctx.scale(w / 1024, h / 512);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineCap = 'round';
  for (const item of chalked) {
    const row = ROWS[item.row];
    const text = [...item.text].slice(0, Math.floor(item.shown)).join('');
    if (!text) continue;
    ctx.font = '600 ' + row.size + 'px Fredoka, sans-serif';
    const full = ctx.measureText(item.text).width;
    if (full > 400) ctx.font = '600 ' + Math.floor(row.size * 400 / full) + 'px Fredoka, sans-serif';
    ctx.fillStyle = 'rgba(246,241,228,0.94)';
    ctx.fillText(text, 64, row.y);
    // (the last row is the one to remember: underlined, twice)
    if (item.row === ROWS.length - 1 && item.done) {
      const wide = Math.min(400, full);
      ctx.strokeStyle = 'rgba(246,241,228,0.9)';
      ctx.lineWidth = 6;
      for (const dy of [16, 30]) {
        ctx.beginPath();
        ctx.moveTo(60, row.y + dy);
        ctx.lineTo(68 + wide, row.y + dy + 2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/** The time, the place and the name as they will be written, taken when he starts: he does not look again. */
function knows() {
  const now = clockOverride || new Date();
  const place = whereabouts();
  let where = '';
  if (place) {
    if (place.kind === 'state') where = place.name;
    else if (place.kind === 'continent') where = t('mind.continents.' + place.id);
    else {
      try {
        where = new Intl.DisplayNames([currentLanguage() || 'en'], { type: 'region' }).of(place.code) || '';
      } catch {
        where = '';
      }
    }
  }
  return { part: dayPart(now.getHours()), time: clockText(now, currentLanguage() || undefined), where, name: sanitizeName(nameOverride !== undefined ? nameOverride : playerName()) };
}

/** The whole act, in order. @returns {Beat[]} */
function script() {
  const v = /** @type {NonNullable<typeof visit>} */ (visit);
  const know = knows();
  v.knows = know;
  const six = dealSix();
  /** @param {Look} look @param {Hand} [hand] @returns {Beat} */
  const stance = (look, hand = 'rest') => ({ run() { v.look = look; v.hand = hand; } });
  /** @param {string} key @param {Record<string, string | number>} [params] @returns {Beat} */
  const log = (key, params) => ({ run() { pushLog(t(key, params)); } });
  /** @type {Beat[]} */
  const beats = [
    // 1. the number
    stance('class', 'point'), { say: 0 },
    { run() {
      const who = speakerOf(0), other = speakerOf(1);
      if (!who || !other || who === other) return;
      const side = Math.sign(world.students[other].position.x - world.students[who].position.x) || 1;
      flashPose(who, 'recoil', 2.4, { side: -side });
      pushLog(t('log.mindWhisper', { name: name(who), other: name(other) }));
    } },
    { wait: 2.4 }, stance('class', 'think'), { say: 1 }, stance('class'),
    { cls: 0, pose: 'handsUp' }, { cls: 1, pose: 'jump' },
    stance('class', 'point'), { say: 2 },
    { anim(k) { v.door = 1 - k * k; if (k >= 1 && !v.shut) { v.shut = true; play('slam', { from: DOOR_AT }); } }, seconds: 1.1 },
    { run() { for (const id of inSeats()) flashPose(id, 'dread', 3.2); } }, log('log.mindDoor'),
    { wait: 1.6 }, stance('class'), { say: 3 }, { cls: 2, pose: 'despair' }, { wait: 0.6 },
    // 2. the number the teacher is left with
    stance('player', 'point'), { say: 4 }, { wait: 1.8 }, stance('player'),
    { say: 5 }, { wait: 1.6 }, { say: 6 }, { wait: 1.6 }, { say: 7 }, { wait: 1.6 }, { say: 8 }, { wait: 3.2 },
    stance('player', 'four'), log('log.mindFour'), { say: 9 }, { wait: 1.4 },
    // 3. the card that goes
    stance('player', 'present'), { run() { showCards(six); play('whoosh', { from: theCast().man.position }); } }, log('log.mindCards'),
    { anim(k) { v.spread = k; }, seconds: 0.6 },
    { say: 10 }, { wait: 3.4 }, { say: 11 }, stance('player', 'sweep'),
    { anim(k) { v.spread = 1 - k; }, seconds: 0.5 },
    { run() { showCards(replacementCards(six)); play('whoosh', { from: theCast().man.position }); } },
    { anim(k) { v.spread = k; }, seconds: 0.6 },
    stance('player', 'present'), log('log.mindCardsBack'), { wait: 1.8 }, { say: 12 }, { wait: 2.2 },
    { anim(k) { v.spread = 1 - k; }, seconds: 0.4 }, { run() { showCards([]); } },
    // 4. the clock, and the place
    stance('player'), { say: 13 }, { wait: 0.8 }, { say: { night: 14, morning: 15, day: 16 }[know.part] },
    stance('board', 'write'), { write: know.time, row: 0 }, log('log.mindTime', { time: know.time }),
  ];
  if (know.where) beats.push(stance('player'), { say: 17 }, stance('board', 'write'), { write: know.where, row: 1 }, log('log.mindPlace'));
  // 5. the name (for a player who has one that the game can know: the desktop application's, from Steam)
  if (know.name) {
    beats.push(stance('player'), { wait: 0.6 }, { say: 18 }, stance('board', 'write'), { write: know.name, row: 2 }, log('log.mindName'),
      stance('player'), { say: 19 }, { cls: 3, pose: 'dread' });
  }
  // ...and the way on to the folder nobody will talk about
  beats.push(stance('board', 'write'), { wait: 0.5 }, { write: STAFF_CODE, row: 3 }, log('log.mindCode', { code: STAFF_CODE }), stance('player'), { wait: 1.2 }, stance('class'));
  return beats;
}

/** How long a line is given: longer for a longer one. @param {string} text */
const lineSeconds = (text) => Math.max(1.3, [...text].length * 0.062);

/**
 * Begins a step (whatever it does at once is done), and says how long it takes and whose voice,
 * if anybody's, it is over when it has finished speaking.
 * @param {Beat} beat
 * @returns {{seconds: number, voice?: string}}
 */
function begin(beat) {
  if ('say' in beat) {
    const text = lines('mind.act')[beat.say] || '';
    visitorSays(SPEAKER, 'mind.act', beat.say, lineSeconds(text) + 0.4);
    if (visit) visit.said.push(beat.say);
    return { seconds: lineSeconds(text), voice: SPEAKER.id };
  }
  if ('cls' in beat) {
    const who = speakerOf(beat.cls);
    const text = lines('mind.class')[beat.cls] || '';
    if (!who || !text) return { seconds: 0 };
    if (beat.pose) flashPose(who, beat.pose, 2.2);
    studentSays(who, 'mind.class', beat.cls, { slot: who === MIND_CAST[beat.cls] ? mindAskSlot(beat.cls) : null, yell: beat.cls < 2 });
    if (visit) visit.heard.push({ line: beat.cls, who });
    return { seconds: lineSeconds(text), voice: who };
  }
  if ('wait' in beat) return { seconds: beat.wait };
  if ('anim' in beat) return { seconds: beat.seconds };
  if ('write' in beat) {
    chalked = chalked.filter((item) => item.row !== beat.row);
    chalked.push({ text: beat.write, row: beat.row, shown: 0, done: false });
    return { seconds: [...beat.write].length / WRITE_SPEED + 0.5 };
  }
  beat.run();
  return { seconds: 0 };
}

/** The act goes on by `dt` seconds. @param {number} dt @returns {boolean} whether it is over */
function act(dt) {
  const v = visit;
  if (!v) return true;
  // (steps that take no time are all done in the frame they come up in)
  for (let guard = 0; guard < 64; guard++) {
    const beat = v.beats[v.at];
    if (!beat) return true;
    if (!v.on) v.on = { ...begin(beat), t: 0, waited: 0 };
    const on = v.on;
    if (on.seconds > 0) {
      const end = on.t + dt >= on.seconds;
      // (a line is not talked over: the next thing waits for the voice, though not for ever)
      if (end && on.voice && speaking(on.voice) && on.waited < PATIENCE) {
        on.waited += dt;
        on.t = on.seconds;
        return false;
      }
      on.t += dt;
      if ('anim' in beat) beat.anim(Math.min(1, on.t / on.seconds));
      if ('write' in beat) {
        const item = chalked.find((it) => it.row === beat.row);
        if (item) {
          const before = Math.floor(item.shown);
          item.shown = Math.min([...item.text].length, on.t * WRITE_SPEED);
          item.done = end;
          if (Math.floor(item.shown) !== before || end) {
            chalkOnBoard(paintBoard);
            if (!end) play('chalk', { from: BOARD_AT });
          }
        }
      }
      if (!end) return false;
      dt = 0;
    }
    v.on = null;
    v.at++;
  }
  return false;
}

/* ---------------- the visit ---------------- */

function start() {
  const c = theCast();
  visit = {
    phase: 'in', t: 0, path: [DOOR, { x: AISLE, z: 3.5 }, { x: AISLE, z: -4.2 }, FRONT].map((p) => ({ ...p })),
    beats: [], at: 0, on: null, said: [], heard: [], look: 'class', hand: 'rest', door: 1, shut: false, spread: 0, cards: [], knows: null,
  };
  c.man.visible = true;
  c.man.position.set(OUTSIDE.x, 0, OUTSIDE.z);
  c.man.rotation.set(0, Math.PI, 0);
  setWalking(c.man, true);
  pushLog(t('log.hypnoComing'));
}

/** @param {Phase} phase */
function next(phase) {
  if (!visit) return;
  visit.phase = phase;
  visit.t = 0;
}

/** Which way he is turned for each thing he looks at (0: down the room, at the class). @param {Look} look */
function yawFor(look) {
  if (look === 'board') return Math.PI;
  if (look !== 'player' || !cast) return 0;
  return Math.atan2(camera.position.x - cast.man.position.x, camera.position.z - cast.man.position.z);
}

/** @param {number} dt */
function update(dt) {
  const v = visit;
  if (!v || v.phase === 'gone') return;
  const c = theCast();
  const J = partsOf(c.man).joints;
  v.t += dt;
  partsOf(c.man).mixer.update(dt);
  J.UpperArmR.rotation.set(J.UpperArmR.rotation.x, 0, -0.14);
  J.UpperArmL.rotation.set(J.UpperArmL.rotation.x, 0, 0.14);
  J.Spine.rotation.x = 0;
  // the cape follows him: out behind when he walks, hanging when he stands
  const walking = v.phase === 'in' || v.phase === 'out' || v.phase === 'exit';
  c.cape.rotation.x = walking ? -0.35 + Math.sin(v.t * 7) * 0.06 : -0.04;
  c.watch.rotation.z = walking ? 0 : Math.sin(v.t * 1.7) * 0.12;
  c.fingers.visible = false;
  // (the door stands open behind him until he has it shut, and he opens it again to go)
  if (v.phase === 'in' || v.phase === 'exit' || (v.phase === 'act' && v.door > 0)) setDoorOpen(v.phase === 'act' ? v.door : 1);

  if (walking) {
    if (walkAlong(c.man, v.path, GLIDE, dt)) {
      setWalking(c.man, false);
      if (v.phase === 'exit') {
        leave();
        return;
      }
      if (v.phase === 'out') {
        // at the door: one look back down the room
        c.man.rotation.y = Math.PI;
        if (!SNAP) pushLog(t('log.mindGone'));
        next('snap');
        return;
      }
      c.man.rotation.y = 0; // facing the class
      v.beats = script();
      next('act');
    }
  } else if (v.phase === 'act') {
    const over = act(dt);
    // turned to whoever, or whatever, this part of it is for
    const want = yawFor(v.look);
    const turn = Math.atan2(Math.sin(want - c.man.rotation.y), Math.cos(want - c.man.rotation.y));
    c.man.rotation.y += turn * Math.min(1, dt * 7);
    pose(v.hand, v.t, J, c);
    // the cards hang in the air in front of him, and turn with him
    c.cards.visible = c.cards.children.length > 0;
    c.cards.position.set(c.man.position.x + Math.sin(c.man.rotation.y) * CARD.out, CARD.y, c.man.position.z + Math.cos(c.man.rotation.y) * CARD.out);
    c.cards.rotation.y = c.man.rotation.y;
    c.cards.children.forEach((mesh, i) => {
      mesh.position.x = (i - (c.cards.children.length - 1) / 2) * CARD.gap * v.spread;
      mesh.position.y = Math.sin(v.t * 1.8 + i) * 0.012;
      mesh.scale.setScalar(Math.max(0.001, Math.min(1, v.spread * 1.6)));
    });
    if (over) {
      setWalking(c.man, true);
      v.path = [{ x: AISLE, z: -4.2 }, { x: AISLE, z: 3.5 }, DOOR].map((p) => ({ ...p }));
      next('out');
    }
  } else if (v.phase === 'snap') {
    // his hand comes up, and his fingers go: once
    const k = Math.min(1, v.t / SECONDS.snap);
    J.UpperArmR.rotation.set(-2.5 * Math.min(1, k * 2), 0, -0.3);
    J.LowerArmR.rotation.set(-0.5, 0, 0);
    if (SNAP && k >= 0.6 && !R.spellbound(S.game)) {
      play('spell', { from: c.man.position });
      R.hypnotise(S.game);
      pushLog(t('log.hypnoLeaves'));
    }
    if (k >= 1) {
      setWalking(c.man, true);
      v.path = [{ ...OUTSIDE }];
      next('exit');
    }
  }
}

/**
 * What his hands are doing.
 * @param {Hand} hand @param {number} time @param {Record<string, THREE.Object3D>} J @param {NonNullable<typeof cast>} c
 */
function pose(hand, time, J, c) {
  if (hand === 'point') {
    // an arm out at whoever it is, and a finger with it
    J.UpperArmR.rotation.set(-1.5, 0, -0.15);
    J.LowerArmR.rotation.set(-0.1, 0, 0);
  } else if (hand === 'think') {
    // two fingers to his temple, and his eyes shut
    J.UpperArmL.rotation.set(-1.1, 0, 0.75);
    J.LowerArmL.rotation.set(-2.2, 0, 0);
  } else if (hand === 'four') {
    // an arm straight up, and four fingers on the end of it
    J.UpperArmL.rotation.set(-2.75, 0, 0.3);
    J.LowerArmL.rotation.set(-0.15, 0, 0);
    c.fingers.visible = true;
  } else if (hand === 'present') {
    // both hands out and open, under the cards
    J.UpperArmR.rotation.set(-0.95, 0, -0.5);
    J.LowerArmR.rotation.set(-0.5, 0, 0);
    J.UpperArmL.rotation.set(-0.95, 0, 0.5);
    J.LowerArmL.rotation.set(-0.5, 0, 0);
  } else if (hand === 'sweep') {
    // one arm across the lot of them
    J.UpperArmR.rotation.set(-1.3, 0, 0.5 - Math.sin(time * 6) * 0.5);
    J.LowerArmR.rotation.set(-0.4, 0, 0);
  } else if (hand === 'write') {
    // at the board: his arm up, and going along with the chalk
    J.UpperArmR.rotation.set(-1.9 + Math.sin(time * 9) * 0.07, 0, -0.25 + Math.sin(time * 5) * 0.12);
    J.LowerArmR.rotation.set(-0.5, 0, 0);
  }
}

// Gone. Whatever state he has left the class in, it is the class's now; and what he chalked on
// the board stays there for the rest of the period.
function leave() {
  if (!visit) return;
  visit.phase = 'gone';
  if (!cast) return;
  cast.man.visible = false;
  cast.cards.visible = false;
  setWalking(cast.man, false);
}

// Shown the door before he has finished: the code is on the board all the same (it is what he
// came to leave), and so is the class, under.
function skip() {
  if (!visit || visit.phase === 'gone') return;
  if (!chalked.some((item) => item.row === ROWS.length - 1 && item.done)) {
    chalked = chalked.filter((item) => item.row !== ROWS.length - 1);
    chalked.push({ text: STAFF_CODE, row: ROWS.length - 1, shown: STAFF_CODE.length, done: true });
    chalkOnBoard(paintBoard);
    pushLog(t('log.mindCode', { code: STAFF_CODE }));
  }
  if (SNAP && !R.spellbound(S.game)) R.hypnotise(S.game);
  showCards([]);
  leave();
}

function reset() {
  // (a new day: the game's own site is asked, once, roughly where this is. whereabouts.js)
  askWhereabouts();
  if (chalked.length) chalkOnBoard(null);
  chalked = [];
  visit = null;
  cluck = 0;
  if (!cast) return;
  cast.man.visible = false;
  cast.cards.visible = false;
  setWalking(cast.man, false);
}

/** @type {import('./visits.js').Visit} */
export const hypnotist = {
  id: 'hypnotist',
  label: 'phone.lines.hypnotist',
  start,
  update,
  finished: () => !visit || visit.phase === 'gone',
  skip,
  reset,
};

/* ---------------- what he leaves behind ---------------- */

/**
 * The class has gone under, has come out of it as chickens, or is itself again (rules.js says
 * when): said in the log.
 * @param {'tranced' | 'chickens' | 'tranceOver'} what
 */
export function tranceNote(what) {
  pushLog(t({ tranced: 'log.hypnoUnder', chickens: 'log.hypnoChickens', tranceOver: 'log.hypnoOver' }[what]));
  if (what === 'chickens') cluck = 0;
}

/**
 * Every frame, visit or no visit: while the class is chickens, it sounds like it.
 * @param {number} dt seconds of play
 */
export function updateTrance(dt) {
  if (!S.running || dt <= 0) return;
  const flock = STUDENTS.filter((s) => R.entranced(S.game, s.id) === 'chickens' && world.students[s.id].visible);
  if (!flock.length) return;
  cluck -= dt;
  if (cluck > 0) return;
  cluck = 0.22 + Math.random() * 0.5;
  const who = flock[Math.floor(Math.random() * flock.length)].id;
  play('cluck', { from: world.students[who].position, who, pitch: voicePitch(who) });
}

/** For tests and diagnostics. */
export function hypnoNow() {
  const c = cast, v = visit;
  return {
    phase: v ? v.phase : null,
    said: v ? [...v.said] : [],
    heard: v ? v.heard.map((h) => ({ ...h })) : [],
    step: v ? v.at : 0,
    steps: v ? v.beats.length : 0,
    look: v ? v.look : null,
    hand: v ? v.hand : null,
    door: v ? v.door : null,
    cards: v ? v.cards.map((card) => card.rank + ' ' + card.suit) : [],
    knows: v && v.knows ? { ...v.knows } : null,
    board: chalked.map((item) => ({ row: item.row, text: [...item.text].slice(0, Math.floor(item.shown)).join(''), done: item.done })),
    man: c ? { visible: c.man.visible, x: c.man.position.x, z: c.man.position.z, yaw: c.man.rotation.y, walking: !!characterData(c.man).walking, fingers: c.fingers.visible, cardsShown: c.cards.visible ? c.cards.children.length : 0 } : null,
    front: FRONT,
    snap: SNAP,
  };
}

/** For a test: the clock he reads (null: the real one), and the name he was given (undefined: the platform's own). */
export const hypnoTest = {
  /** @param {Date | null} when */
  clock(when) { clockOverride = when; },
  /** @param {string | null | undefined} called */
  called(called) { nameOverride = called; },
};

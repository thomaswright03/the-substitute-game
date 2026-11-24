// Textures drawn on a canvas when the game loads: the room's surfaces, the view outside and the
// posters on the walls. Nothing is downloaded, and every one comes out the same on each visit
// (they are drawn from seeded random numbers).
import * as THREE from 'three';
import './three-setup.js';

/** @typedef {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} Draw */

/** @type {WeakMap<THREE.Texture, () => void>} */
const redraws = new WeakMap();

/**
 * A texture drawn on a canvas `w` by `h` pixels.
 * @param {Draw} draw
 * @param {number} w
 * @param {number} h
 */
export function canvasTexture(draw, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw on a canvas');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  redraws.set(tex, () => {
    ctx.clearRect(0, 0, w, h);
    draw(ctx, w, h);
    tex.needsUpdate = true;
  });
  return tex;
}

/**
 * Draws a texture from canvasTexture() again, for text that changes with the language.
 * @param {THREE.Texture} tex
 */
export function redrawTexture(tex) {
  const redraw = redraws.get(tex);
  if (redraw) redraw();
}

/**
 * A random number generator that gives the same numbers every time for the same seed.
 * @param {number} seed
 * @returns {() => number}
 */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {THREE.Texture} tex
 * @param {number} x
 * @param {number} y
 */
function tiled(tex, x, y) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(x, y);
  return tex;
}

/**
 * Fine speckle over the whole canvas, darker or lighter.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {() => number} rnd
 * @param {number} count
 * @param {number} alpha
 * @param {number} [size]
 */
function speckle(ctx, w, h, rnd, count, alpha, size = 1) {
  for (let k = 0; k < count; k++) {
    ctx.fillStyle = (rnd() < 0.5 ? 'rgba(0,0,0,' : 'rgba(255,255,255,') + rnd() * alpha + ')';
    ctx.fillRect(rnd() * w, rnd() * h, size, size);
  }
}

/* ---------------- the room's surfaces ---------------- */

// A wooden floor: boards running up the canvas, each its own shade, with grain and the odd knot.
// `bump` draws the same boards as a height map (dark gaps), so the two line up.
/**
 * @param {boolean} bump
 * @returns {Draw}
 */
function floorBoards(bump) {
  return (ctx, w, h) => {
    const rnd = seeded(7);
    const boards = 8, bw = w / boards;
    ctx.fillStyle = bump ? '#808080' : '#9c7447';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < boards; i++) {
      let y = -rnd() * h * 0.5;
      while (y < h) {
        const len = h * (0.32 + rnd() * 0.3);
        const hue = 26 + rnd() * 7, sat = 34 + rnd() * 10, light = 38 + rnd() * 9;
        const x = i * bw;
        if (bump) {
          const level = 118 + Math.floor(rnd() * 20);
          ctx.fillStyle = `rgb(${level},${level},${level})`;
          ctx.fillRect(x, y, bw, len);
        } else {
          ctx.fillStyle = `hsl(${hue},${sat}%,${light}%)`;
          ctx.fillRect(x, y, bw, len);
          // grain: long streaks, a little lighter or darker than the board
          for (let k = 0; k < 26; k++) {
            ctx.strokeStyle = `hsla(${hue},${sat}%,${light + (rnd() - 0.55) * 22}%,${0.12 + rnd() * 0.2})`;
            ctx.lineWidth = 0.6 + rnd() * 1.6;
            const gx = x + rnd() * bw;
            ctx.beginPath();
            ctx.moveTo(gx, y);
            ctx.bezierCurveTo(gx + (rnd() - 0.5) * 7, y + len * 0.33, gx + (rnd() - 0.5) * 7, y + len * 0.66, gx + (rnd() - 0.5) * 5, y + len);
            ctx.stroke();
          }
          if (rnd() < 0.3) {
            const kx = x + bw * (0.25 + rnd() * 0.5), ky = y + len * (0.2 + rnd() * 0.6), kr = 3 + rnd() * 4;
            const g = ctx.createRadialGradient(kx, ky, 0, kx, ky, kr * 2.2);
            g.addColorStop(0, 'rgba(60,34,14,0.75)');
            g.addColorStop(1, 'rgba(60,34,14,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(kx, ky, kr, kr * 2.2, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // the gaps: along the board's right edge and across its end
        ctx.fillStyle = bump ? '#202020' : 'rgba(40,22,8,0.62)';
        ctx.fillRect(x + bw - 1.5, y, 1.5, len);
        ctx.fillRect(x, y + len - 1.5, bw, 1.5);
        y += len;
      }
    }
    if (!bump) speckle(ctx, w, h, rnd, 5000, 0.05);
  };
}

/** The floor's colour and bump maps, for a floor `width` by `depth` metres. */
export function floorTextures(/** @type {number} */ width, /** @type {number} */ depth) {
  const repeatX = width / 1.2, repeatY = depth / 2.4;
  const map = tiled(canvasTexture(floorBoards(false), 512, 1024), repeatX, repeatY);
  const bumpMap = tiled(canvasTexture(floorBoards(true), 512, 1024), repeatX, repeatY);
  bumpMap.colorSpace = THREE.NoColorSpace;
  return { map, bumpMap };
}

// A painted wall: beadboard panelling up to the chair rail, plain paint above, both a little
// uneven, and darker where the wall meets the floor and the ceiling.
/**
 * @param {number} length the wall's length in metres
 * @param {string} paint the colour above the rail
 * @param {string} panel the colour of the panelling
 * @param {number} railShare how far up the wall the rail is, 0..1
 */
export function wallTexture(length, paint, panel, railShare) {
  const tex = canvasTexture((ctx, w, h) => {
    const rnd = seeded(21);
    const rail = h * (1 - railShare);
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, w, rail);
    // paint that isn't perfectly even: big soft blotches
    for (let k = 0; k < 40; k++) {
      const x = rnd() * w, y = rnd() * rail, r = 30 + rnd() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rnd() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(70,50,20,0.04)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.fillStyle = panel;
    ctx.fillRect(0, rail, w, h - rail);
    // the boards of the panelling
    const boards = 4, bw = w / boards;
    for (let i = 0; i < boards; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(i * bw, rail, 2, h - rail);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(i * bw + 2, rail, 1.5, h - rail);
    }
    speckle(ctx, w, h, rnd, 2600, 0.035);
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(50,34,14,0.3)');
    shade.addColorStop(0.14, 'rgba(50,34,14,0)');
    shade.addColorStop(0.9, 'rgba(20,12,4,0)');
    shade.addColorStop(1, 'rgba(20,12,4,0.32)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  }, 256, 1024);
  return tiled(tex, length / 0.6, 1);
}

/** Ceiling tiles, 60 cm square: one tile to the canvas. */
export function ceilingTexture(/** @type {number} */ width, /** @type {number} */ depth) {
  const tex = canvasTexture((ctx, w, h) => {
    const rnd = seeded(33);
    ctx.fillStyle = '#efe9da';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) {
      ctx.fillStyle = 'rgba(90,80,60,' + (0.08 + rnd() * 0.2) + ')';
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, 0.4 + rnd() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#c9c1ac';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }, 128, 128);
  return tiled(tex, width / 0.6, depth / 0.6);
}

/* ---------------- outside the windows ---------------- */

// A sunny schoolyard: sky and clouds, far hills, a line of trees, a field and a fence.
export function outsideTexture() {
  return canvasTexture((ctx, w, h) => {
    const rnd = seeded(5);
    const horizon = h * 0.62;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#3f8fe0');
    sky.addColorStop(0.6, '#9fd0f7');
    sky.addColorStop(1, '#e6f4ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon);
    // the sun's glare, high up
    const glare = ctx.createRadialGradient(w * 0.3, h * 0.05, 0, w * 0.3, h * 0.05, h * 0.6);
    glare.addColorStop(0, 'rgba(255,250,225,0.95)');
    glare.addColorStop(0.25, 'rgba(255,244,205,0.4)');
    glare.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glare;
    ctx.fillRect(0, 0, w, horizon);
    // clouds: heaps of soft blobs with flat bottoms
    for (let c = 0; c < 9; c++) {
      const cx = rnd() * w, cy = h * (0.08 + rnd() * 0.36), s = 18 + rnd() * 34;
      for (let k = 0; k < 9; k++) {
        const x = cx + (rnd() - 0.5) * s * 4, y = cy - rnd() * s * 0.7, r = s * (0.5 + rnd() * 0.6);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.7, 'rgba(255,255,255,0.7)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    // far hills, hazy and blue, then nearer and greener
    for (const [base, amp, colour] of /** @type {[number, number, string][]} */ ([[0.56, 0.05, '#8fb5c9'], [0.6, 0.035, '#7fae8c'], [0.635, 0.02, '#5f9a61']])) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(0, h);
      const phase = rnd() * 10;
      for (let x = 0; x <= w; x += 8) {
        ctx.lineTo(x, h * base - Math.sin(x * 0.006 + phase) * h * amp - Math.sin(x * 0.019 + phase * 2) * h * amp * 0.4);
      }
      ctx.lineTo(w, h);
      ctx.fill();
    }
    // the field
    const grass = ctx.createLinearGradient(0, horizon, 0, h);
    grass.addColorStop(0, '#7dbb5c');
    grass.addColorStop(1, '#4f9440');
    ctx.fillStyle = grass;
    ctx.fillRect(0, h * 0.66, w, h * 0.34);
    for (let k = 0; k < 1400; k++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,200,0.08)' : 'rgba(20,70,20,0.1)';
      ctx.fillRect(rnd() * w, h * 0.66 + rnd() * h * 0.34, 2 + rnd() * 5, 1);
    }
    // trees along the far edge of the field
    for (let k = 0; k < 26; k++) {
      const x = rnd() * w, s = 16 + rnd() * 26, y = h * 0.665;
      ctx.fillStyle = '#5a3d22';
      ctx.fillRect(x - s * 0.07, y - s * 0.5, s * 0.14, s * 0.55);
      for (const [dx, dy, r] of [[0, -0.95, 0.52], [-0.34, -0.72, 0.4], [0.34, -0.7, 0.42], [0, -0.6, 0.45]]) {
        ctx.fillStyle = `hsl(${105 + rnd() * 25},${42 + rnd() * 14}%,${28 + rnd() * 12}%)`;
        ctx.beginPath();
        ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,190,0.16)';
      ctx.beginPath();
      ctx.arc(x - s * 0.15, y - s * 1.05, s * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // a white fence in front of them
    ctx.fillStyle = 'rgba(250,250,245,0.9)';
    ctx.fillRect(0, h * 0.7, w, 2);
    ctx.fillRect(0, h * 0.72, w, 2);
    for (let x = 0; x < w; x += 14) ctx.fillRect(x, h * 0.69, 2.5, h * 0.045);
  }, 2048, 512);
}

/* ---------------- the chalkboard ---------------- */

/**
 * The slate, before anything is written on it: wiped in arcs, dusty at the bottom, and with a
 * few of the class's doodles in the corners.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 */
export function drawSlate(ctx, w, h) {
  const rnd = seeded(11);
  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#1f4a33');
  base.addColorStop(1, '#173c29');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // where the eraser went: broad pale arcs
  ctx.lineCap = 'round';
  for (let k = 0; k < 46; k++) {
    ctx.strokeStyle = 'rgba(235,240,225,' + (0.012 + rnd() * 0.03) + ')';
    ctx.lineWidth = 26 + rnd() * 50;
    const x = rnd() * w, y = rnd() * h, r = 80 + rnd() * 260, a = rnd() * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x, y, r, a, a + 0.5 + rnd() * 1.1);
    ctx.stroke();
  }
  speckle(ctx, w, h, rnd, 5000, 0.05);
  const dust = ctx.createLinearGradient(0, h * 0.8, 0, h);
  dust.addColorStop(0, 'rgba(240,240,225,0)');
  dust.addColorStop(1, 'rgba(240,240,225,0.1)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, h * 0.8, w, h * 0.2);
  // doodles, drawn in chalk
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  /** @param {string} colour */
  const chalk = (colour) => { ctx.strokeStyle = colour; ctx.fillStyle = colour; };
  // a star, top left
  chalk('rgba(250,225,120,0.75)');
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * (Math.PI * 4 / 5);
    ctx[i ? 'lineTo' : 'moveTo'](w * 0.06 + Math.cos(a) * 26, h * 0.13 + Math.sin(a) * 26);
  }
  ctx.closePath();
  ctx.stroke();
  // a sum, top right
  chalk('rgba(240,240,230,0.6)');
  ctx.font = '500 30px Fredoka, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('2 + 2 = 5', w * 0.84, h * 0.12);
  chalk('rgba(245,130,120,0.75)');
  ctx.beginPath();
  ctx.moveTo(w * 0.835, h * 0.135);
  ctx.lineTo(w * 0.975, h * 0.075);
  ctx.stroke();
  // a smiley and a sun, bottom corners
  chalk('rgba(150,215,245,0.6)');
  ctx.beginPath();
  ctx.arc(w * 0.055, h * 0.84, 24, 0, Math.PI * 2);
  ctx.moveTo(w * 0.055 + 13, h * 0.845);
  ctx.arc(w * 0.055, h * 0.845, 13, 0, Math.PI);
  ctx.stroke();
  ctx.fillRect(w * 0.055 - 9, h * 0.825, 4, 4);
  ctx.fillRect(w * 0.055 + 6, h * 0.825, 4, 4);
  chalk('rgba(250,225,120,0.6)');
  ctx.beginPath();
  ctx.arc(w * 0.945, h * 0.83, 16, 0, Math.PI * 2);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    ctx.moveTo(w * 0.945 + Math.cos(a) * 22, h * 0.83 + Math.sin(a) * 22);
    ctx.lineTo(w * 0.945 + Math.cos(a) * 32, h * 0.83 + Math.sin(a) * 32);
  }
  ctx.stroke();
  const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 1.1);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
}

/* ---------------- what hangs on the walls ---------------- */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {string} paper
 */
function sheet(ctx, w, h, paper) {
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  const shade = ctx.createLinearGradient(0, 0, w, h);
  shade.addColorStop(0, 'rgba(255,255,255,0.12)');
  shade.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
}

// The world's coastlines, roughly: each land a colour and its outline as longitude, latitude
// pairs (degrees; east and north are positive), which is also how the map wraps onto the globe.
const NORTH_AMERICA = '#7fbf6a', SOUTH_AMERICA = '#a5d16b', EURASIA = '#f2b46b', AFRICA = '#f0d96b', OCEANIA = '#e58f6b', ICE = '#f1f6f8';
/** @type {[string, number[]][]} */
const LANDS = [
  [NORTH_AMERICA, [-168, 66, -156, 71, -130, 70, -110, 68, -95, 69, -85, 70, -80, 64, -94, 60, -93, 57, -82, 52, -79, 55, -77, 62, -70, 61, -64, 58, -56, 52, -66, 48, -60, 46, -70, 43, -74, 40, -76, 35, -81, 31, -80, 25, -83, 29, -90, 29, -97, 26, -97, 20, -91, 18, -87, 21, -87, 16, -83, 10, -78, 8, -83, 8, -88, 13, -95, 16, -105, 20, -110, 23, -114, 30, -117, 33, -124, 40, -124, 48, -130, 55, -140, 60, -150, 60, -158, 57, -165, 60]],
  [ICE, [-55, 60, -43, 60, -22, 70, -20, 80, -35, 83, -60, 82, -70, 77, -55, 70]],
  [NORTH_AMERICA, [-85, 22, -75, 20, -78, 23]],
  [SOUTH_AMERICA, [-78, 8, -72, 12, -62, 10, -52, 5, -50, 0, -35, -6, -39, -15, -48, -25, -58, -38, -65, -42, -68, -52, -72, -54, -75, -48, -72, -35, -70, -18, -80, -5, -80, 2]],
  [EURASIA, [-9, 37, -9, 43, -1, 44, -5, 48, 2, 51, 8, 54, 5, 58, 5, 62, 14, 68, 25, 71, 40, 68, 44, 66, 60, 69, 70, 73, 80, 73, 100, 77, 115, 74, 140, 73, 160, 70, 180, 69, 180, 65, 170, 60, 163, 58, 160, 53, 156, 51, 155, 58, 143, 59, 135, 54, 141, 49, 132, 43, 128, 39, 126, 35, 122, 39, 118, 38, 122, 31, 120, 26, 114, 22, 108, 21, 106, 17, 109, 12, 105, 9, 100, 13, 99, 8, 103, 2, 101, 3, 98, 8, 98, 16, 94, 17, 91, 22, 87, 21, 80, 15, 78, 8, 73, 16, 72, 21, 67, 24, 61, 25, 57, 26, 52, 28, 48, 30, 51, 25, 56, 24, 59, 22, 55, 17, 45, 13, 43, 15, 39, 21, 35, 28, 35, 31, 36, 36, 30, 36, 27, 37, 26, 40, 29, 41, 40, 41, 41, 43, 37, 45, 33, 45, 30, 46, 28, 42, 24, 40, 23, 37, 20, 39, 19, 42, 14, 45, 12, 44, 16, 41, 18, 40, 16, 38, 12, 42, 9, 44, 3, 43, 0, 39, -2, 37, -5, 36]],
  [EURASIA, [-5, 50, 1, 51, 0, 54, -2, 58, -6, 57, -3, 53]],
  [EURASIA, [-10, 52, -6, 52, -6, 55, -9, 55]],
  [EURASIA, [-24, 64, -14, 64, -15, 66, -22, 66]],
  [EURASIA, [130, 32, 136, 34, 141, 37, 142, 42, 145, 44, 141, 45, 139, 38, 132, 34]],
  [EURASIA, [80, 9, 82, 7, 81, 6, 80, 7]],
  [EURASIA, [120, 18, 122, 18, 126, 8, 122, 7, 120, 12]],
  [AFRICA, [-17, 15, -17, 21, -10, 29, -6, 35, 10, 37, 11, 33, 20, 31, 32, 31, 34, 28, 37, 22, 39, 15, 43, 12, 51, 12, 48, 5, 41, -2, 39, -10, 40, -15, 35, -24, 32, -29, 26, -34, 19, -35, 17, -29, 12, -17, 13, -8, 9, 1, 9, 4, 4, 6, -4, 5, -8, 4, -13, 8]],
  [AFRICA, [44, -16, 50, -15, 48, -25, 44, -23]],
  [OCEANIA, [114, -22, 122, -18, 129, -15, 131, -12, 136, -12, 137, -16, 141, -13, 142, -11, 146, -19, 153, -26, 150, -37, 144, -38, 138, -35, 131, -31, 124, -33, 115, -34]],
  [OCEANIA, [173, -35, 178, -38, 174, -41, 170, -46, 167, -45, 172, -41]],
  [OCEANIA, [131, -1, 141, -3, 147, -6, 150, -10, 141, -9, 135, -4]],
  [OCEANIA, [109, 1, 117, 7, 119, 1, 114, -4, 110, -2]],
  [OCEANIA, [95, 5, 104, -3, 106, -6, 101, -3]],
  [OCEANIA, [106, -6, 114, -8, 114, -9, 106, -7]],
  [ICE, [-180, -72, -150, -76, -100, -73, -60, -65, -58, -74, -20, -72, 20, -70, 60, -67, 100, -66, 140, -67, 170, -72, 180, -72, 180, -90, -180, -90]],
];

/** @type {Record<string, Draw>} the posters, by name */
const POSTERS = {
  // the planets, on a night sky
  planets(ctx, w, h) {
    const rnd = seeded(41);
    sheet(ctx, w, h, '#141d3a');
    for (let k = 0; k < 130; k++) {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.3 + rnd() * 0.7) + ')';
      ctx.fillRect(rnd() * w, rnd() * h, 1.6, 1.6);
    }
    const sun = ctx.createRadialGradient(0, h / 2, 0, 0, h / 2, h * 0.42);
    sun.addColorStop(0, '#fff3b0');
    sun.addColorStop(0.6, '#ffb52e');
    sun.addColorStop(1, 'rgba(255,140,30,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w * 0.4, h);
    const planets = [[0.2, 7, '#b9a48c'], [0.29, 11, '#e0b56a'], [0.4, 12, '#4f9be0'], [0.5, 9, '#d8603d'], [0.64, 27, '#d9a877'], [0.8, 22, '#e3cf8f'], [0.91, 14, '#8fd6e0']];
    for (const [x, r, colour] of /** @type {[number, number, string][]} */ (planets)) {
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, h / 2, x * w, h * 0.46, 0, -0.9, 0.9);
      ctx.stroke();
      const y = h / 2 + Math.sin(x * 14) * h * 0.12;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(x * w, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,20,0.3)';
      ctx.beginPath();
      ctx.arc(x * w + r * 0.3, y + r * 0.2, r, -0.9, 1.6);
      ctx.fill();
      if (r === 22) {
        ctx.strokeStyle = '#f0e3b5';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(x * w, y, r * 1.7, r * 0.45, -0.3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  },
  // the alphabet, a letter to a coloured square
  alphabet(ctx, w, h) {
    sheet(ctx, w, h, '#fbf6e6');
    const colours = ['#e14b34', '#f2b93b', '#6cb56f', '#4f86ad', '#b06fc9', '#ef8a3c'];
    const n = 26, cw = w / n;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = colours[i % colours.length];
      ctx.fillRect(i * cw + 3, 6, cw - 6, h - 12);
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.floor(h * 0.42)}px Fredoka, sans-serif`;
      ctx.fillText(String.fromCharCode(65 + i), i * cw + cw / 2, h * 0.38);
      ctx.font = `600 ${Math.floor(h * 0.28)}px Fredoka, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(String.fromCharCode(97 + i), i * cw + cw / 2, h * 0.74);
    }
  },
  // a map of the world: every continent where it is, drawn from its coastline (see LANDS)
  map(ctx, w, h) {
    sheet(ctx, w, h, '#8ecbe6');
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    // a line of latitude and of longitude every 30 degrees
    for (let i = 1; i < 12; i++) {
      ctx.beginPath();
      if (i < 6) {
        ctx.moveTo(0, h * i / 6);
        ctx.lineTo(w, h * i / 6);
      }
      ctx.moveTo(w * i / 12, 0);
      ctx.lineTo(w * i / 12, h);
      ctx.stroke();
    }
    ctx.lineJoin = 'round';
    for (const [colour, coast] of LANDS) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      for (let i = 0; i < coast.length; i += 2) {
        const x = (coast[i] + 180) / 360 * w, y = (90 - coast[i + 1]) / 180 * h;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,70,60,0.4)';
      ctx.lineWidth = Math.max(1, w / 512);
      ctx.stroke();
    }
    ctx.strokeStyle = '#7a5a34';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, w, h);
  },
  // shapes and their colours
  shapes(ctx, w, h) {
    sheet(ctx, w, h, '#fff8e8');
    const cell = w / 3;
    const colours = ['#e14b34', '#4f86ad', '#f2b93b', '#6cb56f', '#b06fc9', '#ef8a3c'];
    for (let i = 0; i < 6; i++) {
      const cx = (i % 3) * cell + cell / 2, cy = h * (i < 3 ? 0.3 : 0.72), r = cell * 0.3;
      ctx.fillStyle = colours[i];
      ctx.beginPath();
      if (i === 0) ctx.arc(cx, cy, r, 0, Math.PI * 2);
      else if (i === 1) ctx.rect(cx - r, cy - r, r * 2, r * 2);
      else {
        const sides = [0, 0, 3, 5, 6, 8][i];
        for (let k = 0; k < sides; k++) {
          const a = -Math.PI / 2 + k * Math.PI * 2 / sides;
          ctx[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1);
        }
        ctx.closePath();
      }
      ctx.fill();
    }
    ctx.strokeStyle = '#2c4a66';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  },
  // a rainbow over a stack of books
  rainbow(ctx, w, h) {
    sheet(ctx, w, h, '#dff1ff');
    const bands = ['#e14b34', '#ef8a3c', '#f2c53b', '#6cb56f', '#4f86ad', '#8a6fc9'];
    bands.forEach((colour, i) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = w * 0.055;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.62, w * (0.42 - i * 0.055), Math.PI, 0);
      ctx.stroke();
    });
    for (const x of [0.14, 0.86]) {
      ctx.fillStyle = '#fff';
      for (const [dx, dy, r] of [[0, 0, 0.09], [0.07, 0.01, 0.07], [-0.07, 0.015, 0.065]]) {
        ctx.beginPath();
        ctx.arc((x + dx) * w, (0.63 + dy) * h, r * w, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    [['#c8341f', 0.5], ['#2f6a93', 0.42], ['#3f8f44', 0.36]].forEach(([colour, bw], i) => {
      ctx.fillStyle = /** @type {string} */ (colour);
      const width = /** @type {number} */ (bw) * w;
      ctx.fillRect((w - width) / 2, h * (0.9 - i * 0.075), width, h * 0.065);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect((w - width) / 2 + width * 0.92, h * (0.9 - i * 0.075) + 3, width * 0.06, h * 0.065 - 6);
    });
  },
  // numbers on a number line
  numbers(ctx, w, h) {
    sheet(ctx, w, h, '#fffdf2');
    const colours = ['#e14b34', '#4f86ad', '#6cb56f', '#f2b93b', '#b06fc9'];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const n = 11, cw = w / n;
    ctx.strokeStyle = '#3a3a3a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cw * 0.3, h * 0.78);
    ctx.lineTo(w - cw * 0.3, h * 0.78);
    ctx.stroke();
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = colours[i % colours.length];
      ctx.font = `700 ${Math.floor(h * 0.5)}px Fredoka, sans-serif`;
      ctx.fillText(String(i), i * cw + cw / 2, h * 0.38);
      ctx.fillRect(i * cw + cw / 2 - 1.5, h * 0.7, 3, h * 0.16);
    }
  },
};

/**
 * One of the classroom's posters.
 * @param {keyof typeof POSTERS} name
 * @param {number} w
 * @param {number} h
 */
export function posterTexture(name, w, h) {
  return canvasTexture(POSTERS[name], w, h);
}

/** A round rug in rings of colour. */
export function rugTexture() {
  return canvasTexture((ctx, w, h) => {
    const rnd = seeded(51);
    const rings = ['#2f6a93', '#f2b93b', '#e14b34', '#f6efdc', '#6cb56f', '#2f6a93', '#f6efdc', '#e14b34'];
    ctx.clearRect(0, 0, w, h);
    rings.forEach((colour, i) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, (w / 2) * (1 - i / rings.length) - 2, 0, Math.PI * 2);
      ctx.fill();
    });
    // the weave
    ctx.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 9000; k++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(rnd() * w, rnd() * h, 3, 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  }, 512, 512);
}

/** The cork board, covered in the class's work. */
export function corkTexture() {
  return canvasTexture((ctx, w, h) => {
    const rnd = seeded(61);
    ctx.fillStyle = '#b98953';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 3500; k++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(80,45,15,0.16)' : 'rgba(255,225,170,0.12)';
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    const papers = ['#fff8e6', '#ffe9a8', '#cfe8ff', '#ffd3d3', '#d8f3d0', '#fff8e6', '#e8dcff', '#fff8e6', '#ffe9a8'];
    papers.forEach((paper, j) => {
      const pw = 90 + rnd() * 50, ph = 100 + rnd() * 50;
      const x = 40 + (j % 3) * (w - 80) / 3 + rnd() * 40, y = 30 + Math.floor(j / 3) * (h - 60) / 3 + rnd() * 20;
      ctx.save();
      ctx.translate(x + pw / 2, y + ph / 2);
      ctx.rotate((rnd() - 0.5) * 0.3);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(-pw / 2 + 4, -ph / 2 + 5, pw, ph);
      ctx.fillStyle = paper;
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      // a child's drawing or a few lines of writing
      if (j % 2) {
        ctx.strokeStyle = 'rgba(60,70,90,0.5)';
        ctx.lineWidth = 2;
        for (let l = 0; l < 6; l++) {
          ctx.beginPath();
          ctx.moveTo(-pw / 2 + 12, -ph / 2 + 22 + l * 14);
          ctx.lineTo(-pw / 2 + 12 + (pw - 24) * (0.5 + rnd() * 0.5), -ph / 2 + 22 + l * 14);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = ['#e14b34', '#4f86ad', '#6cb56f', '#f2b93b'][j % 4];
        ctx.beginPath();
        ctx.arc(0, 4, pw * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6cb56f';
        ctx.fillRect(-pw / 2 + 8, ph / 2 - 22, pw - 16, 12);
      }
      ctx.fillStyle = ['#e14b34', '#2f6a93', '#f2b93b'][j % 3];
      ctx.beginPath();
      ctx.arc(0, -ph / 2 + 9, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }, 768, 512);
}

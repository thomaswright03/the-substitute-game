// The air of the room: shafts of sunlight slanting in through the windows, and dust drifting in
// them. Both are drawn as faint additive layers (no real light is computed), and both go when
// the graphics step down.
import * as THREE from 'three';
import './three-setup.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const group = new THREE.Group();
group.name = 'atmosphere';
group.userData.noAO = true;
const time = { value: 0 };

const shaftMat = new THREE.ShaderMaterial({
  uniforms: { time, colour: { value: new THREE.Color(1.0, 0.86, 0.6) } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform vec3 colour;
    uniform float time;
    varying vec2 vUv;
    float hash(float n) { return fract(sin(n) * 43758.5453); }
    float streaks(float x) {
      float i = floor(x), f = fract(x);
      return mix(hash(i), hash(i + 1.0), smoothstep(0.0, 1.0, f));
    }
    void main() {
      // brightest at the window, fading toward the floor, soft at both sides
      float along = mix(0.18, 1.0, vUv.y * vUv.y);
      float across = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
      float rays = 0.55 + 0.45 * streaks(vUv.x * 9.0 + time * 0.03);
      gl_FragColor = vec4(colour * along * across * rays * 0.085, 1.0);
    }`,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
  fog: false,
});

const dustMat = new THREE.ShaderMaterial({
  uniforms: { time, scale: { value: 1 } },
  vertexShader: `
    uniform float time;
    uniform float scale;
    attribute float phase;
    varying float vTwinkle;
    void main() {
      vec3 p = position;
      p.x += sin(time * 0.21 + phase * 6.3) * 0.12;
      p.y += sin(time * 0.17 + phase * 9.1) * 0.1;
      p.z += cos(time * 0.13 + phase * 4.7) * 0.12;
      vTwinkle = 0.5 + 0.5 * sin(time * 0.9 + phase * 20.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = scale * (2.0 + 5.0 * fract(phase * 7.0)) / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying float vTwinkle;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.05, d) * (0.25 + 0.5 * vTwinkle);
      gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * a, 1.0);
    }`,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});

/**
 * One sheet of light: a quad from an edge at the window, swept along the sunlight to the floor.
 * @param {THREE.Vector3} a one end of the edge at the window
 * @param {THREE.Vector3} b the other end
 * @param {THREE.Vector3} dir the way the light travels
 */
function sheet(a, b, dir) {
  /** @param {THREE.Vector3} p */
  const land = (p) => p.clone().addScaledVector(dir, p.y / -dir.y);
  const [a2, b2] = [land(a), land(b)];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...b2.toArray(), ...a2.toArray()], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  return geo;
}

/**
 * A window the sun comes through: on the wall at `x`, from z0 to z1 and from y0 up to y1.
 * @typedef {{x: number, z0: number, z1: number, y0: number, y1: number}} Opening
 */

/**
 * Builds the shafts and the dust for every window.
 * @param {THREE.Scene} scene
 * @param {Opening[]} openings
 * @param {THREE.Vector3} dir the way the sunlight travels (unit length, pointing down)
 */
export function buildAtmosphere(scene, openings, dir) {
  /** @type {THREE.BufferGeometry[]} */
  const sheets = [];
  /** @type {number[]} */
  const dust = [];
  /** @type {number[]} */
  const phases = [];
  let seed = 3;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const o of openings) {
    // sheets standing upright, across the window, and sheets lying along its height: seen from
    // any side, some of them face the eye
    const upright = 5, lying = 4;
    for (let i = 0; i < upright; i++) {
      const z = o.z0 + (o.z1 - o.z0) * (i + 0.5) / upright;
      sheets.push(sheet(new THREE.Vector3(o.x, o.y1, z), new THREE.Vector3(o.x, o.y0, z), dir));
    }
    for (let i = 0; i < lying; i++) {
      const y = o.y0 + (o.y1 - o.y0) * (i + 0.5) / lying;
      sheets.push(sheet(new THREE.Vector3(o.x, y, o.z0), new THREE.Vector3(o.x, y, o.z1), dir));
    }
    for (let k = 0; k < 70; k++) {
      const p = new THREE.Vector3(o.x, o.y0 + rnd() * (o.y1 - o.y0), o.z0 + rnd() * (o.z1 - o.z0));
      p.addScaledVector(dir, rnd() * (p.y / -dir.y) * 0.95);
      dust.push(p.x, p.y, p.z);
      phases.push(rnd());
    }
  }
  const shafts = new THREE.Mesh(mergeGeometries(sheets), shaftMat);
  shafts.raycast = () => {};
  shafts.frustumCulled = false;
  group.add(shafts);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(dust, 3));
  geo.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 1));
  const points = new THREE.Points(geo, dustMat);
  points.raycast = () => {};
  points.frustumCulled = false;
  group.add(points);
  scene.add(group);
}

let wanted = false; // by the graphics level
let hidden = false; // by whatever has put the lights out

/** @param {boolean} on */
export function setAtmosphere(on) {
  wanted = on;
  group.visible = wanted && !hidden;
}

/** No sun, no shafts of it: hides them whatever the graphics level says, until told otherwise. @param {boolean} hide */
export function hideAtmosphere(hide) {
  hidden = hide;
  group.visible = wanted && !hidden;
}

/**
 * @param {number} dt seconds since the last frame
 * @param {number} pixelsHigh the height of the drawing, in device pixels (for the size of the dust)
 */
export function updateAtmosphere(dt, pixelsHigh) {
  time.value += dt;
  dustMat.uniforms.scale.value = pixelsHigh * 0.0045;
}

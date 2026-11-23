// Putting the lights out. darken(1) leaves the classroom all but black: the lamps and the sun,
// the glow of the ceiling panels, the sky and the view through the windows, and the light the
// room reflects all go together; darken(0) puts everything back exactly as it was. Lights that
// belong to whatever is haunting the room (marked userData.own) are left alone.
import * as THREE from 'three';
import { scene } from './world.js';
import { hideAtmosphere } from './atmosphere.js';
import { doorObject } from './decor.js';
import { setProtestLight } from './protest.js';

const NIGHT = new THREE.Color(0x020104);

/**
 * @typedef {object} Before
 * @property {{light: THREE.Light, intensity: number}[]} lights
 * @property {{material: THREE.MeshBasicMaterial, colour: THREE.Color}[]} glows the ceiling panels and the view outside
 * @property {{material: THREE.MeshStandardMaterial, glow: number}[]} lit what shines by itself (the window in the door)
 * @property {THREE.Color} sky
 * @property {number} reflected
 */
/** @type {Before | null} */
let before = null;

function remember() {
  /** @type {Before} */
  const b = { lights: [], glows: [], lit: [], sky: /** @type {THREE.Color} */ (scene.background).clone(), reflected: scene.environmentIntensity };
  scene.traverse((o) => {
    const light = /** @type {THREE.Light} */ (o);
    if (light.isLight && !light.userData.own) b.lights.push({ light, intensity: light.intensity });
  });
  for (const part of ['ceilingLights', 'outside']) {
    const root = scene.getObjectByName(part);
    if (!root) continue;
    root.traverse((o) => {
      const material = /** @type {THREE.MeshBasicMaterial} */ (/** @type {THREE.Mesh} */ (o).material);
      if (material && material.isMeshBasicMaterial && !b.glows.some((g) => g.material === material)) b.glows.push({ material, colour: material.color.clone() });
    });
  }
  doorObject()?.traverse((o) => {
    const material = /** @type {THREE.MeshStandardMaterial} */ (/** @type {THREE.Mesh} */ (o).material);
    if (material && material.isMeshStandardMaterial && material.emissiveIntensity > 0) b.lit.push({ material, glow: material.emissiveIntensity });
  });
  return b;
}

/** @param {number} k from 0 (as it was) to 1 (dark) */
export function darken(k) {
  if (!before) {
    if (k <= 0) return;
    before = remember();
  }
  const left = 1 - Math.max(0, Math.min(1, k));
  for (const { light, intensity } of before.lights) light.intensity = intensity * left;
  for (const { material, colour } of before.glows) material.color.copy(colour).multiplyScalar(left);
  for (const { material, glow } of before.lit) material.emissiveIntensity = glow * left;
  /** @type {THREE.Color} */ (scene.background).copy(NIGHT).lerp(before.sky, left);
  scene.environmentIntensity = before.reflected * left;
  hideAtmosphere(k > 0.3);
  setProtestLight(left);
  if (k <= 0) before = null;
}

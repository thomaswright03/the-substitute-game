// Whether the game is being drawn the cheap way: the two lowest graphics levels (quality.js sets
// it, whether the player chose one or Automatic got there by itself). Shadows and glow are off
// for everything at those levels already (world.js); this is for whatever has work of its own to
// cut as well: fewer particles, no sleeves of light. It is kept here, with nothing imported, so
// that anything in the game can ask.
let lean = false;

/** @param {boolean} on */
export function setLean(on) {
  lean = !!on;
}

/** Whether there is less to be drawn: fewer particles, and none of the extras. */
export function leanGraphics() {
  return lean;
}

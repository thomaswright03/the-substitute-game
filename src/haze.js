// The green haze that hangs low in the room once enough of the class has eaten from the buffet
// (gas.js draws it): how thick it is, worked out apart from the drawing so that it can be tested.
// It thickens with the number of students the food has disagreed with, and it clears through an
// open window in a few seconds; with every window shut, it lingers.

const EACH = 0.3; // how much each affected student adds, before they start to overlap
const RISES = 6; // seconds for it to gather
const LINGERS = 28; // ...and to thin by itself, with the windows shut
const AIRS = 2.5; // ...and with one wide open
const DRAUGHT = 0.9; // how much of it an open window keeps from gathering at all

/**
 * How thick the haze would get if things stayed as they are: 0 (none) to 1.
 * @param {number} affected how many students in the room the food has disagreed with
 * @param {number} open how much the windows are letting through: 0 all shut, 1 one wide open (crowd.js)
 */
export function hazeTarget(affected, open) {
  const air = Math.max(0, Math.min(1, open));
  return (1 - Math.exp(-EACH * Math.max(0, affected))) * (1 - DRAUGHT * air);
}

/**
 * The haze a moment later.
 * @param {number} level how thick it is now, 0 to 1
 * @param {number} affected
 * @param {number} open
 * @param {number} dt seconds
 */
export function stepHaze(level, affected, open, dt) {
  const target = hazeTarget(affected, open);
  const air = Math.max(0, Math.min(1, open));
  // gathering is slow; clearing is slower still, unless there is a window to clear it through
  const seconds = target > level ? RISES : LINGERS * (AIRS / LINGERS) ** air;
  return target + (level - target) * Math.exp(-Math.max(0, dt) / seconds);
}

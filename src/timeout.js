// The timeout corner. A student given a timeout gets up, walks to the corner beside the door and
// sits on the one chair there, facing straight into the corner (roam.js walks them there and
// world.js sits them down), until somebody else is sent: then they get up and go back to their
// own desk, and the newcomer has the chair. Whoever is on it cries: quietly from across the
// room, plainer the nearer the teacher comes and the more squarely they look, and never loud.
import * as THREE from 'three';
import './three-setup.js';
import { STUDENTS, TIMEOUT } from './data.js';
import { S } from './session.js';
import { scene, world } from './world.js';
import { CHAIR } from './scene.js';
import { box, mergeStatic, shadows } from './decor.js';
import { inTimeout } from './roam.js';
import { heard, loopNow, setLoop, stopLoop } from './audio.js';
import * as R from './rules.js';
import { frozen } from './session.js';
import { onSpoken } from './call.js';
import { saidAnyOf } from './hearing.js';
import { lookup } from './strings.js';
import { emit } from './bus.js';

const CRY = 'cry';
const QUIET = 0.13; // how much of the recording is let through, close to and not looked at
const LOUDEST = 0.22; // ...and the most there ever is of it, right beside them and looking: well under a speaking voice

/** @type {Set<string>} whose crying is sounding */
const crying = new Set();

/** The chair in the corner: one, turned 45 degrees to face straight into it, its back to the room. */
export function buildTimeoutCorner() {
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xb5482f, roughness: 0.55 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x8d949b, roughness: 0.28, metalness: 0.9 });
  const all = new THREE.Group();
  all.name = 'timeoutCorner';
  // (built facing the board, as the students' own chairs are, and then turned to the corner)
  const chair = new THREE.Group();
  chair.add(box(0.44, 0.035, 0.44, seatMat, 0, CHAIR.seatY + 0.007, 0));
  const back = box(0.44, 0.3, 0.03, seatMat, 0, 0.8, 0.232);
  back.rotation.x = 0.1;
  chair.add(back);
  for (const x of [-0.18, 0.18]) {
    chair.add(box(0.03, 0.42, 0.03, legMat, x, 0.64, 0.225));
    for (const dz of [-0.19, 0.19]) chair.add(box(0.03, CHAIR.seatY - 0.01, 0.03, legMat, x, (CHAIR.seatY - 0.01) / 2, dz));
  }
  chair.position.set(TIMEOUT.seat.x, 0, TIMEOUT.seat.z);
  chair.rotation.y = TIMEOUT.yaw - Math.PI;
  all.add(chair);
  scene.add(mergeStatic(shadows(all)));
}

/** The crying, from where each of them sits, as the teacher hears it now. */
export function updateTimeout() {
  for (const s of STUDENTS) {
    const st = S.game.students[s.id];
    const sobbing = S.running && S.game.phase !== 'over' && !!st && st.detained && !st.removed && inTimeout(s.id) && !S.floored.has(s.id) && !S.lifted.has(s.id);
    if (!sobbing) {
      if (crying.delete(s.id)) stopLoop(CRY + '#' + s.id);
      continue;
    }
    crying.add(s.id);
    const h = heard(world.students[s.id].position, null);
    setLoop(CRY + '#' + s.id, { gain: S.paused ? 0 : Math.min(LOUDEST, QUIET * h.gain), pan: h.pan, cutoff: 20000 });
  }
}

/** Who is in the corner, and how loud each one's crying is (for the tests). */
export function timeoutNow() {
  return STUDENTS.filter((s) => inTimeout(s.id)).map((s) => {
    const g = world.students[s.id];
    return { id: s.id, x: g.position.x, z: g.position.z, yaw: g.rotation.y, cry: loopNow(CRY + '#' + s.id) };
  });
}

/* ---------------- letting them out ---------------- */

// The teacher can end a timeout themselves: looking at the student in the corner from close by,
// the use key sends them back to their desk (aim.js), and so does telling them to ("go sit down",
// or any of the other ways of sending a student back to their seat).
export function setupTimeout() {
  onSpoken((said) => {
    const id = S.aim.studentId;
    const st = id ? S.game.students[id] : null;
    if (!id || !st || !st.detained || st.removed || !S.running || frozen()) return false;
    const ways = lookup('desk.dismissals');
    if (!Array.isArray(ways) || !saidAnyOf(said, ways.filter((way) => typeof way === 'string'))) return false;
    if (R.endTimeout(S.game, id)) emit('rulesChanged');
    return true;
  });
}

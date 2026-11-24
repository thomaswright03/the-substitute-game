// How loud and from which side a sound in the room reaches the teacher (src/ears.js).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LOUD, heardAt } from '../../src/ears.js';
import { ROOM, STUDENTS } from '../../src/data.js';

// standing at the back of the room, looking at the board (down -z)
const ears = { x: 0, z: 4, fx: 0, fz: -1 };

describe('hearing the room', () => {
  it('is louder the closer the teacher stands', () => {
    const far = heardAt(ears, 0, -5).gain;
    const mid = heardAt(ears, 0, 0).gain;
    const near = heardAt(ears, 0, 3).gain;
    assert.ok(far < mid && mid < near, `${far} < ${mid} < ${near}`);
    // the length of the room away it is still there, as a murmur
    assert.ok(far > 0.2 && far < near / 2);
  });

  it('is louder looked at than with your back to it', () => {
    const ahead = heardAt(ears, 0, 1).gain;
    const beside = heardAt(ears, 3, 4).gain;
    const behind = heardAt(ears, 0, 7).gain;
    assert.ok(ahead > beside && beside > behind, `${ahead} > ${beside} > ${behind}`);
    // turning to face the one behind brings them up
    assert.ok(heardAt({ ...ears, fz: 1 }, 0, 7).gain > behind * 1.5);
  });

  it('comes from the side it is on', () => {
    assert.ok(heardAt(ears, 3, 2).pan > 0.3, 'to the right of someone facing the board');
    assert.ok(heardAt(ears, -3, 2).pan < -0.3, 'to the left');
    assert.equal(Math.abs(heardAt(ears, 0, 0).pan), 0);
    // facing the back wall instead, right and left swap
    assert.ok(heardAt({ ...ears, fz: 1 }, 3, 2).pan < -0.3);
    // right beside you it is in both ears, and nothing blows up standing on the spot
    assert.ok(Math.abs(heardAt(ears, 0.3, 4).pan) < 0.3);
    assert.deepEqual(heardAt(ears, 0, 4).pan, 0);
  });

  it('never leaves a sound in the room unheard or deafening', () => {
    for (let x = -ROOM.halfWidth; x <= ROOM.halfWidth; x += 0.7) {
      for (let z = ROOM.frontZ; z <= ROOM.backZ; z += 0.7) {
        for (const [fx, fz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const h = heardAt({ ...ears, fx, fz }, x, z);
          assert.ok(h.gain > 0.2 && h.gain < 1.8, `gain ${h.gain} at ${x},${z}`);
          assert.ok(h.pan >= -1 && h.pan <= 1);
        }
      }
    }
  });

  it('has exactly one loud kid, who is a good deal louder', () => {
    assert.equal(STUDENTS.filter((s) => s.loud).length, 1);
    assert.ok(LOUD.gain >= 1.5 && LOUD.bass > 6);
  });
});

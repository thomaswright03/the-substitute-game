// What the students are called for short (data.js): the first name that floats over each head,
// and the two who share one.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { STUDENTS, sharesFirstName, shortName } from '../../src/data.js';

describe('short names', () => {
  test('a first name each, and a last initial for the two Mikes', () => {
    assert.deepEqual(STUDENTS.map((s) => shortName(s.id)), ['Dixie', 'Ben', 'Moe', 'Steve', 'Hugh', 'Mike H.', 'Gabe', 'Mike O.']);
  });

  test('no two students have the same short name', () => {
    const names = STUDENTS.map((s) => shortName(s.id));
    assert.equal(new Set(names).size, names.length);
  });

  test('only the Mikes share a first name', () => {
    assert.deepEqual(STUDENTS.filter((s) => sharesFirstName(s.id)).map((s) => s.id), ['mikeHunt', 'mikeOxlong']);
  });
});

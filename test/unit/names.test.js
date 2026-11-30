// What the students are called for short (data.js): the first name that floats over each head,
// and the two who share one.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { STUDENTS, TWIN_LINE, sharesFirstName, shortName } from '../../src/data.js';
import { lineCatalogue, slotOf } from '../../src/clips.js';
import { LANGUAGES } from '../../src/strings.js';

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

describe('the roll-call answer somebody gives every period', () => {
  test('is “Start diggin in yo butt twin”, word for word, in English', () => {
    assert.equal(LANGUAGES.en.table.rollCall.lines[TWIN_LINE], 'Start diggin in yo butt twin');
  });

  test('is a line of every language’s roll call', () => {
    for (const [code, language] of Object.entries(LANGUAGES)) {
      const line = language.table.rollCall.lines[TWIN_LINE];
      assert.ok(typeof line === 'string' && line.length > 0, code);
    }
  });

  test('is in every student’s catalogue of lines to record, under the same name', () => {
    assert.equal(slotOf('rollcall', TWIN_LINE), 'rollcall.8');
    for (const s of STUDENTS) {
      const roll = lineCatalogue(s.id).find((g) => g.situation === 'rollcall');
      const line = roll?.lines.find((l) => l.slot === 'rollcall.8');
      assert.equal(line?.text, 'Start diggin in yo butt twin', s.id);
    }
  });
});

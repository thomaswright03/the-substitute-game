// Names (data.js): the two students who share a first name, and the roll-call answer that is
// not left to chance.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { STUDENTS, TWIN_LINE, sharesFirstName } from '../../src/data.js';
import { lineCatalogue, slotOf } from '../../src/clips.js';
import { LANGUAGES } from '../../src/strings.js';

describe('first names', () => {
  test('only the Mikes share one (they are the two highlighted on the attendance sheet)', () => {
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

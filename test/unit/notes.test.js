// The notes Dixie passes (notes.js): whose each one is, what kind, who answers when it is read
// out, which one comes up, and whether each can be read aloud into a microphone.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { NOTES, answers, pickNote } from '../../src/notes.js';
import { STUDENTS } from '../../src/data.js';
import { LANGUAGES } from '../../src/strings.js';
import { shareSaid } from '../../src/hearing.js';
import { lineCatalogue, teacherLines } from '../../src/clips.js';
import { seeded } from './helpers.js';

const everybody = () => true;

describe('the notes', () => {
  test('there is one entry for every note in every language, each with an author who is in the class and is not the one passing it', () => {
    for (const [code, { table }] of Object.entries(LANGUAGES)) assert.equal(table.note.texts.length, NOTES.length, code);
    for (const note of NOTES) {
      assert.ok(STUDENTS.some((s) => s.id === note.author), note.author);
      assert.notEqual(note.author, 'dixieNormous');
      assert.ok(['sub', 'brag', 'roast'].includes(note.kind));
      // (a roast is about somebody else in the class; nothing else is about anybody)
      assert.equal(!!note.target, note.kind === 'roast');
      if (note.target) assert.ok(STUDENTS.some((s) => s.id === note.target) && note.target !== note.author);
    }
  });

  test('they are spread over the class, and no boast is Steve’s', () => {
    assert.ok(new Set(NOTES.map((n) => n.author)).size >= 6);
    for (const note of NOTES) if (note.kind === 'brag') assert.notEqual(note.author, 'steve');
    assert.deepEqual([...new Set(NOTES.map((n) => n.kind))].sort(), ['brag', 'roast', 'sub']);
  });

  test('when one is read out its author answers for it, or the one a roast was about; and each of them has two things to say, in every language', () => {
    assert.deepEqual(answers({ kind: 'sub', author: 'hughJass' }), { id: 'hughJass', list: 'sub' });
    assert.deepEqual(answers({ kind: 'brag', author: 'mikeOxlong' }), { id: 'mikeOxlong', list: 'brag' });
    assert.deepEqual(answers({ kind: 'roast', author: 'moeLester', target: 'steve' }), { id: 'steve', list: 'back' });
    for (const [code, { table }] of Object.entries(LANGUAGES)) {
      for (const note of NOTES) {
        const who = answers(note);
        const lines = table.note.after[who.list][who.id];
        assert.ok(Array.isArray(lines) && lines.length === 2 && lines.every((l) => typeof l === 'string' && l.length > 3), `${code} ${who.list} ${who.id}`);
      }
      // (and nobody has lines for a note they could never answer)
      for (const [list, by] of Object.entries(table.note.after)) {
        for (const id of Object.keys(by)) assert.ok(NOTES.some((n) => answers(n).id === id && answers(n).list === list), `${code} ${list}.${id}`);
      }
    }
  });

  test('the note that comes up has its author in the room (and a roast, its target), and is not the same one twice running', () => {
    const rnd = seeded(3);
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const next = pickNote(everybody, rnd, last);
      assert.ok(next >= 0 && next < NOTES.length);
      assert.notEqual(next, last);
      last = next;
    }
    // with only Hugh and Dixie left, it is always his
    for (let i = 0; i < 20; i++) assert.equal(NOTES[pickNote((id) => ['hughJass', 'dixieNormous'].includes(id), rnd, -1)].author, 'hughJass');
    // Steve gone: nothing of his, and not the roast of him either
    for (let i = 0; i < 100; i++) {
      const note = NOTES[pickNote((id) => id !== 'steve', rnd, -1)];
      assert.notEqual(note.author, 'steve');
      assert.notEqual(note.target, 'steve');
    }
    // nobody who wrote one is left: one comes up all the same
    assert.ok(pickNote((id) => id === 'dixieNormous', rnd, -1) >= 0);
  });

  test('every one can be read aloud: with the slang a speech engine has never heard left out, enough of it is still heard', () => {
    // (asides.js takes a finished sentence that has 42% of the note's words in it, and at least two of them)
    const SLANG = /\b(actin|rn|lowk|jestermaxing|tbh|npc|goofies|kinda|sub|sentience|subhuman|bro)\b/gi;
    for (const note of LANGUAGES.en.table.note.texts) {
      const plain = note.replace(/[’']/g, "'").replace(SLANG, ' ');
      const share = shareSaid(plain, note), words = note.split(/\s+/).length;
      assert.ok(share >= 0.7 * 0.6, `${Math.round(share * 100)}% of “${note}”`);
      assert.ok(share * words >= 2, note);
    }
  });

  test('the teacher has all of them to record, and each student the lines they answer with', () => {
    const notes = teacherLines().filter((l) => l.slot.startsWith('note.'));
    assert.deepEqual(notes.map((l) => l.slot), NOTES.map((_, i) => 'note.' + i));
    assert.equal(notes[8].text, 'I put goofies on stretchers!');
    const slots = (id) => (lineCatalogue(id).find((g) => g.situation === 'afterNote')?.lines || []).map((l) => l.slot);
    assert.deepEqual(slots('hughJass'), ['afterNote.sub.0', 'afterNote.sub.1']);
    assert.deepEqual(slots('benDover'), ['afterNote.sub.0', 'afterNote.sub.1', 'afterNote.brag.0', 'afterNote.brag.1']);
    assert.deepEqual(slots('steve'), ['afterNote.sub.0', 'afterNote.sub.1', 'afterNote.back.0', 'afterNote.back.1']);
    assert.deepEqual(slots('dixieNormous'), []);
    // (nobody is embarrassed any more: the old reaction is not in anybody's lines)
    for (const s of STUDENTS) assert.ok(!lineCatalogue(s.id).some((g) => g.situation === 'read'));
  });
});

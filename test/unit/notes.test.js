// The notes Dixie passes (notes.js): whose each one is, what kind, what happens in the room when
// it is read out, which one comes up, and whether each can be read aloud into a microphone.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { NOTES, castOf, pickNote } from '../../src/notes.js';
import { STUDENTS } from '../../src/data.js';
import { ENGLISH, LANGUAGES } from '../../src/strings.js';
import { shareSaid } from '../../src/hearing.js';
import { lineCatalogue, teacherLines } from '../../src/clips.js';
import { seeded } from './helpers.js';

const everybody = () => true;
const inClass = (/** @type {string | undefined} */ id) => STUDENTS.some((s) => s.id === id);
/** The note whose words begin like this. @param {string} start */
const noteThat = (start) => NOTES[ENGLISH.note.texts.findIndex((text) => text.startsWith(start))];
/** The lines a scene has somebody say, as [who, list, line]. @param {import('../../src/notes.js').Note} note */
const said = (note) => note.scene.flatMap((beat) => ('say' in beat ? [[beat.say, beat.list, beat.line]] : []));

describe('the notes', () => {
  test('there is one entry for every note in every language, each with an author who is in the class and is not the one passing it', () => {
    for (const [code, { table }] of Object.entries(LANGUAGES)) assert.equal(table.note.texts.length, NOTES.length, code);
    for (const note of NOTES) {
      assert.ok(inClass(note.author), note.author);
      assert.notEqual(note.author, 'dixieNormous');
      assert.ok(['sub', 'brag', 'roast', 'crush', 'love'].includes(note.kind));
      // (a roast is about somebody else in the class, and a love letter is to somebody; nothing else is about anybody)
      assert.equal(!!note.target, note.kind === 'roast' || note.kind === 'love');
      if (note.target) assert.ok(inClass(note.target) && note.target !== note.author);
      assert.ok(note.scene.length >= 1);
    }
    // every kind has its line in the log, and so does a note whose author is not there to enjoy it
    for (const [code, { table }] of Object.entries(LANGUAGES)) {
      assert.deepEqual(Object.keys(table.log.readNote).sort(), [...new Set(NOTES.map((n) => n.kind)), 'unsigned'].sort(), code);
    }
  });

  test('the owner’s set: the three he cut are gone, four are Gabe’s, two are Hugh’s and two are Steve’s', () => {
    assert.equal(NOTES.length, 8);
    for (const gone of ['fourth law of motion', 'jestermaxing', 'I AM NPC']) assert.ok(!ENGLISH.note.texts.some((text) => text.includes(gone)), gone);
    for (const start of ['This sub actin', 'word to everything I love', 'This teacher the kind to clap', 'I put goofies']) assert.equal(noteThat(start).author, 'gabeIches', start);
    for (const start of ['Bro your forehead', 'It’s dudes like this']) assert.equal(noteThat(start).author, 'hughJass', start);
    assert.equal(noteThat('Bro your forehead').target, 'steve');
    for (const start of ['Hey I have a crush on the teacher', 'I love you Dixie and I always have. Do you want to hang out sometime?']) assert.equal(noteThat(start).author, 'steve', start);
    // (not every student has a note any more, and nobody but the three has one)
    assert.deepEqual([...new Set(NOTES.map((n) => n.author))].sort(), ['gabeIches', 'hughJass', 'steve']);
  });

  test('what is said when one is read out: Gabe’s own two for the swiss cheese, Hugh’s one for the shampoo, Steve’s answer about his forehead', () => {
    const after = ENGLISH.note.after;
    assert.deepEqual(said(noteThat('This sub actin')), [['gabeIches', 'swiss', undefined]]);
    assert.deepEqual(after.swiss.gabeIches, ['I really do it to folks!', 'Come find out about this switch and I ain’t talm bout the lights, bitch']);
    // (the T-shirt has one line, the plane and the goofies two each; his drafts are gone)
    assert.deepEqual(said(noteThat('word to everything I love')), [['gabeIches', 'shirt', undefined]]);
    assert.deepEqual(after.shirt.gabeIches, ['I mean it! You wanna meet God homie?']);
    assert.equal(ENGLISH.note.texts[4], 'This teacher the kind to clap when the plane lands');
    assert.deepEqual(said(noteThat('This teacher the kind to clap')), [['gabeIches', 'plane', undefined]]);
    assert.deepEqual(after.plane.gabeIches, ['Don’t be mad at me cus you look goofy!', 'Don’t act like it ain’t true!']);
    assert.deepEqual(said(noteThat('I put goofies')), [['gabeIches', 'brag', undefined]]);
    assert.deepEqual(after.brag.gabeIches, ['I really do, so act goofy and you can be next!', 'That’s a fact!']);
    assert.equal(after.sub.gabeIches, undefined);
    assert.deepEqual(said(noteThat('It’s dudes like this')), [['hughJass', 'sub', undefined]]);
    assert.deepEqual(after.sub.hughJass, ['Am I wrong?! You’re a SUBSTITUTE!']);
    // Hugh wrote the one about the forehead, and it is Steve who answers it
    assert.deepEqual(said(noteThat('Bro your forehead')), [['steve', 'back', undefined]]);
    assert.equal(after.back.steve.length, 2);
  });

  test('Steve’s crush on the teacher: the whole class turns to him and laughs, and then he says his line', () => {
    const note = noteThat('Hey I have a crush on the teacher');
    assert.equal(note.kind, 'crush');
    assert.deepEqual(note.scene.map((beat) => Object.keys(beat)[0]), ['laugh', 'say']);
    const [laugh, line] = note.scene;
    assert.ok('laugh' in laugh && laugh.at === 'steve' && laugh.seconds >= 2, 'they look at him, and the laugh is over before he speaks');
    assert.ok('say' in line && line.say === 'steve');
    assert.deepEqual(ENGLISH.note.after.crush.steve, ['You guys are so mean!']);
    assert.deepEqual(castOf(note), ['steve']);
  });

  test('Steve’s letter to Dixie: three seconds of silence, her answer, his question, her reason, and a short laugh at him', () => {
    const note = noteThat('I love you Dixie');
    assert.equal(note.kind, 'love');
    assert.equal(note.target, 'dixieNormous');
    assert.deepEqual(note.scene.map((beat) => Object.keys(beat)[0]), ['wait', 'say', 'say', 'say', 'laugh']);
    assert.deepEqual(note.scene[0], { wait: 3 });
    const after = ENGLISH.note.after.love;
    const words = said(note).map(([who, list, line]) => [who, ENGLISH.note.after[list][who][line]]);
    assert.deepEqual(words, [['dixieNormous', 'Ew! No!'], ['steve', 'Why not?!'], ['dixieNormous', 'Cus..... you’re chopped!']]);
    assert.deepEqual(after, { dixieNormous: ['Ew! No!', 'Cus..... you’re chopped!'], steve: ['Why not?!'] });
    // she turns to him to say them
    for (const beat of note.scene) if ('say' in beat && beat.say === 'dixieNormous') assert.equal(beat.to, 'steve');
    const laugh = note.scene[4];
    assert.ok('laugh' in laugh && laugh.at === 'steve' && laugh.laugh === 'laughClass' && laugh.seconds < 3, 'brief, and at him');
    // it needs the two of them in the room, and the one it is to is the one who passes notes
    assert.deepEqual(castOf(note).sort(), ['dixieNormous', 'steve']);
    assert.equal(STUDENTS.find((s) => s.id === note.target)?.type, 'notes');
  });

  test('every line a scene calls for is there in every language, and nobody has lines no scene calls for', () => {
    for (const [code, { table }] of Object.entries(LANGUAGES)) {
      /** @type {Set<string>} */
      const used = new Set();
      for (const note of NOTES) {
        for (const [who, list, line] of said(note)) {
          const lines = table.note.after[list]?.[who];
          assert.ok(Array.isArray(lines) && lines.length >= 1 && lines.every((l) => typeof l === 'string' && l.length > 3), `${code} ${list} ${who}`);
          if (line !== undefined) assert.ok(line < lines.length, `${code} ${list} ${who} ${line}`);
          // (a list a scene says "any of" is said from end to end; one it takes numbered lines from has only those)
          for (let i = 0; i < lines.length; i++) if (line === undefined || line === i) used.add(`${list}.${who}.${i}`);
          assert.equal(lines.length, ENGLISH.note.after[list][who].length, `${code} ${list} ${who}`);
        }
      }
      for (const [list, by] of Object.entries(table.note.after)) {
        for (const [who, lines] of Object.entries(by)) lines.forEach((_, i) => assert.ok(used.has(`${list}.${who}.${i}`), `${code} ${list}.${who}.${i}`));
      }
    }
  });

  test('the note that comes up has its author in the room (and whoever it is about, or to), and is not the same one twice running', () => {
    const rnd = seeded(3);
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const next = pickNote(everybody, rnd, last);
      assert.ok(next >= 0 && next < NOTES.length);
      assert.notEqual(next, last);
      last = next;
    }
    // with only Hugh and Dixie left, it is always the one of his that is about nobody else
    for (let i = 0; i < 20; i++) {
      const note = NOTES[pickNote((id) => ['hughJass', 'dixieNormous'].includes(id), rnd, -1)];
      assert.equal(note.author, 'hughJass');
      assert.equal(note.target, undefined);
    }
    // Steve gone: nothing of his, and not the roast of him either
    for (let i = 0; i < 100; i++) {
      const note = NOTES[pickNote((id) => id !== 'steve', rnd, -1)];
      assert.notEqual(note.author, 'steve');
      assert.notEqual(note.target, 'steve');
    }
    // Dixie gone (somebody else was caught with it): never the letter to her
    for (let i = 0; i < 100; i++) assert.notEqual(NOTES[pickNote((id) => id !== 'dixieNormous', rnd, -1)].kind, 'love');
    // nobody who wrote one is left: one comes up all the same
    assert.ok(pickNote((id) => id === 'dixieNormous', rnd, -1) >= 0);
  });

  test('every one can be read aloud: with the slang a speech engine has never heard left out, enough of it is still heard', () => {
    // (asides.js takes a finished sentence that has 42% of the note's words in it, and at least two of them)
    const SLANG = /\b(actin|rn|goofies|sub|bro)\b/gi;
    for (const note of ENGLISH.note.texts) {
      const plain = note.replace(/[’']/g, "'").replace(SLANG, ' ');
      const share = shareSaid(plain, note), words = note.split(/\s+/).length;
      assert.ok(share >= 0.7 * 0.6, `${Math.round(share * 100)}% of “${note}”`);
      assert.ok(share * words >= 2, note);
    }
    // (and "bro" is still in the one note of his that has it)
    assert.equal(ENGLISH.note.texts.filter((text) => /\bbro\b/i.test(text)).length, 1);
  });

  test('the teacher has all of them to record, and each student the lines they say afterwards', () => {
    const notes = teacherLines().filter((l) => l.slot.startsWith('note.'));
    assert.deepEqual(notes.map((l) => l.slot), NOTES.map((_, i) => 'note.' + i));
    assert.equal(notes[5].text, 'I put goofies on stretchers!');
    assert.equal(notes[6].text, 'Hey I have a crush on the teacher');
    const slots = (/** @type {string} */ id) => (lineCatalogue(id).find((g) => g.situation === 'afterNote')?.lines || []).map((l) => l.slot);
    assert.deepEqual(slots('gabeIches'), ['afterNote.swiss.0', 'afterNote.swiss.1', 'afterNote.shirt.0', 'afterNote.plane.0', 'afterNote.plane.1', 'afterNote.brag.0', 'afterNote.brag.1']);
    assert.deepEqual(slots('hughJass'), ['afterNote.sub.0']);
    assert.deepEqual(slots('steve'), ['afterNote.back.0', 'afterNote.back.1', 'afterNote.crush.0', 'afterNote.love.0']);
    assert.deepEqual(slots('dixieNormous'), ['afterNote.love.0', 'afterNote.love.1']);
    for (const id of ['benDover', 'moeLester', 'mikeHunt', 'mikeOxlong']) assert.deepEqual(slots(id), [], id);
    // (nobody is embarrassed by the old reaction any more: it is not in anybody's lines)
    for (const s of STUDENTS) assert.ok(!lineCatalogue(s.id).some((g) => g.situation === 'read'));
  });
});

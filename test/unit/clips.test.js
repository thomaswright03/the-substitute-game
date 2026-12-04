// Recorded voice lines: which lines exist, which recording a student's line uses, and the
// manifest scripts/voices.mjs writes for the files that ship with the game.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  CLIP_EXTENSIONS, GUNMAN_VOICE, MAX_CLIP_BYTES, PRINCIPAL_VOICE, PROTESTER_VOICES, SITUATIONS, TEACHER_VOICE, VISITOR_VOICES, WHOLE_CLASS, clipKey, findClip, gunmanLines,
  guessSlots, lineCatalogue, loadManifest, ownClip, protesterLines, recordedCount, removeAllClips, removeClip, saveClip, signAloud, slotOf, visitorLines, visitorSlot,
} from '../../src/clips.js';
import { STUDENTS } from '../../src/data.js';
import { ENGLISH, LANGUAGES, setLanguage } from '../../src/strings.js';
import { PROTEST_VOICES, SPEAKERS, castProblems, extraLines, fillCast, scanVoices } from '../../scripts/voices.mjs';

const decodeOk = async () => 1.5;
const file = (name, size = 100, type = 'audio/mpeg') => new File([new Uint8Array(size)], name, { type });

describe('line slots', () => {
  test('a line is named by its situation and number', () => {
    assert.equal(slotOf('shout.talk', 1), 'talk.1');
    assert.equal(slotOf('shout.active.phone', 0), 'active.phone.0');
    assert.equal(slotOf('rollcall', 3), 'rollcall.3');
  });

  test('every situation a student reacts with is listed', () => {
    const kinds = Object.keys(ENGLISH.shout);
    for (const kind of kinds) assert.ok(SITUATIONS.includes(kind), `${kind} is in SITUATIONS`);
    assert.ok(SITUATIONS.includes('rollcall'));
  });

  test('a student has the lines of their own way of acting up, and every shared one', () => {
    for (const s of STUDENTS) {
      const slots = lineCatalogue(s.id).flatMap((g) => g.lines.map((l) => l.slot));
      assert.ok(slots.includes('active.' + s.type + '.0'), s.id);
      assert.ok(!slots.some((slot) => slot.startsWith('active.') && !slot.startsWith('active.' + s.type + '.')), s.id);
      assert.ok(slots.includes('talk.2') && slots.includes('rollcall.7'));
      assert.equal(new Set(slots).size, slots.length, 'no slot twice');
    }
  });

  test('the whole class has the lines of every way of acting up', () => {
    const slots = lineCatalogue(WHOLE_CLASS).flatMap((g) => g.lines.map((l) => l.slot));
    for (const type of new Set(STUDENTS.map((s) => s.type))) assert.ok(slots.includes('active.' + type + '.1'), type);
  });

  test('a guess at hangman is recorded in two parts: what comes before the letter, and each letter of the alphabet', () => {
    const groups = lineCatalogue('gabeIches');
    const leads = groups.find((g) => g.situation === 'guessLead'), letters = groups.find((g) => g.situation === 'letter');
    // ('{letter}!' has nothing before its letter, and so no lead-in to record)
    assert.deepEqual(leads?.lines.map((l) => [l.slot, l.text]), [['guessLead.0', 'Is there a letter'], ['guessLead.2', 'I’ll say'], ['guessLead.3', 'Um…']]);
    assert.equal(letters?.lines.length, 26);
    assert.deepEqual(letters?.lines.slice(0, 3).map((l) => [l.slot, l.text]), [['letter.A', 'A'], ['letter.B', 'B'], ['letter.C', 'C']]);
    assert.equal(letters?.lines.at(-1)?.slot, 'letter.Z');
    // which of them say a given guess, in order
    assert.deepEqual(guessSlots(0, 'E'), ['guessLead.0', 'letter.E']);
    assert.deepEqual(guessSlots(1, 'Q'), ['letter.Q']);
    assert.deepEqual(guessSlots(3, 'T'), ['guessLead.3', 'letter.T']);
    // (in the other languages the lead-ins are cut from their own guesses)
    setLanguage('es');
    assert.deepEqual(lineCatalogue('gabeIches').find((g) => g.situation === 'guessLead')?.lines.map((l) => l.text), ['¿Hay alguna', 'Yo digo la', 'Eh… ¿la']);
    setLanguage('fr');
    assert.deepEqual(lineCatalogue('gabeIches').find((g) => g.situation === 'guessLead')?.lines.map((l) => l.text), ['Est-ce qu’il y a un', 'Je dis', 'Euh…']);
    setLanguage('en');
  });

  test('each punishment has lines that answer it in particular: the owner’s own set for the corner, the lightning, a slap and something thrown', () => {
    const said = Object.fromEntries(lineCatalogue('steve').flatMap((g) => g.lines.map((l) => [l.slot, l.text])));
    const all = (/** @type {string} */ kind) => Object.keys(said).filter((slot) => slot.startsWith(kind + '.')).sort().map((slot) => said[slot]);
    // (yelled at, and the principal: as they were recorded, never reworded in place)
    assert.equal(said['talk.0'], 'Ugh. Fine.');
    assert.equal(said['talk.3'], 'Ow, my ears!');
    assert.equal(said['talk.5'], 'I think I’ve gone deaf.');
    assert.equal(said['principal.3'], 'Not the principal! Anything but the principal!');
    // the timeout corner; the lightning; a slap; something thrown: his lists, whole, and nothing else
    assert.deepEqual(all('detention'), ['Not the corner!', 'This is bullshit!']);
    assert.deepEqual(all('zap'), ['What the HELL was THAT?!', 'Everything hurts!', 'What the hell, man?! You’re CRAZY!']);
    assert.deepEqual(all('slap'), ['OW! My face!', 'Ow! Is it really that deep?', 'Ow! Have you lost your MIND?!', 'What’s your problem, man?!']);
    assert.deepEqual(all('pelt'), ['You THREW that at me?!', 'Right in the head!', 'Control yourself, dude!', 'Damn, that hurt!']);
    for (const [kind, count] of [['talk', 6], ['detention', 2], ['principal', 6], ['zap', 3], ['slap', 4], ['pelt', 4]]) {
      assert.equal(all(kind).length, count, kind);
    }
    // (what is said as the cloud gathers, and by somebody caught throwing, are lists of their own)
    assert.equal(all('zapFear').length, 3);
    assert.equal(all('caught').length, 3);
    // every language has the same lists, line for line
    for (const [code, { table }] of Object.entries(LANGUAGES)) {
      for (const kind of ['detention', 'zap', 'slap', 'pelt']) assert.equal(table.shout[kind].length, ENGLISH.shout[kind].length, `${code} ${kind}`);
    }
  });

  test('the lines are the ones the game shows, in the same order', () => {
    const talk = lineCatalogue('steve').find((g) => g.situation === 'talk');
    assert.deepEqual(talk?.lines.map((l) => l.text), ENGLISH.shout.talk);
    const roll = lineCatalogue('steve').find((g) => g.situation === 'rollcall');
    assert.deepEqual(roll?.lines.map((l) => l.text), ENGLISH.rollCall.lines);
  });
});

describe('which recording a line uses', () => {
  test('nothing is recorded to begin with', () => {
    assert.equal(findClip('en', 'steve', 'talk.0'), null);
    assert.equal(ownClip('en', 'steve', 'talk.0'), null);
  });

  test('a student’s own recording beats the whole class’s, which beats nothing', async () => {
    await saveClip('en', WHOLE_CLASS, 'talk.0', file('class.mp3'), decodeOk);
    assert.equal(findClip('en', 'steve', 'talk.0')?.name, 'class.mp3');
    await saveClip('en', 'steve', 'talk.0', file('steve.mp3'), decodeOk);
    assert.equal(findClip('en', 'steve', 'talk.0')?.name, 'steve.mp3');
    assert.equal(findClip('en', 'benDover', 'talk.0')?.name, 'class.mp3');
    assert.equal(ownClip('en', 'benDover', 'talk.0'), null, 'the studio shows only a student’s own');
  });

  test('recordings are kept per language', async () => {
    await saveClip('en', 'steve', 'zap.1', file('ow.mp3'), decodeOk);
    assert.equal(findClip('es', 'steve', 'zap.1'), null);
  });

  test('replacing a recording makes cached copies stale', async () => {
    const a = await saveClip('en', 'moeLester', 'calm.0', file('a.mp3'), decodeOk);
    const b = await saveClip('en', 'moeLester', 'calm.0', file('b.mp3'), decodeOk);
    assert.notEqual(a.version, b.version);
    assert.equal(findClip('en', 'moeLester', 'calm.0')?.name, 'b.mp3');
  });

  test('a file from the game’s folder is used, but an upload beats it', () => {
    loadManifest({ version: 1, clips: { 'en/hughJass/hit.0': 'en/hughJass/hit.0.mp3', 'en/all/hit.1': 'en/all/hit.1.ogg', bad: 7 } });
    const own = findClip('en', 'hughJass', 'hit.0');
    assert.equal(own?.source, 'file');
    assert.match(own?.url || '', /assets\/voices\/en\/hughJass\/hit\.0\.mp3$/);
    assert.equal(findClip('en', 'steve', 'hit.1')?.name, 'hit.1.ogg');
    assert.equal(findClip('en', 'steve', 'hit.0'), null);
  });

  test('a manifest that isn’t one is ignored', () => {
    assert.doesNotThrow(() => { loadManifest(null); loadManifest('x'); loadManifest({ clips: 3 }); });
  });

  test('removing an upload brings back whatever was behind it', async () => {
    await saveClip('en', 'hughJass', 'hit.0', file('mine.mp3'), decodeOk);
    assert.equal(findClip('en', 'hughJass', 'hit.0')?.source, 'upload');
    await removeClip('en', 'hughJass', 'hit.0');
    assert.equal(findClip('en', 'hughJass', 'hit.0')?.source, 'file');
  });

  test('removing all of one student’s uploads leaves the others’', async () => {
    await saveClip('en', 'mikeHunt', 'called.0', file('1.mp3'), decodeOk);
    await saveClip('en', 'mikeHunt', 'called.1', file('2.mp3'), decodeOk);
    await saveClip('en', 'steve', 'called.0', file('s.mp3'), decodeOk);
    assert.equal(recordedCount('en', 'mikeHunt').own, 2);
    await removeAllClips('en', 'mikeHunt');
    assert.equal(recordedCount('en', 'mikeHunt').own, 0);
    assert.equal(findClip('en', 'steve', 'called.0')?.name, 's.mp3');
  });

  test('a recording the browser can’t read, an empty file and a huge one are turned away', async () => {
    const before = recordedCount('en', 'gabeIches').own;
    await assert.rejects(saveClip('en', 'gabeIches', 'calm.0', file('x.mp3'), async () => { throw new Error('bad'); }));
    await assert.rejects(saveClip('en', 'gabeIches', 'calm.0', file('empty.mp3', 0), decodeOk), /empty/);
    await assert.rejects(saveClip('en', 'gabeIches', 'calm.0', file('big.wav', MAX_CLIP_BYTES + 1), decodeOk), /tooBig/);
    assert.equal(recordedCount('en', 'gabeIches').own, before);
  });

  test('the count says how many of a student’s own lines are recorded', () => {
    const { own } = recordedCount('en', 'steve');
    // (Mike Hunt wrote none of the notes, has no question for the motivational speaker, and no line in the mentalist's act)
    const total = recordedCount('en', 'mikeHunt').total;
    assert.equal(total, 103);
    assert.equal(recordedCount('en', 'mikeOxlong').total, total);
    assert.equal(recordedCount('en', 'dixieNormous').total, total + 3, 'the two things she says to Steve about his letter, and what she says when the mentalist has the number she was told');
    assert.equal(recordedCount('en', 'benDover').total, total + 2, 'his question for the motivational speaker, and what he says when the mentalist has his number');
    assert.equal(recordedCount('en', 'moeLester').total, total + 4, 'his question, and the three things he says to Chief Sunfire');
    assert.equal(recordedCount('en', 'hughJass').total, total + 3, 'his question, what he says when his note about the substitute is read out, and what he asks of the name on the board');
    assert.equal(recordedCount('en', 'gabeIches').total, total + 8, 'his question, and what he says for each of his four notes: two things, but one for the T-shirt');
    assert.equal(recordedCount('en', 'steve').total, total + 7, 'his question, his word to the class pet, his two answers about his forehead, one line in each of his own two notes, and that he wants to go home');
    assert.ok(own >= 1);
    assert.equal(clipKey('en', 'steve', 'talk.0'), 'en/steve/talk.0');
  });
});

describe('the recordings folder', () => {
  /** @param {Record<string, string>} tree */
  async function folder(tree) {
    const dir = await mkdtemp(join(tmpdir(), 'voices-'));
    for (const path of Object.keys(tree)) {
      await mkdir(join(dir, path, '..'), { recursive: true });
      await writeFile(join(dir, path), tree[path]);
    }
    return dir;
  }

  test('files are listed under the key the game looks them up by', async () => {
    const dir = await folder({
      'en/benDover/talk.1.mp3': 'x', 'en/all/called.0.WAV': 'x', 'es/mikeHunt/active.sleep.2.ogg': 'x',
    });
    const { clips, problems } = await scanVoices(dir);
    assert.deepEqual(clips, {
      'en/all/called.0': 'en/all/called.0.WAV',
      'en/benDover/talk.1': 'en/benDover/talk.1.mp3',
      'es/mikeHunt/active.sleep.2': 'es/mikeHunt/active.sleep.2.ogg',
    });
    assert.deepEqual(problems, []);
    await rm(dir, { recursive: true });
  });

  test('files the game would never use are reported, not listed', async () => {
    const dir = await folder({
      'xx/benDover/talk.1.mp3': 'x', 'en/nobody/talk.1.mp3': 'x', 'en/benDover/talk.9.mp3': 'x',
      'en/benDover/notes.txt': 'x', 'en/benDover/active.sleep.0.mp3': 'x', 'en/benDover/talk.0.mp3': 'x',
    });
    const { clips, problems } = await scanVoices(dir);
    assert.deepEqual(Object.keys(clips), ['en/benDover/talk.0']);
    assert.equal(problems.length, 5);
    await rm(dir, { recursive: true });
  });

  test('a missing folder is an empty one', async () => {
    assert.deepEqual(await scanVoices(join(tmpdir(), 'no-such-voices-folder')), { clips: {}, problems: [] });
  });

  test('the shipped manifest lists nothing that isn’t there', async () => {
    const manifest = JSON.parse(readFileSync(new URL('../../assets/voices/manifest.json', import.meta.url), 'utf8'));
    const { clips } = await scanVoices(new URL('../../assets/voices/', import.meta.url).pathname);
    assert.deepEqual(manifest, { version: 1, clips }, 'run npm run voices');
  });

  test('the script and the game accept the same kinds of file', () => {
    const source = readFileSync(new URL('../../src/clips.js', import.meta.url), 'utf8');
    assert.ok(source.includes(JSON.stringify(CLIP_EXTENSIONS).replace(/"/g, "'").replace(/,/g, ', ')));
  });
});

describe('the men at the protest', () => {
  test('every sign is a line each of the sign-readers can say, in a sentence’s letters and not in capitals', () => {
    const lines = protesterLines();
    assert.equal(lines.length, ENGLISH.protest.signs.length);
    assert.deepEqual(lines[0], { slot: 'sign.0', text: 'Stop period cramps', sign: 'STOP PERIOD CRAMPS' });
    assert.deepEqual(lines.map((l) => l.sign), ENGLISH.protest.signs);
    assert.deepEqual(lines.map((l) => l.slot), ENGLISH.protest.signs.map((_, i) => 'sign.' + i));
    for (const line of lines) assert.equal(line.text.toUpperCase(), line.sign);
    assert.equal(lines[10].text, 'What do we want? No cramps!');
    assert.equal(lines[11].text, 'I’m just here for the snacks');
    assert.ok(PROTESTER_VOICES.length >= 4 && PROTESTER_VOICES.length <= 6);
  });

  test('a sign is said the same way in the other languages', () => {
    try {
      setLanguage('es');
      assert.equal(signAloud('¿QUÉ QUEREMOS? ¡CERO CÓLICOS!'), '¿Qué queremos? ¡Cero cólicos!');
      assert.equal(protesterLines().length, ENGLISH.protest.signs.length);
      setLanguage('fr');
      assert.equal(signAloud('ON VEUT QUOI ? ZÉRO CRAMPE !'), 'On veut quoi ? Zéro crampe !');
      assert.equal(signAloud('C’EST MA FEMME QUI M’ENVOIE'), 'C’est ma femme qui m’envoie');
      assert.equal(protesterLines().length, ENGLISH.protest.signs.length);
    } finally {
      setLanguage('en');
    }
  });

  test('everything the man with the pistol says is a line of his', () => {
    const lines = gunmanLines();
    assert.equal(lines.length, ENGLISH.gun.sure.length + ENGLISH.gun.reload.length + ENGLISH.gun.full.length);
    assert.deepEqual(lines[0], { slot: 'sure.0', text: ENGLISH.gun.sure[0] });
    assert.ok(lines.some((l) => l.slot === 'reload.2' && l.text === ENGLISH.gun.reload[2]));
    assert.ok(lines.some((l) => l.slot === 'full.1' && l.text === ENGLISH.gun.full[1]));
    assert.equal(new Set(lines.map((l) => l.slot)).size, lines.length);
  });

  test('a recording of theirs is found by who says it and which line it is', () => {
    loadManifest({ clips: { 'en/protester2/sign.3': 'en/protester2/sign.3.mp3', 'en/gunman/reload.0': 'en/gunman/reload.0.mp3' } });
    assert.equal(findClip('en', 'protester2', 'sign.3')?.source, 'file');
    assert.equal(findClip('en', 'protester1', 'sign.3'), null, 'another man’s recording is not his');
    assert.equal(findClip('en', GUNMAN_VOICE, 'reload.0')?.name, 'reload.0.mp3');
    assert.equal(findClip('es', GUNMAN_VOICE, 'reload.0'), null);
  });

  test('their recordings are listed from the folder, and a file that is nobody’s line is not', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'voices-'));
    const tree = ['en/protester1/sign.0.mp3', 'en/protester5/sign.11.mp3', 'fr/gunman/full.1.mp3', 'en/gunman/sign.0.mp3', 'en/protester1/reload.0.mp3', 'en/protester6/sign.0.mp3', 'en/protester2/sign.12.mp3'];
    for (const path of tree) {
      await mkdir(join(dir, path, '..'), { recursive: true });
      await writeFile(join(dir, path), 'x');
    }
    const { clips, problems } = await scanVoices(dir);
    assert.deepEqual(clips, {
      'en/protester1/sign.0': 'en/protester1/sign.0.mp3',
      'en/protester5/sign.11': 'en/protester5/sign.11.mp3',
      'fr/gunman/full.1': 'fr/gunman/full.1.mp3',
    });
    assert.equal(problems.length, 4);
    await rm(dir, { recursive: true });
  });

  test('extraLines knows the speakers who are not students', () => {
    assert.equal(extraLines('steve'), null);
    assert.equal(extraLines(WHOLE_CLASS), null);
    assert.deepEqual(extraLines('protester4'), protesterLines());
    assert.deepEqual(extraLines(GUNMAN_VOICE), gunmanLines());
    assert.ok((extraLines(TEACHER_VOICE) || []).some((l) => l.slot === 'call.steve'));
    assert.deepEqual(extraLines(PRINCIPAL_VOICE)?.map((l) => l.slot), ['verdict']);
    assert.deepEqual(PROTEST_VOICES, [...PROTESTER_VOICES, GUNMAN_VOICE]);
  });
});

describe('the cast (assets/voices/cast.json)', () => {
  const cast = JSON.parse(readFileSync(new URL('../../assets/voices/cast.json', import.meta.url), 'utf8')).voices;
  /** @param {{name?: string}} entry */
  const first = (entry) => String(entry.name).split(/[\s,-]+/)[0].toLowerCase();

  test('no protester has the voice of a student, of the principal or of the teacher', () => {
    const inside = [...STUDENTS.map((s) => s.id), PRINCIPAL_VOICE, TEACHER_VOICE];
    for (const id of inside) assert.ok(cast[id], id + ' is in the cast');
    const takenIds = new Set(inside.map((id) => cast[id].id));
    const takenNames = new Set(inside.map((id) => first(cast[id])));
    for (const who of PROTEST_VOICES) {
      assert.ok(cast[who] && cast[who].id && cast[who].name, who + ' has a voice');
      assert.ok(!takenIds.has(cast[who].id), `${who} has the voice id of somebody in the class`);
      assert.ok(!takenNames.has(first(cast[who])), `${who} is ${cast[who].name}, who is somebody in the class`);
    }
  });

  test('...and each of them has a voice of his own', () => {
    assert.equal(new Set(PROTEST_VOICES.map((who) => cast[who].id)).size, PROTEST_VOICES.length);
    assert.equal(new Set(PROTEST_VOICES.map((who) => first(cast[who]))).size, PROTEST_VOICES.length);
    assert.deepEqual(castProblems(cast), []);
  });

  test('a cast that breaks the rule is turned away, by id or by name', () => {
    const steves = { ...cast, protester3: { ...cast.steve } };
    assert.deepEqual(castProblems(steves), [`protester3 has the voice "${cast.steve.name}", which is steve's`]);
    const byName = { ...cast, [GUNMAN_VOICE]: { name: first(cast[PRINCIPAL_VOICE]).toUpperCase(), id: 'another-id' } };
    assert.equal(castProblems(byName).length, 1);
    assert.match(castProblems(byName)[0], /^gunman has the voice .* which is principal's$/);
    const twins = { ...cast, protester5: { ...cast.protester1 } };
    assert.deepEqual(castProblems(twins), [`protester1 has the voice "${cast.protester1.name}", which is protester5's`]);
    const missing = { ...cast, protester2: undefined };
    assert.deepEqual(castProblems(missing), ['protester2 has no voice']);
    assert.deepEqual(castProblems(missing, { complete: false }), []);
  });

  // an account as ElevenLabs lists it: every voice the cast names, under its full name (one the
  // cast knows only by its id is the owner's own addition), and two of ElevenLabs' own that
  // nobody has yet (the caterer and the sombrero man are given those)
  const account = () => [
    ...Object.values(cast).map((entry) => (entry.name
      ? { id: entry.id, name: entry.name.includes(' - ') ? entry.name : entry.name + ' - Some, Description', category: 'premade', labels: { gender: 'male', age: 'young' } }
      : { id: entry.id, name: 'Added ' + entry.id.slice(0, 4) + ' - The Owner’s Choice', category: 'professional', labels: { gender: 'male', age: 'middle_aged' } })),
    { id: 'stock-one', name: 'Aaron - Stock, Friendly', category: 'premade', labels: { gender: 'male', age: 'young' } },
    { id: 'stock-two', name: 'Abel - Stock, Bright', category: 'premade', labels: { gender: 'male', age: 'young' } },
  ];

  test('everyone the cast names is looked up on the account, by id or else by name', () => {
    const settled = fillCast(structuredClone(cast), account());
    assert.deepEqual(Object.keys(settled).sort(), SPEAKERS.map((s) => s.id).sort());
    // (the full name the account lists him under: the file has it already once a recording run has settled it)
    assert.equal(settled.protester1.name, account().find((voice) => voice.id === cast.protester1.id).name);
    assert.equal(settled.protester1.id, cast.protester1.id);
    assert.deepEqual(castProblems(settled), []);
    // a wrong id in the file: the name still finds him, and the file is put right
    const wrongId = structuredClone(cast);
    wrongId[GUNMAN_VOICE].id = 'not-an-id';
    assert.equal(fillCast(wrongId, account())[GUNMAN_VOICE].id, cast[GUNMAN_VOICE].id);
    // ...but a name that only begins the same way is somebody else
    const lookalike = account().map((v) => (v.id === cast.protester5.id ? { ...v, name: cast.protester5.name + 'a - Somebody Else' } : v));
    const byName = structuredClone(cast);
    byName.protester5.id = 'not-an-id';
    assert.throws(() => fillCast(byName, lookalike), /protester5/);
  });

  test('a protester’s voice the account doesn’t have stops the script before anything is recorded', () => {
    for (const who of PROTEST_VOICES) {
      const without = account().filter((v) => v.id !== cast[who].id);
      assert.throws(() => fillCast(structuredClone(cast), without), new RegExp(`cast\\.json gives ${who} the voice "${cast[who].name}", which your account doesn't have`));
    }
  });

  test('a protester the cast leaves out is given a voice nobody has, or the cast is turned away', () => {
    const open = structuredClone(cast);
    delete open.protester4;
    const spare = { id: 'spare-id', name: 'Spare - A Voice', category: 'premade', labels: { gender: 'male', age: 'old' } };
    const settled = fillCast(open, [...account().filter((v) => v.id !== cast.protester4.id), spare]);
    assert.equal(settled.protester4.id, 'spare-id');
    assert.deepEqual(castProblems(settled), []);
    // with nothing spare he would be handed somebody's voice: the check after casting catches it
    const tight = structuredClone(cast);
    delete tight.protester4;
    const shared = fillCast(tight, account().filter((v) => v.id !== cast.protester4.id));
    assert.equal(castProblems(shared).length, 1);
    assert.match(castProblems(shared)[0], /protester4/);
  });

  test('the recording script counts the protesters’ lines without sending anything, and turns a bad name away', () => {
    const script = new URL('../../scripts/elevenlabs.mjs', import.meta.url).pathname;
    const env = { ...process.env, ELEVENLABS_API_KEY: '' };
    const dry = spawnSync(process.execPath, [script, '--dry-run', '--force', '--directed', '--model', 'eleven_v4', '--who', 'protesters'], { encoding: 'utf8', env });
    const lines = PROTESTER_VOICES.length * protesterLines().length + gunmanLines().length;
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, new RegExp(`^${lines} of ${lines} lines to record`));
    assert.match(dry.stdout, /en\/protester1\/sign\.0: \[shouting\] Stop period cramps/);
    assert.match(dry.stdout, /Nothing was sent \(dry run\)\./);
    const one = spawnSync(process.execPath, [script, '--dry-run', '--force', '--directed', '--model', 'eleven_v4', '--who', 'gunman'], { encoding: 'utf8', env });
    assert.match(one.stdout, new RegExp(`^${gunmanLines().length} of ${gunmanLines().length} lines`));
    assert.match(one.stdout, /en\/gunman\/sure\.0: \[nonchalant\] /);
    assert.match(one.stdout, /en\/gunman\/reload\.0: \[gruff\] /);
    assert.match(one.stdout, /en\/gunman\/full\.0: \[amused\] /);
    const bad = spawnSync(process.execPath, [script, '--dry-run', '--who', 'protesters,nobody'], { encoding: 'utf8', env });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Nobody called nobody/);
  });
});

describe('whoever the phone brings', () => {
  const cast = JSON.parse(readFileSync(new URL('../../assets/voices/cast.json', import.meta.url), 'utf8')).voices;

  test('each of the five who speak has their lines in the catalogue, named after where they come from', () => {
    setLanguage('en');
    assert.deepEqual(VISITOR_VOICES, ['guru', 'chief', 'caterer', 'hatMan', 'hypnotist']);
    assert.equal(visitorSlot('guru.answers', 3), 'answers.3');
    assert.equal(visitorSlot('chief.lines', 0), 'lines.0');
    // the speaker: the opener, the pool he draws from, "So fix your lives" and the closer
    const guru = visitorLines('guru');
    assert.deepEqual(guru.map((l) => l.slot), ['intro.0', 'answers.0', 'answers.1', 'answers.2', 'answers.3', 'outro.0', 'empty.0']);
    // (the last of them is all he says to a room with nobody in it: the owner's line, word for word)
    assert.equal(guru[6].text, 'Damn, everybody got slimed out. Nice.');
    assert.equal(guru[0].text, ENGLISH.guru.intro[0]);
    assert.equal(guru[5].text, ENGLISH.guru.outro[0]);
    // the chief: as much of his land acknowledgement as he gets through, and what he says to the boy who interrupts it
    assert.deepEqual(visitorLines('chief').map((l) => l.slot), ['lines.0', 'lines.1', 'replies.0', 'replies.1', 'replies.2']);
    assert.equal(visitorSlot('chief.replies', 2), 'replies.2');
    assert.equal(visitorLines('chief')[4].text, ENGLISH.chief.replies[2]);
    assert.deepEqual(visitorLines('caterer'), [{ slot: 'enjoy.0', text: 'All yours. Enjoy!' }]);
    assert.deepEqual(visitorLines('hatMan'), [{ slot: 'forTeacher.0', text: 'And one for the teacher!' }]);
    // the mentalist's twenty (he is filed under what he used to be), in the order of his act
    assert.deepEqual(visitorLines('hypnotist').map((l) => l.slot), ENGLISH.mind.act.map((_, i) => 'act.' + i));
    assert.equal(visitorLines('hypnotist').length, 20);
    assert.equal(visitorLines('hypnotist')[9].text, 'You’re thinking of four.');
    // (none of what he says aloud is the time, the place or the name: those are only ever chalked up)
    for (const line of visitorLines('hypnotist')) assert.doesNotMatch(line.text, /\{|\d/, line.text);
    assert.deepEqual(visitorLines('nobody'), []);
    for (const who of VISITOR_VOICES) {
      assert.deepEqual(extraLines(who), visitorLines(who));
      assert.ok(SPEAKERS.some((s) => s.id === who), who);
    }
    // (nothing they say is shown, or said by the fallback voice, with a direction in it)
    for (const who of VISITOR_VOICES) for (const line of visitorLines(who)) assert.doesNotMatch(line.text, /[[\]]/);
  });

  test('a recording of one of their lines is picked up from the folder, and one of somebody else’s line is not', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'visitors-'));
    try {
      for (const [who, name] of [['guru', 'answers.2.mp3'], ['guru', 'outro.0.mp3'], ['chief', 'replies.2.mp3'], ['caterer', 'enjoy.0.mp3'], ['hatMan', 'forTeacher.0.mp3'], ['chief', 'answers.2.mp3'], ['guru', 'pool.4.mp3'], ['chief', 'lines.5.mp3']]) {
        await mkdir(join(dir, 'en', who), { recursive: true });
        await writeFile(join(dir, 'en', who, name), 'x');
      }
      const { clips, problems } = await scanVoices(dir);
      assert.deepEqual(Object.keys(clips).sort(), ['en/caterer/enjoy.0', 'en/chief/replies.2', 'en/guru/answers.2', 'en/guru/outro.0', 'en/hatMan/forTeacher.0']);
      assert.equal(problems.length, 3);
      assert.match(problems.join('\n'), /en\/chief\/answers\.2\.mp3/);
      // (a recording of his old lecture is nobody's line any more)
      assert.match(problems.join('\n'), /en\/guru\/pool\.4\.mp3/);
      // (...and nor is the end of the land acknowledgement, which the chief no longer reaches)
      assert.match(problems.join('\n'), /en\/chief\/lines\.5\.mp3/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('the cast: the speaker and the chief have the voices the owner chose, each at a pace of their own; the other two get one of ElevenLabs’ own that nobody has', () => {
    // (a recording run writes each voice's name on the account back into the file, beside the id)
    assert.deepEqual([cast.guru.id, cast.guru.speed], ['4VsqlGHtAzpCa3Xa8rQ4', 1.1]);
    assert.deepEqual([cast.chief.id, cast.chief.speed], ['iRc49NKOKzEg1DVxmcRs', 0.9]);
    // ...and the hypnotist his, a little slow and deliberate
    assert.deepEqual([cast.hypnotist.id, cast.hypnotist.speed], ['bwCXcoVxWNYMlC6Esa8u', 0.95]);
    const voices = [
      ...Object.values(cast).map((entry) => ({ id: entry.id, name: entry.name || 'Added ' + entry.id.slice(0, 4), category: entry.name ? 'premade' : 'professional', labels: { gender: 'male', age: 'young' } })),
      // (one the owner has added himself comes first by name, and is not what these two get)
      { id: 'own-one', name: 'Aaa - My Own Clone', category: 'cloned', labels: { gender: 'male', age: 'young' } },
      { id: 'stock-one', name: 'Fin - Stock', category: 'premade', labels: { gender: 'male', age: 'young' } },
      { id: 'stock-two', name: 'River - Stock', category: 'premade', labels: { gender: 'male', age: 'young' } },
    ];
    const settled = fillCast(structuredClone(cast), voices);
    assert.deepEqual(settled.guru, { name: cast.guru.name || 'Added 4Vsq', id: '4VsqlGHtAzpCa3Xa8rQ4', speed: 1.1 });
    assert.deepEqual(settled.chief, { name: cast.chief.name || 'Added iRc4', id: 'iRc49NKOKzEg1DVxmcRs', speed: 0.9 });
    assert.deepEqual(settled.hypnotist, { name: cast.hypnotist.name || 'Added bwCX', id: 'bwCXcoVxWNYMlC6Esa8u', speed: 0.95 });
    assert.deepEqual([settled.caterer.id, settled.hatMan.id], ['stock-one', 'stock-two']);
    assert.deepEqual(castProblems(settled), []);
    const taken = Object.entries(settled).filter(([who]) => who !== 'caterer' && who !== 'hatMan').map(([, v]) => v.id);
    assert.equal(taken.includes(settled.caterer.id) || taken.includes(settled.hatMan.id), false);
    // a voice of the owner's that the account does not have stops everything, as a protester's does
    assert.throws(() => fillCast(structuredClone(cast), voices.filter((v) => v.id !== cast.guru.id)), /cast\.json gives guru the voice ".+", which your account doesn't have/);
  });

  test('the recording script directs them a sentence at a time, counts their lines without sending anything, and knows them as a group', () => {
    const script = new URL('../../scripts/elevenlabs.mjs', import.meta.url).pathname;
    const env = { ...process.env, ELEVENLABS_API_KEY: '' };
    setLanguage('en');
    const lines = VISITOR_VOICES.reduce((sum, who) => sum + visitorLines(who).length, 0);
    assert.equal(lines, 34);
    const dry = spawnSync(process.execPath, [script, '--dry-run', '--force', '--directed', '--model', 'eleven_v4', '--who', 'visitors'], { encoding: 'utf8', env });
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /^34 of 34 lines to record/);
    // the speaker: several directions to a line, each where the turn comes
    assert.ok(dry.stdout.includes('en/guru/answers.0: [flat] [contemptuous] You have absolutely no chance. [bored] [fast] Next question.'));
    assert.ok(dry.stdout.includes('en/guru/intro.0: [bored] [fast] I’ll keep this short because I don’t have time for you little shits. [smug] I’m rich, I get loads of women, and everyone knows who I am.'));
    assert.ok(dry.stdout.includes('[smug] [counting] No women, no Bugatti, and no money. [flat] [dismissive] Do better.'));
    // (bored, smug, quick and contemptuous: never warm, never inspirational)
    const guruTags = new Set([...dry.stdout.matchAll(/en\/guru\/[^\n]*/g)].flatMap((m) => [...m[0].matchAll(/\[([a-z]+)\]/g)].map((t) => t[1])));
    for (const tag of guruTags) assert.ok(['bored', 'fast', 'smug', 'contemptuous', 'flat', 'impatient', 'deadpan', 'dry', 'scornful', 'counting', 'dismissive', 'amused', 'unbothered'].includes(tag), tag);
    // (...and to an empty room, amused and not in the least put out)
    assert.ok(dry.stdout.includes('en/guru/empty.0: [amused] Damn, everybody got slimed out. [unbothered] Nice.'));
    // the chief: mood and pace, and nothing else, for as long as it is his land acknowledgement...
    assert.ok(dry.stdout.includes('en/chief/lines.0: [solemn] [calm] I am Chief Sunfire, of the Sunfire Nation. [pause] [measured] I ask you to hear me.'));
    assert.ok(dry.stdout.includes('en/chief/lines.1: [reverent] [slow] We acknowledge that these mountains, and these rivers, are the land of my ancestors.'));
    const tagsOf = (/** @type {RegExp} */ lines) => new Set([...dry.stdout.matchAll(lines)].flatMap((m) => [...m[0].matchAll(/\[([a-z]+)\]/g)].map((t) => t[1])));
    for (const tag of tagsOf(/en\/chief\/lines[^\n]*/g)) assert.ok(['solemn', 'calm', 'slow', 'reverent', 'measured', 'pause'].includes(tag), tag);
    // ...and then a boy asks whether he is his father: thrown, curt, and then caught out a piece at a time, the last of it nervous (the owner's direction)
    assert.ok(dry.stdout.includes('en/chief/replies.0: [hesitant] Oh, um, sure, what’s your question?'));
    assert.ok(dry.stdout.includes('en/chief/replies.1: [curt] [dismissive] Of course not.'));
    assert.ok(dry.stdout.includes('en/chief/replies.2: [startled] [wistful] Oh shit, I remember Samantha, she had the big ol’..... [flustered] never mind...... [defensive] [fast] no, I’ve never met a Samantha. [nervous] I gotta run.'));
    for (const tag of tagsOf(/en\/chief\/replies[^\n]*/g)) assert.ok(['hesitant', 'curt', 'dismissive', 'startled', 'wistful', 'flustered', 'defensive', 'fast', 'nervous'].includes(tag), tag);
    // the mentalist: quiet and certain, a sentence at a time, and never loud
    assert.ok(dry.stdout.includes('en/hypnotist/act.1: [thoughtful] [slow] It’s not a round number. [pause] [certain] It’s odd. [pause] [slow] Four hundred... [triumphant] [quiet] and seventeen.'));
    assert.ok(dry.stdout.includes('en/hypnotist/act.9: [certain] [quiet] You’re thinking of four.'));
    assert.ok(dry.stdout.includes('en/hypnotist/act.12: [matter-of-fact] [quiet] I took yours.'));
    const mindLines = [...dry.stdout.matchAll(/en\/hypnotist\/act\.\d+: [^\n]*/g)].map((m) => m[0]);
    assert.equal(mindLines.length, 20);
    for (const line of mindLines) {
      assert.match(line, /: \[/, 'every line of his is directed: ' + line);
      assert.doesNotMatch(line, /\[(shouting|yelling|loud|furious|angry)\]/, line);
    }
    assert.ok(!dry.stdout.includes('en/hypnotist/lines.'), 'what the hypnotist used to say is not asked for any more');
    assert.ok(dry.stdout.includes('en/caterer/enjoy.0: [cheerful] All yours. [warm] Enjoy!'));
    assert.ok(dry.stdout.includes('en/hatMan/forTeacher.0: [playful] And one for the teacher!'));
    assert.match(dry.stdout, /Nothing was sent \(dry run\)\./);
    // every line of theirs has a direction, in every language (a number written 400.000 is not the end of a sentence)
    const all = spawnSync(process.execPath, [script, '--dry-run', '--force', '--directed', '--model', 'eleven_v4', '--who', 'guru,chief', '--lang', 'es,fr'], { encoding: 'utf8', env });
    assert.equal(all.status, 0, all.stderr);
    const sent = all.stdout.split('\n').filter((l) => /^ {2}(es|fr)\//.test(l));
    assert.equal(sent.length, 24);
    for (const l of sent) assert.match(l, /: \[[a-z]+\]/, l);
    assert.ok(all.stdout.includes('es/guru/answers.1: [smug] [deadpan] ¿De qué color es tu Bugatti?'));
    assert.ok(all.stdout.includes('es/chief/replies.2: [startled] [wistful] Ay, mierda, me acuerdo de Samantha, tenía unas enormes..... [flustered] da igual...... [defensive] [fast] no, no he conocido a ninguna Samantha. [nervous] Tengo que irme.'));
    assert.ok(all.stdout.includes('[defensive] [fast] non, je n’ai jamais rencontré de Samantha. [nervous] Faut que je file.'));
    assert.ok(all.stdout.includes('fr/guru/answers.0: [flat] [contemptuous] Tu n’as absolument aucune chance. [bored] [fast] Question suivante.'));
    // without --directed nothing is put in
    const plain = spawnSync(process.execPath, [script, '--dry-run', '--force', '--who', 'chief'], { encoding: 'utf8', env });
    assert.match(plain.stdout, /^5 of 5 lines/);
    assert.doesNotMatch(plain.stdout, /\[/);
  });
});

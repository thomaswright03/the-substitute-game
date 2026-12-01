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
  CLIP_EXTENSIONS, GUNMAN_VOICE, MAX_CLIP_BYTES, PRINCIPAL_VOICE, PROTESTER_VOICES, SITUATIONS, TEACHER_VOICE, WHOLE_CLASS, clipKey, findClip, gunmanLines,
  lineCatalogue, loadManifest, ownClip, protesterLines, recordedCount, removeAllClips, removeClip, saveClip, signAloud, slotOf,
} from '../../src/clips.js';
import { STUDENTS } from '../../src/data.js';
import { ENGLISH, setLanguage } from '../../src/strings.js';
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
    const { own, total } = recordedCount('en', 'steve');
    assert.equal(total, 57);
    assert.equal(recordedCount('en', 'dixieNormous').total, total + 3, 'the note-passer also has the lines for her note being read');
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

  // an account as ElevenLabs lists it: every voice the cast names, under its full name
  const account = () => Object.values(cast).map((entry) => ({ id: entry.id, name: entry.name.includes(' - ') ? entry.name : entry.name + ' - Some, Description', category: 'premade', labels: { gender: 'male', age: 'young' } }));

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

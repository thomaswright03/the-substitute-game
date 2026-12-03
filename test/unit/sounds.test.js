// The recordings the owner chose on 2 December: each is in the game, listed for its cue, and
// credited (the one whose licence asks for a credit, in the game itself as well).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { YELL_SECONDS } from '../../src/knock.js';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

/** cue, file, and the number of its page on Freesound */
const SOUNDS = [
  ['pitScream', 'pitScream.mp3', 813304], ['spell', 'spell.mp3', 703249], ['lava', 'lava.mp3', 415609], ['heartbeat', 'heartbeat.mp3', 369017],
  ['doorBlast', 'doorBlast.mp3', 335152], ['yell', 'yell.mp3', 623449], ['boo', 'boo.mp3', 336997], ['mariachi', 'mariachi.mp3', 541645],
];

describe('the sounds chosen on 2 December', () => {
  test('each is in the game, listed for its cue, and credited with its page', () => {
    const listed = JSON.parse(read('assets/sfx/manifest.json')).sounds;
    const notices = read('THIRD_PARTY_NOTICES.md');
    for (const [cue, file, page] of SOUNDS) {
      assert.deepEqual(listed[cue], [file], cue);
      assert.ok(statSync(new URL('assets/sfx/' + file, root)).size > 2000, file);
      assert.ok(notices.includes('freesound.org/s/' + page), `${file} is credited to freesound.org/s/${page}`);
    }
  });

  test('the one licensed CC BY is credited in the game too, in the words its licence asks for', () => {
    const credit = '"boo 01.wav" by tim.kahn (https://freesound.org/s/336997/). Licensed under Creative Commons: By Attribution 4.0 License. http://creativecommons.org/licenses/by/4.0/';
    assert.ok(read('index.html').includes(`<p class="credit" id="booCredit" lang="en">${credit} Trimmed and levelled for the game.</p>`));
    assert.ok(read('THIRD_PARTY_NOTICES.md').replace(/\s+/g, ' ').includes('"boo 01.wav" (https://freesound.org/s/336997/) by tim.kahn. Licensed under Creative Commons: By Attribution 4.0 License. http://creativecommons.org/licenses/by/4.0/'));
  });

  test('the student is on the floor for as long as the new yell lasts', () => {
    assert.equal(YELL_SECONDS, 3.7);
  });

  test('the cues that are new have something to fall back on, and the play calls are there', () => {
    const audio = read('src/audio.js');
    for (const cue of ['pitScream', 'doorBlast']) assert.match(audio, new RegExp('\\n  ' + cue + '\\(a, dest, at, options\\)'));
    assert.match(read('src/principal.js'), /play\('pitScream'/);
    assert.match(read('src/principal.js'), /setLoop\(LAVA/);
    assert.match(read('src/triplet.js'), /play\('doorBlast'\)/);
  });
});

describe('the sounds of 3 December', () => {
  const listed = JSON.parse(read('assets/sfx/manifest.json')).sounds;
  const notices = read('THIRD_PARTY_NOTICES.md').replace(/\s+/g, ' ');

  test('the music under Triple T’s hunt is in the game, listed, credited, and played as a loop for as long as he hunts', () => {
    assert.deepEqual(listed.tripleTMusic, ['tripleTMusic.mp3']);
    assert.ok(statSync(new URL('assets/sfx/tripleTMusic.mp3', root)).size > 100_000);
    assert.ok(notices.includes('"Space Radio Interference.wav" (https://freesound.org/s/466423/), uploader Alex_hears_things. Creative Commons 0'));
    const triplet = read('src/triplet.js');
    assert.match(triplet, /const MUSIC = 'tripleTMusic';/);
    assert.match(triplet, /const MUSIC_LEVEL = 0\.6, MUSIC_IN = 2, MUSIC_OUT = 2\.5;/);
    assert.match(triplet, /const playing = v\.act === 'hunting' \? 1 : 0;/);
    assert.match(triplet, /setLoop\(MUSIC,/);
    // (and it is stopped when he is cleared away, however that comes about)
    assert.match(triplet, /export function clearTripleT\(\) \{\n {2}owed = false;\n {2}stopLoop\(MUSIC\);/);
  });

  test('the principal’s pit has the owner’s portal sounds, said to be his own, and the spell is no longer played there', () => {
    for (const [cue, file] of [['pitOpen', 'pitOpen.mp3'], ['pitHum', 'pitHum.mp3'], ['pitShut', 'pitShut.mp3']]) {
      assert.deepEqual(listed[cue], [file], cue);
      assert.ok(statSync(new URL('assets/sfx/' + file, root)).size > 20_000, file);
    }
    assert.ok(notices.includes('the repository owner\'s own files, `portal_open.wav`, `portal_idle_loop.wav` and `portal_close.wav`'));
    assert.ok(notices.includes('They are not from a sound library and carry no third party\'s licence.'));
    const principal = read('src/principal.js');
    assert.match(principal, /play\('pitOpen', \{ from: pitAt \}\)/);
    assert.match(principal, /play\('pitShut', \{ from: pitAt \}\)/);
    assert.match(principal, /setLoop\(HUM,/);
    assert.match(principal, /setLoop\(LAVA,/);
    assert.match(principal, /play\('sizzle'/);
    assert.doesNotMatch(principal, /play\('spell'/);
    // (the two that are single sounds have something to fall back on; the hypnotist keeps the spell)
    const audio = read('src/audio.js');
    for (const cue of ['pitOpen', 'pitShut']) assert.match(audio, new RegExp('\\n  ' + cue + '\\(a, dest, at\\)'));
    assert.match(read('src/hypno.js'), /play\('spell'/);
    assert.deepEqual(listed.spell, ['spell.mp3']);
  });

  test('something thrown landing on a student is the owner’s thud, and the synthesized thunk is not played with it', () => {
    assert.deepEqual(listed.thud, ['thud.mp3']);
    assert.ok(statSync(new URL('assets/sfx/thud.mp3', root)).size > 3000);
    assert.ok(notices.includes('`thud.mp3` (something the teacher threw landing on a student): the repository owner\'s own file, `thud_1.wav`'));
    const events = read('src/events.js');
    assert.match(events, /play\('thud'\);/);
    assert.doesNotMatch(events, /play\('bonk'/);
    // (there is something to fall back on; and off Triple T or the class pet it is still the thunk)
    assert.match(read('src/audio.js'), /\n {2}thud\(a, dest, at\) \{\n {4}CUES\.bonk\(a, dest, at, \{\}\);/);
    assert.equal(listed.bonk, undefined);
    assert.match(read('src/effects.js'), /play\('bonk'/);
    assert.match(read('src/monster.js'), /play\('bonk'/);
  });

  test('Triple T’s jumpscare is the owner’s recording, over everything, with no sting under it; and whoever he lays out screams', () => {
    assert.deepEqual(listed.jumpscare, ['jumpscare.mp3']);
    assert.ok(statSync(new URL('assets/sfx/jumpscare.mp3', root)).size > 20_000);
    assert.ok(notices.includes('"TRTF2 Jumpscare Sound Remake 2.wav" (https://freesound.org/s/678610/), uploader usar2. Creative Commons 0'));
    const triplet = read('src/triplet.js');
    assert.match(triplet, /const SCARE_LEVEL = 1\.8, SCARE_DUCKS = 0\.1;/);
    assert.match(triplet, /play\('jumpscare', \{ level: SCARE_LEVEL, duck: SCARE_DUCKS \}\);/);
    // (the sting is left for the one moment that has nothing else: a round finding him)
    assert.equal(triplet.match(/play\('stinger'\)/g)?.length, 1);
    assert.match(read('src/audio.js'), /\n {2}jumpscare\(a, dest, at\) \{\n {4}CUES\.stinger\(a, dest, at, \{\}\);/);
    // the scream is the pit's, played from where the student is as the bat lands
    assert.match(triplet, /play\('pitScream', \{ from: world\.students\[found\.down\]\.position, who: found\.down, pitch, rate: [^}]+\}\);\n {6}play\('batHit'\);/);
  });

  test('something thrown landing on the floor, a desk or a wall is one of the owner’s two drops, and no footstep', () => {
    assert.deepEqual(listed.drop, ['drop-1.mp3', 'drop-2.mp3']);
    for (const file of listed.drop) assert.ok(statSync(new URL('assets/sfx/' + file, root)).size > 5000, file);
    assert.ok(notices.includes('"Small Items Drop to Carpet fall falling" (https://freesound.org/s/721026/), uploader bowlingballout. Creative Commons 0'));
    const effects = read('src/effects.js');
    assert.match(effects, /else if \(!before && f\.body\.bounces\) play\('drop', \{ from: \{ x: f\.body\.x, z: f\.body\.z \} \}\);/);
    assert.doesNotMatch(effects, /play\('footstep'/);
    assert.match(read('src/audio.js'), /\n {2}drop\(a, dest, at\) \{\n {4}CUES\.footstep\(a, dest, at, \{ loud: 0\.3 \}\);/);
  });
});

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

// Rude words in what the microphone heard are masked before they are shown (src/mask.js).
// The slurs this is for are not written out here either: the tests get at them the way the game
// does, by their hashes, and by spelling a few backwards in the alphabet (rot13) so that this
// file can be read, and screenshotted, without them. Mild swear words are in clear.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MASKED, maskRude, wordKey } from '../../src/mask.js';
import { RUDE } from '../../src/rude.js';

const bar = (n) => MASKED.repeat(n);
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(((c.charCodeAt(0) & 31) + 12) % 26 + 1 + (c.charCodeAt(0) & 96)));
const list = new Set(RUDE.split(' '));

describe('masking what was heard', () => {
  test('a swear word is replaced letter for letter, and the words around it are left alone', () => {
    assert.equal(maskRude('well damn it all'), `well ${bar(4)} it all`);
    assert.equal(maskRude('Oh, shit! Sorry.'), `Oh, ${bar(4)}! Sorry.`);
    assert.equal(maskRude('what the FUCK is that'), `what the ${bar(4)} is that`);
    assert.equal(maskRude('bullshit'), bar(8));
    assert.equal(maskRude('you little bastards'), `you little ${bar(8)}`);
    // nothing rude in it: exactly as it was
    for (const clean of ['', 'Dixie Normous', 'is Ben Dover here today?', 'take your seats, please', '9:05']) assert.equal(maskRude(clean), clean);
  });

  test('whole words only: a word that merely has a rude one inside it is not touched', () => {
    for (const clean of ['Scunthorpe', 'the class is assembled', 'pass me the glass', 'a classic bass', 'assess the damage', 'cockpit and cocktail', 'shiitake', 'Dickens', 'a hellish peacock', 'scrape the grapes', 'analysis', 'therapist']) {
      assert.equal(maskRude(clean), clean, clean);
    }
  });

  test('plurals, other endings, somebody’s, capitals and a hyphen are no way round it', () => {
    assert.equal(maskRude('asses'), bar(5));
    assert.equal(maskRude('bitching'), bar(8));
    assert.equal(maskRude('the ASSHOLE’s desk'), `the ${bar(9)} desk`);
    assert.equal(maskRude("that bitch's pen"), `that ${bar(7)} pen`);
    assert.equal(maskRude('bull-shit'), `bull-${bar(4)}`);
    assert.equal(maskRude('ShItTy'), bar(6));
  });

  test('digits and signs standing in for letters are undone first; a number is only a number', () => {
    assert.equal(maskRude('sh1t'), bar(4));
    assert.equal(maskRude('a55'), bar(3));
    assert.equal(maskRude('b1tch3s'), bar(7));
    assert.equal(maskRude('@$$'), '@$$', 'no letter in it: left as it is');
    for (const clean of ['room 455', '5417', 'call 911', '2 + 2']) assert.equal(maskRude(clean), clean, clean);
  });

  test('a word the browser has already starred out is masked as it stands', () => {
    assert.equal(maskRude('f*** this'), `${bar(4)} this`);
    assert.equal(maskRude('what the s**t'), `what the ${bar(4)}`);
    assert.equal(maskRude('f***ing great'), `${bar(7)} great`);
    // one star is not a censored word
    assert.equal(maskRude('5 * 3'), '5 * 3');
    assert.equal(maskRude('a*b'), 'a*b');
  });

  test('Spanish and French swear words, with or without their accents', () => {
    assert.equal(maskRude('qué mierda de clase'), `qué ${bar(6)} de clase`);
    assert.equal(maskRude('¡Joder!'), `¡${bar(5)}!`);
    assert.equal(maskRude('Putain, quelle classe'), `${bar(6)}, quelle classe`);
    assert.equal(maskRude('merde alors'), `${bar(5)} alors`);
    assert.equal(maskRude('cabrón'), bar(6));
    assert.equal(maskRude('CABRON'), bar(6));
    // an accent written as a letter and a mark is the same word
    assert.equal(maskRude('cabro\u0301n'), bar(6));
    // ordinary words that only differ from a rude one by a letter the language tells apart
    for (const clean of ['un cono de helado', 'con mucho gusto', 'el color negro', 'la pollera', 'du pâté', 'le bitume']) assert.equal(maskRude(clean), clean, clean);
  });

  test('the class’s own joke names stay; what the microphone makes of them, said aloud, does not', () => {
    for (const name of ['Dixie Normous', 'Ben Dover', 'Moe Lester', 'Steve', 'Hugh Jass', 'Mike Hunt', 'Gabe Iches', 'Mike Oxlong']) assert.equal(maskRude(name), name, name);
    assert.equal(maskRude('huge ass'), `huge ${bar(3)}`);
    assert.equal(maskRude('dicks enormous'), `${bar(5)} enormous`);
    assert.equal(maskRude("my cock's long"), `my ${bar(6)} long`);
    assert.equal(maskRude('gay bitches'), `gay ${bar(7)}`);
    assert.equal(maskRude('bend over'), 'bend over');
    // (the fourth, as it is heard: two ordinary letters and a word that is not written here)
    const heard = 'my ' + rot13('phag');
    assert.equal(maskRude(heard), `my ${bar(4)}`);
  });

  test('slurs are masked: racial, ethnic, homophobic and ableist, singular and plural', () => {
    // (each is rot13 of the word: decoded here, masked there, never in this file as itself)
    const coded = ['avttre', 'avttref', 'avttn', 'snttbg', 'snttbgf', 'snt', 'xvxr', 'fcvp', 'puvax', 'tbbx', 'jrgonpx', 'enturnq', 'qlxr', 'genaal', 'ergneq', 'ergneqrq', 'cnxv', 'pbba'];
    for (const code of coded) {
      const word = rot13(code);
      assert.equal(rot13(word), code);
      assert.equal(maskRude(`you ${word}!`), `you ${bar(word.length)}!`, code);
      assert.equal(maskRude(word.toUpperCase()), bar(word.length), code);
      assert.ok(list.has(wordKey(word)), code);
    }
    // ...and in Spanish and French
    for (const code of ['znevpba', 'crqr', 'obhtabhyr']) assert.equal(maskRude(rot13(code)), bar(code.length), code);
  });

  test('the same sentence asked for again is the same answer (it is asked for every frame)', () => {
    const first = maskRude('oh shit, the bell');
    assert.equal(maskRude('oh shit, the bell'), first);
    assert.equal(maskRude('oh well, the bell'), 'oh well, the bell');
    assert.equal(maskRude('oh shit, the bell'), first);
  });
});

describe('the list', () => {
  test('is kept as hashes: no word of it is in the repository’s copy', () => {
    const source = readFileSync(new URL('../../src/rude.js', import.meta.url), 'utf8');
    assert.ok(list.size > 300, `${list.size} hashes`);
    for (const key of list) assert.match(key, /^[0-9a-z]{6,11}$/);
    // (mild ones in clear, the rest by rot13: none of them appears in the file the game ships)
    for (const word of ['damn', 'shit', 'bitch', 'merde', 'mierda', ...['shpx', 'avttre', 'snttbg', 'phag'].map(rot13)]) {
      assert.ok(!source.toLowerCase().includes(word), 'a listed word is in src/rude.js in clear');
      assert.ok(list.has(wordKey(word)));
    }
    const game = readFileSync(new URL('../../src/mask.js', import.meta.url), 'utf8').toLowerCase();
    for (const word of ['shpx', 'avttre', 'snttbg', 'phag', 'fuvg'].map(rot13)) assert.ok(!game.includes(word));
  });

  test('a word is looked up by what it sounds like written down, not by how it was typed', () => {
    assert.equal(wordKey('Damn'), wordKey('damn'));
    assert.equal(wordKey('d4mn'), wordKey('damn'));
    assert.equal(wordKey('dämn!'), wordKey('damn'));
    assert.notEqual(wordKey('damn'), wordKey('dam'));
    assert.notEqual(wordKey('coño'), wordKey('cono'));
    assert.equal(wordKey('con\u0303o'), wordKey('coño'));
  });
});

// "Can I have that?" (asking.js): what counts as asking the man at the window for his pistol.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { asksForBullets, asksForIt, bulletsAnswer } from '../../src/asking.js';
import { LANGUAGES, lookup, setLanguage } from '../../src/strings.js';

describe('asking for it', () => {
  test('the words, however the microphone writes them down', () => {
    for (const said of [
      'Can I have that?', 'can i have that', 'Can I have that', 'CAN I HAVE THAT!', 'hey, can I have that please',
      'could I have that', 'Could I have it?', 'can I get that', 'may I have that', 'can we have that',
      'can I borrow that', 'can I please have that', 'give me that', 'Give me that!', 'hand me that', 'gimme that',
      'hand it over', 'can I have the gun', 'can I have your gun', 'give me the gun', 'I’ll take that', 'let me have that',
    ]) assert.equal(asksForIt(said), true, said);
  });

  test('ordinary classroom talk is not asking', () => {
    for (const said of [
      '', 'that', 'can I', 'I have that', 'can you sit down', 'Steve come on up', 'can I have your attention', 'who did that',
      'give me a break', 'have you got that', 'can you have that done by Friday', 'Dixie Normous', 'triple tea is in the house',
      'you can have it back after class', 'what is that',
    ]) assert.equal(asksForIt(said), false, said);
  });

  test('in Spanish and in French', () => {
    for (const said of ['¿Me lo das?', 'me lo das', 'me la dejas', 'dame eso', 'Dame la pistola', '¿Me prestas eso?', 'puedo cogerlo', '¿Puedo tenerla?']) assert.equal(asksForIt(said), true, said);
    for (const said of ['Je peux l’avoir ?', "je peux l'avoir", 'je peux avoir ça', 'donne-moi ça', 'Donnez-moi ça !', 'passe-moi le pistolet', 'tu me le donnes', 'vous me le prêtez']) assert.equal(asksForIt(said), true, said);
    for (const said of ['dame un respiro', 'me lo dices luego', 'je peux sortir', 'donne-moi une minute', 'siéntate', 'asseyez-vous']) assert.equal(asksForIt(said), false, said);
  });

  test('what the prompt tells the player to say is something that works, in every language', () => {
    try {
      for (const code of Object.keys(LANGUAGES)) {
        setLanguage(code);
        const prompt = String(lookup('prompt.askGunVoice'));
        // (the words are the part in quotation marks)
        const words = /[“«"]\s*([^”»"]+?)\s*[”»"]/.exec(prompt);
        assert.ok(words, `${code}: "${prompt}" quotes what to say`);
        assert.equal(asksForIt(words[1]), true, `${code}: “${words[1]}”`);
      }
    } finally {
      setLanguage('en');
    }
  });
});

describe('asking for more bullets', () => {
  const ENGLISH = [
    'more bullets', 'More bullets!', 'Can I have more bullets?', 'can i get some more bullets please', 'reload', 'Reload it', 'can you reload this',
    'reload please', 'I need more ammo', 'need bullets', 'got any bullets', 'give me some bullets', 'I’m out', "I'm out.", 'im out', 'I am all out',
    'I’m out of ammo', 'out of bullets', 'it’s empty', 'this thing is empty', 'load it up', 'fill it up', 'another clip', 'more rounds',
  ];
  const SPANISH = ['más balas', '¿Me das más balas?', 'Recarga', 'recárgala', '¿me la recargas?', 'necesito munición', 'estoy sin balas', 'no me quedan', 'está vacía', 'cárgala'];
  const FRENCH = ['encore des balles', 'Des balles !', 'recharge', 'Rechargez-le', 'tu peux le recharger ?', 'j’ai besoin de munitions', 'je n’ai plus de balles', 'il est vide', 'je suis à sec', "j'en ai plus"];

  test('the words, however the microphone writes them down, in each language', () => {
    for (const said of [...ENGLISH, ...SPANISH, ...FRENCH]) assert.equal(asksForBullets(said), true, said);
  });

  test('ordinary classroom talk is not asking', () => {
    for (const said of [
      '', 'out', 'I’m out of here', 'I’m out of patience', 'sit down', 'gather round', 'who is out of their seat', 'Steve come on up',
      'that is a loaded question', 'upload it', 'Dixie Normous', 'siéntate', 'dame un respiro', 'asseyez-vous', 'une balle au centre',
    ]) assert.equal(asksForBullets(said), false, said);
  });

  test('asking for the pistol is not asking for bullets, and the other way round', () => {
    for (const said of [
      'Can I have that?', 'can I have that', 'give me that', 'hand it over', 'can I have the gun', 'gimme that', 'I’ll take that',
      'me lo das', 'dame eso', 'dame la pistola', 'je peux l’avoir', 'donne-moi ça', 'passe-moi le pistolet',
    ]) {
      assert.equal(asksForIt(said), true, said);
      assert.equal(asksForBullets(said), false, said);
    }
    for (const said of [...ENGLISH, ...SPANISH, ...FRENCH]) assert.equal(asksForIt(said), false, said);
  });

  test('what the prompt tells the player to say is something that works, in every language', () => {
    try {
      for (const code of Object.keys(LANGUAGES)) {
        setLanguage(code);
        const prompt = String(lookup('prompt.askBulletsVoice'));
        const words = /[“«"]\s*([^”»"]+?)\s*[”»"]/.exec(prompt);
        assert.ok(words, `${code}: "${prompt}" quotes what to say`);
        assert.equal(asksForBullets(words[1]), true, `${code}: “${words[1]}”`);
        // (and he has something to say back, in every language)
        for (const key of ['gun.reload', 'gun.full']) assert.ok(lookup(key).length >= 2 && lookup(key).every((line) => typeof line === 'string' && line), `${code}: ${key}`);
      }
    } finally {
      setLanguage('en');
    }
  });
});

describe('what comes of asking for more bullets', () => {
  const asking = { held: true, rounds: 2, full: 6, there: true, open: true, near: true };

  test('with the pistol in hand and room in it, at his open window, he reloads it', () => {
    assert.equal(bulletsAnswer(asking), 'reload');
    assert.equal(bulletsAnswer({ ...asking, rounds: 0 }), 'reload', 'empty');
    assert.equal(bulletsAnswer({ ...asking, rounds: 5 }), 'reload', 'one short');
  });

  test('a full pistol gets a word from him and nothing else', () => {
    assert.equal(bulletsAnswer({ ...asking, rounds: 6 }), 'full');
    assert.equal(bulletsAnswer({ ...asking, rounds: 12, full: 12 }), 'full');
  });

  test('not from a man who is down, or who is not himself; not through a shut window; not from across the room; not without the pistol in hand', () => {
    assert.equal(bulletsAnswer({ ...asking, there: false }), null, 'he has been shot, or the crowd has turned');
    assert.equal(bulletsAnswer({ ...asking, open: false }), null, 'his window is shut');
    assert.equal(bulletsAnswer({ ...asking, near: false }), null, 'the teacher is not at it');
    assert.equal(bulletsAnswer({ ...asking, held: false }), null, 'the pistol is on the floor, or not theirs yet');
    assert.equal(bulletsAnswer({ ...asking, rounds: 6, there: false }), null, 'nobody to say it is full, either');
  });
});

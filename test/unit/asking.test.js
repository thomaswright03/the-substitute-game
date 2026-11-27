// "Can I have that?" (asking.js): what counts as asking the man at the window for his pistol.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { asksForIt } from '../../src/asking.js';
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

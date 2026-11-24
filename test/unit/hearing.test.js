import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { saidTripleT, soundsLikeEcho, startsWithName, whoWasCalled, wordsIn } from '../../src/hearing.js';
import { STUDENTS } from '../../src/data.js';

const called = (heard) => whoWasCalled(heard, STUDENTS);

describe('working out who was called from what the microphone heard', () => {
  test('every name is recognised as it is written', () => {
    for (const s of STUDENTS) assert.deepEqual(called(s.name).ids, [s.id], s.name);
  });

  test('a name is recognised from the ordinary words it sounds like', () => {
    const heardAs = {
      'bend over': 'benDover', 'Dixie enormous': 'dixieNormous', molester: 'moeLester', 'huge ass': 'hughJass',
      'my hunt': 'mikeHunt', 'gabe itches': 'gabeIches', 'Mike ox long': 'mikeOxlong', Steven: 'steve',
    };
    for (const [heard, id] of Object.entries(heardAs)) assert.deepEqual(called(heard).ids, [id], heard);
  });

  test('a recogniser that stars out rude words is still understood', () => {
    assert.deepEqual(called('my c*** is long').ids, ['mikeOxlong']);
    assert.deepEqual(called('gay b******').ids, ['gabeIches']);
  });

  test('a name is found in the middle of a sentence', () => {
    assert.deepEqual(called('um, is Steve here today').ids, ['steve']);
    assert.deepEqual(called('okay Ben Dover please').ids, ['benDover']);
  });

  test('several names in one breath come out in the order they were said', () => {
    assert.deepEqual(called('Mike Hunt and Steve and Hugh Jass').ids, ['mikeHunt', 'steve', 'hughJass']);
  });

  test('a first name alone is enough, unless two students share it', () => {
    assert.deepEqual(called('Dixie').ids, ['dixieNormous']);
    assert.deepEqual(called('Mike').ids, [], 'which Mike?');
  });

  test('other talk names nobody', () => {
    for (const heard of ['', 'hello class', 'sit down please', 'banana', 'what time is it']) {
      assert.deepEqual(called(heard).ids, [], heard);
    }
  });

  test('a near miss is put down to the student it sounded most like', () => {
    const miss = called('Gary Inches');
    assert.deepEqual(miss.ids, []);
    assert.equal(miss.nearly, 'gabeIches');
    assert.equal(called('rhinoceros').nearly, null);
  });
});

describe('names the class overhears, outside the roll', () => {
  const overheard = (heard) => whoWasCalled(heard, STUDENTS, { strict: true });

  test('a first name is that very word, not one that sounds like it', () => {
    for (const heard of ['I have been thinking', 'who gave you more time', 'that is a huge game', 'no more of that']) {
      assert.deepEqual(overheard(heard).ids, [], heard);
    }
    assert.deepEqual(overheard('Ben, put that away').ids, ['benDover']);
    assert.deepEqual(overheard('what is Gabe eating').ids, ['gabeIches']);
    assert.deepEqual(overheard('Steven').ids, ['steve']);
  });

  test('a full name may still be heard as the words it sounds like', () => {
    assert.deepEqual(overheard('bend over').ids, ['benDover']);
    assert.deepEqual(overheard('okay Mike ox long sit still').ids, ['mikeOxlong']);
  });

  test('where in the sentence each name starts is known', () => {
    const said = overheard('Steve, is Ben Dover your friend');
    assert.deepEqual(said.ids, ['steve', 'benDover']);
    assert.deepEqual(said.at, [0, 2]);
    assert.equal(wordsIn('Steve, is Ben Dover your friend?'), 6);
  });

  test('a sentence that starts with a name is said to them; one with the name further in is about them', () => {
    assert.equal(startsWithName('Steve, what is that', 0), true);
    assert.equal(startsWithName('hey Steve what is that', 1), true);
    assert.equal(startsWithName('does Ben Dover know about this', 1), false);
    assert.equal(startsWithName('I think Steve is up to something', 2), false);
  });
});

describe('the game’s own voices, heard back through the microphone', () => {
  test('a line the game has just said is an echo, in whole or in part', () => {
    const lines = ['Steve. You are a loser.', 'What’s up, Teach?'];
    assert.equal(soundsLikeEcho('Steve you are a loser', lines), true);
    assert.equal(soundsLikeEcho('you are a loser', lines), true);
    assert.equal(soundsLikeEcho('whats up teach', lines), true);
  });

  test('what the teacher says is not', () => {
    const lines = ['Steve. You are a loser.'];
    assert.equal(soundsLikeEcho('Steve come on up', lines), false);
    assert.equal(soundsLikeEcho('Ben Dover', lines), false);
    assert.equal(soundsLikeEcho('Steve', []), false);
    assert.equal(soundsLikeEcho('', lines), false);
  });
});

describe('the words that bring Triple T', () => {
  test('are heard however the browser writes them down', () => {
    for (const heard of [
      'Triple T is in the house', 'triple tea is in the house', 'Triplet is in the house', "Triple T's in the house",
      'tripple tee in the haus', '3T is in the house', 'Triple-T is in da house!', 'triple t is in the building',
      'Triple T está en la casa', 'Triple T est dans la maison', 'tung tung tung sahur', 'tongue tongue tongue',
      // his name is enough
      'Triple T', 'who is triple t', 'triplet', 'I am not scared of triple tea', 'Tripple tee', 'what does 3T mean', 'the triplets',
    ]) assert.equal(saidTripleT(heard), true, heard);
  });

  test('and not in the ordinary run of a lesson', () => {
    for (const heard of ['Ben Dover', 'Mike Hunt sit down', 'is anyone in the house', 'triple check your work', 'a triple threat', 'take a trip to the board', 'triple the homework tonight', 'Hugh Jass', 'stick out your tongue', 'i c u p']) {
      assert.equal(saidTripleT(heard), false, heard);
    }
  });
});

describe('lines the teacher says out loud', () => {
  test('a note counts as read by the share of its words that were heard', async () => {
    const { shareSaid } = await import('../../src/hearing.js');
    const note = 'Dear Ben, meet me by the vending machine at lunch.';
    assert.equal(shareSaid('dear Ben meet me by the vending machine at lunch', note), 1);
    assert.ok(shareSaid('dear ben meet me by the', note) > 0.5);
    assert.ok(shareSaid('meet me at launch', note) < 0.5);
    assert.equal(shareSaid('', note), 0);
    assert.equal(shareSaid('anything', ''), 0);
  });

  test('an answer is caught wherever it turns up in the sentence, by sound', async () => {
    const { saidAnyOf } = await import('../../src/hearing.js');
    assert.equal(saidAnyOf('um, under where?', ['under where', 'underwear']), true);
    assert.equal(saidAnyOf("What's updog", ['what’s updog']), true);
    assert.equal(saidAnyOf('I see you pee', ['i c u p', 'i see you pee']), true);
    assert.equal(saidAnyOf('I need a bath', ['anita bath', 'i need a bath']), true);
    assert.equal(saidAnyOf('sit down please', ['under where']), false);
    assert.equal(saidAnyOf('wonder where', ['under where']), false);
    assert.equal(saidAnyOf('anything', ['']), false);
  });
});

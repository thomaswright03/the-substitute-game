// What a recogniser that runs on the player's own machine is told to listen for (listen-local.js).
// It hears only the words it is given, which is what makes it good at this class's names: "Mike
// Oxlong" is on the list, word for word, the way the microphone tends to hear it (hearing.js
// keeps those spellings). So the list has to hold everything the game may want to make out:
//  - the students' names and the ways they are misheard, as whole phrases;
//  - the lines the teacher reads or says word for word (the notes, "go sit down") and the usual
//    ways of asking for something ("can I have that"), as phrases;
//  - every word in the game's own text, in the language being played: what the teacher is asked
//    to say is always written somewhere on the screen, and what the class says, coming back out
//    of the loudspeakers, is then heard as itself and not as somebody's name;
//  - everyday words (EVERYDAY below), so that talk that is none of the class's business has
//    somewhere to go that isn't a name.
// A phrase a matcher is waiting for whose words are in none of those is never heard: add them to
// EVERYDAY (asking.js, solo.js and hearing.js's "Triple T" keep their words in code, so theirs
// are here).
import { STUDENTS } from './data.js';
import { heardAs } from './hearing.js';
import { LANGUAGES } from './strings.js';

/** @type {Record<string, string>} */
const EVERYDAY = {
  en: `a about after again all alright also always am an and another any anyone anything are around as ask asked at away
    back be because been before being between big both boy bro but by call came can can't chat class come cool could crazy
    damn day did didn't do does doesn't doing don't done down dude each eight else enough even ever every everybody everyone
    everything eyes feel few find fine first five follow for forty found four from fuck funny game get girl give go god
    going gonna good got great guy guys ha had haha hand has have he head hear heard hell hello help her here hey hi high
    him his hmm home house how huh hundred i i'm i'll i've if in into is isn't it it's its just keep kid kids kind knew
    know last laugh laughing left let let's life like listen little long look lot loud louder made make man many maybe me
    men might more most mouth much must my name need never new next nice nine no not note now of off oh ok okay old on
    once one only open or other our out over own page part pay people place play playing please point put quiet read
    reading really right said same say school see seen seat seats seems seven she shit should shut sit six small so some
    someone something sorry speak stand standing still stop stream stuff such sure take talk talking teacher teaching tell
    ten than thank thanks that that's the their them then there these they thing things think this those though thought
    thousand three through time to today told too twenty two uh um under until up us use very wait want was watch water way
    we well went were what what's when where which while who whose why will window with without work world would wow write
    wrong yeah year years yes you you're young your
    may shall borrow hold lend toss throw gimme hand pass gun pistol bullet bullets ammo ammunition rounds shells cartridges
    reload reloaded reloading refill load fill top empty clip mag magazine another out
    triple t tee tea in the house steve steven stephen come on up solo flute play stage front`,
};

// What the teacher is most likely to say to get something: listened for whole, which is much
// surer than word by word ("can I have that" otherwise comes out now and then as "can I have
// dead"). The matchers take many more ways of putting it (asking.js, hearing.js, solo.js); these
// are the ones the game itself suggests.
/** @type {Record<string, string[]>} */
const SAID_OFTEN = {
  en: ['can i have that', 'could i have that', 'can i have it', 'can i have the gun', 'give me that', 'give me the gun', 'hand it over',
    'more bullets', 'i need more bullets', 'reload it', 'triple t', 'triple t in the house', 'steve come on up', 'come on up steve'],
};

// Sound-alikes of one word that are too close to a word said all day long to be listened for by
// themselves ("you" comes out as "Hugh"): the student still answers to the whole name.
const NOT_ALONE = new Set(['hugh', 'hue']);

// Lines that are said whole, word for word: listened for as phrases as well as for their words.
const SAID_WHOLE = ['note.texts', 'desk.dismissals'];

/**
 * Text as a list of spoken words: lower case, letters (accented ones too) and apostrophes.
 * @param {string} text
 */
function wordsOf(text) {
  return text.toLowerCase().replace(/\{\w+\}/g, ' ').replace(/[’‘]/g, "'").match(/\p{L}+(?:'\p{L}+)*/gu) || [];
}

/**
 * Every piece of text in a table of strings.
 * @param {unknown} node
 * @param {string[]} [into]
 */
function textsIn(node, into = []) {
  if (typeof node === 'string') into.push(node);
  else if (Array.isArray(node)) for (const item of node) textsIn(item, into);
  else if (node && typeof node === 'object') for (const item of Object.values(node)) textsIn(item, into);
  return into;
}

/**
 * @param {unknown} table
 * @param {string} key
 */
function at(table, key) {
  /** @type {any} */
  let node = table;
  for (const part of key.split('.')) node = node && node[part];
  return node;
}

/**
 * The phrases and words to listen for in a language: phrases first, then single words, each once.
 * @param {string} language 'en', 'es' or 'fr'
 * @returns {string[]}
 */
export function vocabulary(language) {
  const table = (LANGUAGES[language] || LANGUAGES.en).table;
  /** @type {Set<string>} */
  const phrases = new Set();
  /** @type {Set<string>} */
  const words = new Set();
  /** @param {string} text */
  const phrase = (text) => {
    const said = wordsOf(text);
    if (said.length > 1) phrases.add(said.join(' '));
    // (a phrase's words can be said by themselves too, all but the ones that mustn't be)
    for (const word of said) if (!NOT_ALONE.has(word)) words.add(word);
  };
  for (const student of STUDENTS) phrase(student.name);
  for (const heard of heardAs()) phrase(heard);
  for (const line of SAID_OFTEN[language] || []) phrase(line);
  for (const key of SAID_WHOLE) {
    // (a clause at a time: a line read out is rarely read in one breath)
    for (const line of textsIn(at(table, key))) for (const clause of line.split(/[,.;:!?¡¿]+/)) phrase(clause);
  }
  for (const text of textsIn(table)) for (const word of wordsOf(text)) if (!NOT_ALONE.has(word)) words.add(word);
  for (const word of wordsOf(EVERYDAY[language] || '')) words.add(word);
  return [...phrases, ...[...words].filter((word) => !phrases.has(word))];
}

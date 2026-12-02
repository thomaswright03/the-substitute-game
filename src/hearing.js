// Working out which student the teacher called, from what the microphone made of it. Speech
// recognisers don't know the class register: they hear ordinary words that sound like the names
// ("bend over" for Ben Dover), and some of them star out the rude ones. So each name is compared
// with what was heard by sound, loosely, and the names' known mishearings count as the name; and
// so do the ones a player has added for their own voice ("when I say Dixie, it hears ...").

/** What the recogniser tends to hear for each name, besides the name itself. @type {Record<string, string[]>} */
const HEARD_AS = {
  dixieNormous: ['dixie normous', 'dixie enormous', 'dixie normus', 'dicks enormous', 'dick is enormous', 'dixy normous', 'dixie'],
  benDover: ['ben dover', 'bend over', 'been dover', 'ben over', 'ben'],
  moeLester: ['moe lester', 'mo lester', 'molester', 'more lester', 'moe', 'mo'],
  steve: ['steve', 'steven', 'stephen', 'steeve', 'stev'],
  hughJass: ['hugh jass', 'huge ass', 'hugh jazz', 'hugh jas', 'hue jass', 'you jazz', 'hugh'],
  mikeHunt: ['mike hunt', 'my hunt', 'mike hunts', 'mic hunt', 'mike hand'],
  gabeIches: ['gabe iches', 'gabe itches', 'gay bitches', 'gabe riches', 'gabe aches', 'gabe', 'gay b'],
  mikeOxlong: ['mike oxlong', 'mike ox long', 'my cocks long', 'my cock is long', 'mike oxlung', 'mike ocks long', 'my ox long', 'mike long'],
};

/**
 * What this player's microphone hears for each name, besides all that: the spellings they have
 * taught the game in Settings (spellings.js keeps them, and hands them over here).
 * @type {Record<string, string[]>}
 */
let taught = {};

/** @param {Record<string, string[]>} spellings by student id */
export function setTaughtSpellings(spellings) {
  taught = spellings || {};
}

/**
 * Every way a name is known to be heard, the player's own spellings among them, for a recogniser
 * that has to be told what to listen for (vocabulary.js).
 */
export function heardAs() {
  return [...Object.values(HEARD_AS).flat(), ...Object.values(taught).flat()];
}

/**
 * Text as it sounds, roughly: lower case, letters only, and the spellings that sound alike
 * written the same way.
 * @param {string} text
 */
function soundOf(text) {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z*\s]/g, ' ')
    .replace(/\*+/g, '*')
    .replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/x/g, 'ks').replace(/qu/g, 'kw')
    .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * How many single-letter changes turn `a` into `b`.
 * @param {string} a
 * @param {string} b
 */
function distance(a, b) {
  /** @type {number[]} */
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/**
 * How alike two sounds are, from 0 to 1. A starred-out word matches anything of about its length.
 * @param {string} a
 * @param {string} b
 */
function alike(a, b) {
  if (!a || !b) return 0;
  return 1 - distance(a, b) / Math.max(a.length, b.length);
}

/**
 * The best that any run of words in `heard` does against `name`: how alike (0 to 1), and where
 * in the phrase that run starts.
 * @param {string[]} words what was heard, as sounds
 * @param {string} name a name, as a sound
 */
function bestRun(words, name) {
  const want = name.split(' ').length;
  let score = 0, at = 0;
  for (let start = 0; start < words.length; start++) {
    // a name may be heard as one word more or less than it has ("molester", "my cock is long")
    for (let len = Math.max(1, want - 1); len <= want + 1 && start + len <= words.length; len++) {
      const run = words.slice(start, start + len).join('');
      const fit = alike(run, name.replace(/ /g, ''));
      if (fit > score) { score = fit; at = start; }
    }
  }
  return { score, at };
}

/** At least this alike, and it is that student. */
const SURE = 0.74;
/** At least this alike (but not sure), and it sounded like an attempt at them. */
const NEARLY = 0.55;

/**
 * Text as it is written, with nothing but its letters: lower case, a word for a word. (Its words
 * line up one for one with those of soundOf().)
 * @param {string} text
 */
function plainOf(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z*\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Who a phrase names. During the roll, with the sheet in the teacher's hand, anything that sounds
 * like a name is taken for one. The rest of the time the class overhears everything the teacher
 * says, so `strict` asks for more: a name of one word ("Ben", "Steve") has to be that very word
 * ("been" and "gave" call nobody), though a full name may still be heard as the words it sounds like.
 * @param {string} heard what the recogniser wrote down
 * @param {{id: string, name: string}[]} roster
 * @param {{strict?: boolean}} [options]
 * @returns {{ids: string[], nearly: string | null, at: number[]}} the students named clearly, in
 * the order they were said, and how many words in each one's name starts (`at`); and when there
 * are none, the one it sounded most like an attempt at (if any)
 */
export function whoWasCalled(heard, roster, { strict = false } = {}) {
  const words = soundOf(heard).split(' ').filter(Boolean);
  if (!words.length) return { ids: [], nearly: null, at: [] };
  const written = plainOf(heard).split(' ').filter(Boolean);
  const fits = roster.map((s) => {
    let best = { score: 0, at: 0 };
    for (const name of [s.name, ...(HEARD_AS[s.id] || []), ...(taught[s.id] || [])]) {
      const sound = soundOf(name);
      /** @type {{score: number, at: number}} */
      let run;
      if (strict && !sound.includes(' ')) {
        const at = written.indexOf(plainOf(name));
        run = { score: at >= 0 ? 1 : 0, at: Math.max(0, at) };
      } else run = bestRun(words, sound);
      if (run.score > best.score) best = run;
    }
    return { id: s.id, ...best };
  });
  const sure = fits.filter((f) => f.score >= SURE)
    // two students fit the same words about as well ("Mike"): neither was named
    .filter((f) => !fits.some((o) => o !== f && o.at === f.at && o.score >= SURE && Math.abs(o.score - f.score) < 0.04))
    .sort((a, b) => a.at - b.at);
  if (sure.length) return { ids: sure.map((f) => f.id), nearly: null, at: sure.map((f) => f.at) };
  const closest = fits.reduce((a, b) => (b.score > a.score ? b : a));
  return { ids: [], nearly: closest.score >= NEARLY ? closest.id : null, at: [] };
}

// The words that bring a certain visitor through the door: his name. "Triple T" is enough,
// however it comes up (the sheet on the teacher's desk does say not to mention him). The
// browser writes it down in all sorts of ways ("triplet", "triple tea", "3T"), so this goes by
// the sound of it; with "...in the house" after it, a rougher go at the name will do. His own
// drum works too.
const TRIPLE = /(tr[iy]p+[aeiou]?l|tipple|cripple|treble|\b3 ?t|\bttt\b|\bt t t\b)/;
const HOUSE = /(hous|haus|how ?s\b|home\b|casa|maison|place|building|room)/;
const NAME = /((tr[iy]p+[aeiou]?le?|tipple|treble)\s*(t|tee|tea|ti)\b|\btriplets?\b|\b3 ?ts?\b|\bttt\b|\bt t t\b)/;
const DRUM = /\b(tung|tongue?|tong|toon|dung)s?\b.*\b(tung|tongue?|tong|toon|dung)s?\b/;
/** @param {string} heard */
export function saidTripleT(heard) {
  const said = heard.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  return NAME.test(said) || (TRIPLE.test(said) && HOUSE.test(said)) || DRUM.test(said);
}

/**
 * How much of `text` was said, from 0 to 1: the share of its words that turn up, by sound, in
 * what was heard. For lines the teacher reads out word for word.
 * @param {string} heard
 * @param {string} text
 */
export function shareSaid(heard, text) {
  const said = soundOf(heard).split(' ').filter(Boolean);
  const want = soundOf(text).split(' ').filter(Boolean);
  if (!want.length) return 0;
  let got = 0;
  for (const word of want) {
    if (said.some((s) => s === word || (word.length > 3 && distance(s, word) <= 1))) got++;
  }
  return got / want.length;
}

/**
 * Whether what was heard has one of these phrases in it, by sound.
 * @param {string} heard
 * @param {string[]} phrases
 */
export function saidAnyOf(heard, phrases) {
  const said = ' ' + soundOf(heard) + ' ';
  return phrases.some((p) => soundOf(p) !== '' && said.includes(' ' + soundOf(p) + ' '));
}

/**
 * Whether what the microphone picked up is the game's own voice coming back out of the speakers:
 * every word of it (or all but one, of a longer one) is in a line the game has just said.
 * @param {string} heard
 * @param {string[]} lines what the game has said in the last few seconds
 */
export function soundsLikeEcho(heard, lines) {
  const said = soundOf(heard).split(' ').filter(Boolean);
  if (!said.length) return false;
  return lines.some((line) => {
    const theirs = soundOf(line).split(' ').filter(Boolean);
    const shared = said.filter((word) => theirs.some((w) => w === word || (word.length > 3 && distance(w, word) <= 1))).length;
    return shared === said.length || (said.length >= 5 && shared >= said.length - 1);
  });
}

/** How many words there are in something heard. @param {string} heard */
export function wordsIn(heard) {
  return plainOf(heard).split(' ').filter(Boolean).length;
}

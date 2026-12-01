// "Can I have that?": whether what the teacher just said is asking the man at the window for
// what he is holding; and, once the teacher has it, "More bullets": whether it is asking him to
// reload it. The microphone writes things down as it pleases, so this is forgiving about how it
// is put, in each of the game's languages. (gun.js is what comes of asking.)

/** Lower case, no accents, no punctuation, single spaces. @param {string} heard */
function plainly(heard) {
  return String(heard).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const THING = '(?:that|it|this|one|the gun|that gun|your gun|the pistol|that pistol|your pistol)';
const ASKING = [
  // English
  new RegExp('\\b(?:can|could|may|might|shall) (?:i|we) (?:please |just )?(?:have|get|borrow|take|hold|see|use) ' + THING + '\\b'),
  new RegExp('\\b(?:give|hand|pass|lend|toss|throw) (?:me|us) ' + THING + '\\b'),
  /\bhand (?:it|that) over\b/,
  /\bgimme (?:that|it|the gun)\b/,
  /\b(?:i ll|i will|let me) (?:take|have|borrow|hold) (?:that|it|the gun|your gun)\b/,
  // Spanish
  /\bme (?:lo|la) (?:das|dais|da|dejas|prestas|pasas)\b/,
  /\b(?:me das|me dejas|me prestas|dame|deme|pasame|prestame) (?:eso|esa|ese|esto|la pistola|esa pistola|tu pistola|el arma)\b/,
  /\bpuedo (?:cogerlo|cogerla|tenerlo|tenerla|quedarmelo|quedarmela|coger eso|tener eso|coger la pistola)\b/,
  // French
  /\bje peux (?:l avoir|avoir ca|avoir ce truc|le prendre|la prendre|prendre ca)\b/,
  /\b(?:donne|donnez|passe|passez|prete|pretez|file|filez) (?:moi|nous) (?:ca|le|la|ce truc|le pistolet|ton pistolet|votre pistolet)\b/,
  /\b(?:tu me|vous me) (?:le|la) (?:donnes|donnez|pretes|pretez|passes|passez|files|filez)\b/,
];

/**
 * Whether the teacher is asking to be given it.
 * @param {string} heard
 */
export function asksForIt(heard) {
  const said = plainly(heard);
  return ASKING.some((way) => way.test(said));
}

const AMMO = '(?:bullets?|ammo|ammunition|rounds|shells|cartridges)';
const BULLETS = [
  // English
  new RegExp('\\b(?:more|some|any|extra|new|fresh|need|want|got|have|give me|gimme|get me|hand me|pass me|out of|no) (?:the |your |my )?' + AMMO + '\\b'),
  /\b(?:reload\p{L}*|refill\p{L}*)\b/u,
  /\b(?:load|fill|top) (?:it|her|this|that|me|the gun|the pistol|my gun) (?:back )?up\b/,
  /\bload (?:it|this|that|the gun|the pistol|my gun)(?: again)?$/,
  new RegExp('\\b(?:i m|im|i am|we re|we are) (?:all |completely |totally )?out(?:$| of ' + AMMO + ')'),
  /\b(?:it s|its|it is|this is|this thing is|i m|im|i am|the gun is|the pistol is) (?:all )?empty\b/,
  /\banother (?:clip|mag|magazine|load)\b/,
  // Spanish
  /\b(?:mas|unas|algunas|otras|necesito|quiero|dame|deme|damelas|tienes|tiene|sin|quedan|queda) (?:mas )?(?:balas|municion|cartuchos)\b/,
  /\brecarg\p{L}*/u,
  /\bcarga(?:la|mela|rla)\b/,
  /\besta vacia\b/,
  /\bno me quedan?\b/,
  // French
  /\b(?:des|de|d autres|mes|les|tes|vos) (?:balles|munitions|cartouches)\b/,
  /\brecharg\p{L}*/u,
  /\b(?:il|elle|c) est vide\b/,
  /\bje suis a sec\b/,
  /\b(?:j en ai|je n en ai|j ai|je n ai) plus\b/,
];

/**
 * Whether the teacher is asking for the pistol to be loaded again: "more bullets", "reload",
 * "I'm out" and the like.
 * @param {string} heard
 */
export function asksForBullets(heard) {
  const said = plainly(heard);
  return BULLETS.some((way) => way.test(said));
}

/**
 * What comes of asking the man at the window for more bullets: 'reload' (out it goes, and back
 * full), 'full' (there is nothing to put in it: he says so, and that is all), or null (it is not
 * heard, or there is nobody to hear it).
 * @param {object} how
 * @param {boolean} how.held the pistol is in the teacher's hand (not lying about the room, not on its way anywhere)
 * @param {number} how.rounds what is left in it
 * @param {number} how.full what it holds
 * @param {boolean} how.there the man who gave it is out there still: on his feet, and himself
 * @param {boolean} how.open his window is open, or has no glass left in it
 * @param {boolean} how.near the teacher is at that window
 * @returns {'reload' | 'full' | null}
 */
export function bulletsAnswer({ held, rounds, full, there, open, near }) {
  if (!held || !there || !open || !near) return null;
  return rounds < full ? 'reload' : 'full';
}

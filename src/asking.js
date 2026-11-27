// "Can I have that?": whether what the teacher just said is asking the man at the window for
// what he is holding. The microphone writes things down as it pleases, so this is forgiving about
// how it is put, in each of the game's languages. (gun.js is what comes of asking.)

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

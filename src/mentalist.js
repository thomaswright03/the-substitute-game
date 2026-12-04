// The sums behind the mentalist's act (hypno.js), with no classroom in them, so that they can be
// tested: who in the class has a line in it, what time of day it is where the player is, where
// that is (no nearer than a state of the United States, or a country anywhere else), what a
// player's name looks like when it is fit to chalk on a board, and the cards.

/**
 * Who in the class has a line in the act, in the order of `mind.class` in the string tables: the
 * one who is told to think of a number, the one it is whispered to, the one who wants to go
 * home, and the one who asks who the name on the board is. (Somebody stands in for one who is
 * not in the room, in the placeholder voice.)
 */
export const MIND_CAST = /** @type {const} */ (['benDover', 'dixieNormous', 'steve', 'hughJass']);

/** The number he says, and the one that has been on the back of the door all week. */
export const THE_NUMBER = 417;

/* ---------------- the time ---------------- */

/** @typedef {'night' | 'morning' | 'day'} DayPart */

/**
 * What part of the day an hour of the clock is in: the morning from five, the day from eleven,
 * and the night from six in the evening.
 * @param {number} hour 0 to 23
 * @returns {DayPart}
 */
export function dayPart(hour) {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'day';
  return 'night';
}

/**
 * The time as it is chalked up: the hour and the minute, written the way the language writes them.
 * @param {Date} when
 * @param {string} [language]
 */
export function clockText(when, language) {
  try {
    return when.toLocaleTimeString(language || undefined, { hour: 'numeric', minute: '2-digit' });
  } catch {
    return when.getHours() + ':' + String(when.getMinutes()).padStart(2, '0');
  }
}

/* ---------------- the place ---------------- */

/** The states of the United States (and its capital's district), by the two letters a region comes as. @type {Record<string, string>} */
const US_STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'Washington, D.C.', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

// The states that keep each of the United States' clocks (a state that keeps two is under both).
const EASTERN = 'CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC TN VT VA WV';
const CENTRAL = 'AL AR FL IL IN IA KS KY LA MI MN MS MO NE ND OK SD TN TX WI';
const MOUNTAIN = 'AZ CO ID KS MT NE NM NV ND OR SD TX UT WY';
const PACIFIC = 'CA ID NV OR WA';
/** @type {Record<string, string>} a time zone of the United States, and the states that keep it */
const US_ZONES = {
  'America/New_York': EASTERN, 'America/Detroit': EASTERN, 'America/Kentucky': EASTERN, 'America/Indiana': 'IN',
  'America/Chicago': CENTRAL, 'America/Menominee': CENTRAL, 'America/North_Dakota': CENTRAL,
  'America/Denver': MOUNTAIN, 'America/Boise': MOUNTAIN, 'America/Phoenix': MOUNTAIN,
  'America/Los_Angeles': PACIFIC,
  'America/Anchorage': 'AK', 'America/Juneau': 'AK', 'America/Sitka': 'AK', 'America/Nome': 'AK', 'America/Yakutat': 'AK', 'America/Metlakatla': 'AK', 'America/Adak': 'AK',
  'Pacific/Honolulu': 'HI',
};

// The country a time zone is kept in, for the zones most players are in: 'Europe/Paris' is FR.
// (One that is not here is known by its continent alone.)
const ZONE_COUNTRIES = Object.fromEntries((
  'CA:America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Montreal'
  + '|MX:America/Mexico_City America/Monterrey America/Tijuana America/Cancun America/Merida America/Chihuahua America/Hermosillo'
  + '|BR:America/Sao_Paulo America/Bahia America/Fortaleza America/Manaus America/Recife America/Belem'
  + '|AR:America/Buenos_Aires America/Argentina|CL:America/Santiago|CO:America/Bogota|PE:America/Lima|VE:America/Caracas|EC:America/Guayaquil'
  + '|UY:America/Montevideo|BO:America/La_Paz|PY:America/Asuncion|CR:America/Costa_Rica|PA:America/Panama|GT:America/Guatemala'
  + '|DO:America/Santo_Domingo|PR:America/Puerto_Rico|CU:America/Havana|JM:America/Jamaica'
  + '|GB:Europe/London|IE:Europe/Dublin|FR:Europe/Paris|ES:Europe/Madrid Atlantic/Canary|PT:Europe/Lisbon|DE:Europe/Berlin|IT:Europe/Rome'
  + '|NL:Europe/Amsterdam|BE:Europe/Brussels|CH:Europe/Zurich|AT:Europe/Vienna|SE:Europe/Stockholm|NO:Europe/Oslo|DK:Europe/Copenhagen'
  + '|FI:Europe/Helsinki|PL:Europe/Warsaw|CZ:Europe/Prague|HU:Europe/Budapest|RO:Europe/Bucharest|GR:Europe/Athens|BG:Europe/Sofia'
  + '|UA:Europe/Kyiv Europe/Kiev|RU:Europe/Moscow Asia/Yekaterinburg Asia/Novosibirsk Asia/Vladivostok|TR:Europe/Istanbul|RS:Europe/Belgrade'
  + '|HR:Europe/Zagreb|SK:Europe/Bratislava|LT:Europe/Vilnius|LV:Europe/Riga|EE:Europe/Tallinn|IS:Atlantic/Reykjavik|LU:Europe/Luxembourg'
  + '|JP:Asia/Tokyo|KR:Asia/Seoul|CN:Asia/Shanghai|HK:Asia/Hong_Kong|TW:Asia/Taipei|SG:Asia/Singapore|IN:Asia/Kolkata Asia/Calcutta'
  + '|PK:Asia/Karachi|BD:Asia/Dhaka|TH:Asia/Bangkok|VN:Asia/Ho_Chi_Minh Asia/Saigon|ID:Asia/Jakarta|PH:Asia/Manila|MY:Asia/Kuala_Lumpur'
  + '|AE:Asia/Dubai|SA:Asia/Riyadh|IL:Asia/Jerusalem|IR:Asia/Tehran|KZ:Asia/Almaty'
  + '|AU:Australia|NZ:Pacific/Auckland'
  + '|ZA:Africa/Johannesburg|EG:Africa/Cairo|NG:Africa/Lagos|KE:Africa/Nairobi|MA:Africa/Casablanca|DZ:Africa/Algiers|TN:Africa/Tunis|GH:Africa/Accra'
).split('|').flatMap((entry) => {
  const [country, zones] = entry.split(':');
  return zones.split(' ').map((zone) => [zone, country]);
}));

/** The continents a time zone's name opens with, as the string tables know them (`mind.continents`). @type {Record<string, string>} */
const CONTINENTS = { America: 'americas', Europe: 'europe', Asia: 'asia', Africa: 'africa', Australia: 'oceania', Pacific: 'oceania', Atlantic: 'atlantic', Indian: 'indian' };

/**
 * What a time zone says of where its clock is kept: the country, if it is one of the zones known
 * here (and, in the United States, the states that keep it), and the continent.
 * @param {string | null | undefined} zone as the browser names it: 'Europe/Paris', 'America/Indiana/Knox'
 * @returns {{country: string | null, states: string[] | null, continent: string | null}}
 */
function zoneInfo(zone) {
  const name = typeof zone === 'string' ? zone : '';
  const parts = name.split('/');
  // ('America/Indiana/Knox' is looked up as itself, and then as 'America/Indiana'; 'Australia/Sydney' as 'Australia')
  const keys = [name, parts.slice(0, 2).join('/'), parts[0]];
  const us = keys.map((k) => US_ZONES[k]).find(Boolean);
  if (us) return { country: 'US', states: us.split(' '), continent: 'americas' };
  const country = keys.map((k) => ZONE_COUNTRIES[k]).find(Boolean) || null;
  return { country, states: null, continent: (parts.length > 1 && CONTINENTS[parts[0]]) || null };
}

/**
 * Where the player is, as nearly as the act says it: a state of the United States, a country, or
 * (with nothing better to go on) a continent. Never anything nearer than that.
 * @typedef {{kind: 'state', name: string} | {kind: 'country', code: string} | {kind: 'continent', id: string}} Place
 */

/**
 * Where the player is. `geo` is what the game's own site made of the request (the country, and
 * its region); the time zone is the device's. The site is believed unless there is none, or the
 * two disagree (somebody whose connection comes out in another country keeps their own clock):
 * then it is the time zone's country, or its continent.
 * @param {{country?: unknown, region?: unknown} | null | undefined} geo
 * @param {string | null | undefined} zone
 * @returns {Place | null} null: there is nothing to go on
 */
export function placeFor(geo, zone) {
  const z = zoneInfo(zone);
  const country = geo && typeof geo.country === 'string' && /^[A-Z]{2}$/.test(geo.country) ? geo.country : null;
  const region = geo && typeof geo.region === 'string' ? geo.region.toUpperCase() : '';
  if (country && (!z.country || z.country === country)) {
    if (country !== 'US') return { kind: 'country', code: country };
    if (US_STATES[region] && (!z.states || z.states.includes(region))) return { kind: 'state', name: US_STATES[region] };
    return { kind: 'country', code: 'US' };
  }
  if (z.country) return { kind: 'country', code: z.country };
  if (z.continent) return { kind: 'continent', id: z.continent };
  return null;
}

/* ---------------- the name ---------------- */

/** The longest name that is chalked up, in letters. */
const NAME_LETTERS = 24;

/**
 * A player's name, made fit to chalk on the board: letters, numbers, punctuation and single
 * spaces, and no more than NAME_LETTERS of them. What a piece of chalk has no letter for (a
 * picture, a control, something that turns the writing round) is left out.
 * @param {unknown} raw
 * @returns {string} '' when there is nothing left to write
 */
export function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  const kept = [...raw.normalize('NFC')].filter((ch) => /[\p{L}\p{M}\p{N}\p{P}\p{Zs}]/u.test(ch) && !/[\p{Cf}\p{Co}\p{Cn}]/u.test(ch)).join('');
  const tidy = kept.replace(/\p{Zs}+/gu, ' ').trim();
  const letters = [...tidy];
  // (a name that is nothing but marks is no name)
  if (!letters.some((ch) => /[\p{L}\p{N}]/u.test(ch))) return '';
  return letters.slice(0, NAME_LETTERS).join('').trim();
}

/* ---------------- the cards ---------------- */

/** @typedef {{rank: 'K' | 'Q' | 'J', suit: 'spades' | 'clubs' | 'hearts' | 'diamonds'}} Card */

const RANKS = /** @type {const} */ (['K', 'Q', 'J']);
const COLOURS = /** @type {const} */ ([['spades', 'clubs'], ['hearts', 'diamonds']]);

/**
 * The six cards he lays out: a king, a queen and a jack in black and in red, each in one of its
 * colour's two suits, in no order.
 * @param {() => number} [rnd]
 * @returns {Card[]}
 */
export function dealSix(rnd = Math.random) {
  /** @type {Card[]} */
  const cards = [];
  for (const rank of RANKS) for (const pair of COLOURS) cards.push({ rank, suit: pair[rnd() < 0.5 ? 0 : 1] });
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rnd() * (i + 1)));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

/**
 * The five he lays back: every one a card that was not among the six, and to a glance the same
 * cards, since each is the same court card in the other suit of its colour. One is missing:
 * "yours", whichever that was.
 * @param {Card[]} six
 * @param {() => number} [rnd]
 * @returns {Card[]}
 */
export function replacementCards(six, rnd = Math.random) {
  const other = six.map((card) => {
    const pair = COLOURS.find((p) => p.some((s) => s === card.suit)) || COLOURS[0];
    return { rank: card.rank, suit: pair[0] === card.suit ? pair[1] : pair[0] };
  });
  other.splice(Math.min(other.length - 1, Math.floor(rnd() * other.length)), 1);
  return other;
}

/** What is left of any number at all when it is doubled, has eight added, is halved, and has itself taken away. @param {number} n */
export function forced(n) {
  return (n * 2 + 8) / 2 - n;
}

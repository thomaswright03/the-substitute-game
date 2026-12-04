// Records every line the students say with ElevenLabs voices (and the teacher's, the principal's
// and the protesters' outside), into assets/voices/, where the game picks them up in place of
// the browser's placeholder speech (see scripts/voices.mjs).
//
//   npm run voices:generate -- --dry-run        what would be recorded, and how many characters
//   npm run voices:generate -- --list-voices    the voices your account can use
//   npm run voices:generate                     record what is missing, in English
//   npm run voices:generate -- --lang en,es,fr  ...in several languages
//   npm run voices:generate -- --who steve      ...for one student ("teacher" is the note-reader)
//   npm run voices:generate -- --who protesters ...for the men outside: the five who read their
//                                               signs out (protester1 to protester5) and the
//                                               one with the pistol (gunman)
//   npm run voices:generate -- --who visitors   ...for whoever the phone brings: the motivational
//                                               speaker (guru), Chief Sunfire (chief), the
//                                               caterer, the sombrero man (hatMan) and the
//                                               hypnotist
//   npm run voices:generate -- --force          record again what is already there
//   npm run voices:generate -- --directed       ...acted: each line is sent with a direction in
//                                               square brackets in front of it ("[annoyed] Ugh.
//                                               Fine."), which the newer models (eleven_v3,
//                                               eleven_v4) perform and do not read out. The
//                                               phone's visitors carry several, inside the
//                                               line, where the turn comes
//   npm run voices:generate -- --model eleven_v4   the model to record with (kept in cast.json)
//
// The API key is read from the ELEVENLABS_API_KEY environment variable and from nowhere else (in
// this project it is a GitHub repository secret, given to the "Record voices" workflow). It is
// only ever sent to api.elevenlabs.io, and it is never written anywhere.
//
// Who speaks with which voice is kept in assets/voices/cast.json. The first run casts the class
// from your account's voices (a different one for each student, matched by gender, the younger
// the better) and writes the file; edit a "name" or "id" there to recast someone, then run again
// with --force --who <student>. The men outside are not cast from whatever the account has: each
// is named in cast.json, with a voice nobody in the class has, and the script stops before it
// records anything if one of them is missing from the account or is somebody else's voice too.
// A speaker's entry in cast.json may carry a "speed" (1 is as the voice comes, 1.1 a little fast,
// 0.9 a little slow): it is sent with every line of theirs.
// Nothing here runs when the game is played: the recordings are ordinary files that ship with it.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { lineCatalogue } from '../src/clips.js';
import { LANGUAGES, setLanguage } from '../src/strings.js';
import { STUDENTS } from '../src/data.js';
import { GUNMAN_VOICE, PRINCIPAL_VOICE, PROTESTER_VOICES, PROTEST_VOICES, SPEAKERS, TEACHER_VOICE, VISITOR_VOICES, VOICES_DIR, castProblems, extraLines, fillCast } from './voices.mjs';

const API = 'https://api.elevenlabs.io';
const CAST_FILE = join(VOICES_DIR, 'cast.json');
const DEFAULT_MODEL = 'eleven_multilingual_v2';
const DEFAULT_FORMAT = 'mp3_44100_64';
const AT_ONCE = 3;

/** How each kind of line is delivered: the calmer ones steadier, the shouted ones wilder. */
const DELIVERY = {
  shouted: { stability: 0.3, similarity_boost: 0.75, style: 0.55, speed: 1.08 },
  spoken: { stability: 0.45, similarity_boost: 0.75, style: 0.3, speed: 1.0 },
  read: { stability: 0.6, similarity_boost: 0.75, style: 0.15, speed: 0.95 },
};
const SHOUTED = new Set(['active', 'detention', 'zap', 'zapFear', 'hit', 'nearlyLost', 'afterNote', 'slap', 'pelt', 'wrongStudent', 'gasNear']);
// the models that act a direction in square brackets (the older ones would read it out)
const DIRECTABLE = /^eleven_v[3-9]/;

/**
 * Directions (--directed): one short tag in front of each line, the way ElevenLabs' own examples
 * have them ("[annoyed] Ugh. Fine."). Where what is happening says how the line sounds, the tag
 * is that; otherwise it is how that student always sounds.
 */
const CHARACTER = {
  dixieNormous: 'sassy',
  benDover: 'bored',
  moeLester: 'deadpan',
  steve: 'nervous',
  hughJass: 'shouting',
  mikeHunt: 'sleepy',
  gabeIches: 'cheerful',
  mikeOxlong: 'excited',
  [TEACHER_VOICE]: 'tired',
  [PRINCIPAL_VOICE]: 'cold',
};
const MOOD = {
  warn: 'pleading',
  calm: 'sulking',
  talk: 'annoyed',
  detention: 'whining',
  principal: 'scared',
  zapFear: 'terrified',
  zap: 'screaming',
  afterNote: 'smug',
  slap: 'outraged',
  pelt: 'startled',
  caught: 'guilty',
  hit: 'laughing',
  shouted: 'defensive',
  wrongStudent: 'offended',
  nearlyLost: 'panicking',
  tripleT: 'scared',
  pet: 'delighted',
  guruAsk: 'curious',
  chiefAsk: 'hopeful',
  mindAsk: 'shaken',
  guessLead: 'hopeful',
  letter: 'hopeful',
  call: 'questioning',
  shout: 'stern',
  verdict: 'contemptuous',
};
// What the buffet does (gas.js): each of these lines has its own mood, not the situation's.
/** @type {Record<string, string>} */
const LINE_MOOD = {
  'gas.0': 'queasy', 'gas.1': 'groaning', 'gas.2': 'embarrassed', 'gas.3': 'queasy', 'gas.4': 'groaning', 'gas.5': 'groaning', 'gas.6': 'embarrassed',
  'gasNear.0': 'disgusted', 'gasNear.1': 'disgusted', 'gasNear.2': 'disgusted',
  // the lines that answer a punishment in particular: yelled at, the corner, the principal, lightning, a slap, something thrown
  'talk.3': 'wincing', 'talk.4': 'shouting back', 'talk.5': 'dazed',
  'detention.0': 'pleading', 'detention.1': 'furious',
  'principal.3': 'begging', 'principal.4': 'pleading', 'principal.5': 'resigned',
  'zap.0': 'shocked shouting', 'zap.1': 'groaning in pain', 'zap.2': 'outraged shouting',
  'slap.0': 'outraged', 'slap.1': 'wincing incredulous', 'slap.2': 'shouting back', 'slap.3': 'indignant',
  // the questions put to the motivational speaker, each in its own way
  'guruAsk.0': 'eager', 'guruAsk.1': 'doubtful', 'guruAsk.2': 'blunt curious', 'guruAsk.3': 'eager', 'guruAsk.4': 'earnest',
  // the boy who thinks Chief Sunfire may be his father: asking it, pressing it, and shouting after him
  'chiefAsk.0': 'hesitant hopeful', 'chiefAsk.1': 'earnest', 'chiefAsk.2': 'shouting furious',
  'pelt.0': 'outraged', 'pelt.1': 'wincing', 'pelt.2': 'indignant', 'pelt.3': 'pained',
  // what Gabe says when one of his notes has been read out: the swiss cheese, the T-shirt, the plane, the stretchers
  'afterNote.swiss.0': 'boasting', 'afterNote.swiss.1': 'menacing smug',
  'afterNote.shirt.0': 'menacing',
  'afterNote.plane.0': 'mocking', 'afterNote.plane.1': 'smug',
  'afterNote.brag.0': 'menacing boasting', 'afterNote.brag.1': 'smug',
  // Steve, with the whole class laughing at him
  'afterNote.crush.0': 'hurt whining',
  // (the mentalist's act: disbelief, then louder; a witness who cannot believe it; one who has had enough; one who is staring at the board)
  'mindAsk.0': 'stunned', 'mindAsk.1': 'astonished shouting', 'mindAsk.2': 'small frightened', 'mindAsk.3': 'bewildered',
};
// ...and the lines whose mood depends on whose they are (`<who>/<slot>`): Hugh's answer for his
// note about the substitute is not Gabe's, and Steve's love letter to Dixie has two sides
/** @type {Record<string, string>} */
const OWN_MOOD = {
  'hughJass/afterNote.sub.0': 'shouting defiant',
  'dixieNormous/afterNote.love.0': 'disgusted',
  'dixieNormous/afterNote.love.1': 'hesitating scornful',
  'steve/afterNote.love.0': 'crushed pleading',
};
// The men outside. A sign is shouted or chanted, each in its own way (in the order of
// protest.signs in the string tables, the same in every language); the man with the pistol is
// in no hurry about anything.
const SIGN_MOOD = ['shouting', 'chanting', 'defiant', 'chanting', 'shouting', 'angry', 'sheepish', 'furious', 'shouting', 'chanting', 'chanting', 'cheerful'];
const GUNMAN_MOOD = { sure: 'nonchalant', reload: 'gruff', full: 'amused' };

// Whoever the phone brings (visits.js). These are acted sentence by sentence: each entry is one
// line, and each string in it the directions for one sentence of that line, in order (a line
// that has more sentences in another language says the rest as it was already saying them).
// The speaker is bored by the room, pleased with himself and in a hurry to be gone. The chief is solemn, calm and slow
// for as long as he is giving his land acknowledgement (directions of mood and pace only, and
// his voice played straight), then caught out by a question, and then in a hurry to be gone. The mentalist (who is
// filed under 'hypnotist', which he was) never raises his voice: he already knows.
/** @type {Record<string, Record<string, string[]>>} */
const VISITOR_DIRECTION = {
  guru: {
    // (bored, smug, quick and contemptuous from his first word to his last: never warm, and
    // never for one moment inspirational. One direction for each sentence of each line)
    'intro.0': ['bored fast', 'smug', 'contemptuous smug', 'flat impatient'],
    'answers.0': ['flat contemptuous', 'bored fast'],
    'answers.1': ['smug deadpan'],
    'answers.2': ['bored flat'],
    'answers.3': ['contemptuous dry'],
    'outro.0': ['contemptuous bored', 'scornful fast', 'smug counting', 'flat dismissive'],
    // (what he says to a room with nobody in it: it is no trouble to him at all)
    'empty.0': ['amused', 'unbothered'],
  },
  chief: {
    'lines.0': ['solemn calm', 'pause measured'],
    'lines.1': ['reverent slow'],
    // (then a boy asks him a question. Thrown; flat and quick with the lie; and then the last
    // line, one direction to each of its four pieces: the memory, said before he can stop
    // himself; catching himself; the lie again, faster; and the way out, which is the owner's
    // own direction)
    'replies.0': ['hesitant'],
    'replies.1': ['curt dismissive'],
    'replies.2': ['startled wistful', 'flustered', 'defensive fast', 'nervous'],
  },
  caterer: { 'enjoy.0': ['cheerful', 'warm'] },
  hatMan: { 'forTeacher.0': ['playful'] },
  // (a mentalist: quiet, unhurried and certain, a man who already knows the answer. He never raises his voice.
  // `act.1` is the number, found a piece at a time; `act.5` to `act.8` are orders, each left to be obeyed;
  // `act.9`, `act.12` and `act.19` are the turns of the tricks, said flat)
  hypnotist: {
    'act.0': ['commanding quiet', 'slow', 'pause', 'conspiratorial'],
    'act.1': ['thoughtful slow', 'pause certain', 'pause slow', 'triumphant quiet'],
    'act.2': ['calm commanding'],
    'act.3': ['matter-of-fact quiet'],
    'act.4': ['commanding quiet', 'pause slow', 'pause'],
    'act.5': ['calm measured'],
    'act.6': ['calm measured'],
    'act.7': ['calm measured'],
    'act.8': ['slow deliberate'],
    'act.9': ['certain quiet'],
    'act.10': ['inviting', 'pause warning', 'amused'],
    'act.11': ['brisk', 'pause satisfied'],
    'act.12': ['matter-of-fact quiet'],
    'act.13': ['slow', 'pause', 'pause knowing'],
    'act.14': ['knowing quiet'],
    'act.15': ['knowing quiet', 'pause amused'],
    'act.16': ['knowing quiet', 'pause amused'],
    'act.17': ['slow trailing'],
    'act.18': ['quiet', 'pause slow', 'pause certain'],
    'act.19': ['warm unsettling'],
  },
};

/**
 * A line with its directions put in, a sentence at a time: "[arrogant] You have 17 missing
 * assignments. [smug] I have 17 businesses. [pause] [condescending] We are not the same."
 * @param {string} text
 * @param {string[]} directions for each sentence in turn: the tags, with a space between them
 */
function directSentences(text, directions) {
  return text.split(/(?<=[.!?…])\s+/).map((sentence, i) => {
    const tags = (directions[i] || '').split(' ').filter(Boolean).map((tag) => `[${tag}]`).join(' ');
    return tags ? tags + ' ' + sentence : sentence;
  }).join(' ');
}

/**
 * The line as it is sent when it is directed.
 * @param {string} who
 * @param {string} slot 'talk.1', 'active.phone.0', 'call.steve'
 * @param {string} text
 */
function directed(who, slot, text) {
  if (VISITOR_VOICES.includes(who)) return directSentences(text, (VISITOR_DIRECTION[who] || {})[slot] || []);
  const [kind, index] = slot.split('.');
  const tag = PROTESTER_VOICES.includes(who) ? SIGN_MOOD[Number(index)] || 'shouting'
    : who === GUNMAN_VOICE ? GUNMAN_MOOD[/** @type {keyof typeof GUNMAN_MOOD} */ (kind)] || 'gruff'
      : OWN_MOOD[who + '/' + slot] || LINE_MOOD[slot] || MOOD[/** @type {keyof typeof MOOD} */ (kind)] || CHARACTER[who];
  return tag ? `[${tag}] ${text}` : text;
}

/* ---------------- arguments and the key ---------------- */

/** Names that stand for several speakers at once. @type {Record<string, string[]>} */
const GROUPS = { protesters: PROTEST_VOICES, visitors: VISITOR_VOICES };

function parseArgs(argv) {
  const opts = { languages: ['en'], who: null, model: null, force: false, dryRun: false, listVoices: false, directed: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--lang') opts.languages = String(argv[++i] || '').split(',').filter(Boolean);
    else if (a === '--who') opts.who = String(argv[++i] || '').split(',').map((w) => w.trim()).filter(Boolean).flatMap((w) => GROUPS[w] || [w]);
    else if (a === '--model') opts.model = argv[++i];
    else if (a === '--force') opts.force = true;
    else if (a === '--directed') opts.directed = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--list-voices') opts.listVoices = true;
    else throw new Error(`Unknown option ${a}. See the top of scripts/elevenlabs.mjs.`);
  }
  for (const code of opts.languages) {
    if (!Object.hasOwn(LANGUAGES, code)) throw new Error(`"${code}" is not a language the game has (${Object.keys(LANGUAGES).join(', ')}).`);
  }
  return opts;
}

function apiKey() {
  const value = (process.env.ELEVENLABS_API_KEY || '').trim();
  if (!value) throw new Error('No API key. This runs from the "Record voices (ElevenLabs)" workflow on GitHub, which is given the repository secret ELEVENLABS_API_KEY.');
  return value;
}

/* ---------------- ElevenLabs ---------------- */

/**
 * @param {string} key
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function call(key, path, init = {}) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(API + path, { ...init, headers: { 'xi-api-key': key, ...(init.headers || {}) } });
    if (response.ok) return response;
    // busy, or too many at once: wait and try again, a few times
    if ((response.status === 429 || response.status >= 500) && attempt < 5) {
      await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
      continue;
    }
    const body = await response.text().catch(() => '');
    let reason = body.slice(0, 300);
    try {
      const detail = JSON.parse(body).detail;
      reason = typeof detail === 'string' ? detail : detail.message || JSON.stringify(detail).slice(0, 300);
    } catch { /* not JSON: the text will do */ }
    const hint = response.status === 401 ? ' (is the API key right?)' : '';
    throw new Error(`ElevenLabs said ${response.status}${hint}: ${reason}`);
  }
}

/** Every voice the account can use. @param {string} key */
async function listVoices(key) {
  const voices = [];
  let token = '';
  do {
    const query = new URLSearchParams({ page_size: '100', include_total_count: 'false' });
    if (token) query.set('next_page_token', token);
    const page = await (await call(key, '/v2/voices?' + query)).json();
    voices.push(...(page.voices || []));
    token = page.has_more ? page.next_page_token : '';
  } while (token);
  return voices.map((v) => ({ id: v.voice_id, name: v.name, category: v.category, labels: v.labels || {} }));
}

/* ---------------- the lines ---------------- */

/**
 * Every line to record in one language: who says it, its name, its text and how it is said.
 * @param {string} language
 * @param {string[] | null} only
 */
function linesFor(language, only) {
  setLanguage(language);
  const lines = [];
  for (const s of STUDENTS) {
    if (only && !only.includes(s.id)) continue;
    for (const group of lineCatalogue(s.id)) {
      for (const line of group.lines) {
        lines.push({ who: s.id, slot: line.slot, text: line.text, delivery: SHOUTED.has(group.situation) ? DELIVERY.shouted : DELIVERY.spoken });
      }
    }
  }
  if (!only || only.includes(TEACHER_VOICE)) {
    for (const line of extraLines(TEACHER_VOICE) || []) lines.push({ who: TEACHER_VOICE, slot: line.slot, text: line.text, delivery: DELIVERY.read });
  }
  if (!only || only.includes(PRINCIPAL_VOICE)) {
    // (said slowly, and meant)
    for (const line of extraLines(PRINCIPAL_VOICE) || []) lines.push({ who: PRINCIPAL_VOICE, slot: line.slot, text: line.text, delivery: DELIVERY.read });
  }
  // the men outside: every one of the sign-readers reads every sign, at the top of his voice
  for (const who of PROTEST_VOICES) {
    if (only && !only.includes(who)) continue;
    for (const line of extraLines(who) || []) lines.push({ who, slot: line.slot, text: line.text, delivery: who === GUNMAN_VOICE ? DELIVERY.spoken : DELIVERY.shouted });
  }
  // whoever the phone brings: the speaker with some life in it, the chief steadily, the other two as they come
  for (const who of VISITOR_VOICES) {
    if (only && !only.includes(who)) continue;
    const delivery = who === 'guru' ? DELIVERY.shouted : who === 'chief' || who === 'hypnotist' ? DELIVERY.read : DELIVERY.spoken;
    for (const line of extraLines(who) || []) lines.push({ who, slot: line.slot, text: line.text, delivery });
  }
  return lines.map((l) => ({ ...l, language, sent: l.text, file: join(VOICES_DIR, language, l.who, l.slot + '.mp3') }));
}

/** @param {string} file */
const exists = (file) => access(file).then(() => true, () => false);

/* ---------------- main ---------------- */

const opts = parseArgs(process.argv.slice(2));
const config = JSON.parse(await readFile(CAST_FILE, 'utf8').catch(() => '{}'));
const model = opts.model || config.model || DEFAULT_MODEL;
const format = config.format || DEFAULT_FORMAT;

let todo = [];
for (const language of opts.languages) todo.push(...linesFor(language, opts.who));
const unknown = (opts.who || []).filter((w) => !SPEAKERS.some((s) => s.id === w));
if (unknown.length) throw new Error(`Nobody called ${unknown.join(', ')}. The speakers are: ${SPEAKERS.map((s) => s.id).join(', ')} (or "protesters" for all the men outside, or "visitors" for whoever the phone brings).`);
// the men outside may not sound like anybody in the class: checked as the cast is written down...
/** @param {Record<string, {id?: string, name?: string}>} cast @param {boolean} complete */
function checkCast(cast, complete) {
  const problems = castProblems(cast, { complete });
  if (problems.length) throw new Error(`The cast (assets/voices/cast.json) won't do: ${problems.join('; ')}. Give each of the men outside a voice of his own. Nothing was recorded.`);
}
checkCast(config.voices || {}, false);
const all = todo.length;
if (!opts.force) {
  const there = await Promise.all(todo.map((l) => exists(l.file)));
  todo = todo.filter((_, i) => !there[i]);
}
if (opts.directed && !DIRECTABLE.test(model)) {
  throw new Error(`${model} would read the directions out loud. Use --directed with a model that acts them: --model eleven_v3 (or eleven_v4).`);
}
// (the newer models go by stability and likeness alone; a speaker whose entry in the cast has a
// speed of their own is sent at it, whatever the model)
/** @param {typeof DELIVERY.spoken} delivery @param {number} [speed] the speaker's own, from the cast */
const settingsFor = (delivery, speed) => (DIRECTABLE.test(model)
  ? { stability: delivery.stability, similarity_boost: delivery.similarity_boost, ...(speed ? { speed } : {}) }
  : { ...delivery, ...(speed ? { speed } : {}), use_speaker_boost: true });
for (const l of todo) l.sent = opts.directed ? directed(l.who, l.slot, l.text) : l.text;
const characters = todo.reduce((sum, l) => sum + l.text.length, 0);
const sent = todo.reduce((sum, l) => sum + l.sent.length, 0);
console.log(`${todo.length} of ${all} lines to record (${characters.toLocaleString('en')} characters of speech${opts.directed ? `, ${sent.toLocaleString('en')} with their directions` : ''}), with ${model}.`);

if (opts.dryRun) {
  // (the first dozen; all of them, when particular speakers were asked for)
  const shown = opts.who ? todo.length : 12;
  for (const l of todo.slice(0, shown)) console.log(`  ${l.language}/${l.who}/${l.slot}: ${l.sent}`);
  if (todo.length > shown) console.log(`  ...and ${todo.length - shown} more`);
  console.log('Nothing was sent (dry run).');
  process.exit(0);
}

const key = apiKey();
const voices = await listVoices(key);
if (opts.listVoices) {
  for (const v of voices.sort((a, b) => a.name.localeCompare(b.name))) {
    console.log(`  ${v.name.padEnd(28)} ${String(v.labels.gender || '').padEnd(8)} ${String(v.labels.age || '').padEnd(12)} ${String(v.labels.accent || '').padEnd(14)} ${String(v.category).padEnd(14)} ${v.id}`);
  }
  console.log(`${voices.length} voices. Put a name in assets/voices/cast.json to give it to a student.`);
  process.exit(0);
}

const cast = fillCast(config.voices || {}, voices);
// ...and again as the account has it (a name and an id can turn out to be the same voice)
checkCast(cast, true);
await mkdir(VOICES_DIR, { recursive: true });
await writeFile(CAST_FILE, JSON.stringify({ model, format, voices: cast }, null, 2) + '\n');
console.log('The cast (assets/voices/cast.json):');
for (const s of SPEAKERS) console.log(`  ${s.name.padEnd(24)} ${cast[s.id].name}`);

let done = 0, failed = 0;
const queue = [...todo];
async function worker() {
  for (let line = queue.shift(); line; line = queue.shift()) {
    try {
      const body = { text: line.sent, model_id: model, voice_settings: settingsFor(line.delivery, cast[line.who].speed) };
      const response = await call(key, `/v1/text-to-speech/${cast[line.who].id}?output_format=${format}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await mkdir(dirname(line.file), { recursive: true });
      await writeFile(line.file, Buffer.from(await response.arrayBuffer()));
      done++;
      if (done % 20 === 0 || done === todo.length) console.log(`  ${done} of ${todo.length} recorded`);
    } catch (err) {
      failed++;
      console.error(`  ${line.language}/${line.who}/${line.slot} failed: ${err instanceof Error ? err.message : err}`);
      // a wrong key or an empty balance fails every line the same way: stop asking
      if (failed >= 5 && done === 0) queue.length = 0;
    }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, worker));

// list what is there now, so the game finds it
const listed = spawnSync(process.execPath, [fileURLToPath(new URL('./voices.mjs', import.meta.url))], { stdio: 'inherit' });
console.log(`${done} recorded${failed ? `, ${failed} failed (run again to retry them)` : ''}.`);
process.exitCode = failed || listed.status ? 1 : 0;

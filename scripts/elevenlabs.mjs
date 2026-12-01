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
//   npm run voices:generate -- --force          record again what is already there
//   npm run voices:generate -- --directed       ...acted: each line is sent with a direction in
//                                               square brackets in front of it ("[annoyed] Ugh.
//                                               Fine."), which the newer models (eleven_v3,
//                                               eleven_v4) perform and do not read out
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
// Nothing here runs when the game is played: the recordings are ordinary files that ship with it.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { lineCatalogue } from '../src/clips.js';
import { LANGUAGES, setLanguage } from '../src/strings.js';
import { STUDENTS } from '../src/data.js';
import { GUNMAN_VOICE, PRINCIPAL_VOICE, PROTESTER_VOICES, PROTEST_VOICES, SPEAKERS, TEACHER_VOICE, VOICES_DIR, castProblems, extraLines, fillCast } from './voices.mjs';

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
const SHOUTED = new Set(['active', 'detention', 'zap', 'zapFear', 'hit', 'nearlyLost', 'read', 'slap', 'pelt', 'wrongStudent']);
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
  read: 'mortified',
  slap: 'outraged',
  pelt: 'startled',
  caught: 'guilty',
  hit: 'laughing',
  shouted: 'defensive',
  wrongStudent: 'offended',
  nearlyLost: 'panicking',
  tripleT: 'scared',
  call: 'questioning',
  shout: 'stern',
  verdict: 'contemptuous',
};
// The men outside. A sign is shouted or chanted, each in its own way (in the order of
// protest.signs in the string tables, the same in every language); the man with the pistol is
// in no hurry about anything.
const SIGN_MOOD = ['shouting', 'chanting', 'defiant', 'chanting', 'shouting', 'angry', 'sheepish', 'furious', 'shouting', 'chanting', 'chanting', 'cheerful'];
const GUNMAN_MOOD = { sure: 'nonchalant', reload: 'gruff', full: 'amused' };

/**
 * The line as it is sent when it is directed.
 * @param {string} who
 * @param {string} slot 'talk.1', 'active.phone.0', 'call.steve'
 * @param {string} text
 */
function directed(who, slot, text) {
  const [kind, index] = slot.split('.');
  const tag = PROTESTER_VOICES.includes(who) ? SIGN_MOOD[Number(index)] || 'shouting'
    : who === GUNMAN_VOICE ? GUNMAN_MOOD[/** @type {keyof typeof GUNMAN_MOOD} */ (kind)] || 'gruff'
      : MOOD[/** @type {keyof typeof MOOD} */ (kind)] || CHARACTER[who];
  return tag ? `[${tag}] ${text}` : text;
}

/* ---------------- arguments and the key ---------------- */

/** Names that stand for several speakers at once. @type {Record<string, string[]>} */
const GROUPS = { protesters: PROTEST_VOICES };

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
if (unknown.length) throw new Error(`Nobody called ${unknown.join(', ')}. The speakers are: ${SPEAKERS.map((s) => s.id).join(', ')} (or "protesters" for all the men outside).`);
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
// (the newer models go by stability and likeness alone)
const settingsFor = (/** @type {typeof DELIVERY.spoken} */ delivery) => (DIRECTABLE.test(model)
  ? { stability: delivery.stability, similarity_boost: delivery.similarity_boost }
  : { ...delivery, use_speaker_boost: true });
for (const l of todo) l.sent = opts.directed ? directed(l.who, l.slot, l.text) : l.text;
const characters = todo.reduce((sum, l) => sum + l.text.length, 0);
const sent = todo.reduce((sum, l) => sum + l.sent.length, 0);
console.log(`${todo.length} of ${all} lines to record (${characters.toLocaleString('en')} characters of speech${opts.directed ? `, ${sent.toLocaleString('en')} with their directions` : ''}), with ${model}.`);

if (opts.dryRun) {
  for (const l of todo.slice(0, 12)) console.log(`  ${l.language}/${l.who}/${l.slot}: ${l.sent}`);
  if (todo.length > 12) console.log(`  ...and ${todo.length - 12} more`);
  console.log('Nothing was sent (dry run).');
  process.exit(0);
}

const key = apiKey();
const voices = await listVoices(key);
if (opts.listVoices) {
  for (const v of voices.sort((a, b) => a.name.localeCompare(b.name))) {
    console.log(`  ${v.name.padEnd(28)} ${String(v.labels.gender || '').padEnd(8)} ${String(v.labels.age || '').padEnd(12)} ${String(v.labels.accent || '').padEnd(14)} ${v.category}`);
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
      const body = { text: line.sent, model_id: model, voice_settings: settingsFor(line.delivery) };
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

// Lists the recordings in assets/voices/ in assets/voices/manifest.json, which is how the game
// finds the voice lines that ship with it (a recording uploaded in the Voice studio is kept in
// the player's own browser instead).
//
//   npm run voices            (after adding, renaming or removing files)
//
// Layout: assets/voices/<language>/<student id or "all">/<line>.<extension>
//   assets/voices/en/benDover/talk.1.mp3        Ben Dover's second stern-talking-to reply, in English
//   assets/voices/en/all/delivered.0.wav        "Present!" for any student without their own
//   assets/voices/es/mikeHunt/active.sleep.2.ogg
//   assets/voices/en/teacher/note.0.mp3         the teacher reading out the first of the notes
//   assets/voices/en/teacher/call.steve.mp3     the teacher calling Steve's name off the sheet
//   assets/voices/en/protester3/sign.6.mp3      one of the men outside reading the seventh sign out
//   assets/voices/en/gunman/reload.0.mp3        the man with the pistol, taking it back to reload it
//   assets/voices/en/guru/pool.4.mp3            the motivational speaker, one of the lines he draws from
//   assets/voices/en/chief/lines.0.mp3          Chief Sunfire's first line
//   assets/voices/en/hypnotist/act.9.mp3        the mentalist's (he is filed under the hypnotist he was): "You're thinking of four."
// The Voice studio lists every line with its exact name, and a line's name is its situation and
// number, so "talk.1" is the second line the game has for being told off.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CLIP_EXTENSIONS, GUNMAN_VOICE, PRINCIPAL_VOICE, PROTESTER_VOICES, TEACHER_VOICE, VISITOR_VOICES, WHOLE_CLASS, gunmanLines, lineCatalogue, principalLines, protesterLines,
  teacherLines, visitorLines,
} from '../src/clips.js';
import { LANGUAGES } from '../src/strings.js';
import { STUDENTS } from '../src/data.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const VOICES_DIR = join(ROOT, 'assets', 'voices');
export { GUNMAN_VOICE, PRINCIPAL_VOICE, PROTESTER_VOICES, TEACHER_VOICE, VISITOR_VOICES };

/** Everybody at the protest who has a voice: the men who read their signs out, and the one with the pistol. */
export const PROTEST_VOICES = [...PROTESTER_VOICES, GUNMAN_VOICE];

/**
 * The lines of a speaker who is not a student (null for a student, or the whole class).
 * @param {string} who
 * @returns {{slot: string, text: string}[] | null}
 */
export function extraLines(who) {
  if (who === TEACHER_VOICE) return teacherLines();
  if (who === PRINCIPAL_VOICE) return principalLines();
  if (PROTESTER_VOICES.includes(who)) return protesterLines();
  if (who === GUNMAN_VOICE) return gunmanLines();
  if (VISITOR_VOICES.includes(who)) return visitorLines(who);
  return null;
}

/**
 * What is wrong with a cast (assets/voices/cast.json: who speaks with which ElevenLabs voice) as
 * far as the men outside go: each of them has to have a voice, and it may be nobody else's. Not
 * a student's, the principal's or the teacher's, and not another protester's either, or the
 * crowd would sound like the class, or like one man.
 * @param {Record<string, {id?: string, name?: string} | undefined>} cast
 * @param {{complete?: boolean}} [options] `complete: false` lets a man go without a voice for now
 *   (scripts/elevenlabs.mjs gives him one the account has, and checks again)
 * @returns {string[]} the problems, in words (none: the cast is fine)
 */
export function castProblems(cast, { complete = true } = {}) {
  /** @param {{id?: string, name?: string} | undefined} entry the voice's first name: "Brian - Deep, Resonant" is Brian */
  const first = (entry) => String(entry?.name || '').trim().split(/[\s,-]+/)[0].toLowerCase();
  const problems = [];
  for (const who of PROTEST_VOICES) {
    const mine = cast[who];
    if (!mine || (!mine.id && !mine.name)) {
      if (complete) problems.push(`${who} has no voice`);
      continue;
    }
    for (const [other, theirs] of Object.entries(cast)) {
      if (other === who || !theirs) continue;
      // (two protesters sharing a voice is reported once, not from both sides)
      if (PROTEST_VOICES.includes(other) && PROTEST_VOICES.indexOf(other) < PROTEST_VOICES.indexOf(who)) continue;
      const same = (!!mine.id && mine.id === theirs.id) || (!!first(mine) && first(mine) === first(theirs));
      if (same) problems.push(`${who} has the voice "${mine.name || mine.id}", which is ${other}'s`);
    }
  }
  return problems;
}

/**
 * Everyone who speaks: the students, the teacher who reads the note out, the principal, the men
 * outside, and whoever the phone brings. (`stock`: with no voice named for them in the cast, they
 * are given one of ElevenLabs' own, not one the account has added.)
 * @type {{id: string, name: string, gender: string, stock?: boolean}[]}
 */
export const SPEAKERS = [
  ...STUDENTS.map((s) => ({ id: s.id, name: s.name, gender: s.pronoun === 'she' ? 'female' : 'male' })),
  { id: TEACHER_VOICE, name: 'The teacher', gender: 'male' },
  { id: PRINCIPAL_VOICE, name: 'The principal', gender: 'male' },
  // (whoever the phone brings: the first two have voices the owner chose, named in the cast)
  { id: 'guru', name: 'The motivational speaker', gender: 'male' },
  { id: 'chief', name: 'Chief Sunfire', gender: 'male' },
  { id: 'caterer', name: 'The caterer', gender: 'male', stock: true },
  { id: 'hatMan', name: 'The sombrero man', gender: 'male', stock: true },
  { id: 'hypnotist', name: 'The mentalist', gender: 'male' },
  ...PROTESTER_VOICES.map((id, i) => ({ id, name: 'Protester ' + (i + 1), gender: 'male' })),
  { id: GUNMAN_VOICE, name: 'The man with the pistol', gender: 'male' },
];

/**
 * Settles who speaks with which of the account's voices (scripts/elevenlabs.mjs). Everyone the
 * cast names has to be a voice the account has, found by its id or else by its name: if one is
 * not, this throws, before anything is recorded. Then it chooses a voice for everyone who has
 * none in the cast yet: the right gender where there is one, young before middle-aged before
 * old, and nobody sharing a voice while there are enough.
 * A speaker's `speed` in the cast (how fast they talk, 1 being as the voice comes) is kept.
 * @param {Record<string, {id?: string, name?: string, speed?: number}>} cast
 * @param {{id: string, name: string, category: string, labels: Record<string, string>}[]} voices
 */
export function fillCast(cast, voices) {
  const age = { young: 0, middle_aged: 1, 'middle aged': 1, old: 2 };
  const taken = new Set();
  for (const speaker of SPEAKERS) {
    const entry = cast[speaker.id];
    if (!entry) continue;
    // (by its id, by its whole name, or by the start of it: "Brian" is "Brian - Deep, Resonant", but "Will" is not "Willa")
    const named = String(entry.name || '').trim().toLowerCase();
    const found = voices.find((v) => v.id === entry.id) || voices.find((v) => !!named && v.name.toLowerCase() === named)
      || voices.find((v) => !!named && v.name.toLowerCase().startsWith(named) && !/[\p{L}\p{N}]/u.test(v.name.charAt(named.length)));
    if (!found) throw new Error(`cast.json gives ${speaker.id} the voice "${entry.name || entry.id}", which your account doesn't have. Run with --list-voices to see the ones it has.`);
    cast[speaker.id] = { name: found.name, id: found.id, ...(entry.speed ? { speed: entry.speed } : {}) };
    taken.add(found.id);
  }
  for (const speaker of SPEAKERS) {
    if (cast[speaker.id]) continue;
    // the teacher is the grown-up in the room; the students are as young as the voices go
    const want = speaker.id === TEACHER_VOICE ? [1, 2, 0] : speaker.id === PRINCIPAL_VOICE ? [2, 1, 0] : [0, 1, 2];
    // (one of ElevenLabs' own for whoever is marked for it, while there is one to be had)
    const pool = speaker.stock && voices.some((v) => v.category === 'premade' && !taken.has(v.id)) ? voices.filter((v) => v.category === 'premade') : voices;
    const ranked = pool
      .filter((v) => !v.labels.gender || v.labels.gender === speaker.gender)
      .sort((a, b) => want.indexOf(age[a.labels.age] ?? 1) - want.indexOf(age[b.labels.age] ?? 1) || a.name.localeCompare(b.name));
    const pick = ranked.find((v) => !taken.has(v.id)) || ranked[0] || voices[0];
    if (!pick) throw new Error('Your ElevenLabs account has no voices to use.');
    cast[speaker.id] = { name: pick.name, id: pick.id };
    taken.add(pick.id);
  }
  return cast;
}

/** @param {string} dir */
async function subdirs(dir) {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

/**
 * Reads the recordings folder. `clips` maps each recording's key (language/student/line) to its
 * path under the folder; `problems` lists files the game would never use, with the reason.
 * @param {string} dir
 * @returns {Promise<{clips: Record<string, string>, problems: string[]}>}
 */
export async function scanVoices(dir) {
  /** @type {Record<string, string>} */
  const clips = {};
  /** @type {string[]} */
  const problems = [];
  const students = new Set([WHOLE_CLASS, TEACHER_VOICE, PRINCIPAL_VOICE, ...PROTEST_VOICES, ...VISITOR_VOICES, ...STUDENTS.map((s) => s.id)]);
  for (const language of await subdirs(dir)) {
    if (!Object.hasOwn(LANGUAGES, language)) {
      problems.push(`${language}/: not a language the game has (${Object.keys(LANGUAGES).join(', ')})`);
      continue;
    }
    for (const who of await subdirs(join(dir, language))) {
      if (!students.has(who)) {
        problems.push(`${language}/${who}/: not a student id (or "${WHOLE_CLASS}", "${TEACHER_VOICE}", "${PRINCIPAL_VOICE}", "${GUNMAN_VOICE}" or one of ${[...PROTESTER_VOICES, ...VISITOR_VOICES].join(', ')})`);
        continue;
      }
      // the lines this student can say (the whole class: every line of every kind of student)
      const slots = new Set((extraLines(who) || lineCatalogue(who).flatMap((g) => g.lines)).map((l) => l.slot));
      const names = (await readdir(join(dir, language, who), { withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name).sort();
      for (const file of names) {
        const ext = extname(file).slice(1).toLowerCase();
        const slot = basename(file, extname(file));
        const where = `${language}/${who}/${file}`;
        if (!CLIP_EXTENSIONS.includes(ext)) problems.push(`${where}: not a sound file (${CLIP_EXTENSIONS.join(', ')})`);
        else if (!slots.has(slot)) problems.push(`${where}: "${slot}" is not one of ${who === WHOLE_CLASS ? 'the lines' : 'this speaker’s lines'}`);
        else clips[`${language}/${who}/${slot}`] = `${language}/${who}/${file}`;
      }
    }
  }
  return { clips, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] || VOICES_DIR);
  const { clips, problems } = await scanVoices(dir);
  const manifest = JSON.stringify({ version: 1, clips }, null, 2) + '\n';
  const target = join(dir, 'manifest.json');
  const before = await readFile(target, 'utf8').catch(() => '');
  if (before !== manifest) await writeFile(target, manifest);
  const count = Object.keys(clips).length;
  console.log(`${count} recording${count === 1 ? '' : 's'} listed in ${target}${before === manifest ? ' (unchanged)' : ''}`);
  for (const p of problems) console.warn('  skipped ' + p);
  if (problems.length) process.exitCode = 1;
}

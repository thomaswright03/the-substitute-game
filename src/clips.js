// Recorded voice lines. Every line a student says can be given a recording of its own: until
// there is one, the browser's speech voice reads the line as a placeholder (voice.js).
//
// A recording belongs to a language, to a student (or to the whole class) and to one line. It
// comes from one of two places:
//   * an upload, made in the game's Voice studio and kept in this browser (IndexedDB), or
//   * a file in assets/voices/, listed in assets/voices/manifest.json (see scripts/voices.mjs).
// Among the recordings that fit a line, the student's own beats the whole class's, and an upload
// beats a file from the game's folder.
import { QUESTIONS, SONS } from './lecture.js';
import { STUDENTS } from './data.js';
import { MIND_CAST } from './mentalist.js';
import { currentLanguage, lookup } from './strings.js';

/** The pseudo-student that stands for every student who has no recording of their own. */
export const WHOLE_CLASS = 'all';
/** Who reads a confiscated note out to the class: not a student, but a voice all the same. */
export const TEACHER_VOICE = 'teacher';
/** ...and the principal's, for the one thing he says (solo.js). */
export const PRINCIPAL_VOICE = 'principal';
/** The men at the protest who read their signs out (crowd.js): each a voice of his own. */
export const PROTESTER_VOICES = ['protester1', 'protester2', 'protester3', 'protester4', 'protester5'];
/** ...and the one with the pistol, who has a few things of his own to say (gun.js). */
export const GUNMAN_VOICE = 'gunman';
/**
 * Whoever the phone on the teacher's desk brings who has something to say (visits.js): the
 * motivational speaker, Chief Sunfire, the caterer and the man with the sombreros who come with
 * the food, and the mentalist (who was a hypnotist once, and is still filed under it).
 */
export const VISITOR_VOICES = ['guru', 'chief', 'caterer', 'hatMan', 'hypnotist'];
/** The lists in the string tables that each of them speaks from. @type {Record<string, string[]>} */
const VISITOR_LISTS = { guru: ['guru.intro', 'guru.answers', 'guru.outro', 'guru.empty'], chief: ['chief.lines', 'chief.replies'], caterer: ['fiesta.enjoy'], hatMan: ['fiesta.forTeacher'], hypnotist: ['mind.act'] };
/** The biggest recording accepted, in bytes. */
export const MAX_CLIP_BYTES = 6 * 1024 * 1024;
/** The extensions scripts/voices.mjs picks up from the assets/voices folder. */
export const CLIP_EXTENSIONS = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'flac'];

const DB_NAME = 'substitute-voices';
const STORE = 'clips';
const MANIFEST_URL = 'assets/voices/manifest.json';

/**
 * The situations a student speaks in, in the order the Voice studio lists them. `active` is the
 * line a student blurts out when they start acting up (it depends on how they act up).
 */
/** The student who thinks the class pet is friendly, and says so. */
export const PET_FRIEND = 'steve';

export const SITUATIONS = [
  'active', 'warn', 'calm', 'talk', 'detention', 'principal', 'zapFear', 'zap', 'afterNote', 'slap', 'pelt', 'caught', 'hit',
  'called', 'shouted', 'wrongStudent', 'nearlyLost', 'tripleT', 'pet', 'guruAsk', 'chiefAsk', 'mindAsk', 'gas', 'gasNear', 'guessLead', 'letter', 'rollcall',
];

/**
 * One line a student can say.
 * @typedef {object} LineInfo
 * @property {string} slot the line's name in recordings: 'talk.1', 'active.phone.0', 'rollcall.3'
 * @property {string} situation one of SITUATIONS
 * @property {string | null} behaviour how the student acts up, for the 'active' lines
 * @property {number} index which line of its list
 * @property {string} text the line, in the current language
 */

/**
 * A recording that is available for use.
 * @typedef {object} Clip
 * @property {string} key language / student / slot
 * @property {'upload' | 'file'} source
 * @property {string} name the file's name
 * @property {number} size bytes (0 when not known)
 * @property {number} [duration] seconds, when known
 * @property {string} [url] where a 'file' clip is fetched from
 * @property {number} version changes whenever the recording is replaced, so cached copies go stale
 */

/** @type {Map<string, Clip>} */
const uploads = new Map();
/** @type {Map<string, Clip>} */
const files = new Map();
/** @type {Map<string, Blob>} uploads kept for this visit only, when the browser won't store them */
const kept = new Map();
/** @type {(() => void)[]} */
const listeners = [];
let storageWorks = true;
let version = 0;

/** @param {() => void} fn called whenever a recording is added, replaced or removed */
export function onClipsChange(fn) {
  listeners.push(fn);
}

function changed() {
  version++;
  for (const fn of listeners) fn();
}

/** Whether uploads last between visits (false in a private window or when storage is blocked). */
export function uploadsPersist() {
  return storageWorks;
}

/**
 * @param {string} language
 * @param {string} who a student's id, or WHOLE_CLASS
 * @param {string} slot
 */
export function clipKey(language, who, slot) {
  return language + '/' + who + '/' + slot;
}

/**
 * What one student says when a note has been read out to the class (asides.js): their lines of
 * each list of `note.after` they are in, as slots 'afterNote.<list>.<n>'.
 * @param {string} id
 * @returns {LineInfo[]}
 */
function afterNoteLines(id) {
  const after = lookup('note.after');
  /** @type {LineInfo[]} */
  const out = [];
  for (const [list, by] of Object.entries(after && typeof after === 'object' && !Array.isArray(after) ? after : {})) {
    const mine = by && typeof by === 'object' ? /** @type {Record<string, unknown>} */ (by)[id] : null;
    (Array.isArray(mine) ? mine : []).forEach((text, index) => {
      if (typeof text === 'string') out.push({ slot: afterNoteSlot(list, index), situation: 'afterNote', behaviour: null, index: out.length, text });
    });
  }
  return out;
}

/**
 * The questions one student asks the motivational speaker (guru.js): each question has one
 * student whose line it is, as slot 'guruAsk.<which question>'.
 * @param {string} id
 * @returns {LineInfo[]}
 */
function guruAskLines(id) {
  const list = lookup('guru.questions');
  return QUESTIONS.flatMap((question, index) => {
    const text = Array.isArray(list) ? list[index] : null;
    return question.asker === id && typeof text === 'string' ? [{ slot: guruAskSlot(index), situation: 'guruAsk', behaviour: null, index, text }] : [];
  });
}

/** The slot of a question put to the motivational speaker. @param {number} question which of `guru.questions` */
export function guruAskSlot(question) {
  return 'guruAsk.' + question;
}

/**
 * What the boy who interrupts Chief Sunfire says (chief.js): the lines of the one boy whose
 * scene it is, as slots 'chiefAsk.<which line>'. Anybody standing in for him says them in the
 * placeholder voice.
 * @param {string} id
 * @returns {LineInfo[]}
 */
function chiefAskLines(id) {
  const list = lookup('chief.son');
  if (id !== SONS[0] || !Array.isArray(list)) return [];
  return list.flatMap((text, index) => (typeof text === 'string' ? [{ slot: chiefAskSlot(index), situation: 'chiefAsk', behaviour: null, index, text }] : []));
}

/**
 * What one of the class says in the mentalist's act (hypno.js): each line of `mind.class` is the
 * line of one student (mentalist.js: MIND_CAST), as slot 'mindAsk.<which line>'. Anybody
 * standing in for them says it in the placeholder voice.
 * @param {string} id
 * @returns {LineInfo[]}
 */
function mindAskLines(id) {
  const list = lookup('mind.class');
  return MIND_CAST.flatMap((who, index) => {
    const text = Array.isArray(list) ? list[index] : null;
    return who === id && typeof text === 'string' ? [{ slot: mindAskSlot(index), situation: 'mindAsk', behaviour: null, index, text }] : [];
  });
}

/** The slot of a line said in the mentalist's act. @param {number} line which of `mind.class` */
export function mindAskSlot(line) {
  return 'mindAsk.' + line;
}

/** The slot of a line said to Chief Sunfire. @param {number} line which of `chief.son` */
export function chiefAskSlot(line) {
  return 'chiefAsk.' + line;
}

/** The slot of a line said after a note. @param {string} list 'sub', 'brag' or 'back' @param {number} line */
export function afterNoteSlot(list, line) {
  return 'afterNote.' + list + '.' + line;
}

/** The letters a guess at hangman can be: the same twenty-six in every language (an accent is not guessed: gallows.js). */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** What each of the game's guesses at hangman says before its letter, in the current language ('' for one that says nothing first). @returns {string[]} */
function guessLeads() {
  const list = lookup('hangman.guess');
  return (Array.isArray(list) ? list : []).map((text) => {
    const lead = typeof text === 'string' ? text.split('{letter}')[0].trim() : '';
    // (an opening mark by itself, as Spanish has, is nothing to say)
    return /\p{L}/u.test(lead) ? lead : '';
  });
}

/**
 * The recordings that make up one guess at hangman, in the order they are said: the lead-in of
 * that guess, if it has one, and the letter.
 * @param {number} guess which of the game's guesses ('hangman.guess')
 * @param {string} letter
 * @returns {string[]} their slots
 */
export function guessSlots(guess, letter) {
  return [...(guessLeads()[guess] ? ['guessLead.' + guess] : []), 'letter.' + letter];
}

/**
 * The recordings that spell a whole word out at hangman, a letter at a time (hangman.js: the
 * game where a student gets the word in one).
 * @param {string[]} letters plain capitals
 * @returns {string[]} their slots
 */
export function spellingSlots(letters) {
  return letters.map((letter) => 'letter.' + letter);
}

/**
 * The slot name of a line from where it was drawn: 'shout.talk' line 1 is 'talk.1', and
 * 'shout.active.phone' line 0 is 'active.phone.0'. Roll-call answers are 'rollcall.N'.
 * @param {string} key the string-table key of the list ('shout.talk', 'rollcall')
 * @param {number} line
 */
export function slotOf(key, line) {
  return key.replace(/^shout\./, '') + '.' + line;
}

/** @param {string} situation @param {string | null} behaviour @returns {string} the string-table key of the list */
function listKey(situation, behaviour) {
  if (situation === 'rollcall') return 'rollCall.lines';
  return situation === 'active' ? 'shout.active.' + behaviour : 'shout.' + situation;
}

/**
 * @param {string} situation
 * @param {string | null} behaviour
 * @returns {LineInfo[]}
 */
function linesOf(situation, behaviour) {
  // a guess at hangman is two recordings said as one (voice.js): what comes before the letter,
  // and the letter. The first are cut from the game's own guesses ('guessLead.0' is the lead-in
  // of the first of them: a guess that is the letter and nothing else has none); the second are
  // the alphabet ('letter.E')
  if (situation === 'guessLead') {
    return guessLeads().flatMap((text, index) => (text ? [{ slot: 'guessLead.' + index, situation, behaviour, index, text }] : []));
  }
  if (situation === 'letter') return [...ALPHABET].map((text, index) => ({ slot: 'letter.' + text, situation, behaviour, index, text }));
  const list = lookup(listKey(situation, behaviour));
  if (!Array.isArray(list)) return [];
  const base = situation === 'active' ? 'active.' + behaviour : situation;
  return list.flatMap((text, index) => (typeof text === 'string'
    ? [{ slot: base + '.' + index, situation, behaviour, index, text }] : []));
}

/**
 * Every line one student can say (or, for WHOLE_CLASS, every line any student can), grouped by
 * situation, in the current language.
 * @param {string} who a student's id, or WHOLE_CLASS
 * @returns {{situation: string, behaviour: string | null, lines: LineInfo[]}[]}
 */
export function lineCatalogue(who) {
  const own = STUDENTS.find((s) => s.id === who);
  /** @type {{situation: string, behaviour: string | null, lines: LineInfo[]}[]} */
  const groups = [];
  for (const situation of SITUATIONS) {
    // what is said when a note has been read out is its author's own (or, of a roast, its
    // target's): each student's lines for it are theirs alone, and the whole class has none
    // a question for the motivational speaker is the line of the student who asks it (lecture.js)
    if (situation === 'guruAsk') {
      if (own) groups.push({ situation, behaviour: null, lines: guruAskLines(own.id) });
      continue;
    }
    // ...and what is said to Chief Sunfire is the one boy's whose scene it is
    if (situation === 'chiefAsk') {
      if (own) groups.push({ situation, behaviour: null, lines: chiefAskLines(own.id) });
      continue;
    }
    if (situation === 'afterNote') {
      if (own) groups.push({ situation, behaviour: null, lines: afterNoteLines(own.id) });
      continue;
    }
    // ...and what is said in the mentalist's act is the line of whoever has it
    if (situation === 'mindAsk') {
      if (own) groups.push({ situation, behaviour: null, lines: mindAskLines(own.id) });
      continue;
    }
    // ...and only Steve has anything to say to the class pet (monster.js)
    if (situation === 'pet' && own && own.id !== PET_FRIEND) continue;
    if (situation !== 'active') {
      groups.push({ situation, behaviour: null, lines: linesOf(situation, null) });
      continue;
    }
    const behaviours = own ? [own.type] : [...new Set(STUDENTS.map((s) => s.type))];
    for (const behaviour of behaviours) groups.push({ situation, behaviour, lines: linesOf(situation, behaviour) });
  }
  return groups.filter((g) => g.lines.length);
}

/**
 * What the teacher says: each confiscated note read out ('note.0', 'note.1'...), and each
 * student's name called off the attendance sheet ('call.<student id>') or shouted across the
 * room ('shout.<student id>').
 * @returns {{slot: string, text: string}[]}
 */
export function teacherLines() {
  const notes = lookup('note.texts');
  const call = lookup('attendance.callOut');
  /** @type {{slot: string, text: string}[]} */
  const lines = (Array.isArray(notes) ? notes : []).flatMap((text, i) => (typeof text === 'string' ? [{ slot: 'note.' + i, text }] : []));
  if (typeof call === 'string') for (const s of STUDENTS) lines.push({ slot: 'call.' + s.id, text: call.replace('{name}', s.name) });
  const shout = lookup('attendance.shoutOut');
  if (typeof shout === 'string') for (const s of STUDENTS) lines.push({ slot: 'shout.' + s.id, text: shout.replace('{name}', s.name) });
  return lines;
}

/**
 * What the principal says: his verdict on Steve's flute solo ('verdict').
 * @returns {{slot: string, text: string}[]}
 */
export function principalLines() {
  const verdict = lookup('solo.verdict');
  return typeof verdict === 'string' ? [{ slot: 'verdict', text: verdict }] : [];
}

/**
 * A sign as it is said. A sign is all capitals, and read as written a voice would spell half of
 * it out: so it is put in a sentence's letters ('WHAT DO WE WANT? NO CRAMPS!' is said as "What do
 * we want? No cramps!").
 * @param {string} sign
 */
export function signAloud(sign) {
  const language = currentLanguage();
  return sign.toLocaleLowerCase(language).replace(/(^|[.?!]\s+|[¿¡])(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase(language));
}

/**
 * What a man at the protest says: each sign, read out ('sign.0', 'sign.1'...). Every one of the
 * PROTESTER_VOICES can read every sign. `sign` is the sign as it is painted.
 * @returns {{slot: string, text: string, sign: string}[]}
 */
export function protesterLines() {
  const signs = lookup('protest.signs');
  return (Array.isArray(signs) ? signs : []).flatMap((sign, i) => (typeof sign === 'string' ? [{ slot: 'sign.' + i, text: signAloud(sign), sign }] : []));
}

/**
 * What the man with the pistol says: handing it over ('sure.0'...), taking it back to reload it
 * ('reload.0'...), and asked for bullets when it is full ('full.0'...).
 * @returns {{slot: string, text: string}[]}
 */
export function gunmanLines() {
  return ['sure', 'reload', 'full'].flatMap((kind) => {
    const list = lookup('gun.' + kind);
    return (Array.isArray(list) ? list : []).flatMap((text, i) => (typeof text === 'string' ? [{ slot: kind + '.' + i, text }] : []));
  });
}

/**
 * The slot name of a visitor's line from where it was drawn: 'guru.pool' line 3 is 'pool.3',
 * 'chief.lines' line 0 is 'lines.0'.
 * @param {string} key the string-table key of the list
 * @param {number} line
 */
export function visitorSlot(key, line) {
  return key.slice(key.indexOf('.') + 1) + '.' + line;
}

/**
 * What one of the phone's visitors says: every line of every list they speak from.
 * @param {string} who one of the VISITOR_VOICES
 * @returns {{slot: string, text: string}[]}
 */
export function visitorLines(who) {
  return (VISITOR_LISTS[who] || []).flatMap((key) => {
    const list = lookup(key);
    return (Array.isArray(list) ? list : []).flatMap((text, i) => (typeof text === 'string' ? [{ slot: visitorSlot(key, i), text }] : []));
  });
}

/**
 * How many of a student's lines have a recording of their own (not counting the whole class's).
 * @param {string} language
 * @param {string} who
 */
export function recordedCount(language, who) {
  let own = 0, total = 0;
  for (const group of lineCatalogue(who)) {
    for (const line of group.lines) {
      total++;
      const key = clipKey(language, who, line.slot);
      if (uploads.has(key) || files.has(key)) own++;
    }
  }
  return { own, total };
}

/**
 * The recording a student says a line with, if any.
 * @param {string} language
 * @param {string} who a student's id
 * @param {string} slot
 * @returns {Clip | null}
 */
export function findClip(language, who, slot) {
  for (const owner of [who, WHOLE_CLASS]) {
    const key = clipKey(language, owner, slot);
    const found = uploads.get(key) || files.get(key);
    if (found) return found;
  }
  return null;
}

/**
 * The recording stored for exactly this student (or the whole class) and line, if any, ignoring
 * the fallbacks findClip() applies. The Voice studio shows these.
 * @param {string} language
 * @param {string} who
 * @param {string} slot
 */
export function ownClip(language, who, slot) {
  const key = clipKey(language, who, slot);
  return uploads.get(key) || files.get(key) || null;
}

/* ---------------- storage ---------------- */

/** @returns {Promise<IDBDatabase>} */
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no IndexedDB')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

/**
 * @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
function done(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Makes the files listed in assets/voices/manifest.json available (see scripts/voices.mjs).
 * @param {unknown} manifest
 */
export function loadManifest(manifest) {
  const list = manifest && typeof manifest === 'object' ? /** @type {{clips?: unknown}} */ (manifest).clips : null;
  const base = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/';
  for (const [key, path] of Object.entries(list && typeof list === 'object' ? list : {})) {
    if (typeof path !== 'string') continue;
    const url = new URL('assets/voices/' + path, base).href;
    files.set(key, { key, source: 'file', name: path.split('/').pop() || path, size: 0, url, version: 0 });
  }
}

/**
 * Loads what is already there: the player's uploads, and the files listed in the game's manifest.
 * Failures are fine, they just mean there is nothing to use.
 */
export async function setupClips() {
  try {
    const db = await openDb();
    const rows = await done(db.transaction(STORE).objectStore(STORE).getAll());
    db.close();
    for (const row of rows) {
      uploads.set(row.key, { key: row.key, source: 'upload', name: row.name, size: row.size, duration: row.duration, version: 0 });
    }
  } catch {
    storageWorks = false;
  }
  try {
    const response = await fetch(MANIFEST_URL, { cache: 'no-cache' });
    if (response.ok) loadManifest(await response.json());
  } catch { /* no manifest: no files */ }
  changed();
}

/**
 * Keeps a recording the player chose. It is checked first: `decode` resolves to the clip's length
 * in seconds, or rejects when the browser can't play the file, so a bad file is turned away here
 * and not found out in the middle of a lesson.
 * @param {string} language
 * @param {string} who a student's id, or WHOLE_CLASS
 * @param {string} slot
 * @param {File} file
 * @param {(data: ArrayBuffer) => Promise<number>} decode
 * @returns {Promise<Clip>}
 */
export async function saveClip(language, who, slot, file, decode) {
  if (file.size === 0) throw new Error('empty');
  if (file.size > MAX_CLIP_BYTES) throw new Error('tooBig');
  const data = await file.arrayBuffer();
  const duration = await decode(data.slice(0));
  const key = clipKey(language, who, slot);
  const blob = new Blob([data], { type: file.type || 'audio/mpeg' });
  try {
    const db = await openDb();
    await done(db.transaction(STORE, 'readwrite').objectStore(STORE).put({ key, name: file.name, size: file.size, duration, blob }));
    db.close();
    kept.delete(key);
  } catch {
    storageWorks = false;
    kept.set(key, blob);
  }
  const clip = { key, source: /** @type {const} */ ('upload'), name: file.name, size: file.size, duration, version: version + 1 };
  uploads.set(key, clip);
  changed();
  return clip;
}

/**
 * Deletes the player's upload for this line (the game's own files can't be removed here).
 * @param {string} language
 * @param {string} who
 * @param {string} slot
 */
export async function removeClip(language, who, slot) {
  const key = clipKey(language, who, slot);
  if (!uploads.delete(key)) return;
  kept.delete(key);
  try {
    const db = await openDb();
    await done(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(key));
    db.close();
  } catch { /* nothing stored to remove */ }
  changed();
}

/**
 * Deletes every upload for one student (or the whole class) in one language.
 * @param {string} language
 * @param {string} who
 */
export async function removeAllClips(language, who) {
  const prefix = language + '/' + who + '/';
  for (const key of [...uploads.keys()].filter((k) => k.startsWith(prefix))) {
    await removeClip(language, who, key.slice(prefix.length));
  }
}

/**
 * The recording's bytes, ready to decode.
 * @param {Clip} clip
 * @returns {Promise<ArrayBuffer | null>}
 */
export async function clipData(clip) {
  try {
    if (clip.source === 'file' && clip.url) {
      const response = await fetch(clip.url);
      return response.ok ? await response.arrayBuffer() : null;
    }
    const memory = kept.get(clip.key);
    if (memory) return await memory.arrayBuffer();
    const db = await openDb();
    const row = await done(db.transaction(STORE).objectStore(STORE).get(clip.key));
    db.close();
    return row && row.blob ? await row.blob.arrayBuffer() : null;
  } catch {
    return null;
  }
}

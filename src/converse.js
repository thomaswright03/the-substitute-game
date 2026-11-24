// A word with a student where they sit. The class hears everything the teacher says, so a
// student who hears their own name answers to it ("Yes?"), and for a little while after that
// whatever the teacher says is said to them: they answer in their own character, in a line
// written by a model on the host (api/talk.js). Where there is no host to ask (the game run from
// a folder, or the host without a key) they have a few stock answers. Another student's name,
// "never mind", or saying nothing for a while ends it. Without a microphone the teacher types
// (the box under the crosshair: deskside.js shares it).
import * as R from './rules.js';
import { STUDENTS } from './data.js';
import { S, frozen, name } from './session.js';
import { onAddressed, onUnclaimed } from './call.js';
import { saidAnyOf, wordsIn } from './hearing.js';
import { studentSaysText } from './shout.js';
import { pushLog } from './log.js';
import { currentLanguage, lookup, t } from './strings.js';
import { emit } from './bus.js';

export const MAX_SAID = 240; // characters of one thing the teacher says
export const REMEMBERED = 8; // lines of the conversation the student is reminded of
const PATIENCE = 10_000; // ms to wait for an answer before a stock one
const LISTENS_FOR = 14; // seconds of play a student goes on listening after the last thing said
// a sentence with this many words besides the name is something said to them, not just their name
const MORE_THAN_A_NAME = 2;

/** One line of a conversation. @typedef {{who: 'teacher' | 'student', text: string}} Turn */
/**
 * The student being talked to.
 * @typedef {object} Chat
 * @property {string} id
 * @property {Turn[]} history
 * @property {boolean} waiting the teacher has spoken and the answer hasn't come yet
 * @property {number} stock which stock answer comes next
 * @property {number} until game time they stop listening
 */
/** @type {Chat | null} */
let chat = null;
/** What was sent to the host, and what came back (for tests and diagnostics). @type {{asked: number, answered: number}} */
const tally = { asked: 0, answered: 0 };

/** @param {string} key */
function lines(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

/** What a student falls back on when there is nobody to write their answer. */
export function stockLines() {
  return lines('desk.stock');
}

/** Whether these words send a student away ("that's all", "never mind"). @param {string} said */
export function saidGoodbye(said) {
  return saidAnyOf(said, lines('desk.dismissals'));
}

/**
 * Asks the host what the student says. Resolves to null when there is nobody to ask, or no answer.
 * @param {string} id
 * @param {string} heard what the teacher said
 * @param {Turn[]} history
 * @param {'desk' | 'seat'} where the student is: up at the teacher's desk, or in their own seat
 * @returns {Promise<string | null>}
 */
export async function askStudent(id, heard, history, where) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PATIENCE);
  try {
    const res = await fetch('api/talk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ student: id, heard, history, where, language: currentLanguage() }),
      signal: stop.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether this student can be talked to where they sit. @param {string} id */
function listening(id) {
  const st = S.game.students[id];
  return !!st && !st.removed && R.canMisbehave(S.game, id);
}

function end() {
  if (!chat) return;
  chat = null;
  emit('rulesChanged');
}

/**
 * The teacher says something to the student they are talking to.
 * @param {string} said
 */
export function tellStudent(said) {
  const c = chat;
  const text = said.trim().slice(0, MAX_SAID);
  if (!c || c.waiting || !text || !S.running || frozen()) return false;
  if (saidGoodbye(text)) {
    end();
    return true;
  }
  pushLog(t('log.deskSaid', { name: name(c.id), heard: text }));
  const history = c.history.slice(-REMEMBERED);
  c.history.push({ who: 'teacher', text });
  c.waiting = true;
  c.until = S.game.elapsed + LISTENS_FOR;
  tally.asked++;
  // (thinking about it)
  studentSaysText(c.id, '…', { silent: true });
  askStudent(c.id, text, history, 'seat').then((reply) => {
    if (chat !== c) return;
    c.waiting = false;
    if (reply) tally.answered++;
    const line = reply || stockLines()[c.stock++ % stockLines().length] || '…';
    c.history.push({ who: 'student', text: line });
    c.until = S.game.elapsed + LISTENS_FOR;
    if (S.running) studentSaysText(c.id, line);
    emit('rulesChanged');
  });
  emit('rulesChanged');
  return true;
}

/** Who the teacher is talking to across the room, if anybody. */
export function talkingTo() {
  return chat ? chat.id : null;
}

/** For tests and diagnostics. */
export function chatNow() {
  return {
    with: chat ? chat.id : null,
    waiting: !!chat && chat.waiting,
    history: chat ? chat.history.map((turn) => ({ ...turn })) : [],
    ...tally,
  };
}

export function resetConverse() {
  chat = null;
}

// Every frame: a student stops listening when nothing more is said, or when something takes
// them (or the whole class) away.
export function updateConverse() {
  const c = chat;
  if (!c) return;
  const game = S.game;
  if (!S.running || game.phase === 'over' || S.cutscene !== null || S.principalSeq !== null || S.show || !listening(c.id)) {
    end();
    return;
  }
  if (!c.waiting && game.elapsed >= c.until) end();
}

export function setupConverse() {
  // a student has heard their name: they are the one being talked to now. Their name alone, or
  // in passing, gets a "Yes?" (events.js); a sentence that starts with it ("Steve, what is
  // that?") is said to them, and they answer the sentence.
  onAddressed((id, heard, to) => {
    const student = STUDENTS.find((s) => s.id === id);
    const more = to && wordsIn(heard) - (student ? wordsIn(student.name) : 1) >= MORE_THAN_A_NAME;
    chat = { id, history: [], waiting: false, stock: Math.floor(Math.random() * Math.max(1, stockLines().length)), until: S.game.elapsed + LISTENS_FOR };
    if (more) tellStudent(heard);
    emit('rulesChanged');
  });
  // while they are listening, what the teacher says is said to them (unless it starts with
  // somebody else's name: then it is said to that somebody)
  onUnclaimed((heard, lead) => {
    if (!chat || (lead && lead !== chat.id)) return false;
    // (the answer hasn't come yet: they are still thinking, and this goes past them)
    if (chat.waiting) return true;
    return tellStudent(heard);
  });
}

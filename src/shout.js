// What students blurt out while acting up or being told off: the line shows in a bubble over
// their head (with their name, so you can tell who said it) and is said aloud in their own
// voice (voice.js), often with a grunt, a sigh or a yelp before it (audio.js).
import * as THREE from 'three';
import { lookup, t } from './strings.js';
import { el } from './dom.js';
import { S, name, studentNumber } from './session.js';
import { project, world } from './world.js';
import { characterData } from './characters.js';
import { freeArea, placeBubble } from './rollcall.js';
import { play } from './audio.js';
import { speak, speakJoined, speaking, voicePitch } from './voice.js';
import { slotOf, visitorSlot } from './clips.js';
import { YELL_SECONDS } from './knock.js';

const SHOUT_SECONDS = 3.5; // of play
// a newer, less important line doesn't replace one this young
const PROTECT_SECONDS = 1.6;
// the pitch (Hz) of the voice in the recorded grunts and laughs: a student's own is this, sped up or slowed
const VOICED_AT = 150;

/**
 * What a student can react to: the sound they make first, how long after it they speak, how
 * important the line is (a more important line isn't cut off), whether it is yelled, and
 * (`line`) the one line of its list that is always the one said. `after`: the whole of it, the
 * bubble and the voice, comes this many seconds late.
 * A reaction used to open with a synthesized grunt, sigh, groan, gasp or yelp. The lines are
 * recordings of the student's own voice now, and the noise was a second, made-up voice on top of
 * them: it is gone. (The one sound left is a recording too: the thrower's laugh.)
 * @typedef {{sounds?: string[], gap?: number, priority: number, yell?: boolean, hidden?: boolean, line?: number, after?: number}} Reaction
 */
/** @type {Record<string, Reaction>} */
const REACTIONS = {
  active: { priority: 1, yell: true },
  // (yelled at: what they have to say about it waits until the yell is over, since nothing else is heard under that)
  talk: { priority: 2, after: YELL_SECONDS + 0.1 },
  // (sent to the timeout corner: one of these lines is always said. It ranks with the lines that
  // are never talked over, a roll-call answer, a guess at hangman, a visitor's, so that one of
  // those just said, or still being said, cannot leave the student walking off without a word)
  detention: { priority: 3, yell: true },
  principal: { priority: 2 },
  zapFear: { priority: 2 },
  zap: { priority: 2, yell: true },
  slap: { priority: 3, yell: true },
  pelt: { priority: 2, yell: true },
  caught: { priority: 2 },
  // the thrower laughs, but nothing on screen says who: the teacher has to find the empty spot on a desk
  hit: { sounds: ['laugh'], gap: 0.6, priority: 2, yell: true, hidden: true },
  warn: { priority: 2 },
  calm: { priority: 1 },
  wrongStudent: { priority: 1 },
  called: { priority: 1 },
  shouted: { priority: 2 },
  nearlyLost: { priority: 2, yell: true },
  // in the dark, with something at the door (triplet.js): the one thing anybody says, and nothing talks over it
  tripleT: { priority: 4 },
  // to the class pet, which has just got out of its tank (monster.js): nothing talks over that either
  pet: { priority: 4 },
  // what the buffet has done to them (gas.js), and to whoever sits beside them
  gas: { priority: 2 },
  gasNear: { priority: 1, yell: true },
};

/**
 * The line on show.
 * @typedef {object} Shout
 * @property {string} id who said it
 * @property {string} key the key of the list of lines it came from
 * @property {number} line which line of that list
 * @property {number} at game time it was said
 * @property {number} priority
 * @property {number} [age] seconds it has been up
 * @property {string} [text] the words themselves, for a line that isn't one of the game's own (a reply at the teacher's desk)
 * @property {number} [hold] seconds it stays up, when that is not the usual (a long line, from somebody who talks slowly)
 * @property {Speaker} [who] the speaker, when it isn't one of the class (a visitor: the phone brought them)
 * @property {number} [bw] the bubble's size, measured the first frame it shows
 * @property {number} [bh]
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [tail]
 */
/**
 * Somebody who is not one of the class, and has something to say.
 * @typedef {object} Speaker
 * @property {string} id
 * @property {string} label the string-table key of what they are called over their bubble
 * @property {() => THREE.Vector3 | null} head where their head is now (null: out of sight)
 */
/** @type {Shout | null} */
let shout = null;
/** @type {Record<string, number>} the line each list used last, so a student doesn't repeat it */
const lastLine = {};

/** @param {string} key */
function lines(key) {
  const list = lookup(key);
  return Array.isArray(list) ? list.filter((line) => typeof line === 'string') : [];
}

/** @param {Shout} s */
function writeShout(s) {
  el.shoutBubble.dataset.who = s.who ? '0' : String(studentNumber(s.id));
  el.shoutName.textContent = s.who ? t(s.who.label) : name(s.id);
  el.shoutText.textContent = s.text ?? (lines(s.key)[s.line] || '');
  delete s.bw;
  delete s.bh;
}

/**
 * A student reacts out loud. `kind` is one of the REACTIONS; for 'active' the line depends on
 * how the student acts up.
 * @param {string} id
 * @param {string} kind
 * @param {string} [behaviour]
 */
export function studentReacts(id, kind, behaviour) {
  const reaction = REACTIONS[kind];
  if (!reaction || !world.students[id]) return;
  if (reaction.after) {
    // (later, if it is still the same period and the game has not stopped meanwhile)
    const game = S.game;
    setTimeout(() => { if (S.game === game && S.running && !S.paused && !game.students[id].removed) reactNow(id, kind, reaction, behaviour); }, reaction.after * 1000);
    return;
  }
  reactNow(id, kind, reaction, behaviour);
}

/** @param {string} id @param {string} kind @param {Reaction} reaction @param {string} [behaviour] */
function reactNow(id, kind, reaction, behaviour) {
  const now = S.game.elapsed;
  if (shout && shout.priority > reaction.priority && now - shout.at < PROTECT_SECONDS) return;
  const key = kind === 'active' ? 'shout.active.' + behaviour : 'shout.' + kind;
  const count = lines(key).length;
  if (!count) return;
  let line = Math.floor(Math.random() * count);
  if (reaction.line !== undefined && reaction.line < count) line = reaction.line;
  else if (count > 1 && line === lastLine[key]) line = (line + 1) % count;
  lastLine[key] = line;
  const mine = { id, key, line, at: now, priority: reaction.priority };
  // a hidden reaction is only heard: no bubble, nothing that names the speaker
  if (!reaction.hidden) {
    shout = mine;
    writeShout(mine);
  }

  const from = world.students[id].position;
  const pitch = voicePitch(id);
  let delay = 0;
  for (const sound of reaction.sounds || []) {
    play(sound, { from, who: id, pitch, delay, rate: Math.max(0.8, Math.min(1.4, pitch / VOICED_AT)) });
    delay += 0.55;
  }
  const text = lines(key)[line];
  const say = () => speak(id, text, { priority: reaction.priority, yell: reaction.yell, slot: slotOf(key, line), from });
  const wait = reaction.sounds ? (reaction.gap || 0) + delay - 0.55 : 0;
  // the line follows the sound, unless something newer was said, the game stopped meanwhile, or
  // this is no longer the period it was said in
  const game = S.game;
  if (wait > 0) setTimeout(() => { if ((reaction.hidden || shout === mine) && S.game === game && S.running && !S.paused) say(); }, wait * 1000);
  else say();
}

/**
 * A student says one particular line (what they say arriving at the teacher's desk), with their
 * bubble over their head.
 * @param {string} id
 * @param {string} key the string-table key of the list the line is in
 * @param {number} line
 * @param {{priority?: number, yell?: boolean, slot?: string | null}} [options] `slot`: the name of their recording of it, if it is a line that can have one (clips.js)
 */
export function studentSays(id, key, line, { priority = 3, yell = false, slot = null } = {}) {
  const text = lines(key)[line];
  if (!text || !world.students[id]) return;
  shout = { id, key, line, at: S.game.elapsed, priority };
  writeShout(shout);
  speak(id, text, { priority, yell, slot, from: world.students[id].position });
}

/**
 * A student says words that aren't one of the game's own lines (what they answer at the
 * teacher's desk), in a bubble over their head and in the placeholder voice.
 * @param {string} id
 * @param {string} text
 * @param {{silent?: boolean, slots?: string[]}} [options] `silent`: shown, not said (a pause for
 *   thought); `slots`: the recordings that say it between them, in order, if the student has them all
 */
export function studentSaysText(id, text, { silent = false, slots } = {}) {
  if (!text || !world.students[id]) return;
  shout = { id, key: '', line: 0, text, at: S.game.elapsed, priority: 3 };
  writeShout(shout);
  if (silent) return;
  const from = world.students[id].position;
  if (!(slots && speakJoined(id, text, slots, { priority: 3, from }))) speak(id, text, { priority: 3, from });
}

/**
 * A visitor says one of their lines, with a bubble over their head: in their own recording of it
 * if there is one, and in the placeholder voice if not.
 * @param {Speaker} who
 * @param {string} key the string-table key of the list the line is in
 * @param {number} line
 * @param {number} [hold] seconds the bubble stays up, if longer than the usual
 */
export function visitorSays(who, key, line, hold) {
  const text = lines(key)[line];
  if (!text) return;
  shout = { id: who.id, who, key, line, at: S.game.elapsed, priority: 3, hold };
  writeShout(shout);
  speak(who.id, text, { priority: 3, from: who.head(), slot: visitorSlot(key, line) });
}

export function clearShout() {
  shout = null;
  el.shoutBubble.hidden = true;
}

// After a change of language: the line on show is written again in the new language.
export function refreshShout() {
  if (shout) writeShout(shout);
}

/**
 * How high on the stage the bubble over this student's head reaches (stage pixels from the top),
 * or null when they have no bubble showing: for anything else that hangs over their head.
 * @param {string} id
 */
export function shoutTop(id) {
  return shout && shout.id === id && !el.shoutBubble.hidden && shout.y !== undefined && shout.bh ? shout.y - shout.bh : null;
}

export function currentShout() {
  return shout && { id: shout.id, text: el.shoutText.textContent || '' };
}

// The bubble follows the speaker's head for SHOUT_SECONDS of play. Off screen it isn't drawn:
// the voice, and the log, say who it was.
const anchor = new THREE.Vector3();
/** @param {number} dt seconds since the last frame (0 while everything is held still) */
export function updateShout(dt) {
  if (!shout) return;
  shout.age = (shout.age || 0) + dt;
  // (a visitor's line stays up for as long as they are still saying it)
  if (!S.running || (shout.age > Math.max(SHOUT_SECONDS, shout.hold || 0) && !(shout.who && speaking(shout.id)))) {
    clearShout();
    return;
  }
  const head = shout.who ? shout.who.head() : characterData(world.students[shout.id]).headWorld;
  if (!head) {
    // (they have left the room, and taken the last word with them)
    el.shoutBubble.hidden = true;
    return;
  }
  const pos = project(anchor.copy(head).setY(head.y + 0.3));
  // the roll-call answer, when the same student gives one, keeps its place above them
  const sameAsAnswer = S.speech && S.speech.id === shout.id && !el.speechBubble.hidden;
  if (S.seatChartOpen || !pos.onScreen || sameAsAnswer) {
    el.shoutBubble.hidden = true;
    return;
  }
  placeBubble(el.shoutBubble, shout, pos, freeArea());
}

// The microphone. While a period is running the game listens the whole time (call.js opens and
// closes it), and is handed what was made out a sentence at a time. Nothing is recorded or kept.
//
// There are two ways of listening, and the rest of the game cannot tell them apart:
//  - on the web page, the browser's own speech recognition (listen-browser.js);
//  - in the desktop application, a recogniser that runs on the player's own machine
//    (listen-local.js): the browser's is not there to be had (inside Electron it starts, fails
//    with a network error a second later, and would be started again for ever), and nothing the
//    player says leaves the computer.
// Either can be switched off (settings.js), and the game works without one.
import {
  canListen as browserCanListen, isListening as browserIsListening, startListening as browserStart, stopListening as browserStop,
} from './listen-browser.js';
import {
  canListen as localCanListen, isListening as localIsListening, offered, startListening as localStart, stopListening as localStop, warmUp,
} from './listen-local.js';

const BROWSER = { canListen: browserCanListen, isListening: browserIsListening, startListening: browserStart, stopListening: browserStop };
const LOCAL = { canListen: localCanListen, isListening: localIsListening, startListening: localStart, stopListening: localStop };

/** The way of listening this build of the game uses. */
function ears() {
  return offered() ? LOCAL : BROWSER;
}

// (the recogniser on the player's machine takes a second or two to load its model: it starts as
// soon as the game is up, in the language the page is in, and not when the first period does)
if (typeof document !== 'undefined' && offered()) {
  setTimeout(() => warmUp((document.documentElement.lang || 'en').slice(0, 2)), 1500);
}

/** Whether the game can listen at all here. */
export function canListen() {
  return ears().canListen();
}

/**
 * Starts listening, and keeps listening until stopListening(). `onHeard(readings, final)` is
 * called with what is being said, the likeliest reading first: again and again as more of a
 * sentence is made out (final = false), and once when the sentence is finished (final = true).
 * `onFail(reason)` is called if the microphone can't be used ('denied': the player or the system
 * said no; 'unavailable': anything else); listening has stopped by then.
 * There is one microphone and one listener at a time: whoever starts takes it from whoever had
 * it (`who` says whose listening this is, so that each can tell its own from the other's: the
 * class's while a period runs, call.js; the settings' own, micsettings.js).
 * @param {string} locale e.g. 'en-US'
 * @param {(readings: string[], final: boolean) => void} onHeard
 * @param {(reason: 'denied' | 'unavailable') => void} onFail
 * @param {string} [who]
 */
export function startListening(locale, onHeard, onFail, who = 'class') {
  ears().startListening(locale, onHeard, onFail, who);
}

/**
 * Stops listening (with `who`: only if the listening is theirs). What was being said at that
 * moment is dropped.
 * @param {string} [who]
 */
export function stopListening(who) {
  ears().stopListening(who);
}

/** Whether the microphone is open (with `who`: and the listening is theirs). @param {string} [who] */
export function isListening(who) {
  return ears().isListening(who);
}

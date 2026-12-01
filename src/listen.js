// The microphone: the browser's own speech recognition. While a period is running it listens the
// whole time (call.js opens and closes it), and hands over what it makes out a sentence at a
// time. Nothing is recorded or kept by the game. In some browsers (Chrome among them) the
// browser sends what it hears to its maker's servers to be turned into text; that is the
// browser's doing, which is why talking by voice can be switched off (settings.js), and why the
// game works without it.

/** @typedef {{start: () => void, stop: () => void, abort: () => void, lang: string, continuous: boolean, interimResults: boolean, maxAlternatives: number, onresult: ((e: any) => void) | null, onerror: ((e: any) => void) | null, onend: (() => void) | null}} Recogniser */

/** @returns {(new () => Recogniser) | null} */
function recogniserClass() {
  const w = /** @type {any} */ (typeof window === 'undefined' ? {} : window);
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/** Whether this browser can listen at all. */
export function canListen() {
  return !!recogniserClass();
}

const ALTERNATIVES = 4;
// The browser stops listening by itself every so often (after a long silence, or a hiccup on
// its way to the server), and is started again. One that stops as soon as it starts, this many
// times running, isn't going to work.
const QUICK_END_MS = 1200;
const QUICK_ENDS_ALLOWED = 4;

/**
 * One stretch of listening, from startListening() to stopListening().
 * @typedef {object} Session
 * @property {string} who whose listening it is: 'class' while a period runs (call.js), or the settings' own (micsettings.js)
 * @property {string} locale
 * @property {(readings: string[], final: boolean) => void} onHeard
 * @property {(reason: 'denied' | 'unavailable') => void} onFail
 * @property {Recogniser | null} recogniser
 * @property {number} openedAt
 * @property {number} quickEnds
 * @property {string[] | null} pending what is being said, not yet finished
 * @property {ReturnType<typeof setTimeout> | null} again
 */
/** @type {Session | null} */
let session = null;

/** Every reading of some results, likeliest first. @param {any[]} results */
function readingsOf(results) {
  /** @type {string[]} */
  const readings = [];
  for (let alt = 0; alt < ALTERNATIVES; alt++) {
    let text = '';
    for (const result of results) text += ' ' + (result[alt] || result[0]).transcript;
    text = text.replace(/\s+/g, ' ').trim();
    if (text && !readings.includes(text)) readings.push(text);
  }
  return readings;
}

/** @param {Session} s @param {'denied' | 'unavailable'} reason */
function fail(s, reason) {
  if (session !== s) return;
  session = null;
  if (s.again) clearTimeout(s.again);
  const recogniser = s.recogniser;
  s.recogniser = null;
  try { if (recogniser) recogniser.abort(); } catch { /* it had already stopped */ }
  s.onFail(reason);
}

/** @param {Session} s */
function open(s) {
  const Recognition = recogniserClass();
  if (!Recognition) {
    fail(s, 'unavailable');
    return;
  }
  try {
    const recogniser = new Recognition();
    recogniser.lang = s.locale;
    recogniser.continuous = true;
    recogniser.interimResults = true;
    recogniser.maxAlternatives = ALTERNATIVES;
    recogniser.onresult = (e) => {
      if (session !== s || s.recogniser !== recogniser) return;
      s.quickEnds = 0;
      // each finished sentence is handed over whole; what is still being said, as far as it has got
      const unfinished = [];
      for (let i = e.resultIndex || 0; i < e.results.length; i++) {
        const result = e.results[i];
        if (!result.isFinal) {
          unfinished.push(result);
          continue;
        }
        const readings = readingsOf([result]);
        s.pending = null;
        if (readings.length) s.onHeard(readings, true);
        if (session !== s) return;
      }
      const readings = readingsOf(unfinished);
      if (readings.length) {
        s.pending = readings;
        s.onHeard(readings, false);
      }
    };
    recogniser.onerror = (e) => {
      if (session !== s || s.recogniser !== recogniser) return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') fail(s, 'denied');
      else if (e.error === 'audio-capture' || e.error === 'language-not-supported') fail(s, 'unavailable');
      // (anything else, a silence or a hiccup, ends this stretch: onend starts the next)
    };
    recogniser.onend = () => {
      if (session !== s || s.recogniser !== recogniser) return;
      s.recogniser = null;
      // whatever was being said when it stopped was all there was of it
      const pending = s.pending;
      s.pending = null;
      if (pending) s.onHeard(pending, true);
      if (session !== s) return;
      s.quickEnds = Date.now() - s.openedAt < QUICK_END_MS ? s.quickEnds + 1 : 0;
      if (s.quickEnds >= QUICK_ENDS_ALLOWED) {
        fail(s, 'unavailable');
        return;
      }
      s.again = setTimeout(() => {
        s.again = null;
        if (session === s) open(s);
      }, 200 + 400 * s.quickEnds);
    };
    s.recogniser = recogniser;
    s.openedAt = Date.now();
    recogniser.start();
  } catch {
    fail(s, 'unavailable');
  }
}

/**
 * Starts listening, and keeps listening until stopListening(). `onHeard(readings, final)` is
 * called with what is being said, the likeliest reading first: again and again as more of a
 * sentence is made out (final = false), and once when the sentence is finished (final = true).
 * `onFail(reason)` is called if the microphone can't be used ('denied': the player or the browser
 * said no; 'unavailable': anything else); listening has stopped by then.
 * There is one microphone and one listener at a time: whoever starts takes it from whoever had
 * it (`who` says whose listening this is, so that each can tell its own from the other's).
 * @param {string} locale e.g. 'en-US'
 * @param {(readings: string[], final: boolean) => void} onHeard
 * @param {(reason: 'denied' | 'unavailable') => void} onFail
 * @param {string} [who]
 */
export function startListening(locale, onHeard, onFail, who = 'class') {
  stopListening();
  session = { who, locale, onHeard, onFail, recogniser: null, openedAt: 0, quickEnds: 0, pending: null, again: null };
  open(session);
}

/**
 * Stops listening (with `who`: only if the listening is theirs). What was being said at that
 * moment is dropped.
 * @param {string} [who]
 */
export function stopListening(who) {
  const s = session;
  if (!s || (who !== undefined && s.who !== who)) return;
  session = null;
  if (s.again) clearTimeout(s.again);
  const recogniser = s.recogniser;
  s.recogniser = null;
  // (abort, not stop: nothing more is wanted from it)
  try { if (recogniser) recogniser.abort(); } catch { /* it had already stopped */ }
}

/** Whether the microphone is open (with `who`: and the listening is theirs). @param {string} [who] */
export function isListening(who) {
  return !!session && (who === undefined || session.who === who);
}

// The microphone: the browser's own speech recognition, used while the teacher holds the call
// key down to read a name off the attendance sheet. Nothing is recorded or kept by the game. In
// some browsers (Chrome among them) the browser sends what it hears to its maker's servers to
// be turned into text; that is the browser's doing, which is why calling by voice can be
// switched off (settings.js), and why the game works without it.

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

/** @type {Recogniser | null} */
let active = null;

/**
 * Starts listening. `onHeard(phrases)` is called with everything made out so far, the likeliest
 * reading first, each time more is heard; `onFail(reason)` if the microphone can't be used
 * ('denied': the player or the browser said no; 'unavailable': anything else).
 * @param {string} locale e.g. 'en-US'
 * @param {(phrases: string[]) => void} onHeard
 * @param {(reason: 'denied' | 'unavailable') => void} onFail
 */
export function startListening(locale, onHeard, onFail) {
  stopListening();
  const Recognition = recogniserClass();
  if (!Recognition) {
    onFail('unavailable');
    return;
  }
  /** @type {Recogniser | null} */
  let recogniser = null;
  try {
    recogniser = new Recognition();
    recogniser.lang = locale;
    recogniser.continuous = true;
    recogniser.interimResults = true;
    recogniser.maxAlternatives = 4;
    const listening = recogniser;
    recogniser.onresult = (e) => {
      // every alternative reading of everything said so far, since the key went down
      /** @type {string[]} */
      const readings = [];
      for (let alt = 0; alt < 4; alt++) {
        let text = '';
        for (let i = 0; i < e.results.length; i++) {
          const result = e.results[i];
          text += ' ' + (result[alt] || result[0]).transcript;
        }
        if (text.trim() && !readings.includes(text.trim())) readings.push(text.trim());
      }
      if (readings.length) onHeard(readings);
    };
    recogniser.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (active === listening) active = null;
      onFail(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : 'unavailable');
    };
    recogniser.onend = () => { if (active === listening) active = null; };
    active = recogniser;
    recogniser.start();
  } catch {
    active = null;
    onFail('unavailable');
  }
}

export function stopListening() {
  const recogniser = active;
  active = null;
  if (!recogniser) return;
  try { recogniser.stop(); } catch { /* it had already stopped */ }
}

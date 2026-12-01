// What the game asks of whatever it runs on (src/platform.js): nothing on the web page; in the
// desktop application, achievements, a score and the overlay go to the bridge it is given.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, LEADERBOARDS, isDesktop, isFullscreen, onOverlay, overlayOpen, periodEnded, postScore, toggleFullscreen, unlock } from '../../src/platform.js';

/** A stand-in for desktop/preload.cjs: remembers what was asked of it. */
function bridge() {
  const asked = [];
  let overlay = null;
  return {
    asked,
    openOverlay: (open) => overlay(open),
    os: 'win32', steam: true, speech: null, full: false,
    achieve(id) { asked.push(['achieve', id]); },
    score(board, value) { asked.push(['score', board, value]); },
    onOverlay(fn) { overlay = fn; },
    isFullscreen() { return this.full; },
    toggleFullscreen() { this.full = !this.full; asked.push(['fullscreen']); },
    onFullscreen() {},
  };
}

describe('on the web page', () => {
  beforeEach(() => { globalThis.window = {}; });

  test('there is no desktop application, and asking for an achievement or posting a score does nothing', () => {
    assert.equal(isDesktop(), false);
    assert.doesNotThrow(() => {
      unlock(ACHIEVEMENTS.bell);
      postScore(LEADERBOARDS.standard, 90);
      periodEnded({ reason: 'bell', difficulty: 'standard', grade: 'A', score: 97 });
    });
    assert.equal(overlayOpen(), false);
  });
});

describe('in the desktop application', () => {
  let desk;
  beforeEach(() => { desk = bridge(); globalThis.window = { substituteDesktop: desk }; });

  test('a period kept to the bell unlocks that, and its score goes on the board for its difficulty', () => {
    assert.equal(isDesktop(), true);
    periodEnded({ reason: 'bell', difficulty: 'relaxed', grade: 'C', score: 61.4 });
    assert.deepEqual(desk.asked, [['achieve', 'FIRST_BELL'], ['score', 'BEST_SCORE_RELAXED', 61]]);
  });

  test('an A unlocks more, and an A at Standard more again', () => {
    periodEnded({ reason: 'bell', difficulty: 'standard', grade: 'A', score: 97 });
    assert.deepEqual(desk.asked, [['achieve', 'FIRST_BELL'], ['achieve', 'STRAIGHT_A'], ['achieve', 'STANDARD_A'], ['score', 'BEST_SCORE_STANDARD', 97]]);
  });

  test('the other ways a period ends have an achievement each; a roll that was never finished has none', () => {
    for (const reason of ['tripleT', 'abducted', 'eaten']) periodEnded({ reason, difficulty: 'standard' });
    periodEnded({ reason: 'attendance', difficulty: 'standard' });
    assert.deepEqual(desk.asked, [['achieve', 'SAID_HIS_NAME'], ['achieve', 'ABDUCTED'], ['achieve', 'EATEN']]);
  });

  test('every achievement and leaderboard has a name Steam will take', () => {
    for (const name of [...Object.values(ACHIEVEMENTS), ...Object.values(LEADERBOARDS)]) assert.match(name, /^[A-Z0-9_]{1,64}$/);
    assert.equal(new Set(Object.values(ACHIEVEMENTS)).size, Object.values(ACHIEVEMENTS).length);
  });

  test('the overlay opening is passed on, and remembered', () => {
    const seen = [];
    onOverlay((open) => seen.push(open));
    desk.openOverlay(true);
    assert.deepEqual(seen, [true]);
    assert.equal(overlayOpen(), true);
    desk.openOverlay(false);
    assert.equal(overlayOpen(), false);
  });

  test('full screen is the application window’s, not the page’s', () => {
    assert.equal(isFullscreen(), false);
    toggleFullscreen(/** @type {any} */ ({}));
    assert.equal(isFullscreen(), true);
    assert.deepEqual(desk.asked, [['fullscreen']]);
  });
});

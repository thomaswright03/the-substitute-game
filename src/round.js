// Rounds: starting, pausing, and the end-of-period screen with its report card.
import { STUDENTS } from './data.js';
import * as R from './rules.js';
import { formatPercent, listNames, plural, t } from './strings.js';
import { $, el } from './dom.js';
import { S, TEST_MODE, name } from './session.js';
import { resetStudentVisuals } from './world.js';
import { releaseKeys, resetPlayer } from './player.js';
import { closeDialog, openDialog } from './dialogs.js';
import { askFirst, cancelConfirm, setupConfirm } from './confirm.js';
import { clearLog, pushLog } from './log.js';
import { invalidateAttendancePanel } from './hud.js';
import { clearSpeech } from './rollcall.js';
import { clearShout } from './shout.js';
import { clearAsides } from './asides.js';
import { forgetVoices, holdVoices, silenceVoices } from './voice.js';
import { closeSeatChartForRoundEnd } from './seating.js';
import { clearFloor, clearHandsOn, clearProjectile } from './effects.js';
import { clearLightning } from './lightning.js';
import { clearTripleT, pauseRefused, tripleTHolds } from './triplet.js';
import { resetGetaways } from './getaway.js';
import { resetPet } from './monster.js';
import { resetCrowd } from './crowd.js';
import { resetHangman } from './hangman.js';
import { resetYell } from './yell.js';
import { clearCulprit } from './culprit.js';
import { resetGun } from './gun.js';
import { clearAliens } from './aliens.js';
import { resetAlarm } from './alarm.js';
import { resetChecklist } from './checklist.js';
import { closeComputer, resetComputer } from './computer/computer.js';
import { resetPrincipal } from './principal.js';
import { resetSolo } from './solo.js';
import { resetDeskside } from './deskside.js';
import { resetPhone } from './phone.js';
import { resetGas } from './gas.js';
import { updateCalling } from './call.js';
import { releaseLook, requestLook, stopHoverLook } from './pointer.js';
import { on } from './bus.js';
import { dropSounds, holdSounds, play } from './audio.js';
import { syncMusic } from './music.js';
import { cancelBreakdown, setupBreakdown, showBreakdown } from './breakdown.js';
import { isFullscreen, onFullscreenChange, onOverlay, periodEnded, toggleFullscreen } from './platform.js';
import { difficulty, onDifficultyChange } from './settings.js';
import { dayGrade, dayName, dayPassed, dayStar, menuStart, moreToCome, nextDay, setupMenu } from './menu.js';
import { dayOf } from './week.js';
import { isLeaving } from './roam.js';

/** @typedef {import('./data.js').Difficulty} Difficulty */
/** @typedef {import('./rules.js').Game} Game */
/** @typedef {import('./rules.js').Outcome} Outcome */

// Standard keeps the key best grades were saved under before there was a choice of difficulty.
/** @type {Record<Difficulty, string>} */
const BEST_GRADE_KEYS = { standard: 'substitute_best_grade', relaxed: 'substitute_best_grade_relaxed' };
const GRADE_ORDER = ['A', 'B', 'C', 'D'];

/* ---------------- best grade ---------------- */

/** @param {Difficulty} level */
function bestGrade(level) {
  try { return localStorage.getItem(BEST_GRADE_KEYS[level]); } catch { return null; }
}

/**
 * Keeps `grade` if it beats the best so far at this difficulty; says whether it did.
 * @param {Difficulty} level
 * @param {string} grade
 */
function saveBestGrade(level, grade) {
  const prev = bestGrade(level);
  if (prev && GRADE_ORDER.indexOf(prev) <= GRADE_ORDER.indexOf(grade)) return false;
  try { localStorage.setItem(BEST_GRADE_KEYS[level], grade); } catch { /* storage unavailable */ }
  return true;
}

// The best grade at the difficulty that is currently chosen (start menu), and at the
// difficulty the last period was played at (end screen).
export function showBest() {
  el.bestStart.textContent = bestGrade(difficulty()) || t('start.bestNone');
  const level = S.game.difficulty;
  el.endBestLabel.textContent = t('end.best', { difficulty: t('settings.' + level) });
  el.endBestGrade.textContent = bestGrade(level) || t('start.bestNone');
  showDayEnd();
}

/* ---------------- pause ---------------- */

// The HUD buttons whose label depends on the state (and on the language).
export function refreshButtonLabels() {
  setIcon(el.pauseBtn, S.paused ? 'play' : 'pause');
  const pauseLabel = t(S.paused ? 'hud.resume' : 'hud.pause');
  el.pauseBtn.setAttribute('aria-label', pauseLabel);
  el.pauseBtn.title = pauseLabel;
  const full = isFullscreen();
  setIcon(el.fullscreenBtn, full ? 'unfull' : 'full');
  const fullLabel = t(full ? 'hud.exitFullscreen' : 'hud.fullscreen');
  el.fullscreenBtn.setAttribute('aria-label', fullLabel);
  el.fullscreenBtn.title = fullLabel;
}

/**
 * Draws one of the page's icons (see the sprite in index.html) inside an icon button.
 * @param {HTMLElement} button
 * @param {string} icon
 */
function setIcon(button, icon) {
  const use = button.querySelector('use');
  if (!use) throw new Error('#' + button.id + ' has no icon');
  use.setAttribute('href', '#i-' + icon);
}

// Pausing stops every sound of the period where it is, said or played, and resuming carries each
// one on from there (audio.js, voice.js). Only the interface makes a sound meanwhile.
/** @param {boolean} on */
function holdPeriodSounds(on) {
  holdVoices(on);
  holdSounds(on);
}

// ...and when a period is done with (a new one, or back to the menu) every sound of it goes:
// the ones playing, the ones a pause had stopped, and the ones still to come.
function dropPeriodSounds() {
  forgetVoices();
  holdVoices(false);
  dropSounds();
}

/** @param {boolean} p */
export function setPaused(p) {
  // (while the bell's question is up the period waits for its answer, and nothing else unpauses it)
  if (!S.running || S.paused === p || bellAsked) return;
  // (nor is there any pausing Triple T once his name has been said, and with no pause there is
  // no way to the Restart button: it plays out, to the teacher's end or the bell)
  if (p && tripleTHolds()) {
    pauseRefused();
    return;
  }
  S.paused = p;
  refreshButtonLabels();
  releaseKeys();
  holdPeriodSounds(p);
  if (p) {
    releaseLook();
    stopHoverLook();
    // past the bell, the way out of the period is here
    el.pauseSummaryBtn.hidden = S.game.bell !== 'overtime';
    openDialog(el.pauseOverlay, el.resumeBtn);
  } else {
    closeDialog(el.pauseOverlay);
    requestLook();
  }
  // (the microphone shuts while the game is paused, and opens again with it)
  updateCalling();
}

/* ---------------- the bell ---------------- */

let bellAsked = false; // "Class finished!" is on screen, waiting for its answer

// The bell has gone (rules.js holds the period where it is). The game stops behind the question:
// keep going, or see how the period went. Nothing on the panel has the focus but the panel
// itself, so a key that was on its way to the class when the bell rang answers nothing.
export function classFinished() {
  if (!S.running || bellAsked) return;
  bellAsked = true;
  closeSeatChartForRoundEnd();
  cancelConfirm(true);
  if (S.paused) closeDialog(el.pauseOverlay);
  else {
    S.paused = true;
    refreshButtonLabels();
    releaseKeys();
    holdPeriodSounds(true);
    releaseLook();
    stopHoverLook();
  }
  // (the bell itself is the interface's: it rings over the stopped classroom)
  play('bell', { long: true, ui: true });
  openDialog(el.bellOverlay, el.bellPanel);
  updateCalling();
}

/** The question is taken down, unanswered (the period it was asked of is over, or gone). */
function dropBellQuestion() {
  if (!bellAsked) return;
  bellAsked = false;
  closeDialog(el.bellOverlay);
}

// "Keep going": the same period, with no time limit. The pause menu ends it from here on.
function keepGoing() {
  if (!bellAsked) return;
  R.stayOn(S.game);
  dropBellQuestion();
  pushLog(t('log.overtime'));
  setPaused(false);
}

/**
 * "See period summary", from the bell's question or (past the bell) from the pause menu: the
 * period ends as it stands, and the frame loop brings the end screen up (events.js).
 */
export function seeSummary() {
  R.endPeriod(S.game);
}

/** Whether the bell's question is waiting for its answer (for the tests). */
export function bellNow() {
  return bellAsked;
}

/* ---------------- start and end ---------------- */

function resetVisuals() {
  going = null;
  cancelBreakdown();
  clearCulprit();
  resetYell();
  resetStudentVisuals();
  clearProjectile();
  clearFloor();
  clearHandsOn();
  clearLightning();
  clearTripleT();
  resetGetaways();
  resetPet();
  resetPrincipal();
  resetSolo();
  resetHangman();
  resetCrowd();
  resetGun();
  clearAliens();
  resetAlarm();
  resetChecklist();
  resetComputer();
  resetDeskside();
  resetPhone();
  resetGas();
  clearSpeech();
  clearShout();
  clearAsides();
  dropPeriodSounds();
  clearLog();
  closeSeatChartForRoundEnd();
  S.principalSeq = null;
  invalidateAttendancePanel();
}

function startRound() {
  S.game = R.createGame({ difficulty: difficulty(), day: today });
  resetVisuals();
  resetPlayer();
  S.paused = false;
  S.disciplineTarget = null;
  S.running = true;
  bellAsked = false;
  for (const node of [el.confirmOverlay, el.bellOverlay, el.startOverlay, el.endOverlay, el.pauseOverlay, el.discOverlay]) {
    if (!node.hidden) closeDialog(node);
  }
  // (the menu's music stops here and now: class has started)
  syncMusic();
  el.canvas.focus({ preventScroll: true });
  // (the checklist comes up by itself, once, so that it is seen before its key is known; the
  // browser tests start with it away, and pull it up when they want it)
  resetChecklist(!TEST_MODE);
  pushLog(t('log.bell'));
  play('bell');
  lastTick = null;
  requestLook();
  // the class hears the teacher from the first bell (the browser asks for the microphone here,
  // on the click that started the period)
  updateCalling();
}

// A tick for each of the last ten seconds before the bell.
const COUNTDOWN_SECONDS = 10;
/** @type {number | null} */
let lastTick = null;
export function updateCountdown() {
  watchThemGo();
  const game = S.game;
  if (!S.running) return;
  const left = Math.ceil(game.tuning.period - game.elapsed);
  if (left > 0 && left <= COUNTDOWN_SECONDS && left !== lastTick) {
    lastTick = left;
    play('tick');
  }
}

/** @param {Game} game */
function fillStats(game) {
  $('statInterventions').textContent = String(R.interventions(game));
  $('statChaos').textContent = formatPercent(Math.round(game.maxChaos));
}

/**
 * @param {string} id
 * @returns {import('./data.js').StudentConfig}
 */
function student(id) {
  const s = STUDENTS.find((x) => x.id === id);
  if (!s) throw new Error('No student ' + id);
  return s;
}

/** @param {Game} game */
function describeWin(game) {
  const c = game.counters;
  const removed = R.removedStudents(game).map(name);
  const escaped = R.escapedStudents(game).map(name);
  const shot = R.shotStudents(game).map(name);
  const eaten = R.eatenStudents(game).map(name);
  const detainedIds = R.detainedStudents(game);
  const sentences = [];
  if (escaped.length) sentences.push(t('end.wonEscaped', { names: listNames(escaped) }));
  if (removed.length) sentences.push(t('end.wonRemoved', { names: listNames(removed) }));
  if (shot.length) sentences.push(t('end.wonShot', { names: listNames(shot) }));
  if (eaten.length) sentences.push(t('end.wonEaten', { names: listNames(eaten) }));
  const thrown = R.thrownStudents(game).map(name);
  if (thrown.length) sentences.push(t('end.wonThrown', { names: listNames(thrown) }));
  if (!escaped.length && !removed.length && !shot.length && !eaten.length && !thrown.length) sentences.push(t('end.wonAllStayed'));
  if (detainedIds.length === 1) {
    const who = student(detainedIds[0]);
    sentences.push(t('end.wonDetainedOne', { name: name(who.id), possessive: t('pronoun.' + who.pronoun + '.possessive') }));
  } else if (detainedIds.length) {
    sentences.push(t('end.wonDetainedMany', { names: listNames(detainedIds.map(name)) }));
  }
  if (c.hits) sentences.push(t('end.wonHits', { count: c.hits, hits: plural(c.hits, 'end.hit', 'end.hits') }));
  sentences.push(t('end.wonCoffee'));
  return sentences.join(' ');
}

/** @param {Game} game */
function showReportCard(game) {
  const r = R.report(game);
  $('gradeValue').textContent = r.grade;
  const notes = $('gradeNotes');
  notes.textContent = '';
  const lines = r.deductions.length ? r.deductions.map((d) => t('end.deduction.' + d.kind, d)) : [t('end.gradeClean')];
  for (const line of lines) {
    const li = document.createElement('li');
    li.textContent = line;
    notes.append(li);
  }
  S.lastBestGrade = r.grade;
  // (a day of the week keeps its own best, and opens the next: menu.js)
  return game.day ? dayPassed(game.day.id, r.grade, R.wholeClass(game)) : saveBestGrade(game.difficulty, r.grade);
}

/** @param {Outcome} outcome */
export function endRound(outcome) {
  if (outcome.reason === 'lost' && !watched(outcome)) return;
  const game = S.game;
  S.running = false;
  // (whoever was at the computer looks up from it)
  closeComputer();
  // (ended from a pause, or from the bell's question: what the pause had stopped is not let go
  // on over the summary. Ended in full flight, the room's last sounds ring out as they always did)
  if (S.paused) dropPeriodSounds();
  else silenceVoices();
  if (S.disciplineTarget !== null) { S.disciplineTarget = null; closeDialog(el.discOverlay); }
  cancelConfirm(true);
  dropBellQuestion();
  if (!el.pauseOverlay.hidden) closeDialog(el.pauseOverlay);
  S.paused = false;
  closeSeatChartForRoundEnd();
  el.attPanel.hidden = true;
  clearProjectile();
  releaseLook();
  el.cabinet.classList.remove('final-bell');

  const emoji = $('endEmoji'), kicker = $('endKicker'), title = $('endTitle'), text = $('endText');
  const reportCard = $('reportCard');
  fillStats(game);
  // a period lost to the clock says what would have helped
  const tip = outcome.reason === 'attendance' ? 'end.tip.attendance' : '';
  $('endTip').hidden = !tip;
  $('endTipText').textContent = tip ? t(tip) : '';

  // (whatever the game is running on may have something to say about it: an achievement, a score)
  // (a period of Free Play, that is: the days of the week are not on anybody's books yet)
  const card = outcome.reason === 'bell' ? R.report(game) : null;
  if (outcome.reason !== 'lost' && !game.day) periodEnded({ reason: outcome.reason, difficulty: game.difficulty, grade: card?.grade, score: card?.score });

  let newBest = false;
  if (outcome.reason === 'bell') {
    emoji.textContent = '🔔';
    kicker.textContent = t('end.wonKicker');
    title.textContent = t('end.wonTitle');
    text.textContent = describeWin(game);
    reportCard.hidden = false;
    newBest = showReportCard(game);
  } else if (outcome.reason === 'attendance') {
    emoji.textContent = '📋';
    kicker.textContent = t('end.lostAttendanceKicker');
    title.textContent = t('end.lostAttendanceTitle');
    text.textContent = t('end.lostAttendanceText', { count: outcome.unmarked, students: plural(outcome.unmarked, 'end.student', 'end.students') });
    reportCard.hidden = true;
  } else if (outcome.reason === 'lost') {
    describeDayLost(outcome);
    reportCard.hidden = true;
  } else {
    emoji.textContent = outcome.reason === 'tripleT' ? '🥁' : outcome.reason === 'eaten' ? '👾' : '🛸';
    kicker.textContent = t('end.' + outcome.reason + 'Kicker');
    title.textContent = t('end.' + outcome.reason + 'Title');
    text.textContent = t('end.' + outcome.reason + 'Text');
    // (on a day of the school week it is the day that is over, and the week says so)
    if (game.day) {
      const day = dayName(game.day.id);
      kicker.textContent = t('week.lostKicker', { day });
      text.textContent += ' ' + t('week.special.' + outcome.reason, { day });
    }
    reportCard.hidden = true;
  }
  dayEnded(game, outcome);
  showBest();
  el.endNewBest.hidden = !newBest;
  // (while the breakdown is being read out the focus is on it, so that a key skips the reading
  // and doesn't start another period; the buttons take it once the reading is over)
  openDialog(el.endOverlay, $('breakdown'));
  showBreakdown(game);
}

/* ---------------- the school week ---------------- */

/** @typedef {import('./week.js').DayId} DayId */

/** @type {import('./week.js').Day | null} the day of the week being played, or the one last played (null: Free Play) */
let today = null;

function startFreePlay() {
  today = null;
  startRound();
}

/** @param {DayId} id */
function startDay(id) {
  today = dayOf(id);
  startRound();
}

// A day lost with a student is not cut off the moment the rules say so: the class, and the
// teacher, watch them go (the glass, the door, the hole in the wall), and then the screen comes up.
const WATCH_AFTER = 1.2; // seconds between the last of them and the end screen
const WATCH_LONGEST = 8; // ...and the longest it waits, whatever they are doing
/** @type {{outcome: Outcome, waited: number, out: number | null, last: number, done: boolean} | null} */
let going = null;

/**
 * Whether the class has finished watching whoever lost the day leave (it starts watching, the
 * first time it is asked).
 * @param {Outcome} outcome
 */
function watched(outcome) {
  if (going && going.done) return true;
  if (!going && outcome.reason === 'lost') {
    going = { outcome, waited: 0, out: null, last: performance.now(), done: false };
    pushLog(t('log.dayLost', { name: name(outcome.id) }));
  }
  return false;
}

/** Every frame: the wait runs (not while the game is paused), and the end screen comes up when it is over. */
function watchThemGo() {
  const g = going;
  if (!g || g.done) return;
  const now = performance.now();
  if (!S.paused) g.waited += (now - g.last) / 1000;
  g.last = now;
  const outcome = g.outcome;
  if (g.out === null && (outcome.reason !== 'lost' || !isLeaving(outcome.id))) g.out = g.waited;
  if (g.waited < WATCH_LONGEST && (g.out === null || g.waited - g.out < WATCH_AFTER)) return;
  g.done = true;
  endRound(outcome);
}

/** The end screen's words for a day lost with a student. @param {Outcome} outcome */
function describeDayLost(outcome) {
  if (outcome.reason !== 'lost') return;
  const day = S.game.day ? dayName(S.game.day.id) : '';
  $('endEmoji').textContent = '🚪';
  $('endKicker').textContent = t('week.lostKicker', { day });
  $('endTitle').textContent = t('week.lost.' + outcome.how, { name: name(outcome.id) });
  $('endText').textContent = t('week.lostText', { day });
}

/** What the end screen offers after a day of the week: the day, whether it was passed (and with its gold star), and the day it has opened. @type {{id: DayId, passed: boolean, star: boolean, next: DayId | null} | null} */
let dayEnd = null;

/**
 * A period is over: if it was a day of the week, the end screen is the week's (a day passed is
 * already on the books: showReportCard). The bell that ended it rings, since nobody was asked.
 * @param {Game} game
 * @param {Outcome} outcome
 */
function dayEnded(game, outcome) {
  dayEnd = null;
  if (!game.day) return;
  const next = outcome.won ? nextDay(game.day.id) : null;
  dayEnd = { id: game.day.id, passed: outcome.won, star: outcome.won && R.wholeClass(game), next };
  if (outcome.reason === 'bell' || outcome.reason === 'attendance') play('bell', { long: true });
  if (!outcome.won) return;
  $('endKicker').textContent = t('week.passedKicker', { day: dayName(game.day.id) });
  if (!next && moreToCome(game.day.id)) $('endText').textContent += ' ' + t('week.passedSoon');
}

/** The end screen's buttons and its best grade, as the period that has just ended wants them (and in the language of the moment). */
function showDayEnd() {
  const next = dayEnd ? dayEnd.next : null;
  $('endNextBtn').hidden = !next;
  if (next) $('endNextLabel').textContent = t('week.next', { day: dayName(next) });
  $('restartLabel').textContent = dayEnd ? t(dayEnd.passed ? 'week.again' : 'week.retry', { day: dayName(dayEnd.id) }) : t('end.again');
  el.restartBtn.classList.toggle('secondary', !!next);
  // the gold star: earned today, or kept from a better day, or what it would have taken
  const star = $('endStar');
  star.hidden = !dayEnd || !dayEnd.passed;
  if (dayEnd && dayEnd.passed) {
    star.classList.toggle('earned', dayEnd.star);
    star.textContent = t(dayEnd.star ? 'week.star' : dayStar(dayEnd.id) ? 'week.starKept' : 'week.starMissed');
  }
  if (!dayEnd) return;
  el.endBestLabel.textContent = t('week.best', { day: dayName(dayEnd.id) });
  el.endBestGrade.textContent = dayGrade(dayEnd.id) || t('start.bestNone');
}

/* ---------------- the menu, and leaving a period ---------------- */

// Back to the start menu (difficulty, rules, best grade), with a fresh classroom behind it.
function backToMenu() {
  S.running = false;
  S.paused = false;
  S.disciplineTarget = null;
  bellAsked = false;
  for (const node of [el.confirmOverlay, el.bellOverlay, el.pauseOverlay, el.endOverlay, el.discOverlay]) {
    if (!node.hidden) closeDialog(node);
  }
  releaseLook();
  releaseKeys();
  S.game = R.createGame({ difficulty: difficulty() });
  resetVisuals();
  resetPlayer();
  el.attPanel.hidden = true;
  el.cabinet.classList.remove('final-bell');
  refreshButtonLabels();
  showBest();
  openDialog(el.startOverlay, menuStart());
  syncMusic();
}

// Asks before a period in progress is thrown away; Escape or "Keep this period" says no.
/**
 * @param {'restart' | 'menu'} kind
 * @param {() => void} action what happens on "yes"
 */
function confirmLeaving(kind, action) {
  askFirst({ title: t('confirm.' + kind + 'Title'), body: t('confirm.' + kind + 'Body'), yes: t('confirm.' + kind + 'Yes'), no: t('confirm.cancel') }, action);
}

function restartPeriod() {
  closeDialog(el.pauseOverlay);
  S.paused = false;
  startRound();
}

/* ---------------- buttons, fullscreen and a hidden tab ---------------- */

export function setupRound() {
  setupBreakdown();
  el.startBtn.addEventListener('click', startFreePlay);
  setupMenu(startDay);
  $('endNextBtn').addEventListener('click', () => { if (dayEnd && dayEnd.next) startDay(dayEnd.next); });
  onDifficultyChange(showBest);
  el.restartBtn.addEventListener('click', startRound);
  el.pauseBtn.addEventListener('click', () => setPaused(!S.paused));
  el.resumeBtn.addEventListener('click', () => setPaused(false));
  el.endMenuBtn.addEventListener('click', backToMenu);
  el.restartFromPause.addEventListener('click', () => confirmLeaving('restart', restartPeriod));
  el.pauseMenuBtn.addEventListener('click', () => confirmLeaving('menu', backToMenu));
  el.pauseSummaryBtn.addEventListener('click', seeSummary);
  el.bellStayBtn.addEventListener('click', keepGoing);
  el.bellSummaryBtn.addEventListener('click', seeSummary);
  setupConfirm();
  on('pauseRequested', () => setPaused(true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPaused(true);
  });
  // ...and when the player swipes or clicks away to another window, with this one still on screen
  window.addEventListener('blur', () => {
    if (S.running) setPaused(true);
  });
  // Reloading or leaving the page would throw a period in progress away, as Restart and Back to
  // menu would, so the browser asks first ("Leave site?"). Not on the start or end screens.
  window.addEventListener('beforeunload', (e) => {
    if (!S.running) return;
    e.preventDefault();
    e.returnValue = ''; // browsers that ask only when a return value is set
  });

  el.fullscreenBtn.addEventListener('click', () => toggleFullscreen(el.cabinet));
  onFullscreenChange(refreshButtonLabels);
  // an overlay opened over the game (Steam's, in the desktop application): the class waits behind it
  onOverlay((open) => {
    if (open) setPaused(true);
  });
}

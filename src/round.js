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
import { clearTripleT } from './triplet.js';
import { resetGetaways } from './getaway.js';
import { resetPet } from './monster.js';
import { resetCrowd } from './crowd.js';
import { resetHangman } from './hangman.js';
import { resetYell } from './yell.js';
import { clearCulprit } from './culprit.js';
import { resetGun } from './gun.js';
import { clearAliens } from './aliens.js';
import { resetAlarm } from './alarm.js';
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
  // (the sheet on the desk is still to be read; the browser tests start with it read, and say so when they want it otherwise)
  S.instructionsRead = TEST_MODE;
  S.sheetInHand = TEST_MODE;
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
  S.game = R.createGame({ difficulty: difficulty() });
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
  if (!escaped.length && !removed.length && !shot.length && !eaten.length) sentences.push(t('end.wonAllStayed'));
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
  return saveBestGrade(game.difficulty, r.grade);
}

/** @param {Outcome} outcome */
export function endRound(outcome) {
  const game = S.game;
  S.running = false;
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
  const card = outcome.reason === 'bell' ? R.report(game) : null;
  periodEnded({ reason: outcome.reason, difficulty: game.difficulty, grade: card?.grade, score: card?.score });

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
  } else {
    emoji.textContent = outcome.reason === 'tripleT' ? '🥁' : outcome.reason === 'eaten' ? '👾' : '🛸';
    kicker.textContent = t('end.' + outcome.reason + 'Kicker');
    title.textContent = t('end.' + outcome.reason + 'Title');
    text.textContent = t('end.' + outcome.reason + 'Text');
    reportCard.hidden = true;
  }
  showBest();
  el.endNewBest.hidden = !newBest;
  // (while the breakdown is being read out the focus is on it, so that a key skips the reading
  // and doesn't start another period; the buttons take it once the reading is over)
  openDialog(el.endOverlay, $('breakdown'));
  showBreakdown(game);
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
  openDialog(el.startOverlay, el.startBtn);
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
  el.startBtn.addEventListener('click', startRound);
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

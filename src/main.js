// The Substitute: start-up and the frame loop. The rules live in rules.js; the modules
// imported here turn them into a 3D classroom you can walk around in.
import './three-setup.js';
import * as R from './rules.js';
import { applyStaticStrings, onLanguageChange, t } from './strings.js';
import { el } from './dom.js';
import { S, TEST_MODE, frozen, handsFree, teacherFree } from './session.js';
import { QUALITY_LEVELS, buildWorld, camera, createRenderer, ensurePrincipal, render, resizeRenderer, updateAir, updateStudents } from './world.js';
import { pushLog } from './log.js';
import { releaseKeys, stepPlayer, syncCamera } from './player.js';
import { setupDialogs, openDialog } from './dialogs.js';
import { renderControlsLists, setTouch, setupInput } from './input.js';
import { unseenStudents, updateAim, watchedStudent } from './aim.js';
import { setupCalling, updateCalling } from './call.js';
import { drainEvents, setupEvents } from './events.js';
import {
  buildTags, invalidateAttendancePanel, invalidateHud, invalidateTags, setupActionButtons, updateAttendancePanel, updateHud,
  updatePromptAndActions, updateTags,
} from './hud.js';
import { refreshSpeech, updateSpeech } from './rollcall.js';
import { refreshShout, updateShout } from './shout.js';
import { refreshAside, setupAsides, updateAsides } from './asides.js';
import { setupVoices } from './voice.js';
import { setupClips } from './clips.js';
import { setupSheets } from './sheets.js';
import { setupStudio } from './studio.js';
import { renderSeatChart, setupSeating } from './seating.js';
import { setupDiscipline } from './discipline.js';
import { updateHandsOn, updateProjectile } from './effects.js';
import { stepWarmup, updateLightning, warmLightning } from './lightning.js';
import { buildHands, updateHands } from './hands.js';
import { updateRegister } from './register.js';
import { setupTripleT, tripleTCamera, tripleTHolds, updateTripleT } from './triplet.js';
import { updateGetaways } from './getaway.js';
import { buildClassPet, updatePet } from './monster.js';
import { din, lettingIn, openWindows, updateCrowd } from './crowd.js';
import { setOpenWays } from './roam.js';
import { setupHangman, updateHangman } from './hangman.js';
import { buildTimeoutCorner, setupTimeout, updateTimeout } from './timeout.js';
import { updateYell } from './yell.js';
import { updateCulprit } from './culprit.js';
import { buildGun, setupGun, updateGun } from './gun.js';
import { buildAlarm, setupAlarm } from './alarm.js';
import { setupChecklist, updateChecklist } from './checklist.js';
import { setupComputer, updateComputer } from './computer/computer.js';
import { buildChair, buildDeskItems, setupDeskside, updateDeskside } from './deskside.js';
import { buildPhone, setupPhone, updatePhone } from './phone.js';
import { updateFiesta } from './fiesta.js';
import { updateTrance } from './hypno.js';
import { updateGas } from './gas.js';
import { setupSolo, updateSolo } from './solo.js';
import { aliensCamera, updateAliens } from './aliens.js';
import { updatePrincipal } from './principal.js';
import { refreshButtonLabels, setupRound, showBest, updateCountdown } from './round.js';
import { drawMenu, menuStart } from './menu.js';
import { setEars, setupAudio } from './audio.js';
import { setupMusic } from './music.js';
import { difficulty, setupGraphicsSettings, setupLanguage, setupSettings } from './settings.js';
import { noteFrame, onQualityChange, qualityLevel, setupQuality, slowDownNews } from './quality.js';
import { setupLook } from './looking.js';
import { setupSpellings } from './spellings.js';
import { STUDENTS } from './data.js';
import { applyCameraOverride, exposeTestHooks, testFault, testFrameTime } from './testhooks.js';
import { registerServiceWorker } from './offline.js';
import { onKeyLabelsChange, setupBindings, setupKeyLabels } from './keys.js';

const boot = window.SubstituteBoot || { blocked: false, progress() {}, fail() {}, crash() {}, ready() {}, show() {} };
const MAX_FRAME_DT = 5; // longer gaps are stalls (a hidden tab pauses the game), not play time
const CUTSCENE_MAX_DT = 0.25; // the principal's walk (and the saucer's visit) never skips ahead, even on a stalled frame
const SCRIPTS_SHARE = 0.12; // share of the first download taken by the page and its scripts

function measureHud() {
  el.stage.style.setProperty('--hud-bottom', el.hud.offsetTop + el.hud.offsetHeight + 'px');
}

function resize() {
  measureHud();
  resizeRenderer(Math.max(1, el.stage.clientWidth), Math.max(1, el.stage.clientHeight));
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Behind the start and end screens the classroom drifts slowly, so they are not a still picture.
// (Tests keep the camera where they put it.)
/** @param {number} nowS */
function drift(nowS) {
  if (S.running || TEST_MODE || reducedMotion.matches) return;
  camera.position.x += Math.sin(nowS * 0.21) * 0.5;
  camera.position.z -= (1 - Math.cos(nowS * 0.17)) * 0.6;
  camera.rotation.y += Math.sin(nowS * 0.21 + 0.8) * 0.03;
  camera.updateMatrixWorld(true);
}

/** @type {number | null} */
let lastT = null;
let stopped = false;
/** @param {number} now */
function frame(now) {
  if (stopped) return;
  requestAnimationFrame(frame);
  try {
    step(TEST_MODE ? testFrameTime(now) : now);
  } catch (err) {
    // the same error would come back every frame: stop once, and say so (with no round in
    // play, freeing the mouse doesn't also open the pause screen over the message)
    stopped = true;
    S.running = false;
    releaseKeys();
    boot.crash(err);
  }
}

/** @param {number} now ms, the frame's time */
function step(now) {
  const nowS = now / 1000;
  const realDt = lastT === null ? 0 : Math.min(MAX_FRAME_DT, nowS - lastT);
  lastT = nowS;
  noteFrame(realDt);
  // (a machine that is struggling has had its graphics turned down for it: said once, where a period's news is read)
  if (S.running && !S.paused && slowDownNews()) pushLog(t('log.graphicsLowered', { level: t('settings.quality.' + QUALITY_LEVELS[qualityLevel()].name) }));

  if (S.running && teacherFree()) stepPlayer(realDt);
  syncCamera(camera);
  drift(nowS);
  aliensCamera();
  tripleTCamera();
  // the teacher's ears are where the camera is (it looks down its own -z: columns 8 to 10 of its matrix)
  camera.updateMatrixWorld();
  const m = camera.matrixWorld.elements;
  setEars(camera.position.x, camera.position.z, -m[8], -m[10]);
  applyCameraOverride();

  if (TEST_MODE) testFault();
  // (on a day when a student who bolts takes a way that is already open: which ways are)
  setOpenWays(S.running && S.game.tuning.boltForOpen ? { windows: openWindows() } : null);
  if (S.running && !frozen()) {
    // the rules advance by real elapsed time, so the period lasts the same on any machine
    R.tick(S.game, realDt, { unseen: unseenStudents(), watched: watchedStudent(), open: lettingIn(), din: din() });
  } else if (!S.paused && tripleTHolds()) {
    // (Triple T, named, holds the class but not the clock: the period runs out under him)
    R.runClock(S.game, realDt);
  }
  drainEvents();
  updatePrincipal(Math.min(realDt, CUTSCENE_MAX_DT));
  // the students hold still while the game is paused or a menu is open over the class
  updateStudents(S.paused || S.disciplineTarget !== null ? 0 : realDt);
  updateYell(S.paused || S.disciplineTarget !== null ? 0 : realDt);
  updateGetaways(S.paused || S.disciplineTarget !== null ? 0 : realDt);
  // (after the students are posed: a show poses some of them its own way)
  updateSolo(S.paused || S.disciplineTarget !== null ? 0 : Math.min(realDt, CUTSCENE_MAX_DT));
  updateCrowd(realDt);
  updateHangman(realDt);
  updateTimeout();
  updateGun(realDt);
  updateCulprit(realDt);
  updateAim();
  updateCalling();
  updateDeskside();
  // (whoever the phone has brought is here for as long as the period is being played: a menu holds them still)
  updatePhone(S.paused || S.disciplineTarget !== null || S.keypadOpen || S.phoneOpen ? 0 : Math.min(realDt, CUTSCENE_MAX_DT));
  updateFiesta(S.paused ? 0 : realDt);
  updateTrance(S.paused || frozen() ? 0 : realDt);
  updateGas(S.paused || S.disciplineTarget !== null ? 0 : realDt);
  updateProjectile();
  // (what the teacher has thrown goes on flying, and what is on the floor can be picked up, for as long as their hands are their own)
  if (S.running && handsFree()) updateHandsOn(realDt);
  if (S.running && !frozen()) updateLightning(realDt);
  stepWarmup();
  // (every frame of a period: he may be owed a visit, his name having been said at a bad moment)
  if (S.running) updateTripleT(realDt);
  // (the class pet: in its tank, or out of it and after somebody)
  updatePet(realDt);
  if (S.cutscene === 'aliens') updateAliens(Math.min(realDt, CUTSCENE_MAX_DT));
  updateTags();
  updatePromptAndActions();
  updateAttendancePanel();
  updateChecklist();
  updateSpeech();
  // a line stays up for a few seconds of play, and of anything that takes the period over (a
  // visitor, the principal's business); only a menu holds it
  updateShout(S.paused || S.disciplineTarget !== null || S.keypadOpen ? 0 : realDt);
  updateAsides();
  updateCountdown();
  updateHud();
  // (after the HUD: the computer's clock is read off the HUD's own, the same frame)
  updateComputer();
  // (the hands are the teacher's own for as long as their legs are: Triple T's visit included)
  // (the page on the clipboard, before the hand that holds it)
  updateRegister(S.paused ? 0 : realDt);
  updateHands(teacherFree() ? realDt : 0);
  updateAir(S.paused ? 0 : realDt);
  render();
}

// Text drawn by code, redrawn when the language changes or the keyboard's key names become known
// (the page's own text is redrawn by applyStaticStrings). The prompt under the crosshair follows
// by itself (hud.js compares the language each frame); everything else drawn over the classroom
// is written again here, and shows in the new language on the next frame.
function refreshDrawnText() {
  renderControlsLists();
  refreshButtonLabels();
  refreshSpeech();
  refreshShout();
  refreshAside();
  invalidateAttendancePanel();
  invalidateTags();
  invalidateHud();
  renderSeatChart();
  showBest();
  drawMenu();
}

async function init() {
  onKeyLabelsChange(() => {
    applyStaticStrings(document);
    refreshDrawnText();
  });
  // (the player's own keys, before anything is written that names one)
  setupBindings();
  setupLook();
  setupSpellings(STUDENTS.map((s) => s.id));
  setupKeyLabels();
  setupLanguage();
  setTouch(window.matchMedia('(pointer: coarse)').matches);
  renderControlsLists();
  setupAudio();
  setupVoices();
  setupCalling();
  setupClips().catch(() => { /* no recordings: the placeholder voices speak */ });
  setupSettings();
  setupSheets();
  setupStudio();
  if (boot.blocked) return;
  try {
    createRenderer();
  } catch (err) {
    console.error('WebGL renderer could not be created:', err);
    boot.blocked = true;
    boot.show('noWebgl');
    return;
  }
  setupQuality();
  setupGraphicsSettings();
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(el.stage);
  observer.observe(el.hud);
  try {
    // by the time this runs, three.js and the game scripts (about an eighth of the bytes) are in
    await buildWorld((f) => {
      const overall = SCRIPTS_SHARE + f * (1 - SCRIPTS_SHARE);
      boot.progress(overall, t('boot.loadingDetail', { percent: Math.round(overall * 100) }));
    });
  } catch (err) {
    boot.fail(err);
    return;
  }
  buildHands();
  buildAlarm();
  buildTimeoutCorner();
  buildClassPet();
  buildGun();
  buildChair();
  buildDeskItems();
  buildPhone();
  setupAlarm();
  setupChecklist();
  setupComputer();
  setupTripleT();
  setupAsides();
  setupSolo();
  // (before the desk's own listeners too: a name said to a hand in the air is not a call to the desk)
  setupHangman();
  setupGun();
  setupDeskside();
  setupTimeout();
  setupPhone();
  setupDialogs();
  setupEvents();
  setupInput();
  setupActionButtons();
  setupSeating();
  setupDiscipline();
  setupRound();
  setupMusic();
  buildTags();
  // text drawn by code follows a change of language too (the page's own text already has)
  onLanguageChange(refreshDrawnText);
  S.game = R.createGame({ difficulty: difficulty() });
  syncCamera(camera);
  // (the lightning's shaders are built now, behind the start screen, and again whenever the
  // graphics level changes: not at the moment a storm is first called for)
  warmLightning();
  onQualityChange(warmLightning);
  boot.ready();
  showBest();
  openDialog(el.startOverlay, menuStart());
  requestAnimationFrame(frame);
  // fetch the principal in the background once the classroom is up
  setTimeout(() => ensurePrincipal().catch(() => { /* retried when first needed */ }), 1500);
  if (TEST_MODE) exposeTestHooks();
  registerServiceWorker();
}

init().catch((err) => boot.fail(err));

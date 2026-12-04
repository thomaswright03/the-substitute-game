// Only with ?test in the URL: a small API the browser tests use to set up situations directly.
import * as THREE from 'three';
import { STUDENTS, TEACHER, TUNING } from './data.js';
import * as R from './rules.js';
import { applyStaticStrings, setStrings } from './strings.js';
import { S } from './session.js';
import { camera, ensurePrincipal, renderState, scene, shaderCount, updateStudents, world } from './world.js';
import { onQualityChange, qualitySetting } from './quality.js';
import { leanGraphics } from './lean.js';
import { micSettingsNow } from './micsettings.js';
import { EYE_HEIGHT, keys, player } from './player.js';
import { headForward, partsOf } from './characters.js';
import { applyExpression, faceMeasure, faceOffsetFromHead, faceReport } from './face.js';
import { currentContext } from './aim.js';
import { drainEvents } from './events.js';
import { renderControlsLists } from './input.js';
import { deskNow, tellVisitor } from './deskside.js';
import { soloNow, updateSolo } from './solo.js';
import { audioStarted, audioState, bedsNow, cueDucks, cueLevels, heard, loopNow, playedCues } from './audio.js';
import { playedClips, spokenLines } from './voice.js';
import { currentShout } from './shout.js';
import { lightningNow, stormsNow } from './lightning.js';
import { tripleTDoorRun, tripleTNow } from './triplet.js';
import { getawaysNow, updateGetaways } from './getaway.js';
import { aliensNow } from './aliens.js';
import { alarmState } from './alarm.js';
import { checklistNow, resetChecklist, setChecklist } from './checklist.js';
import { computerNow, computerTest } from './computer/computer.js';
import { asideNow, noteSceneNow } from './asides.js';
import { calling, callsByVoice, micWatchNow } from './call.js';
import { updatePrincipal } from './principal.js';
import { breakdownNow } from './breakdown.js';
import { bellNow, seeSummary } from './round.js';
import { musicNow } from './music.js';
import { crowdNow } from './crowd.js';
import { dropProtester } from './protest.js';
import { hangmanCoin, hangmanLuck, hangmanNow } from './hangman.js';
import { registerNow } from './register.js';
import { rollCallLuck, twinNow } from './rollcall.js';
import { timeoutNow } from './timeout.js';
import { gunNow } from './gun.js';
import { handsShown } from './hands.js';
import { thrownNow } from './effects.js';
import { yellNow } from './yell.js';
import { culpritNow } from './culprit.js';
import { phoneNow } from './phone.js';
import { VISITS, setVisit } from './visits.js';
import { guruLuck, guruNow } from './guru.js';
import { fiestaNow } from './fiesta.js';
import { chiefNow } from './chief.js';
import { hypnoNow, hypnoTest } from './hypno.js';
import { setWhereabouts, whereabouts } from './whereabouts.js';
import { gasNow } from './gas.js';
import { atBuffet } from './roam.js';
import { breachNow } from './breach.js';
import { updatePhone } from './phone.js';
import { petNow } from './monster.js';

/** @type {{position: THREE.Vector3, target: THREE.Vector3} | null} look at the scene from anywhere */
let cameraOverride = null;
/** @type {string | null} an error the next frame throws */
let fault = null;
/** @type {number | null} ms: while set, frames play this time instead of the browser's (see holdTime) */
let heldTime = null;
let frameCount = 0;

// Called by the frame loop: throws the error a test asked for, once.
export function testFault() {
  if (!fault) return;
  const message = fault;
  fault = null;
  throw new Error(message);
}

// Called by the frame loop with the browser's frame time: the time the frame plays.
/** @param {number} now */
export function testFrameTime(now) {
  frameCount++;
  return heldTime === null ? now : heldTime;
}

export function applyCameraOverride() {
  if (!cameraOverride) return;
  camera.position.copy(cameraOverride.position);
  camera.lookAt(cameraOverride.target);
  camera.updateMatrixWorld(true);
}

export function exposeTestHooks() {
  // every change of graphics level, in order, as it was drawn right after the change
  /** @type {object[]} */
  const qualityChanges = [];
  /** @param {string} id a student, or 'principal' */
  const character = (id) => {
    const g = id === 'principal' ? world.principal : world.students[id];
    if (!g) throw new Error('No character ' + id);
    return g;
  };
  /** @param {string} id */
  const faceOf = (id) => partsOf(character(id)).face;
  onQualityChange(() => qualityChanges.push({ setting: qualitySetting(), ...renderState(), lean: leanGraphics() }));
  window.__substitute = {
    THREE,
    rules: R,
    tuning: TUNING,
    teacher: TEACHER,
    get game() { return S.game; },
    get running() { return S.running; },
    get paused() { return S.paused; },
    get seatChartOpen() { return S.seatChartOpen; },
    get disciplineTarget() { return S.disciplineTarget; },
    get principalSeq() { return S.principalSeq; },
    get speech() { return S.speech; },
    player,
    keys,
    world,
    camera,
    get scene() { return scene; },
    context: currentContext,
    audio: { started: audioStarted, state: audioState, beds: bedsNow, cues: () => [...playedCues], level: (/** @type {string} */ cue) => cueLevels.get(cue) ?? null, duck: (/** @type {string} */ cue) => cueDucks.get(cue) ?? null, hears: (/** @type {string} */ id) => heard(world.students[id].position, id) },
    voice: { lines: () => spokenLines.map((l) => ({ ...l })), clips: () => [...playedClips] },
    shout: currentShout,
    storms: stormsNow,
    lightning: lightningNow,
    shaders: shaderCount,
    tripleT: tripleTNow,
    tripleTDoorRun,
    getaways: getawaysNow,
    desk: deskNow,
    // The checklist the teacher carries: what it shows; pulling it up and putting it away; and
    // the period as a player finds it, with the paper up in front of them from the first bell
    // (the tests start with it away, so that the classroom is the first thing they see).
    checklist: Object.assign(checklistNow, { set: setChecklist, firstLook: () => resetChecklist(true) }),
    // The computer on the teacher's desk: what is on its screen; and sitting down at it, opening
    // an app, and setting a game of checkers or a word up, without the walk to the desk.
    computer: Object.assign(computerNow, computerTest),
    solo: soloNow,
    // Plays Steve's solo on, by its own clock and without waiting for frames, until it reaches
    // `stage`, or for `seconds` of it at most.
    /** @param {string} stage @param {number} [seconds] */
    runSolo(stage, seconds = 300) {
      for (let i = 0; i < seconds * 10 && soloNow().stage !== stage; i++) updateSolo(0.1);
      return soloNow();
    },
    tellVisitor,
    aliens: aliensNow,
    alarm: alarmState,
    aside: asideNow,
    noteScene: noteSceneNow,
    breakdown: breakdownNow,
    crowd: crowdNow,
    // (a protester shot, without the shooting: which man, from 0)
    dropProtester,
    hangman: hangmanNow,
    // the microphone part of Settings, and the watch kept on the microphone in play (a test may wind it on)
    micSettings: micSettingsNow,
    micWatch: micWatchNow,
    register: registerNow,
    twin: twinNow,
    rollCallLuck,
    timeout: timeoutNow,
    gun: gunNow,
    hands: handsShown,
    thrown: thrownNow,
    yell: yellNow,
    culprit: culpritNow,
    phone: phoneNow,
    setVisit,
    guru: guruNow,
    guruLuck,
    fiesta: fiestaNow,
    chief: chiefNow,
    hypno: Object.assign(hypnoNow, hypnoTest, { place: setWhereabouts, where: whereabouts }),
    gas: gasNow,
    atBuffet,
    loop: loopNow,
    breach: breachNow,
    // Plays whatever visit the phone has brought on, by its own clock and without waiting for
    // frames, until `done` says so (it is given the seconds played so far) or the visit is over.
    /** @param {(seconds: number) => boolean} [done] @param {number} [seconds] at most */
    runVisit(done = () => false, seconds = 120) {
      let played = 0;
      for (; played < seconds && S.game.phone.visit !== null && !done(played); played += 0.05) updatePhone(0.05);
      return played;
    },
    visits: () => VISITS.map((v) => (v ? v.id : null)),
    pet: petNow,
    hangmanLuck,
    hangmanCoin,
    calling: () => ({ ...calling, byVoice: callsByVoice() }),
    // Run the rules forward as if `seconds` of unpaused play had passed. A period that reaches its
    // bell on the way goes straight on to its summary, as if "See period summary" had been
    // chosen (most tests that run a period out want its end screen); with `atBell` 'ask' it stops
    // there instead, with the question on screen for the test to answer.
    /**
     * @param {number} seconds
     * @param {{facingBoard?: boolean}} [view]
     * @param {'summary' | 'ask'} [atBell]
     */
    fastForward(seconds, view = {}, atBell = 'summary') {
      const step = 1 / 20;
      for (let s = 0; s < seconds && S.game.phase !== 'over' && S.game.bell !== 'ringing'; s += step) R.tick(S.game, step, view);
      drainEvents();
      if (bellNow() && atBell === 'summary') {
        seeSummary();
        drainEvents();
      }
    },
    bell: bellNow,
    music: musicNow,
    // stand the teacher somewhere, looking at a world point
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {number} fromX
     * @param {number} fromZ
     */
    lookAt(x, y, z, fromX, fromZ) {
      player.x = fromX;
      player.z = fromZ;
      const dx = x - fromX, dz = z - fromZ, dy = y - EYE_HEIGHT;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
    faceOffsets() {
      /** @type {Record<string, number | null>} */
      const out = {};
      for (const s of STUDENTS) out[s.id] = faceOffsetFromHead(faceOf(s.id));
      if (world.principal) out.principal = faceOffsetFromHead(faceOf('principal'));
      return out;
    },
    faceReport: (/** @type {string} */ id) => faceReport(faceOf(id)),
    faceMeasure: (/** @type {string} */ id) => faceMeasure(faceOf(id)),
    setExpression: (/** @type {string} */ id, /** @type {Record<string, number> | null} */ weights) => applyExpression(faceOf(id), weights),
    headForward: (/** @type {string} */ id) => {
      const forward = headForward(character(id));
      return forward ? forward.toArray() : null;
    },
    /**
     * Poses the students `frames` times, `dt` seconds apart, as that many frames would.
     * @param {number} dt
     * @param {number} frames
     */
    stepStudents(dt, frames) {
      for (let i = 0; i < frames; i++) {
        updateStudents(dt);
        updateGetaways(dt);
      }
    },
    ensurePrincipal,
    // Plays the principal's visit through to its end straight away, in the steps the frame loop
    // would take, so a test doesn't depend on how quickly frames arrive. Resolves to true when
    // the visit is over.
    async runCutscene() {
      drainEvents(); // a principal call made through the rules starts its visit here
      if (!S.principalSeq) return true;
      await ensurePrincipal();
      await new Promise((r) => setTimeout(r, 0)); // let the visit begin its walk
      for (let i = 0; i < 900 && S.principalSeq; i++) updatePrincipal(1 / 20);
      return S.principalSeq === null;
    },
    // pass null to hand the camera back to the player
    /**
     * @param {[number, number, number] | null} pos
     * @param {[number, number, number]} target
     */
    setCameraOverride(pos, target) {
      cameraOverride = pos ? { position: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) } : null;
    },
    /** @param {import('./strings.js').StringTable | null} table */
    setStrings(table) {
      setStrings(table);
      applyStaticStrings(document);
      renderControlsLists();
    },
    bestGrade: () => S.lastBestGrade,
    // Stops the game's clock: from here on, time passes only by advance(), so a held key moves
    // the teacher by the same amount on a fast machine and a loaded one.
    holdTime() {
      heldTime = performance.now();
    },
    // lets `ms` of play pass, and resolves once a frame has played it
    /** @param {number} ms */
    advance(ms) {
      heldTime = (heldTime === null ? performance.now() : heldTime) + ms;
      const seen = frameCount;
      return new Promise((/** @type {(value?: undefined) => void} */ resolve) => {
        const check = () => (frameCount > seen ? resolve() : requestAnimationFrame(check));
        requestAnimationFrame(check);
      });
    },
    // makes the next frame throw, as a bug would
    failNextFrame(message = 'test fault') {
      fault = message;
    },
    // the graphics setting and what is drawn: {setting, level, pixelRatio, bloom, shadows}
    quality: () => ({ setting: qualitySetting(), ...renderState(), lean: leanGraphics() }),
    qualityChanges: () => qualityChanges.slice(),
  };
}

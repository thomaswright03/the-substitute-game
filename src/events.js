// Turns the rules' events into log lines, poses and effects.
import { lookup, t } from './strings.js';
import { S, name } from './session.js';
import { flashPose, sendOut, world } from './world.js';
import { pushLog } from './log.js';
import { showRollCallAnswer } from './rollcall.js';
import { onSwap, renderSeatChart } from './seating.js';
import { markCulprit } from './culprit.js';
import { gunBack, gunEmpty, gunHit, gunMissed, gunThrown } from './gun.js';
import { yellAt } from './yell.js';
import { clearProjectile, dropOnFloor, hitFlash, holdToThrow, launchProjectile, slapVisual, smacked, throwFromHand } from './effects.js';
import { gatherStorm, strike } from './lightning.js';
import { handAction } from './hands.js';
import { startPrincipal } from './principal.js';
import { classFinished, endRound } from './round.js';
import { play } from './audio.js';
import { on } from './bus.js';
import { studentReacts } from './shout.js';
import { readNote } from './asides.js';
import { NOTES, pickNote } from './notes.js';
import { STUDENTS } from './data.js';
import { offerSolo, soloLeaving } from './solo.js';
import { phoneRings, visitArrives } from './phone.js';
import { summonTripleT } from './triplet.js';
import { tranceNote } from './hypno.js';
import { gasFrom } from './gas.js';
import { petFedNow } from './monster.js';

/** The note that was read out last (not the same one twice running). */
let lastNote = -1;

// how often a student who starts acting up says so out loud
const BLURTS = 0.25;

/** @type {Record<string, string>} how each student acts up, for what they say when they start */
const BEHAVIOUR = Object.fromEntries(STUDENTS.map((s) => [s.id, s.type]));
const LEAVERS = new Set(STUDENTS.filter((s) => s.fail === 'LEAVE').map((s) => s.id));
// The sound of something leaving the teacher's hand: four recordings, each given to three or four
// of the things that can be thrown (drawn by lot, once). A thing with more than one takes
// whichever comes up.
/** @type {Record<string, string[]>} */
const THROW_SOUNDS = {
  eraser: ['throw1', 'throw4'],
  pencil: ['throw1', 'throw3', 'throw4'],
  paperBall: ['throw1'],
  apple: ['throw2', 'throw4'],
  marker: ['throw4'],
  ruler: ['throw3'],
  book: ['throw2', 'throw3'],
  mug: ['throw2'],
  gun: ['throw3'],
};

// Player actions ask for their events to be handled at once (see bus.js).
export function setupEvents() {
  on('rulesChanged', drainEvents);
}

export function drainEvents() {
  const events = S.game.events.splice(0);
  for (const e of events) handleEvent(e);
}

/** @param {import('./rules.js').GameEvent} e */
function handleEvent(e) {
  const n = 'id' in e ? name(e.id) : '';
  switch (e.type) {
    case 'activate':
      pushLog(t('students.' + e.id + '.active'));
      // (nobody announces everything they get up to: now and then one of them can't help it)
      if (Math.random() < BLURTS) studentReacts(e.id, 'active', BEHAVIOUR[e.id]);
      break;
    case 'nearlyLost':
      // the ones who walk out when they lose it are on their way to the door or a window now
      pushLog(t(LEAVERS.has(e.id) ? 'log.escaping' : 'log.nearlyLost', { name: n }));
      studentReacts(e.id, 'nearlyLost');
      break;
    case 'gotUp': pushLog(t('log.gotUp', { name: n })); break;
    case 'escaped':
      // lost it, and leaving: by a window, the door, or a hole in the wall (getaway.js does the damage)
      pushLog(t('log.escaped.' + sendOut(e.id), { name: n }));
      renderSeatChart();
      break;
    case 'eggedOn': pushLog(t('log.eggedOn', { name: n, friend: name(e.friendId) })); break;
    case 'called':
      if (e.result === 'present') {
        // they answer, hand up, and the sheet ticks them off (hands.js)
        showRollCallAnswer(e.id);
        flashPose(e.id, 'hand', 1.6);
      } else if (e.result === 'busy') {
        pushLog(t('log.calledBusy', { name: n }));
        studentReacts(e.id, 'called');
      } else if (e.result === 'unheard') {
        pushLog(t('log.calledUnheard', { name: n }));
      } else {
        pushLog(t('log.calledAlready', { name: n }));
      }
      break;
    case 'shouted':
      if (e.result === 'unheard') pushLog(t('log.calledUnheard', { name: n }));
      // (a name said to somebody who is doing nothing wrong is just a name: nothing comes of it)
      else if (e.result !== 'startled') {
        pushLog(t({ stoppedThrow: 'log.shoutStopped', froze: 'log.shoutFroze', ignored: 'log.shoutIgnored' }[e.result], { name: n }));
        if (e.result !== 'ignored') {
          flashPose(e.id, 'shake', 0.5);
          studentReacts(e.id, 'shouted');
        }
        if (e.result === 'stoppedThrow') clearProjectile();
      }
      break;
    // (called to the front for a solo is its own story: solo.js tells it)
    case 'summoned': if (S.onStage !== e.id) pushLog(t('log.summoned', { name: n })); break;
    case 'dismissed': pushLog(soloLeaving(e.id) ? t('log.soloOver') : t('log.dismissed', { name: n })); break;
    case 'markedByOffice':
      pushLog(t('log.markedByOffice', { name: n }));
      break;
    case 'attendanceComplete': pushLog(t('log.attendanceComplete')); offerSolo(); break;
    case 'help':
      handAction('help');
      if (e.result === 'warned') {
        pushLog(t('students.' + e.id + '.warn'));
        studentReacts(e.id, 'warn');
      } else if (e.result === 'missed') pushLog(t('log.helpMissed', { name: n }));
      else if (e.result === 'calmed') {
        pushLog(t('students.' + e.id + '.calm'));
        studentReacts(e.id, 'calm');
      }
      break;
    // yelled at: the yell, the wind, and out of their chair they go (yell.js); then a grunt, a sigh, and what they have to say about it
    case 'talk': yellAt(e.id); pushLog(t(e.stillActive ? 'log.talkPartial' : 'log.talk', { name: n })); studentReacts(e.id, 'talk'); break;
    case 'detention': pushLog(t('log.detention', { name: n })); renderSeatChart(); studentReacts(e.id, 'detention'); break;
    // (the one chair in the corner has a new owner: whoever had it goes back to their desk)
    case 'released': pushLog(t('log.released', { name: n })); renderSeatChart(); break;
    // (...or the teacher has let them out themselves)
    case 'sentBack': pushLog(t('log.sentBack', { name: n })); renderSeatChart(); break;
    case 'principal': play('knock'); startPrincipal(e.id); renderSeatChart(); studentReacts(e.id, 'principal'); break;
    case 'zap':
      // the storm gathers; the bolt (zapStrike) follows
      pushLog(t('log.zapGather', { name: n }));
      handAction('zap');
      gatherStorm(e.id, S.game.tuning.zapBuildUp);
      studentReacts(e.id, 'zapFear');
      break;
    case 'zapStrike':
      pushLog(t('log.zap', { name: n }));
      strike(e.id);
      studentReacts(e.id, 'zap');
      if (e.setOffId) pushLog(t('log.zapSetOff', { name: name(e.setOffId) }));
      break;
    case 'readNote': {
      // (the one caught was only passing it: whose it is, and what kind of note, is notes.js)
      const texts = lookup('note.texts');
      const list = Array.isArray(texts) ? texts.filter((x) => typeof x === 'string') : [];
      const here = (/** @type {string} */ id) => !!S.game.students[id] && !S.game.students[id].removed;
      const which = Math.min(list.length - 1, pickNote(here, Math.random, lastNote));
      const note = NOTES[which];
      if (!note || which < 0) break;
      lastNote = which;
      const kind = !here(note.author) || (note.target && !here(note.target)) ? 'unsigned' : note.kind;
      pushLog(t('log.readNote.' + kind, { name: n, author: name(note.author), target: note.target ? name(note.target) : '' }));
      readNote(e.id, list[which], which);
      break;
    }
    case 'teacherHit': {
      if (e.how === 'slap') {
        play('slap');
        pushLog(t('log.slap', { name: n }));
        if (e.angry) pushLog(t('log.slapFumes', { name: n }));
        handAction('slap');
        slapVisual(e.id);
        studentReacts(e.id, 'slap');
      } else if (e.item) {
        // (something thrown has reached them: effects.js flew it there. The thud is the owner's
        // recording for exactly this, and nothing synthesized is played with it)
        play('thud');
        pushLog(t('log.pelt', { name: n, item: t('items.' + e.item) }));
        if (e.angry) pushLog(t('log.peltFumes', { name: n }));
        smacked(e.id);
        studentReacts(e.id, 'pelt');
      }
      break;
    }
    // the teacher throws what they are carrying, wherever they are looking
    case 'thrown': {
      handAction('throw', e.hand);
      const sounds = THROW_SOUNDS[e.item];
      if (sounds) play(sounds[Math.floor(Math.random() * sounds.length)]);
      // (the pistol, thrown, is out of the hand: gun.js has what it looks like)
      throwFromHand(e.item, e.hand, e.item === 'gun' ? gunThrown() : undefined);
      break;
    }
    // ...and picked up again from where it landed, with the rounds it had
    case 'gunBack': gunBack(e.rounds); break;
    case 'swap': onSwap(e); break;
    case 'throwWindup':
      play('windup', { from: world.students[e.id].position, who: e.id });
      if (S.game.throw) holdToThrow(e.id, S.game.throw.item);
      pushLog(e.brazen ? t('log.throwWindupSeen', { name: n }) : t('log.throwWindup'));
      break;
    case 'throwLaunched': launchProjectile(e.id, e.item); break;
    case 'throwCancelled': clearProjectile(); pushLog(t('log.throwCancelled')); break;
    case 'hit':
      clearProjectile();
      play('hit');
      hitFlash();
      dropOnFloor(e.item);
      pushLog(e.brazen ? t('log.hitSeen', { name: n, item: t('items.' + e.item) }) : t('log.hit', { item: t('items.' + e.item) }));
      studentReacts(e.id, 'hit');
      if (e.first) pushLog(t('log.hitFirst'));
      break;
    case 'caught':
      clearProjectile();
      play('caught');
      pushLog(t(e.brazen ? 'log.caughtSeen' : 'log.caught', { name: n, item: t('items.' + e.item) }));
      // (with no hand free to keep it in, it is on the floor at the teacher's feet)
      if (!e.kept) {
        dropOnFloor(e.item);
        pushLog(t('log.dropped', { item: t('items.' + e.item) }));
      }
      studentReacts(e.id, 'caught');
      // no menu: they are marked as the culprit, and what happens next is up to the teacher (F, from close by)
      markCulprit(e.id);
      break;
    // let go of, to take something else in that hand
    case 'dropped':
      dropOnFloor(e.item);
      pushLog(t('log.dropped', { item: t('items.' + e.item) }));
      break;
    // the pistol (gun.js): somebody hit, nobody hit, or nothing left in it
    case 'shot': gunHit(e.id); renderSeatChart(); break;
    case 'gunFired': gunMissed(); break;
    case 'gunEmpty': gunEmpty(); break;
    // the class pet (monster.js): fed, by hand or by a throw; and, loose, it has eaten somebody
    case 'petFed':
      if (e.by === 'hand') handAction('help');
      petFedNow(e);
      break;
    case 'eaten': renderSeatChart(); break;
    // (out of a window, by a visitor's hand: guru.js has seen to the rest)
    case 'thrownOut': renderSeatChart(); break;
    // the phone on the teacher's desk (phone.js): a call made, and answered in person
    case 'phoneCalled': phoneRings(e.line); break;
    case 'visitArrived': visitArrives(e.line, e.booked); break;
    // (Triple T, on a day when he comes whether or not anybody says his name)
    case 'uninvited': summonTripleT(true); break;
    // what the buffet does to whoever ate from it (gas.js)
    case 'gas': gasFrom(e.id, e.quiet); break;
    // what the hypnotist leaves behind (hypno.js): the class under, then chickens, then itself again
    case 'tranced': case 'chickens': case 'tranceOver': tranceNote(e.type); renderSeatChart(); break;
    // the period's time is up: the bell, and the question of whether the teacher is staying
    case 'bell': classFinished(); break;
    case 'over': endRound(e.outcome); break;
    default: break;
  }
}

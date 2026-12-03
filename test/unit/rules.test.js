import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  adjacentFriend, argueReady, callName, canCall, canMisbehave, chaos, collectItem, detainedStudents, discipline, disciplineEligibility, disciplineMenu,
  atTheDesk, dismiss, endPeriod, escalationRate, escapedStudents, freeHands, hands, help, interventions, landItem, nextName, pelt, removedStudents, report, runClock, shoutAt, slap, stayOn, summon, swapSeats, takeFromDesk, takeGun, throwItem, tick,
  timeUntilArgueReady, verdict, endTimeout,
} from '../../src/rules.js';
import { DESK_ITEMS, STUDENTS, TUNING } from '../../src/data.js';
import { callFrom, eventsOf, finishAttendance, newGame, run } from './helpers.js';

function activateNow(game, id, escalation = 0) {
  const st = game.students[id];
  st.active = true;
  st.escalation = escalation;
  st.activatedAt = game.elapsed;
}

// keep the random spawner out of a test that wants to control exactly who acts up
function noSpawns(game) {
  game.spawnTimer = Infinity;
}

describe('an idle round', () => {
  test('never ends in a win', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const game = newGame({ seed });
      run(game, TUNING.period + 5);
      assert.equal(game.phase, 'over', `seed ${seed} should have ended`);
      assert.equal(game.outcome.won, false, `seed ${seed} was won by doing nothing`);
    }
  });

  test('loses its students well before the bell', () => {
    const game = newGame({ seed: 7 });
    while (!game.counters.escapes && game.phase !== 'over') run(game, 0.5);
    assert.ok(game.counters.escapes >= 1 && game.elapsed < TUNING.period * 0.75, 'nobody had left three quarters of the way through');
    assert.notEqual(game.phase, 'over', 'one student leaving does not end the period');
  });

  test('students start acting up during attendance', () => {
    const game = newGame({ seed: 3 });
    run(game, TUNING.firstSpawnDelay + 0.5);
    assert.equal(game.phase, 'attendance');
    assert.equal(eventsOf(game, 'activate').length, 1);
  });

  test('unfinished attendance at the bell is a loss even if nobody acts up', () => {
    const game = newGame({ seed: 1 });
    noSpawns(game);
    game.tuning.throwChanceAttendance = 0;
    callFrom(game, 'dixieNormous');
    run(game, TUNING.period + 1);
    assert.deepEqual(game.outcome, { won: false, reason: 'attendance', unmarked: STUDENTS.length - 1 });
  });
});

describe('the gentle start on Relaxed', () => {
  test('the first student acts up later, and none of them sits next to a friend', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const game = newGame({ seed, difficulty: 'relaxed' });
      run(game, game.tuning.firstSpawnDelay - 0.5);
      assert.equal(eventsOf(game, 'activate').length, 0, `seed ${seed}`);
      run(game, 40);
      for (const e of eventsOf(game, 'activate')) {
        assert.equal(adjacentFriend(game, e.id), null, `seed ${seed}: ${e.id} started next to a friend`);
      }
    }
  });

  test('once the first student is marked present, anyone can act up again', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const game = newGame({ seed, difficulty: 'relaxed' });
      callFrom(game, 'hughJass');
      run(game, 60);
      for (const e of eventsOf(game, 'activate')) if (adjacentFriend(game, e.id)) seen.add(e.id);
    }
    assert.ok(seen.size >= 4, `only ${[...seen]} started next to a friend`);
  });

  test('facing the board for the whole first minute sets off no friend and loses nothing', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const game = newGame({ seed, difficulty: 'relaxed' });
      for (let t = 0; t < 60 && game.phase !== 'over'; t += 0.1) {
        run(game, 0.1, { facingBoard: true });
        for (const s of game.roster) {
          const st = game.students[s.id];
          assert.ok(!st.active || !adjacentFriend(game, s.id), `seed ${seed}: ${s.id} acting up beside a friend at ${game.elapsed.toFixed(1)} s`);
        }
      }
      assert.equal(game.attendance.delivered, 0);
      assert.equal(game.phase, 'attendance', `seed ${seed}: lost at ${game.elapsed.toFixed(1)} s`);
      assert.equal(game.counters.hits, 0, `seed ${seed}: hit before the first card`);
    }
  });

  test('throws start once the first student is marked present', () => {
    let throws = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const game = newGame({ seed, difficulty: 'relaxed' });
      run(game, 20, { facingBoard: true });
      assert.equal(eventsOf(game, 'throwWindup').length, 0, `seed ${seed}`);
      callFrom(game, 'hughJass');
      run(game, 20, { facingBoard: true });
      throws += eventsOf(game, 'throwWindup').length;
    }
    assert.ok(throws >= 10, `only ${throws} throws in 20 periods`);
  });

  test('a zap during the gentle start sets off nobody who sits next to a friend', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const game = newGame({ seed, difficulty: 'relaxed' });
      noSpawns(game);
      activateNow(game, 'mikeHunt', 30);
      assert.ok(discipline(game, 'mikeHunt', 'zap'));
      run(game, TUNING.zapBuildUp + 0.1);
      const [zap] = eventsOf(game, 'zapStrike');
      assert.ok(zap.setOffId, `seed ${seed}: the zap set nobody off`);
      assert.equal(adjacentFriend(game, zap.setOffId), null, `seed ${seed}: set off ${zap.setOffId}`);
    }
  });

  test('Standard starts as it always did', () => {
    const game = newGame({ seed: 3, difficulty: 'standard' });
    assert.equal(game.tuning.gentleStart, false);
    assert.equal(game.tuning.firstSpawnDelay, TUNING.firstSpawnDelay);
  });
});

describe('a round played well', () => {
  test('a finished attendance with no incidents wins at the bell', () => {
    const game = newGame();
    finishAttendance(game);
    assert.equal(game.phase, 'lesson');
    noSpawns(game);
    run(game, TUNING.period + 1);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
  });
});

describe('the closest call', () => {
  test('a student who gets away records 100% as the closest call', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'steve', 99.9);
    run(game, 1);
    assert.equal(game.students.steve.escaped, true);
    assert.equal(game.maxChaos, 100);
  });
});

describe('attendance', () => {
  test('a student who hears their name answers and is marked present', () => {
    const game = newGame();
    assert.equal(callName(game, 'gabeIches', 2), 'present');
    assert.equal(game.attendance.delivered, 1);
    assert.ok(!game.attendance.remaining.includes('gabeIches'));
    assert.deepEqual(eventsOf(game, 'called').map((e) => [e.id, e.result]), [['gabeIches', 'present']]);
  });

  test('the teacher has to draw breath between names', () => {
    const game = newGame();
    assert.equal(callName(game, 'gabeIches', 2), 'present');
    assert.equal(canCall(game), false);
    assert.equal(callName(game, 'steve', 2), null);
    run(game, TUNING.callCooldown + 0.05);
    assert.equal(callName(game, 'steve', 2), 'present');
  });

  test('a student who is acting up is too busy to hear their name', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'mikeOxlong', 20);
    assert.equal(callFrom(game, 'mikeOxlong'), 'busy');
    assert.equal(game.attendance.delivered, 0);
    help(game, 'mikeOxlong');
    assert.equal(game.students.mikeOxlong.active, false);
    assert.equal(callFrom(game, 'mikeOxlong'), 'present');
  });

  test('the voice carries across a quiet room, and only to the nearest desks in an uproar', () => {
    const quiet = newGame();
    assert.equal(callFrom(quiet, 'steve', TUNING.hearQuiet - 0.5), 'present');
    assert.equal(callFrom(quiet, 'benDover', TUNING.hearQuiet + 0.5), 'unheard');
    const loud = newGame();
    noSpawns(loud);
    activateNow(loud, 'mikeOxlong', 95);
    assert.ok(chaos(loud) >= 95);
    assert.equal(callFrom(loud, 'steve', 5), 'unheard', 'too far for the din');
    assert.equal(callFrom(loud, 'steve', 2.4), 'present');
  });

  test('calling someone twice is noticed, and changes nothing', () => {
    const game = newGame();
    callFrom(game, 'steve');
    assert.equal(callFrom(game, 'steve'), 'already');
    assert.equal(game.attendance.delivered, 1);
  });

  test('the next name is the next one down the sheet that is still to call', () => {
    const game = newGame();
    assert.equal(nextName(game), 'dixieNormous');
    callFrom(game, 'dixieNormous');
    assert.equal(nextName(game), 'benDover');
    // called, but too busy to answer: the sheet moves on, and comes back round to them
    noSpawns(game);
    activateNow(game, 'benDover', 20);
    callFrom(game, 'benDover');
    assert.equal(nextName(game), 'moeLester');
    for (const id of ['moeLester', 'steve', 'hughJass', 'mikeHunt', 'gabeIches', 'mikeOxlong']) callFrom(game, id);
    assert.equal(nextName(game), 'benDover');
  });

  test('marking all eight present starts the lesson, and then there is nobody left to call', () => {
    const game = newGame();
    finishAttendance(game);
    assert.equal(game.phase, 'lesson');
    assert.equal(eventsOf(game, 'attendanceComplete').length, 1);
    assert.equal(nextName(game), null);
    assert.equal(callFrom(game, 'steve'), null);
  });

  test('a student sent to the principal is marked by the office', () => {
    const game = newGame();
    activateNow(game, 'moeLester', 30);
    discipline(game, 'moeLester', 'principal');
    assert.ok(!game.attendance.remaining.includes('moeLester'));
    assert.equal(game.attendance.delivered, 1);
  });
});

describe('escalation', () => {
  test('reaching 100% does not end the period: the student leaves, and it goes on without them', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    activateNow(game, 'steve', 95);
    run(game, 5);
    assert.equal(game.phase, 'lesson');
    assert.equal(game.outcome, null);
    assert.equal(eventsOf(game, 'nearlyLost').length, 1);
    assert.deepEqual(eventsOf(game, 'escaped').map((e) => e.id), ['steve']);
    const steve = game.students.steve;
    assert.deepEqual([steve.removed, steve.escaped, steve.active], [true, true, false]);
    assert.equal(game.counters.escapes, 1);
    assert.deepEqual(escapedStudents(game), ['steve']);
    assert.deepEqual(removedStudents(game), [], 'the principal had nothing to do with it');
    // the bell still wins it, a student short
    run(game, TUNING.period);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
    assert.deepEqual(report(game).deductions.find((d) => d.kind === 'escapes'), { kind: 'escapes', count: 1, points: TUNING.report.escape });
  });

  test('everyone still acting up gets worse for having watched someone go', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    activateNow(game, 'hughJass', 20);
    activateNow(game, 'steve', 99.9);
    const before = game.students.hughJass.escalation;
    run(game, 1 / 30);
    assert.equal(game.students.steve.escaped, true);
    assert.ok(game.students.hughJass.escalation >= before + TUNING.escapeClassBump);
  });

  test('one who leaves during attendance is marked on the sheet by the office', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'steve', 99.9);
    run(game, 1);
    assert.equal(game.attendance.remaining.includes('steve'), false);
    assert.deepEqual(eventsOf(game, 'markedByOffice').map((e) => e.id), ['steve']);
  });

  test('when the last student has gone, the period carries on to the bell all the same', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    for (const s of game.roster) activateNow(game, s.id, 99.9);
    run(game, 1);
    assert.equal(game.counters.escapes, game.roster.length);
    run(game, 30);
    assert.equal(game.phase, 'lesson', 'an empty room is still a period');
    assert.equal(eventsOf(game, 'over').length, 0);
    run(game, TUNING.period);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
  });

  test('chaos is the worst escalation among students acting up', () => {
    const game = newGame();
    activateNow(game, 'steve', 30);
    activateNow(game, 'mikeOxlong', 55);
    assert.equal(chaos(game), 55);
  });

  test('students escalate more slowly during attendance than in the lesson', () => {
    const game = newGame();
    const duringAttendance = escalationRate(game, 'mikeHunt');
    finishAttendance(game);
    assert.ok(escalationRate(game, 'mikeHunt') > duringAttendance);
  });
});

describe('shouting a name', () => {
  test('stops a student who is acting up for a moment, and takes a little off', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'steve', 50);
    assert.equal(shoutAt(game, 'steve', 3), 'froze');
    assert.equal(game.students.steve.escalation, 50 - TUNING.shoutCalm);
    const before = game.students.steve.escalation;
    run(game, TUNING.shoutFreeze - 0.2);
    assert.equal(game.students.steve.escalation, before, 'no worse while frozen');
    run(game, 1);
    assert.ok(game.students.steve.escalation > before, 'and then they carry on');
  });

  test('wears thin on the same student, startles one who was behaving, and has to be heard', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'steve', 50);
    shoutAt(game, 'steve', 3);
    run(game, TUNING.callCooldown + 0.1);
    assert.equal(shoutAt(game, 'steve', 3), 'ignored');
    run(game, TUNING.callCooldown + 0.1);
    assert.equal(shoutAt(game, 'benDover', 3), 'startled');
    assert.equal(game.students.benDover.active, false);
    run(game, TUNING.callCooldown + 0.1);
    activateNow(game, 'gabeIches', 50);
    assert.equal(shoutAt(game, 'gabeIches', 30), 'unheard');
    assert.equal(game.students.gabeIches.escalation > 50 - TUNING.shoutCalm, true);
    assert.equal(shoutAt(game, 'gabeIches', 3), null, 'the teacher needs a breath first');
  });

  test('stops a throw being wound up, and the thrower is caught', () => {
    const game = newGame();
    noSpawns(game);
    game.throw = { id: 'steve', phase: 'windup', t: 0, item: game.kit[0] };
    assert.equal(shoutAt(game, 'steve', 4), 'stoppedThrow');
    assert.equal(game.throw, null);
    assert.equal(disciplineEligibility(game, 'steve').ok, true);
    assert.equal(game.students.steve.items.length, 3, 'nothing left the desk');
  });
});

describe('a word at the teacher’s desk', () => {
  test('calling a student up stops whatever they were doing, and they are no trouble while they are there', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    activateNow(game, 'steve', 60);
    assert.equal(summon(game, 'steve'), true);
    assert.equal(atTheDesk(game), 'steve');
    assert.deepEqual(eventsOf(game, 'summoned').map((e) => e.id), ['steve']);
    assert.equal(game.students.steve.active, false);
    assert.equal(game.students.steve.escalation, 0);
    run(game, 20);
    assert.equal(game.students.steve.active, false, 'he does not start up again at the desk');
    assert.equal(shoutAt(game, 'steve', 1), null, 'and there is no shouting at someone standing in front of you');
    // back he goes, and then he is fair game again
    assert.equal(dismiss(game, 'steve'), true);
    assert.equal(atTheDesk(game), null);
    assert.deepEqual(eventsOf(game, 'dismissed').map((e) => e.id), ['steve']);
    assert.equal(dismiss(game, 'steve'), false);
    game.attendance.callReadyAt = 0;
    assert.equal(shoutAt(game, 'steve', 1), 'startled');
  });

  test('one at a time, and only someone who has answered the roll and is still there', () => {
    const game = newGame();
    assert.equal(summon(game, 'steve'), false, 'not before he has been marked present');
    finishAttendance(game);
    noSpawns(game);
    assert.equal(summon(game, 'nobody'), false);
    assert.equal(summon(game, 'steve'), true);
    assert.equal(summon(game, 'benDover'), false, 'the desk is taken');
    dismiss(game, 'steve');
    game.students.benDover.detained = true;
    assert.equal(summon(game, 'benDover'), false);
    game.students.moeLester.removed = true;
    assert.equal(summon(game, 'moeLester'), false);
    assert.equal(atTheDesk(game), null);
  });

  test('a student called up while winding up a throw drops it', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    game.throw = { id: 'steve', item: game.kit[0], phase: 'windup', at: game.elapsed };
    assert.equal(summon(game, 'steve'), true);
    assert.equal(game.throw, null);
  });
});

describe('getting out of their seat', () => {
  test('a student who is far enough gone gets up, once, and is back to normal when calmed', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'benDover', TUNING.upAt - 5);
    run(game, 0.1);
    assert.equal(game.students.benDover.up, false);
    assert.equal(eventsOf(game, 'gotUp').length, 0);
    game.students.benDover.escalation = TUNING.upAt + 1;
    run(game, 0.5);
    assert.equal(game.students.benDover.up, true);
    assert.deepEqual(eventsOf(game, 'gotUp').map((e) => e.id), ['benDover']);
    run(game, 1);
    assert.equal(eventsOf(game, 'gotUp').length, 1, 'said once');
    discipline(game, 'benDover', 'detention');
    assert.equal(game.students.benDover.up, false);
  });
});

describe('helping (E)', () => {
  test('lowers escalation and calms a student at zero', () => {
    const game = newGame();
    activateNow(game, 'steve', 40);
    assert.equal(help(game, 'steve'), 'calmed');
    assert.equal(game.students.steve.active, false);
  });

  test('does nothing for a student who is behaving', () => {
    const game = newGame();
    assert.equal(help(game, 'steve'), null);
    assert.equal(game.counters.helps, 0);
  });

  test('the phone takes two presses: a warning, then taking it', () => {
    const game = newGame();
    activateNow(game, 'benDover', 60);
    assert.equal(help(game, 'benDover'), 'warned');
    assert.equal(game.students.benDover.active, true);
    run(game, 0.5);
    assert.equal(help(game, 'benDover'), 'calmed');
    assert.equal(game.students.benDover.active, false);
  });

  test('the phone warning expires if you wait too long', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'benDover', 20);
    help(game, 'benDover');
    run(game, TUNING.phoneWarnWindow + 0.5);
    assert.equal(help(game, 'benDover'), 'warned');
  });

  test('the arguer only calms during his pause; interrupting makes it worse', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'hughJass', 50);
    run(game, TUNING.argueReadyWindow + 0.1);
    assert.equal(argueReady(game, 'hughJass'), false);
    const before = game.students.hughJass.escalation;
    assert.equal(help(game, 'hughJass'), 'missed');
    assert.ok(game.students.hughJass.escalation > before);
    run(game, timeUntilArgueReady(game, 'hughJass') + 0.05);
    assert.equal(argueReady(game, 'hughJass'), true);
    assert.notEqual(help(game, 'hughJass'), 'missed');
    assert.ok(game.students.hughJass.escalation < before);
  });
});

describe('discipline (F)', () => {
  test('is refused for a student who is not acting up', () => {
    const game = newGame();
    assert.deepEqual(disciplineEligibility(game, 'dixieNormous'), { ok: false, reason: 'calm' });
    for (const option of ['talk', 'detention', 'principal', 'zap', 'read']) {
      assert.equal(discipline(game, 'dixieNormous', option), false, option);
    }
    assert.equal(game.students.dixieNormous.detained, false);
  });

  test('is allowed on a thrower you just caught, even if they look calm', () => {
    const game = newGame();
    game.students.dixieNormous.caughtUntil = game.elapsed + 5;
    assert.equal(disciplineEligibility(game, 'dixieNormous').ok, true);
  });

  test('a stern talking-to lowers escalation but may not fully settle', () => {
    const game = newGame();
    activateNow(game, 'mikeOxlong', 80);
    assert.equal(discipline(game, 'mikeOxlong', 'talk'), true);
    assert.equal(game.students.mikeOxlong.escalation, 80 - TUNING.talkCalm);
    assert.equal(game.students.mikeOxlong.active, true);
    assert.equal(game.counters.talks, 1);
  });

  test('reading a note aloud is only for a note-passer: it settles them and the class howls', () => {
    const game = newGame();
    activateNow(game, 'mikeOxlong', 80);
    assert.equal(disciplineMenu(game, 'mikeOxlong').read.available, false);
    assert.equal(discipline(game, 'mikeOxlong', 'read'), false);
    activateNow(game, 'dixieNormous', 60);
    activateNow(game, 'steve', 20);
    assert.equal(disciplineMenu(game, 'dixieNormous').read.available, true);
    assert.equal(discipline(game, 'dixieNormous', 'read'), true);
    assert.equal(game.students.dixieNormous.active, false);
    assert.equal(game.students.steve.escalation, 20 + TUNING.readClassBump);
    assert.equal(game.events.some((e) => e.type === 'readNote' && e.id === 'dixieNormous'), true);
  });

  test('the teacher can end a timeout themselves: back to their desk, calm, and the timeout still counts', () => {
    const game = newGame();
    activateNow(game, 'mikeOxlong', 50);
    activateNow(game, 'steve', 20);
    assert.equal(endTimeout(game, 'mikeOxlong'), false, 'nobody is in the corner yet');
    discipline(game, 'mikeOxlong', 'detention');
    const riled = game.students.steve.escalation;
    game.events.length = 0;
    assert.equal(endTimeout(game, 'mikeOxlong'), true);
    assert.deepEqual(eventsOf(game, 'sentBack').map((e) => e.id), ['mikeOxlong']);
    assert.equal(game.students.mikeOxlong.detained, false);
    // as calm as the timeout made them, and one of the class again
    assert.equal(game.students.mikeOxlong.active, false);
    assert.equal(game.students.mikeOxlong.escalation, 0);
    // the class does not grumble a second time, and the timeout is still one of the period's two
    assert.equal(game.students.steve.escalation, riled);
    assert.equal(game.counters.detentions, 1);
    assert.equal(disciplineMenu(game, 'steve').detention.left, TUNING.detentionsPerPeriod - 1);
    assert.deepEqual(detainedStudents(game), ['mikeOxlong']);
    // once out, there is nothing to end; nor for somebody who was never in, who is gone, or once the period is over
    assert.equal(endTimeout(game, 'mikeOxlong'), false);
    assert.equal(endTimeout(game, 'nobody'), false);
    discipline(game, 'steve', 'detention');
    game.students.steve.removed = true;
    assert.equal(endTimeout(game, 'steve'), false);
    game.students.steve.removed = false;
    game.phase = 'over';
    assert.equal(endTimeout(game, 'steve'), false);
  });

  test('detention silences the student, riles the class, and is limited per period', () => {
    const game = newGame();
    activateNow(game, 'mikeOxlong', 50);
    activateNow(game, 'steve', 20);
    assert.equal(discipline(game, 'mikeOxlong', 'detention'), true);
    assert.equal(game.students.mikeOxlong.detained, true);
    assert.equal(game.students.steve.escalation, 20 + TUNING.detentionClassBump);

    activateNow(game, 'moeLester', 10);
    assert.equal(discipline(game, 'moeLester', 'detention'), true);
    activateNow(game, 'gabeIches', 10);
    assert.equal(disciplineMenu(game, 'gabeIches').detention.available, false);
    assert.equal(disciplineMenu(game, 'gabeIches').detention.left, 0);
    assert.equal(discipline(game, 'gabeIches', 'detention'), false);
    assert.equal(game.students.gabeIches.detained, false);
  });

  test('there is one chair in the corner: a second timeout lets the first student out, back into the class', () => {
    const game = newGame();
    activateNow(game, 'mikeOxlong', 50);
    discipline(game, 'mikeOxlong', 'detention');
    assert.deepEqual(detainedStudents(game), ['mikeOxlong']);
    assert.equal(eventsOf(game, 'released').length, 0);
    assert.equal(canMisbehave(game, 'mikeOxlong'), false);

    activateNow(game, 'moeLester', 10);
    assert.equal(discipline(game, 'moeLester', 'detention'), true);
    assert.equal(game.students.moeLester.detained, true);
    assert.equal(game.students.mikeOxlong.detained, false, 'the one who was there is let out');
    assert.deepEqual(eventsOf(game, 'released').map((e) => ({ id: e.id, by: e.by })), [{ id: 'mikeOxlong', by: 'moeLester' }]);
    // only ever one of them in timeout at a time
    assert.equal(game.roster.filter((s) => game.students[s.id].detained).length, 1);
    // out of the corner they are one of the class again: calm, and able to act up (and be dealt with) like anybody
    assert.equal(game.students.mikeOxlong.active, false);
    assert.equal(canMisbehave(game, 'mikeOxlong'), true);
    activateNow(game, 'mikeOxlong', 30);
    assert.equal(disciplineMenu(game, 'mikeOxlong').talk.available, true);
    // the report still knows that both of them had a timeout
    assert.deepEqual(detainedStudents(game), ['moeLester', 'mikeOxlong']);
    assert.equal(game.counters.detentions, 2);
  });

  test('somebody who has left the room is not let out of a corner they are not in', () => {
    const game = newGame();
    activateNow(game, 'mikeOxlong', 50);
    discipline(game, 'mikeOxlong', 'detention');
    game.students.mikeOxlong.removed = true;
    activateNow(game, 'moeLester', 10);
    discipline(game, 'moeLester', 'detention');
    assert.equal(eventsOf(game, 'released').length, 0);
  });

  test('with every detention used, misbehaviour still happens and students can still be lost', () => {
    const game = newGame({ seed: 11 });
    finishAttendance(game);
    activateNow(game, 'moeLester', 10);
    activateNow(game, 'steve', 10);
    discipline(game, 'moeLester', 'detention');
    discipline(game, 'steve', 'detention');
    run(game, TUNING.period + 1);
    assert.ok(eventsOf(game, 'activate').length > 0);
    assert.ok(eventsOf(game, 'escaped').length > 0);
  });

  test('a detained student never acts up again', () => {
    const game = newGame({ seed: 5 });
    activateNow(game, 'mikeOxlong', 50);
    discipline(game, 'mikeOxlong', 'detention');
    run(game, 80);
    const later = eventsOf(game, 'activate').filter((e) => e.id === 'mikeOxlong');
    assert.equal(later.length, 0);
  });

  test('the principal removes the student, calms the others, and comes once per period', () => {
    const game = newGame();
    activateNow(game, 'moeLester', 50);
    activateNow(game, 'steve', 50);
    assert.equal(discipline(game, 'moeLester', 'principal'), true);
    assert.equal(game.students.moeLester.removed, true);
    assert.equal(game.students.steve.escalation, 50 - TUNING.principalClassCalm);
    assert.equal(disciplineMenu(game, 'steve').principal.available, false);
    assert.equal(discipline(game, 'steve', 'principal'), false);
  });

  test('the zap calms at once, lands after its build-up, sets someone else off and then needs to recharge', () => {
    const game = newGame({ seed: 2 });
    noSpawns(game);
    activateNow(game, 'mikeOxlong', 90);
    assert.equal(discipline(game, 'mikeOxlong', 'zap'), true);
    assert.equal(game.students.mikeOxlong.active, false);
    assert.equal(eventsOf(game, 'zap').length, 1);
    // the storm gathers first: nothing has struck, and nobody has been set off
    run(game, TUNING.zapBuildUp - 0.2);
    assert.equal(eventsOf(game, 'zapStrike').length, 0);
    assert.equal(STUDENTS.filter((s) => game.students[s.id].active).length, 0);
    run(game, 0.3);
    const strike = eventsOf(game, 'zapStrike')[0];
    assert.equal(strike.id, 'mikeOxlong');
    assert.ok(strike.setOffId && strike.setOffId !== 'mikeOxlong');
    assert.equal(game.students[strike.setOffId].active, true);
    assert.ok(game.students[strike.setOffId].escalation >= TUNING.zapCommotionEscalation);

    activateNow(game, 'steve', 40);
    assert.equal(disciplineMenu(game, 'steve').zap.available, false);
    for (const s of STUDENTS) game.students[s.id].active = false;
    run(game, TUNING.zapCooldown + 0.1);
    activateNow(game, 'steve', 40);
    assert.equal(disciplineMenu(game, 'steve').zap.available, true);
  });

  test('no option dominates: each has a limit or a cost the others do not', () => {
    const menuCosts = {
      talk: TUNING.talkCalm < 100, // partial effect
      detention: TUNING.detentionsPerPeriod < STUDENTS.length && TUNING.detentionClassBump > 0,
      principal: TUNING.principalCallsPerPeriod === 1 && TUNING.report.principal > 0,
      zap: TUNING.zapCooldown > 0 && TUNING.zapCommotionEscalation > 0,
      read: TUNING.readClassBump > 0, // and only a note-passer has a note
    };
    assert.deepEqual(menuCosts, { talk: true, detention: true, principal: true, zap: true, read: true });
  });
});

describe('seating', () => {
  test('friends seated side by side escalate faster, and a swap slows them down', () => {
    const game = newGame();
    noSpawns(game);
    finishAttendance(game);
    assert.equal(adjacentFriend(game, 'mikeOxlong'), 'gabeIches');
    const together = escalationRate(game, 'mikeOxlong');

    activateNow(game, 'mikeOxlong', 0);
    run(game, 5);
    const gainedTogether = game.students.mikeOxlong.escalation;

    assert.equal(swapSeats(game, 'gabeIches', 'moeLester'), true);
    assert.equal(adjacentFriend(game, 'mikeOxlong'), null);
    const apart = escalationRate(game, 'mikeOxlong');
    assert.ok(apart < together);
    assert.ok(Math.abs(together / apart - TUNING.friendBoost) < 1e-9);

    game.students.mikeOxlong.escalation = 0;
    run(game, 5);
    assert.ok(game.students.mikeOxlong.escalation < gainedTogether, 'measured escalation should drop after the swap');
  });

  test('the game explains a swap that splits friends up, or seats them together', () => {
    const game = newGame();
    swapSeats(game, 'mikeOxlong', 'hughJass');
    const split = eventsOf(game, 'swap')[0];
    assert.deepEqual(split.separated, [['gabeIches', 'mikeOxlong']]);
    assert.deepEqual(split.together, []);
    swapSeats(game, 'mikeOxlong', 'hughJass');
    const rejoined = eventsOf(game, 'swap')[1];
    assert.deepEqual(rejoined.together, [['gabeIches', 'mikeOxlong']]);
  });

  test('friends egging each other on is announced once per incident', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'mikeOxlong', 0);
    run(game, 2);
    assert.deepEqual(eventsOf(game, 'eggedOn').map((e) => [e.id, e.friendId]), [['mikeOxlong', 'gabeIches']]);
  });

  test('a detained or removed friend no longer eggs anyone on', () => {
    const game = newGame();
    activateNow(game, 'gabeIches', 10);
    discipline(game, 'gabeIches', 'detention');
    assert.equal(adjacentFriend(game, 'mikeOxlong'), null);
  });

  test('swapping into a removed student’s seat moves into the empty desk', () => {
    const game = newGame();
    activateNow(game, 'moeLester', 50);
    discipline(game, 'moeLester', 'principal');
    const emptySeat = { ...game.seats.moeLester };
    assert.equal(swapSeats(game, 'gabeIches', 'moeLester'), true);
    assert.deepEqual(game.seats.gabeIches, emptySeat);
  });
});

describe('thrown objects', () => {
  function forceThrow(game, id) {
    game.throw = { id, phase: 'windup', t: 0, item: game.students[id].items[0], brazen: false };
  }

  test('a hit riles the thrower and the rest of the class', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'steve', 30);
    forceThrow(game, 'dixieNormous');
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: true });
    assert.equal(game.counters.hits, 1);
    assert.equal(game.students.dixieNormous.active, true);
    assert.ok(game.students.dixieNormous.escalation >= TUNING.hitThrowerBump);
    assert.ok(game.students.steve.escalation >= 30 + TUNING.hitClassBump);
    const hit = eventsOf(game, 'hit')[0];
    assert.equal(hit.first, true);
  });

  test('turning around in time catches the thrower and opens discipline', () => {
    const game = newGame();
    noSpawns(game);
    forceThrow(game, 'dixieNormous');
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: false });
    assert.equal(game.counters.hits, 0);
    assert.equal(eventsOf(game, 'caught')[0].id, 'dixieNormous');
    assert.equal(disciplineEligibility(game, 'dixieNormous').ok, true);
  });

  test('every desk starts with the same three things, and a thrown one leaves its thrower’s desk', () => {
    const game = newGame();
    noSpawns(game);
    assert.equal(game.kit.length, 3);
    assert.equal(new Set(game.kit).size, 3);
    for (const s of STUDENTS) assert.deepEqual(game.students[s.id].items, game.kit);
    forceThrow(game, 'dixieNormous');
    const thrown = game.throw.item;
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: true });
    assert.equal(game.students.dixieNormous.items.length, 2);
    assert.equal(game.students.dixieNormous.items.includes(thrown), false);
    assert.equal(game.students.steve.items.length, 3);
    assert.deepEqual(game.floor, [{ id: 'dixieNormous', item: thrown }]);
    assert.equal(eventsOf(game, 'hit')[0].item, thrown);
  });

  test('a hit does not announce who threw it', () => {
    const game = newGame();
    noSpawns(game);
    forceThrow(game, 'dixieNormous');
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: true });
    assert.equal(game.students.dixieNormous.active, true);
    assert.equal(eventsOf(game, 'activate').length, 0, 'no “starts acting up” event for the thrower');
  });

  test('a caught thrower’s item is confiscated, not left on the floor', () => {
    const game = newGame();
    noSpawns(game);
    forceThrow(game, 'dixieNormous');
    const thrown = game.throw.item;
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: false });
    assert.deepEqual(game.floor, []);
    assert.equal(eventsOf(game, 'caught')[0].item, thrown);
    assert.equal(game.students.dixieNormous.items.length, 2);
  });

  test('a student with nothing left on the desk has nothing to throw', () => {
    const game = newGame({ seed: 3 });
    noSpawns(game);
    for (const s of STUDENTS) game.students[s.id].items = [];
    run(game, 60, { facingBoard: true });
    assert.equal(eventsOf(game, 'throwWindup').length, 0);
  });

  test('a student the teacher cannot see is the likeliest to throw, and seeing them again in time catches them', () => {
    let behind = 0, toTheirFace = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const game = newGame({ seed });
      noSpawns(game);
      run(game, 40, { unseen: ['steve', 'moeLester'] });
      for (const e of eventsOf(game, 'throwWindup')) {
        // whoever threw from in front of the teacher was in view, and whoever threw from behind was not
        assert.equal(e.brazen, !['steve', 'moeLester'].includes(e.id), `${e.id}, seed ${seed}`);
        if (e.brazen) toTheirFace++;
        else behind++;
      }
    }
    assert.ok(behind > 0, 'somebody threw something');
    assert.ok(behind > toTheirFace * 2, `${behind} from behind, ${toTheirFace} to the teacher’s face`);

    const game = newGame();
    noSpawns(game);
    forceThrow(game, 'steve');
    // out of sight while winding up, in sight by the time it would land
    run(game, TUNING.throwWindup + 0.05, { unseen: ['steve'] });
    run(game, TUNING.throwFlight + 0.05, { unseen: [] });
    assert.equal(game.counters.hits, 0);
    assert.deepEqual(eventsOf(game, 'caught').map((e) => [e.id, e.brazen]), [['steve', false]]);
  });

  test('with the whole class in view a throw is rare, but somebody will dare', () => {
    let seen = 0, unseen = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const facing = newGame({ seed });
      noSpawns(facing);
      run(facing, 60, { facingBoard: false });
      seen += eventsOf(facing, 'throwWindup').length;
      assert.ok(eventsOf(facing, 'throwWindup').every((e) => e.brazen));
      const turned = newGame({ seed });
      noSpawns(turned);
      run(turned, 60, { facingBoard: true });
      unseen += eventsOf(turned, 'throwWindup').length;
    }
    assert.ok(seen > 0, 'nobody ever threw to the teacher’s face');
    assert.ok(seen * 2.5 < unseen, `${seen} throws in plain sight, ${unseen} behind the teacher’s back`);
  });

  test('thrown to the teacher’s face, it lands unless they are watching the thrower', () => {
    const start = (watched) => {
      const game = newGame();
      noSpawns(game);
      forceThrow(game, 'steve');
      game.throw.brazen = true;
      run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { unseen: [], watched });
      return game;
    };
    // looking the other way (or at somebody else): right in the face, and they know who did it
    for (const watched of [null, 'benDover']) {
      const game = start(watched);
      assert.equal(game.counters.hits, 1);
      assert.deepEqual(eventsOf(game, 'hit').map((e) => [e.id, e.brazen]), [['steve', true]]);
      assert.equal(disciplineEligibility(game, 'steve').ok, true, 'seen doing it, he can be disciplined for it');
    }
    // eyes on him the whole way: caught
    const ready = start('steve');
    assert.equal(ready.counters.hits, 0);
    assert.deepEqual(eventsOf(ready, 'caught').map((e) => [e.id, e.brazen]), [['steve', true]]);
    // a throw from behind that lands leaves the teacher guessing
    const behind = newGame();
    noSpawns(behind);
    forceThrow(behind, 'steve');
    run(behind, TUNING.throwWindup + TUNING.throwFlight + 0.05, { unseen: ['steve'] });
    assert.deepEqual(eventsOf(behind, 'hit').map((e) => [e.id, e.brazen]), [['steve', false]]);
  });
});

describe('hands-on teaching: slaps and thrown things', () => {
  test('a slap settles a student who was acting up, costs report points and riles the class', () => {
    const game = newGame();
    noSpawns(game);
    activateNow(game, 'mikeOxlong', 80);
    activateNow(game, 'steve', 20);
    assert.equal(slap(game, 'mikeOxlong'), true);
    assert.equal(game.students.mikeOxlong.active, false);
    assert.equal(game.students.steve.escalation, 20 + TUNING.slapClassBump);
    assert.equal(game.counters.slaps, 1);
    const hit = eventsOf(game, 'teacherHit')[0];
    assert.deepEqual([hit.id, hit.how, hit.angry], ['mikeOxlong', 'slap', false]);
    assert.ok(report(game).deductions.some((d) => d.kind === 'slaps' && d.points === TUNING.report.slap));
  });

  test('slapping a student who was behaving makes them furious', () => {
    const game = newGame();
    noSpawns(game);
    assert.equal(slap(game, 'dixieNormous'), true);
    assert.equal(game.students.dixieNormous.active, true);
    assert.equal(game.students.dixieNormous.escalation, TUNING.slapAnger);
    assert.equal(eventsOf(game, 'teacherHit')[0].angry, true);
  });

  test('slaps have a cooldown', () => {
    const game = newGame();
    noSpawns(game);
    assert.equal(slap(game, 'steve'), true);
    assert.equal(slap(game, 'moeLester'), false);
    run(game, TUNING.slapCooldown + 0.1);
    assert.equal(slap(game, 'moeLester'), true);
  });

  test('you can only throw what you carry: confiscated things, or ones that hit you', () => {
    const game = newGame();
    noSpawns(game);
    assert.equal(throwItem(game), null, 'nothing to throw');
    game.students.dixieNormous.items = game.students.dixieNormous.items.slice(1);
    game.throw = { id: 'dixieNormous', phase: 'windup', t: 0, item: game.kit[0] };
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: false });
    assert.deepEqual(game.stash, [game.kit[0]], 'caught: confiscated');
    game.throw = { id: 'steve', phase: 'windup', t: 0, item: game.kit[1] };
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: true });
    assert.equal(game.floor.length, 1);
    assert.equal(collectItem(game, game.kit[1]), true);
    assert.equal(game.floor.length, 0);
    assert.equal(game.stash.length, 2);
  });

  test('a thrown item calms a student who was acting up, and costs report points', () => {
    const game = newGame();
    noSpawns(game);
    game.stash.push('apple');
    activateNow(game, 'mikeOxlong', 80);
    assert.equal(throwItem(game), 'apple');
    assert.deepEqual(game.stash, [], 'it has left the hand');
    assert.deepEqual(eventsOf(game, 'thrown').map((e) => [e.item, e.hand]), [['apple', 'right']]);
    assert.equal(game.counters.pelts, 0, 'nobody has been hit yet');
    assert.equal(pelt(game, 'mikeOxlong', 'apple'), true);
    assert.equal(game.students.mikeOxlong.escalation, 80 - TUNING.peltCalm);
    assert.equal(eventsOf(game, 'teacherHit')[0].item, 'apple');
    assert.ok(report(game).deductions.some((d) => d.kind === 'pelts'));
  });

  test('a throw is a throw whether or not anybody is in the way: what misses lies on the floor, to be picked up again', () => {
    const game = newGame();
    noSpawns(game);
    game.stash.push('apple', 'mug');
    assert.equal(throwItem(game), 'apple');
    // nobody was hit: no points lost, nobody upset, and it is on the floor
    landItem(game, 'apple');
    assert.equal(game.counters.pelts, 0);
    assert.equal(eventsOf(game, 'teacherHit').length, 0);
    assert.equal(report(game).deductions.some((d) => d.kind === 'pelts'), false);
    assert.deepEqual(game.floor, [{ id: null, item: 'apple' }]);
    assert.equal(collectItem(game, 'apple'), true);
    assert.deepEqual(game.stash, ['mug', 'apple']);
    assert.deepEqual(game.floor, []);
    // one that does hit somebody who was behaving upsets them, as it always did
    throwItem(game);
    assert.equal(pelt(game, 'steve', 'mug'), true);
    assert.equal(game.students.steve.active, true);
    assert.equal(eventsOf(game, 'teacherHit')[0].angry, true);
    assert.equal(game.counters.pelts, 1);
    // and nothing is thrown, and nobody hit, once the period is over or the student is gone
    game.students.moeLester.removed = true;
    assert.equal(pelt(game, 'moeLester', 'apple'), false);
    game.phase = 'over';
    assert.equal(throwItem(game), null);
    assert.equal(pelt(game, 'steve', 'apple'), false);
    assert.deepEqual(game.stash, ['apple']);
  });

  test('the teacher carries one thing in each hand, and no more', () => {
    const game = newGame();
    for (let i = 0; i < 5; i++) game.floor.push({ id: 'steve', item: 'pencil' });
    for (let i = 0; i < 5; i++) collectItem(game, 'pencil');
    assert.equal(game.stash.length, 2);
    assert.equal(game.floor.length, 3);
    assert.equal(freeHands(game), 0);
  });
});

describe('the teacher’s two hands', () => {
  test('what is carried to throw goes in the right hand first, then the left', () => {
    const game = newGame();
    assert.deepEqual(hands(game), { left: null, right: null });
    assert.equal(freeHands(game), 2);
    takeFromDesk(game, DESK_ITEMS.indexOf('mug'));
    assert.deepEqual(hands(game), { left: null, right: 'mug' });
    takeFromDesk(game, DESK_ITEMS.indexOf('apple'));
    assert.deepEqual(hands(game), { left: 'apple', right: 'mug' });
    assert.equal(freeHands(game), 0);
    // the right hand throws, and what the left had is passed across to it
    assert.equal(throwItem(game), 'mug');
    assert.deepEqual(hands(game), { left: null, right: 'apple' });
  });

  test('the attendance sheet has the left hand while attendance lasts, and leaves one for something else', () => {
    const game = newGame();
    game.sheetHeld = true;
    assert.deepEqual(hands(game), { left: 'sheet', right: null });
    assert.equal(freeHands(game), 1);
    assert.equal(takeFromDesk(game, DESK_ITEMS.indexOf('mug')), true);
    assert.deepEqual(hands(game), { left: 'sheet', right: 'mug' });
    assert.equal(takeFromDesk(game, DESK_ITEMS.indexOf('apple')), false, 'no hand for it');
    assert.deepEqual(game.stash, ['mug']);
    assert.equal(game.desk[DESK_ITEMS.indexOf('apple')], 'apple', 'it stays on the desk');
    // with everybody marked the sheet is put away, and that hand is free again
    finishAttendance(game);
    assert.equal(game.phase, 'lesson');
    assert.deepEqual(hands(game), { left: null, right: 'mug' });
    assert.equal(takeFromDesk(game, DESK_ITEMS.indexOf('apple')), true);
    assert.deepEqual(hands(game), { left: 'apple', right: 'mug' });
  });

  test('the pistol has the right hand: what is carried goes in the left', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    game.stash.push('mug');
    assert.equal(takeGun(game), true);
    assert.deepEqual(hands(game), { left: 'mug', right: 'gun' });
    assert.equal(freeHands(game), 0);
    game.floor.push({ id: 'steve', item: 'pencil' });
    assert.equal(collectItem(game, 'pencil'), false);
    assert.equal(game.floor.length, 1);
    assert.equal(throwItem(game), 'mug');
    assert.equal(eventsOf(game, 'thrown')[0].hand, 'left', 'the left hand throws');
    assert.deepEqual(hands(game), { left: null, right: 'gun' });
    assert.equal(eventsOf(game, 'dropped').length, 0);
  });

  test('taking the pistol with both hands full lets go of the last thing picked up', () => {
    const game = newGame();
    finishAttendance(game);
    game.stash.push('mug', 'apple');
    assert.equal(takeGun(game), true);
    assert.deepEqual(hands(game), { left: 'mug', right: 'gun' });
    assert.deepEqual(eventsOf(game, 'dropped').map((e) => e.item), ['apple']);
    assert.deepEqual(game.floor, [{ id: null, item: 'apple' }], 'it is on the floor, to be picked up again');
    // (and with the sheet in the other hand, it is the one thing carried that goes)
    const roll = newGame();
    roll.sheetHeld = true;
    roll.stash.push('book');
    takeGun(roll);
    assert.deepEqual(hands(roll), { left: 'sheet', right: 'gun' });
    assert.deepEqual(roll.stash, []);
    assert.deepEqual(roll.floor, [{ id: null, item: 'book' }]);
  });

  test('something caught with both hands full is confiscated all the same: it falls at the teacher’s feet', () => {
    const game = newGame();
    noSpawns(game);
    game.stash.push('mug', 'apple');
    game.students.dixieNormous.items = game.students.dixieNormous.items.slice(1);
    game.throw = { id: 'dixieNormous', phase: 'windup', t: 0, item: game.kit[0] };
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: false });
    const caught = eventsOf(game, 'caught');
    assert.equal(caught.length, 1);
    assert.equal(caught[0].kept, false);
    assert.deepEqual(game.stash, ['mug', 'apple']);
    assert.deepEqual(game.floor, [{ id: 'dixieNormous', item: game.kit[0] }]);
    // (with a hand free it is kept, as before)
    throwItem(game);
    game.throw = { id: 'steve', phase: 'windup', t: 0, item: game.kit[1] };
    run(game, TUNING.throwWindup + TUNING.throwFlight + 0.05, { facingBoard: false });
    assert.equal(eventsOf(game, 'caught')[1].kept, true);
    assert.deepEqual(game.stash, ['apple', game.kit[1]]);
  });
});

describe('the things on the teacher’s own desk', () => {
  test('they can be picked up, each once, and thrown like anything else the teacher carries', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    assert.deepEqual(game.desk, [...DESK_ITEMS]);
    const mug = DESK_ITEMS.indexOf('mug');
    assert.equal(takeFromDesk(game, mug), true);
    assert.deepEqual(game.stash, ['mug']);
    assert.equal(game.desk[mug], null);
    assert.equal(takeFromDesk(game, mug), false, 'it is not there to take twice');
    assert.equal(takeFromDesk(game, 99), false);
    activateNow(game, 'steve', 60);
    assert.equal(throwItem(game), 'mug');
    assert.deepEqual(game.stash, []);
    assert.equal(pelt(game, 'steve', 'mug'), true);
    assert.equal(eventsOf(game, 'teacherHit')[0].item, 'mug');
  });

  test('full hands take nothing more, and nothing is taken once the period is over', () => {
    const game = newGame();
    for (let place = 0; place < 2; place++) assert.equal(takeFromDesk(game, place), true);
    assert.equal(takeFromDesk(game, 2), false);
    assert.equal(game.desk[2], DESK_ITEMS[2]);
    const over = newGame();
    over.phase = 'over';
    assert.equal(takeFromDesk(over, 0), false);
  });
});

describe('the end-of-period report', () => {
  test('counts every kind of intervention', () => {
    const game = newGame();
    activateNow(game, 'steve', 40);
    help(game, 'steve');
    activateNow(game, 'mikeOxlong', 40);
    discipline(game, 'mikeOxlong', 'talk');
    activateNow(game, 'moeLester', 40);
    discipline(game, 'moeLester', 'detention');
    activateNow(game, 'gabeIches', 40);
    discipline(game, 'gabeIches', 'principal');
    activateNow(game, 'hughJass', 40);
    discipline(game, 'hughJass', 'zap');
    assert.equal(interventions(game), 5);
  });

  test('grades a clean period A and deducts for heavy-handed discipline', () => {
    const clean = newGame();
    assert.deepEqual(report(clean), { score: 100, grade: 'A', deductions: [] });

    const heavy = newGame();
    activateNow(heavy, 'moeLester', 40);
    discipline(heavy, 'moeLester', 'principal');
    activateNow(heavy, 'mikeOxlong', 40);
    discipline(heavy, 'mikeOxlong', 'zap');
    const r = report(heavy);
    assert.equal(r.score, 100 - TUNING.report.principal - TUNING.report.zap);
    assert.equal(r.grade, 'C');
    assert.deepEqual(r.deductions.map((d) => d.kind), ['principal', 'zaps']);
  });

  test('a close call costs points from the thresholds in the tuning table', () => {
    const p = TUNING.report;
    const closeCallPoints = (maxChaos) => {
      const game = newGame();
      game.maxChaos = maxChaos;
      return report(game).deductions.filter((d) => d.kind === 'closeCall').map((d) => d.points);
    };
    assert.deepEqual(closeCallPoints(p.closeCallAt - 0.5), []);
    assert.deepEqual(closeCallPoints(p.closeCallAt), [p.closeCall]);
    assert.deepEqual(closeCallPoints(p.veryCloseCallAt - 0.5), [p.closeCall]);
    assert.deepEqual(closeCallPoints(p.veryCloseCallAt), [p.veryCloseCall]);
  });

  test('grades follow the score bands in the tuning table', () => {
    const { grades } = TUNING.report;
    const gradeFor = (score) => {
      // hits cost a fixed number of points each; build a period that scores `score`
      const game = newGame({ tuning: { report: { ...TUNING.report, hit: 1 } } });
      game.counters.hits = 100 - score;
      return report(game).grade;
    };
    assert.equal(gradeFor(grades.A), 'A');
    assert.equal(gradeFor(grades.A - 1), 'B');
    assert.equal(gradeFor(grades.B), 'B');
    assert.equal(gradeFor(grades.B - 1), 'C');
    assert.equal(gradeFor(grades.C), 'C');
    assert.equal(gradeFor(grades.C - 1), 'D');
  });
});

describe('ticking', () => {
  test('the period lasts exactly its length in unpaused time, whatever the frame rate', () => {
    for (const step of [1 / 144, 1 / 60, 1 / 10, 1 / 3, 1]) {
      const game = newGame();
      finishAttendance(game);
      noSpawns(game);
      let t = 0;
      while (!game.bell) {
        tick(game, step);
        t += step;
      }
      assert.ok(Math.abs(t - TUNING.period) <= step + 1e-6, `step ${step}: the bell went after ${t}s`);
    }
  });
});

describe('the bell', () => {
  // up to the bell by the clock, without answering it
  function toTheBell(game) {
    for (let i = 0; i < 1e5 && !game.bell; i++) tick(game, 0.1);
  }

  test('the clock alone: time passes and nothing else of the period does, and the bell goes when it is due', () => {
    const game = newGame();
    finishAttendance(game);
    activateNow(game, 'steve', 20);
    const spawn = game.spawnTimer;
    for (let i = 0; i < 100; i++) runClock(game, 0.1);
    assert.ok(Math.abs(game.elapsed - 10) < 1e-6);
    assert.equal(game.students.steve.escalation, 20, 'nobody gets any worse');
    assert.equal(game.spawnTimer, spawn, 'and nobody starts');
    assert.equal(game.bell, null);
    for (let i = 0; i < 1e5 && !game.bell; i++) runClock(game, 0.5);
    assert.equal(game.bell, 'ringing');
    assert.equal(game.elapsed, TUNING.period);
    assert.equal(eventsOf(game, 'bell').length, 1);
    assert.equal(game.phase, 'lesson');
    // (rung, it waits for its answer like any other bell; and past it, it only keeps time)
    runClock(game, 5);
    assert.equal(game.elapsed, TUNING.period);
    stayOn(game);
    runClock(game, 5);
    assert.equal(game.elapsed, TUNING.period + 5);
    assert.equal(eventsOf(game, 'bell').length, 1);
    endPeriod(game);
    runClock(game, 5);
    assert.equal(game.elapsed, TUNING.period + 5, 'a period that is over has no clock');
  });

  test('when the time is up the bell rings once, the period is not over, and nothing moves until the teacher answers', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    activateNow(game, 'steve', 20);
    toTheBell(game);
    assert.equal(game.bell, 'ringing');
    assert.equal(game.phase, 'lesson');
    assert.equal(game.outcome, null);
    assert.equal(game.elapsed, TUNING.period);
    assert.equal(eventsOf(game, 'bell').length, 1);
    assert.equal(eventsOf(game, 'over').length, 0);
    const before = game.students.steve.escalation;
    for (let i = 0; i < 100; i++) tick(game, 1);
    assert.equal(game.elapsed, TUNING.period, 'the clock waits');
    assert.equal(game.students.steve.escalation, before, 'and so does the class');
    assert.equal(eventsOf(game, 'bell').length, 1);
  });

  test('there is no ending a period before its bell', () => {
    const game = newGame();
    finishAttendance(game);
    run(game, 10);
    assert.equal(endPeriod(game), false);
    assert.equal(stayOn(game), false);
    assert.equal(game.phase, 'lesson');
    assert.equal(game.bell, null);
  });

  test('"See period summary" at the bell: won with the roll taken, lost without it', () => {
    const taken = newGame();
    finishAttendance(taken);
    noSpawns(taken);
    toTheBell(taken);
    assert.deepEqual(verdict(taken), { won: true, reason: 'bell' });
    assert.equal(endPeriod(taken), true);
    assert.equal(taken.phase, 'over');
    assert.deepEqual(taken.outcome, { won: true, reason: 'bell' });
    assert.deepEqual(eventsOf(taken, 'over').map((e) => e.outcome), [{ won: true, reason: 'bell' }]);
    assert.equal(endPeriod(taken), false, 'it ends once');
    assert.equal(stayOn(taken), false, 'and there is no staying on in a period that is over');

    const untaken = newGame();
    noSpawns(untaken);
    untaken.tuning.throwChanceAttendance = 0;
    callFrom(untaken, 'steve');
    toTheBell(untaken);
    assert.equal(endPeriod(untaken), true);
    assert.deepEqual(untaken.outcome, { won: false, reason: 'attendance', unmarked: STUDENTS.length - 1 });
  });

  test('"Keep going": the same period runs on past the bell with no time limit, until the teacher ends it', () => {
    const game = newGame();
    finishAttendance(game);
    noSpawns(game);
    game.tuning.throwChanceLesson = 0;
    toTheBell(game);
    assert.equal(stayOn(game), true);
    assert.equal(game.bell, 'overtime');
    assert.equal(stayOn(game), false, 'asked once');
    activateNow(game, 'steve', 10);
    for (let i = 0; i < 4; i++) tick(game, 0.5);
    assert.ok(Math.abs(game.elapsed - (TUNING.period + 2)) < 1e-6, `the clock runs past the bell: ${game.elapsed}`);
    assert.ok(game.students.steve.escalation > 10, 'the class goes on as it was');
    assert.ok(help(game, 'steve'), 'and can be helped as before');
    // three more periods' worth of it, and still nothing has ended it
    for (let i = 0; i < TUNING.period * 3; i++) tick(game, 1);
    assert.equal(game.phase, 'lesson');
    assert.equal(eventsOf(game, 'bell').length, 1, 'the bell does not ring twice');
    assert.equal(eventsOf(game, 'over').length, 0);
    // ...and misbehaviour still starts by itself, no faster than it did at the bell
    game.spawnTimer = 0;
    tick(game, 0.1);
    assert.ok(game.roster.some((s) => game.students[s.id].active));
    assert.ok(game.spawnTimer > 0 && Number.isFinite(game.spawnTimer));
    assert.equal(game.spawnTimer, game.tuning.spawnIntervalStart - game.tuning.spawnIntervalShrink);

    // the summary is worked out from the period as it stands when it is asked for
    slap(game, 'dixieNormous');
    assert.equal(endPeriod(game), true);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
    assert.deepEqual(report(game).deductions.find((d) => d.kind === 'slaps'), { kind: 'slaps', count: 1, points: TUNING.report.slap });
  });

  test('a roll finished after the bell is a roll taken: the verdict is the one at the moment of asking', () => {
    const game = newGame();
    noSpawns(game);
    game.tuning.throwChanceAttendance = 0;
    toTheBell(game);
    assert.equal(game.phase, 'attendance');
    assert.deepEqual(verdict(game), { won: false, reason: 'attendance', unmarked: STUDENTS.length });
    stayOn(game);
    finishAttendance(game);
    assert.equal(game.phase, 'lesson');
    tick(game, 1);
    assert.deepEqual(verdict(game), { won: true, reason: 'bell' });
    endPeriod(game);
    assert.deepEqual(game.outcome, { won: true, reason: 'bell' });
  });
});

describe('messages', () => {
  test('two friends acting up together are announced once, not twice', () => {
    const game = newGame();
    game.spawnTimer = Infinity;
    for (const id of ['gabeIches', 'mikeOxlong']) {
      const st = game.students[id];
      st.active = true;
      st.activatedAt = 0;
    }
    run(game, 1);
    assert.equal(eventsOf(game, 'eggedOn').length, 1);
  });
});

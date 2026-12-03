import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// Line 3 of the phone (src/chief.js): Chief Sunfire, his horse, and his land acknowledgement.

const LINES = [
  'I am Chief Sunfire, of the Sunfire Nation. I ask you to hear me.',
  'We acknowledge that these mountains, and these rivers, are the land of my ancestors.',
  'It was taken from them. This valley. This town. This school.',
  'This classroom. Room 204. The parking lot, where the elk once stood.',
  'And the vending machine in the hall, which has taken more from us than we can say.',
  'We ask only that you remember. Thank you. Carry on.',
];

async function begin(page) {
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
    s.holdTime();
  });
  // (the frame that was already on its way plays, and from here on no time passes by itself)
  await hooks(page, (s) => s.advance(1));
}

const call = (page, line = 3) => hooks(page, (s, n) => { s.rules.phoneCall(s.game, n); s.fastForward(4.5); }, line);
const logLines = (page) => page.evaluate(() => [...document.querySelectorAll('#log div')].map((d) => d.textContent));

test('line 3: Chief Sunfire rides in at the door, acknowledges the land down to the vending machine while his horse eats off a desk, and rides out; the class is silent throughout', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await call(page);
  await expect(lastLog(page)).toHaveText('Hooves, in the corridor. Unhurried.');
  // (two of the class were up to something; one of them is out of her seat)
  await activate(page, 'steve', 55);
  await activate(page, 'mikeOxlong', 70);
  await hooks(page, (s) => {
    Object.assign(s.game.students.steve, { warnedHigh: true, eggedOnNoted: true });
    Object.assign(s.game.students.mikeOxlong, { up: true, warnedHigh: true, eggedOnNoted: true });
    s.stepStudents(0.1, 20);
  });
  expect(await hooks(page, (s) => s.world.students.mikeOxlong.position.y)).toBe(0); // (on her feet)

  // in at the door, on horseback, bent low under the frame; upright again once he is in
  await hooks(page, (s) => s.runVisit(() => s.chief().horse.z <= 6.25));
  const under = await hooks(page, (s) => ({ c: s.chief(), hoof: s.audio.state().loops.includes('hoof') }));
  expect(under.c).toMatchObject({ phase: 'in', via: 'door' });
  expect(under.c.horse.x).toBeCloseTo(-2.6, 5);
  expect(under.c.rider.lean).toBeGreaterThan(0.6);
  expect(under.hoof).toBe(true);
  await hooks(page, (s) => s.runVisit(() => s.chief().horse.z <= 3.4));
  expect(await hooks(page, (s) => s.chief().rider.lean)).toBe(0);
  expect(await logLines(page)).toContain('Chief Sunfire rides in at the door, bowing under the frame with great dignity.');

  // to the front, where the horse is turned to face the class, nose to a front-row desk
  await hooks(page, (s) => s.runVisit(() => s.chief().phase === 'speak'));
  const stood = await hooks(page, (s) => ({ c: s.chief(), desk: s.world.boxColliders.find((b) => Math.abs((b.minX + b.maxX) / 2 - s.chief().stand.x) < 0.01 && b.maxZ < -2) }));
  expect(stood.c.horse).toMatchObject({ x: stood.c.stand.x, z: stood.c.stand.z, yaw: 0 });
  expect(stood.c.desk).toBe('moeLester');
  expect(stood.desk.minZ - stood.c.stand.z).toBeGreaterThan(1.0);
  expect(stood.desk.minZ - stood.c.stand.z).toBeLessThan(1.4);
  expect(stood.c.horse.neck).toBeLessThan(-0.8);

  // six lines, each said aloud in a bubble over his head; and for as long as he speaks, a hush
  const items = await hooks(page, (s) => [...s.game.students.moeLester.items]);
  for (let i = 0; i < LINES.length; i++) {
    await hooks(page, (s, n) => s.runVisit(() => s.chief().said >= n), i + 1);
    const now = await hooks(page, (s) => ({
      shout: s.shout(), who: document.getElementById('shoutName').textContent, said: s.voice.lines().filter((l) => l.id === 'chief').map((l) => l.text),
      hushed: s.rules.hushed(s.game), c: s.chief(),
    }));
    expect(now.shout).toEqual({ id: 'chief', text: LINES[i] });
    expect(now.who).toBe('Chief Sunfire');
    expect(now.said).toEqual(LINES.slice(0, i + 1));
    expect(now.hushed, 'line ' + (i + 1)).toBe(true);
    expect(now.c.phase).toBe('speak');
    if (i === 1) {
      // the hush: nobody gets worse, nobody starts, and whoever is on their feet stands where they are
      const still = await hooks(page, (s) => {
        const at = () => ({ x: s.world.students.mikeOxlong.position.x, z: s.world.students.mikeOxlong.position.z });
        const before = { steve: s.game.students.steve.escalation, mike: s.game.students.mikeOxlong.escalation, at: at(), active: s.game.roster.filter((r) => s.game.students[r.id].active).length };
        s.game.spawnTimer = 0.2;
        for (let k = 0; k < 20; k++) { s.rules.tick(s.game, 0.1, {}); s.stepStudents(0.1, 1); }
        const after = { steve: s.game.students.steve.escalation, mike: s.game.students.mikeOxlong.escalation, at: at(), active: s.game.roster.filter((r) => s.game.students[r.id].active).length };
        s.game.spawnTimer = Infinity;
        return { before, after };
      });
      expect(still.after).toEqual(still.before);
      // (and the horse has not yet lost interest)
      expect(now.c.ate).toBeUndefined();
    }
  }
  // meanwhile the horse has had its head down on the desk in front of it, and something is gone from it
  const ate = await hooks(page, (s) => ({ c: s.chief(), items: [...s.game.students.moeLester.items] }));
  expect(items).toContain(ate.c.ate);
  expect(ate.items).toEqual(items.filter((item) => item !== ate.c.ate));
  const eaten = (await logLines(page)).find((line) => line.startsWith('His horse is not listening.'));
  expect(eaten).toMatch(/^His horse is not listening\. It eats an? [a-z ]+ off Moe Lester’s desk\.$/);
  // (and its head is up again by his last line)
  expect(ate.c.horse.neck).toBeLessThan(-0.8);
  // no sombreros in the room, so none come off
  expect(await logLines(page)).not.toContain('The class takes its sombreros off.');

  // a nod to the teacher, wherever they are standing
  await hooks(page, (s) => { s.player.x = -2.2; s.player.z = -2.4; });
  await hooks(page, (s) => s.runVisit(() => s.chief().phase === 'nod'));
  await hooks(page, (s) => s.runVisit((t) => t >= 0.85));
  const nod = await hooks(page, (s) => s.chief());
  expect(nod.rider.nod).toBeGreaterThan(0.25);
  expect(nod.rider.look).toBeLessThan(-0.6); // (his head turned toward them, as far as a neck goes)

  // and out the way he came; the room stays quiet a little after
  await hooks(page, (s) => s.runVisit(() => s.chief().phase === 'out'));
  await expect(lastLog(page)).toHaveText('He nods to you, once, and rides out. Nobody says anything for a while.');
  await hooks(page, (s) => s.runVisit());
  const end = await hooks(page, (s) => ({ c: s.chief(), phone: s.game.phone, left: s.game.hushUntil - s.game.elapsed, after: s.tuning.hushAfter }));
  expect(end.c).toMatchObject({ phase: 'gone', said: 6, horse: { visible: false } });
  expect(end.c.horse.x).toBeCloseTo(-2.6, 5);
  expect(end.phone).toEqual({ called: [3], ringing: null, visit: null });
  // (the rules' clock has not run since his last word: all of the hush that follows it is still to come)
  expect(end.left).toBeCloseTo(end.after, 5);
  // then it is a class again
  const again = await hooks(page, (s) => { for (let k = 0; k < 80; k++) s.rules.tick(s.game, 0.1, {}); return { hushed: s.rules.hushed(s.game), steve: s.game.students.steve.escalation }; });
  expect(again.hushed).toBe(false);
  expect(again.steve).toBeGreaterThan(55);
});

test('with a hole in the wall he comes in by that, and a class in sombreros takes them off for him', async ({ page }) => {
  test.setTimeout(240_000);
  // (the other two lines have been seen before, on this browser: they can be cut short)
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ speaker: 1, food: 1 })));
  await begin(page);
  for (const line of [1, 2]) {
    await call(page, line);
    await hooks(page, (s) => s.runVisit((t) => t >= 0.3));
    await page.keyboard.press('n');
    await expect(lastLog(page)).toHaveText('You wave them off. They take it well.');
    await hooks(page, async (s) => { await s.advance(0); await s.advance(0); });
    expect(await hooks(page, (s) => s.game.phone.visit)).toBe(null);
  }
  expect(await hooks(page, (s) => ({ hole: s.breach().open, hats: s.fiesta().sombreros.length, off: s.fiesta().off }))).toEqual({ hole: true, hats: 8, off: false });
  // (the speaker has gone: the hole he left is taped off)
  expect(await hooks(page, (s) => s.breach().tapeShown)).toBe(true);

  await call(page);
  await hooks(page, (s) => s.runVisit(() => s.chief().horse.z <= 6.25));
  const through = await hooks(page, (s) => ({ c: s.chief(), b: s.breach() }));
  expect(through.c.via).toBe('breach');
  // (a horse does not stop for caution tape: it is down while he is in the room)
  expect(through.b).toMatchObject({ taped: true, tapeShown: false });
  expect(through.c.horse.x).toBeGreaterThan(through.b.x0 + 0.5);
  expect(through.c.horse.x).toBeLessThan(through.b.x1 - 0.5);
  expect(through.c.rider.lean).toBeGreaterThan(0.6); // (under the top of it)
  await hooks(page, (s) => s.runVisit(() => s.chief().horse.z <= 4));
  expect(await logLines(page)).toContain('Chief Sunfire rides in through the hole in the wall, as if it had been made for him.');

  // his first word, and every sombrero in the class is off
  await hooks(page, (s) => s.runVisit(() => s.chief().said >= 1));
  await expect(lastLog(page)).toHaveText('The class takes its sombreros off.');
  const off = await hooks(page, (s) => ({ c: s.chief(), f: s.fiesta(), shown: Object.values(s.world.students).filter((g) => g.getObjectByName('sombrero').visible).length }));
  expect(off).toMatchObject({ c: { doffed: true }, f: { off: true }, shown: 0 });
  expect(off.f.sombreros).toHaveLength(8);

  // and when he has gone, on again; out by the hole
  await hooks(page, (s) => s.runVisit());
  const end = await hooks(page, (s) => ({ c: s.chief(), f: s.fiesta(), shown: Object.values(s.world.students).filter((g) => g.getObjectByName('sombrero').visible).length, b: s.breach() }));
  expect(end.c).toMatchObject({ phase: 'gone', said: 6, doffed: false, horse: { visible: false } });
  // ...and the tape is back up behind him
  expect(end.b).toMatchObject({ taped: true, tapeShown: true });
  expect(end.c.horse.x).toBeGreaterThan(end.b.x0);
  expect(end.c.horse.x).toBeLessThan(end.b.x1);
  expect(end).toMatchObject({ f: { off: false }, shown: 8 });
});

test('asked to go before he has done, he goes, and the room is quiet behind him all the same', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ chief: 1 })));
  await begin(page);
  await call(page);
  await expect(lastLog(page)).toHaveText('You have seen this one before: N sends them on their way.');
  await hooks(page, (s) => s.runVisit(() => s.chief().said >= 2));
  await page.keyboard.press('n');
  const cut = await hooks(page, async (s) => {
    await s.advance(0);
    await s.advance(0);
    return { c: s.chief(), phone: s.game.phone, hushed: s.rules.hushed(s.game), left: s.game.hushUntil - s.game.elapsed, after: s.tuning.hushAfter };
  });
  expect(cut.c).toMatchObject({ phase: 'gone', horse: { visible: false } });
  expect(cut.phone).toEqual({ called: [3], ringing: null, visit: null });
  expect(cut.hushed).toBe(true);
  expect(cut.left).toBeCloseTo(cut.after, 5);
});

// (played in real time, with the recordings that ship: about a minute)
test('he finishes saying each line before he starts the next, however long the recording of it runs, and the room stays quiet for all of it', async ({ page }) => {
  test.setTimeout(300_000);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
  });
  // how long each of his recordings runs: every one of them longer than the time a line is given
  const lengths = await page.evaluate(async (n) => {
    const ctx = new AudioContext();
    const out = [];
    for (let i = 0; i < n; i++) {
      const data = await (await fetch(`assets/voices/en/chief/lines.${i}.mp3`)).arrayBuffer();
      out.push((await ctx.decodeAudioData(data)).duration);
    }
    await ctx.close();
    return out;
  }, LINES.length);
  for (const length of lengths) expect(length).toBeGreaterThan(3.9);

  await call(page);
  await hooks(page, (s) => s.runVisit(() => s.chief().phase === 'speak'));
  // from here nothing is wound on: he speaks at his own pace, and is timed
  const heard = await page.evaluate(() => new Promise((resolve) => {
    const s = window.__substitute;
    /** @type {number[]} */
    const at = [];
    let quiet = true;
    const timer = setInterval(() => {
      const mine = s.voice.lines().filter((l) => l.id === 'chief');
      while (at.length < mine.length) at.push(performance.now() / 1000);
      if (s.chief().phase !== 'speak') {
        clearInterval(timer);
        resolve({ at, end: performance.now() / 1000, sources: mine.map((l) => l.source), quiet });
      } else if (at.length && !s.rules.hushed(s.game)) quiet = false; // (from his first word)
    }, 20);
  }));
  expect(heard.sources).toEqual(LINES.map(() => 'file'));
  expect(heard.quiet).toBe(true);
  const ends = [...heard.at.slice(1), heard.end];
  for (let i = 0; i < LINES.length; i++) {
    const took = ends[i] - heard.at[i];
    expect(took, `line ${i + 1} was given ${took.toFixed(2)} s of the ${lengths[i].toFixed(2)} s it runs`).toBeGreaterThan(lengths[i] - 0.2);
    expect(took, `line ${i + 1} was waited on for ${took.toFixed(2)} s, and runs ${lengths[i].toFixed(2)} s`).toBeLessThan(lengths[i] + 2.5);
  }
});

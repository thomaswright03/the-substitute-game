import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, lastLog, noShippedVoices, openGame, startRound } from './helpers.js';

// Line 3 of the phone (src/chief.js): Chief Sunfire, his horse, the start of his land
// acknowledgement, and the boy who puts a hand up in the middle of it (the scene is the owner's).

// as much of the acknowledgement as he gets to
const LINES = [
  'I am Chief Sunfire, of the Sunfire Nation. I ask you to hear me.',
  'We acknowledge that these mountains, and these rivers, are the land of my ancestors.',
];
const REPLIES = [
  'Oh, um, sure, what’s your question?',
  'Of course not.',
  'Oh shit, I remember Samantha, she had the big ol’..... never mind...... no, I’ve never met a Samantha. I gotta run.',
];
const SON = ['Are... are you my dad?', 'Did you know my mom? Samantha? I think you guys went to high school together.', 'Get back here!'];
// The scene, once he has broken off: who speaks, and what they say.
const SCENE = [['chief', REPLIES[0]], ['moeLester', SON[0]], ['chief', REPLIES[1]], ['moeLester', SON[1]], ['chief', REPLIES[2]]];
const FLEES = 'Chief Sunfire rides out a good deal faster than he rode in, with one finger up behind him.';

// (none of the recordings that ship are found, unless a test says so: every line is then given
// exactly the time the scene allows it, and is the fallback voice's)
async function begin(page) {
  await fakeSpeech(page);
  await noShippedVoices(page);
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

test('line 3: Chief Sunfire rides in at the door and begins his land acknowledgement; a boy asks whether he is his father, and he rides out with one finger up; the class is silent throughout, and his horse eats off a desk', async ({ page }) => {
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

  // two lines of it, each said aloud in a bubble over his head; and for as long as he speaks, a hush
  const items = await hooks(page, (s) => [...s.game.students.moeLester.items]);
  const seat = await hooks(page, (s) => ({ x: s.world.students.moeLester.position.x, z: s.world.students.moeLester.position.z }));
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
    expect(now.c).toMatchObject({ phase: 'speak', asker: null, asked: 0, fled: false, finger: false });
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

  // a little way into his second line (1.7 s: about eight seconds after his first word, as his
  // recordings run), a boy in the front row puts his hand up: Moe Lester, whose scene it is
  const raised = await hooks(page, async (s) => {
    const took = s.runVisit(() => s.chief().asker !== null);
    await s.advance(50);
    return { took, c: s.chief(), shout: s.shout(), arm: s.world.students.moeLester.getObjectByName('UpperArmR').rotation.x };
  });
  expect(raised.took).toBeGreaterThan(1.6);
  expect(raised.took).toBeLessThan(1.85);
  expect(raised.c).toMatchObject({ phase: 'speak', asker: 'moeLester', said: 2 });
  expect(raised.arm).toBeLessThan(-2.5); // (straight up)
  // (he has not seen it yet: he is still acknowledging)
  expect(raised.shout).toEqual({ id: 'chief', text: LINES[1] });

  // then he sees it, and breaks off where he is: the rest of the acknowledgement is never said
  const broke = await hooks(page, (s) => ({ took: s.runVisit(() => s.chief().phase === 'asked'), c: s.chief() }));
  expect(broke.took).toBeGreaterThan(0.9);
  expect(broke.took).toBeLessThan(1.3);
  // ...and the scene, a line at a time, each in a bubble over the head of whoever says it
  let chiefSaid = LINES.length, sonSaid = 0;
  for (const [who, text] of SCENE) {
    if (who === 'chief') chiefSaid++;
    else sonSaid++;
    await hooks(page, (s, want) => s.runVisit(() => s.chief().said >= want.chief && s.chief().asked >= want.son), { chief: chiefSaid, son: sonSaid });
    const now = await hooks(page, (s) => ({
      shout: s.shout(), who: document.getElementById('shoutName').textContent, hushed: s.rules.hushed(s.game), c: s.chief(),
      heard: s.voice.lines().filter((l) => l.id === 'chief' || l.id === 'moeLester').map((l) => l.text),
    }));
    expect(now.shout).toEqual({ id: who, text });
    expect(now.who).toBe(who === 'chief' ? 'Chief Sunfire' : 'Moe Lester');
    expect(now.heard[now.heard.length - 1]).toBe(text);
    expect(now.hushed, text).toBe(true);
    expect(now.c).toMatchObject({ phase: 'asked', said: chiefSaid, asked: sonSaid, fled: false, finger: false });
    // (he looks down at the boy for as long as it lasts: the boy is straight in front of him)
    expect(now.c.rider.nod).toBeCloseTo(0.22, 5);
    expect(now.c.rider.look).toBeCloseTo(0, 1);
  }
  // every word of it was said, in order, and nothing else was (none of the old speech's four other lines)
  const heard = await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'chief' || l.id === 'moeLester').map((l) => l.text));
  expect(heard).toEqual([...LINES, ...SCENE.map(([, text]) => text)]);

  // meanwhile the horse has had its head down on the desk in front of it (the boy's), and something is gone from it
  const ate = await hooks(page, (s) => ({ c: s.chief(), items: [...s.game.students.moeLester.items] }));
  expect(items).toContain(ate.c.ate);
  expect(ate.items).toEqual(items.filter((item) => item !== ate.c.ate));
  const eaten = (await logLines(page)).find((line) => line.startsWith('His horse is not listening.'));
  expect(eaten).toMatch(/^His horse is not listening\. It eats an? [a-z ]+ off Moe Lester’s desk\.$/);
  // no sombreros in the room, so none come off
  expect(await logLines(page)).not.toContain('The class takes its sombreros off.');

  // he has to run: out the way he came, quicker than he came in, with one finger up; and the
  // boy, who stays in his seat, turns round in it and shouts after him
  await hooks(page, (s) => s.runVisit(() => s.chief().phase === 'out'));
  await expect(lastLog(page)).toHaveText(FLEES);
  const fled = await hooks(page, async (s) => {
    const from = { x: s.chief().horse.x, z: s.chief().horse.z, neck: s.chief().horse.neck };
    await s.advance(200);
    await s.advance(200);
    const g = s.world.students.moeLester, wrist = g.getObjectByName('WristL').getWorldPosition(g.position.clone());
    return {
      from, c: s.chief(), shout: s.shout(), who: document.getElementById('shoutName').textContent, st: s.game.students.moeLester,
      at: { x: g.position.x, z: g.position.z }, twist: g.getObjectByName('Spine').rotation.y, wrist: { x: wrist.x, z: wrist.z },
      last: s.voice.lines().filter((l) => l.id === 'moeLester').map((l) => l.text),
    };
  });
  expect(fled.shout).toEqual({ id: 'moeLester', text: SON[2] });
  expect(fled.who).toBe('Moe Lester');
  expect(fled.last).toEqual(SON);
  expect(fled.c).toMatchObject({ phase: 'out', said: 5, asked: 3, fled: true, finger: true });
  expect(fled.c.rider.arm).toBeLessThan(-2.5); // (his right arm, straight up)
  expect(fled.from.neck).toBeLessThan(-0.8); // (the horse's head was up again before it was asked to move)
  // (0.4 s at a canter: further than a trot would have taken him)
  expect(Math.hypot(fled.c.horse.x - fled.from.x, fled.c.horse.z - fled.from.z)).toBeGreaterThan(1.5);
  // the boy: still in his seat, and still in the class; round over his left shoulder (the side
  // the chief is leaving by), with that arm flung out behind him
  expect(fled.at).toEqual(seat);
  expect(fled.st).toMatchObject({ removed: false, up: false });
  expect(fled.twist).toBeGreaterThan(1.0);
  expect(fled.wrist.x).toBeLessThan(seat.x - 0.2);
  expect(fled.wrist.z).toBeGreaterThan(seat.z + 0.2);

  // and out; the room stays quiet a little after
  await hooks(page, (s) => s.runVisit());
  const end = await hooks(page, (s) => ({ c: s.chief(), phone: s.game.phone, left: s.game.hushUntil - s.game.elapsed, after: s.tuning.hushAfter, hushed: s.rules.hushed(s.game) }));
  expect(end.c).toMatchObject({ phase: 'gone', said: 5, asked: 3, finger: false, horse: { visible: false } });
  expect(end.c.horse.x).toBeCloseTo(-2.6, 5);
  expect(end.phone).toEqual({ called: [3], ringing: null, visit: null });
  // (the rules' clock has run for less than half a second since his last word: nearly all of the hush that follows it is still to come)
  expect(end.hushed).toBe(true);
  expect(end.left).toBeGreaterThan(end.after - 0.5);
  expect(end.left).toBeLessThanOrEqual(end.after);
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
  // (he went the same way as ever: asked, and in a hurry)
  expect(end.c).toMatchObject({ phase: 'gone', said: 5, asked: 3, asker: 'moeLester', fled: true, doffed: false, horse: { visible: false } });
  expect(await logLines(page)).toContain(FLEES);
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

test('with Moe Lester out of the room the next boy has the question, in the placeholder voice; with nobody to ask it, he says his two lines, nods to the teacher and rides out', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  // Moe Lester has been sent to the office
  await hooks(page, (s) => { s.game.students.moeLester.removed = true; s.world.students.moeLester.visible = false; });
  await call(page);
  await hooks(page, (s) => s.runVisit(() => s.chief().asker !== null));
  expect(await hooks(page, (s) => s.chief().asker)).toBe('hughJass');
  await hooks(page, (s) => s.runVisit(() => s.chief().phase === 'out'));
  const fled = await hooks(page, (s) => ({ c: s.chief(), shout: s.shout(), who: document.getElementById('shoutName').textContent, said: s.voice.lines().filter((l) => l.id === 'hughJass') }));
  expect(fled.c).toMatchObject({ said: 5, asked: 3, fled: true });
  expect(fled.shout).toEqual({ id: 'hughJass', text: SON[2] });
  expect(fled.who).toBe('Hugh Jass');
  expect(fled.said.map((l) => l.text)).toEqual(SON);
  expect(fled.said.map((l) => l.source)).toEqual(['speech', 'speech', 'speech']);
  await hooks(page, (s) => s.runVisit());
  expect(await hooks(page, (s) => s.chief().phase)).toBe('gone');
});

test('with nobody in the room to ask, he says his two lines, nods to the teacher and rides out', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await hooks(page, (s) => { for (const r of s.game.roster) { s.game.students[r.id].removed = true; s.world.students[r.id].visible = false; } });
  await call(page);
  await hooks(page, (s) => s.runVisit(() => s.chief().said >= 2));
  // a nod to the teacher, wherever they are standing
  await hooks(page, (s) => { s.player.x = -2.2; s.player.z = -2.4; });
  const spoke = await hooks(page, (s) => ({ took: s.runVisit(() => s.chief().phase === 'nod'), c: s.chief(), left: s.game.hushUntil - s.game.elapsed, after: s.tuning.hushAfter }));
  // (the whole of his second line: nothing cut it short)
  expect(spoke.took).toBeGreaterThan(3.8);
  expect(spoke.c).toMatchObject({ said: 2, asker: null, asked: 0, fled: false });
  expect(spoke.left).toBeCloseTo(spoke.after, 5);
  await hooks(page, (s) => s.runVisit((t) => t >= 0.85));
  const nod = await hooks(page, (s) => s.chief());
  expect(nod.rider.nod).toBeGreaterThan(0.25);
  expect(nod.rider.look).toBeLessThan(-0.6); // (his head turned toward them, as far as a neck goes)
  await hooks(page, (s) => s.runVisit(() => s.chief().phase === 'out'));
  await expect(lastLog(page)).toHaveText('He nods to you, once, and rides out. Nobody says anything for a while.');
  // (at a trot, with both hands on the reins)
  await hooks(page, (s) => s.runVisit((t) => t >= 0.2));
  expect(await hooks(page, (s) => s.chief())).toMatchObject({ phase: 'out', fled: false, finger: false });
  await hooks(page, (s) => s.runVisit());
  const end = await hooks(page, (s) => ({ c: s.chief(), said: s.voice.lines().filter((l) => l.id === 'chief').map((l) => l.text), log: [...document.querySelectorAll('#log div')].map((d) => d.textContent) }));
  expect(end.c).toMatchObject({ phase: 'gone', said: 2, horse: { visible: false } });
  expect(end.said).toEqual(LINES);
  expect(end.log).not.toContain(FLEES);
});

// (played in real time, with the recordings that ship: about half a minute. His first two lines
// are recorded; what he says to the boy, and what the boy says, are not yet, and are the
// fallback voice's, which a test gives no length: each is given the time the scene allows it)
test('he says his first line out however long the recording of it runs, the hand goes up about eight seconds in and cuts his second line short, and the room stays quiet for all of it', async ({ page }) => {
  test.setTimeout(300_000);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
  });
  // how long each of his recordings runs: both of them longer than the time a line is given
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
  // from here nothing is wound on: they speak at their own pace, and are timed
  const heard = await page.evaluate(() => new Promise((resolve) => {
    const s = window.__substitute;
    /** @type {number[]} */
    const at = [];
    let quiet = true, hand = 0;
    // (the visit's clock takes a quarter of a second from a frame and no more: on a machine too
    // busy to draw four frames a second everything in it takes that much longer, and `slow` is
    // by how much, in seconds)
    let slow = 0, last = performance.now(), going = true;
    const frame = () => {
      const now = performance.now();
      slow += Math.max(0, (now - last) / 1000 - 0.25);
      last = now;
      if (going) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const timer = setInterval(() => {
      const now = performance.now() / 1000;
      const said = s.voice.lines().filter((l) => l.id === 'chief' || l.id === 'moeLester');
      while (at.length < said.length) at.push(now);
      if (!hand && s.chief().asker) hand = now;
      if (s.chief().phase === 'out' || s.chief().phase === 'gone') {
        clearInterval(timer);
        going = false;
        resolve({ at, hand, end: now, said: said.map((l) => ({ id: l.id, text: l.text, source: l.source })), quiet, slow });
      } else if (at.length && !s.rules.hushed(s.game)) quiet = false; // (from his first word)
    }, 20);
  }));
  expect(heard.said.map((l) => l.text)).toEqual([...LINES, ...SCENE.map(([, text]) => text), SON[2]]);
  expect(heard.said.map((l) => l.source).slice(0, 2)).toEqual(['file', 'file']);
  expect(heard.quiet).toBe(true);
  // his first line was said to its end before his second began...
  const first = heard.at[1] - heard.at[0];
  expect(first, `line 1 was given ${first.toFixed(2)} s of the ${lengths[0].toFixed(2)} s it runs`).toBeGreaterThan(lengths[0] - 0.2);
  expect(first).toBeLessThan(lengths[0] + 2.5 + heard.slow);
  // ...the hand went up about eight seconds after his first word...
  expect(heard.hand - heard.at[0]).toBeGreaterThan(7.5);
  expect(heard.hand - heard.at[0]).toBeLessThan(10.5 + heard.slow);
  // ...and his second line was cut off in the middle (2.9 s in, of the 6.7 s it runs) by his own "what's your question?"
  const second = heard.at[2] - heard.at[1];
  expect(second).toBeGreaterThan(2.7);
  expect(second).toBeLessThan(lengths[1] - 1 + heard.slow);
  // after that nobody talks over anybody: each line of the scene has at least the time it was given
  const given = [2.6, 2.3, 1.8, 5.0, 7.1];
  for (let i = 0; i < given.length; i++) {
    const took = (i + 3 < heard.at.length ? heard.at[i + 3] : heard.end) - heard.at[i + 2];
    expect(took, `“${heard.said[i + 2].text}” was given ${took.toFixed(2)} s`).toBeGreaterThan(given[i] - 0.25);
    expect(took).toBeLessThan(given[i] + 2.5 + heard.slow);
  }
});

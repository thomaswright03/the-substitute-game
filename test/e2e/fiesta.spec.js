import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, noShippedVoices, openGame, startRound } from './helpers.js';

// Line 2 of the phone (src/fiesta.js): "Order food". A mariachi band, three caterers with a
// buffet, and a man with a sombrero for every head in the room.

async function begin(page) {
  // (these tests wind the visit on by its own clock, which a recording would not keep up with:
  // each of their lines waits for the one before it to be said, and a recording is said in real
  // time. The test at the foot of the file plays the recordings, at their own pace)
  await noShippedVoices(page);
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

const call = (page) => hooks(page, (s) => { s.rules.phoneCall(s.game, 2); s.fastForward(4.5); });
const logLines = (page) => page.evaluate(() => [...document.querySelectorAll('#log div')].map((d) => d.textContent));

test('line 2: a mariachi band, a whole buffet and a sombrero for every head turn up, set up, and go; the buffet and the sombreros stay', async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  // (one of the class has already been taken away: there is no head there to put a hat on)
  await hooks(page, (s) => { s.game.students.hughJass.removed = true; s.stepStudents(0.05, 1); });
  await call(page);
  await activate(page, 'steve', 80);
  await hooks(page, (s) => Object.assign(s.game.students.steve, { up: true, warnedHigh: true, eggedOnNoted: true }));

  // at once: the band is coming in at the door, playing
  await hooks(page, (s) => s.runVisit((t) => t >= 0.9));
  const first = await hooks(page, (s) => ({ f: s.fiesta(), loop: s.loop('mariachi'), steve: s.game.students.steve.escalation, cheer: s.tuning.bandCheer }));
  expect(first.f.people.map((p) => p.role)).toEqual(['trumpet', 'violin', 'guitar', 'guitarron', 'caterer', 'caterer', 'caterer', 'hats']);
  expect(first.f.people.slice(0, 3).every((p) => p.visible)).toBe(true);
  expect(first.loop.gain).toBeGreaterThan(0);
  expect(first.steve).toBeCloseTo(80 - first.cheer, 5);
  expect(await logLines(page)).toContain('A trumpet in the corridor. Then all of it: a mariachi band comes in at the door, playing.');

  // the band lines up along the wall by the cubbies, backs to it; the tables go down along the windows
  await hooks(page, (s) => s.runVisit(() => s.fiesta().tables.every((t) => t.visible && t.y === 0)));
  const mid = await hooks(page, (s) => s.fiesta());
  for (const p of mid.people.slice(0, 4)) expect(p).toMatchObject({ doing: 'work', x: -3.5, yaw: Math.PI / 2 });
  expect(mid.people.slice(0, 4).map((p) => p.z)).toEqual([1.5, 2.25, 3, 3.75]);
  expect(mid.tables.map((t) => [t.x, t.z, t.solid])).toEqual([[3.9, 1.3, true], [3.9, 2.4, true], [3.9, 3.5, true]]);
  // (they stand clear of everything else the teacher walks round)
  const boxes = await hooks(page, (s) => s.world.boxColliders.map((b) => ({ ...b })));
  const tables = boxes.filter((b) => b.top === 0.76 && b.minX > 3);
  expect(tables).toHaveLength(3);
  for (const table of tables) {
    for (const other of boxes) {
      if (tables.includes(other)) continue;
      expect(table.maxX <= other.minX || other.maxX <= table.minX || table.maxZ <= other.minZ || other.maxZ <= table.minZ, JSON.stringify(other)).toBe(true);
    }
    expect(table.maxZ).toBeLessThan(4.05); // short of the principal's corner
    expect(table.minZ).toBeGreaterThan(0.6); // behind the back row
  }

  // and then everybody has gone again: in well under half a minute
  const took = await hooks(page, (s) => s.runVisit());
  const end = await hooks(page, (s) => ({
    f: s.fiesta(), phone: s.game.phone, loop: s.loop('mariachi'), steve: s.game.students.steve.escalation, buffet: s.game.buffet.open,
    said: s.voice.lines().filter((l) => l.id === 'hatMan' || l.id === 'caterer').map((l) => [l.id, l.text]),
    cheer: s.tuning.bandCheer + s.tuning.buffetCheer,
  }));
  expect(end.f.t).toBeLessThan(20);
  expect(took).toBeLessThan(20);
  expect(end.f.people.every((p) => p.doing === 'gone' && !p.visible)).toBe(true);
  expect(end.phone).toEqual({ called: [2], ringing: null, visit: null });
  expect(end.loop).toBe(null);
  // the buffet: every table, everything on every table, and the piñata over it
  expect(end.f.tables.every((t) => t.visible && t.solid && t.dishes === t.of && t.of >= 4)).toBe(true);
  expect(end.f).toMatchObject({ laid: true, pinata: true, flying: 0 });
  expect(end.buffet).toBe(true);
  // a sombrero on every head that was there, on top of whatever was on it already
  expect([...end.f.sombreros].sort()).toEqual(['benDover', 'dixieNormous', 'gabeIches', 'mikeHunt', 'mikeOxlong', 'moeLester', 'steve']);
  const worn = await hooks(page, (s) => ['benDover', 'dixieNormous', 'gabeIches', 'mikeHunt', 'mikeOxlong', 'moeLester', 'steve', 'hughJass'].map((id) => {
    const g = s.world.students[id];
    const hat = g.getObjectByName('sombrero');
    if (!hat) return { id, hat: false };
    g.updateMatrixWorld(true);
    const at = hat.getWorldPosition(new s.THREE.Vector3());
    const head = g.userData.parts.headMark.getWorldPosition(new s.THREE.Vector3());
    return { id, hat: true, above: at.y - head.y, off: Math.hypot(at.x - head.x, at.z - head.z), visible: hat.visible };
  }));
  for (const w of worn) {
    if (w.id === 'hughJass') { expect(w.hat).toBe(false); continue; }
    expect(w, w.id).toMatchObject({ hat: true, visible: true });
    expect(w.above, w.id).toBeGreaterThan(0.05);
    expect(w.above, w.id).toBeLessThan(0.4);
    expect(w.off, w.id).toBeLessThan(0.12);
  }
  // ...the teacher's too: its brim shows along the top of their view
  expect(end.f.teacher).toBe(true);
  const brim = await hooks(page, async (s) => {
    await s.advance(200);
    await s.advance(200);
    const b = s.camera.getObjectByName('teacherSombrero');
    return { visible: b.visible, y: b.position.y, parent: b.parent === s.camera };
  });
  expect(brim.visible && brim.parent).toBe(true);
  expect(brim.y).toBeGreaterThan(0.2);
  expect(brim.y).toBeLessThan(0.3);
  // two of them had something to say
  expect(end.said).toEqual(expect.arrayContaining([['hatMan', 'And one for the teacher!'], ['caterer', 'All yours. Enjoy!']]));
  expect(end.steve).toBeCloseTo(80 - end.cheer, 5);
  expect(await logLines(page)).toEqual(expect.arrayContaining([
    'Three caterers follow, each with a table over their head. They have done this before.',
    'And a man under a tower of sombreros: one for every head in the room.',
    'You are wearing a sombrero now.',
    'The buffet is laid: hot trays, tortillas, a salsa bar, a piñata. For one phone call.',
    'All done. They wave, and they go. The buffet stays, and so do the sombreros.',
  ]));

  // from now on the class is up at the buffet a few at a time, and back again
  await hooks(page, (s) => { s.game.students.steve.active = false; s.game.students.steve.escalation = 0; });
  const grazing = await hooks(page, (s) => {
    const seen = new Set();
    let most = 0, there = 0;
    for (let i = 0; i < 300; i++) {
      s.rules.tick(s.game, 0.1, {});
      s.stepStudents(0.1, 1);
      const up = s.game.roster.filter((r) => s.rules.grazing(s.game, r.id)).map((r) => r.id);
      for (const id of up) seen.add(id);
      most = Math.max(most, up.length);
      there = Math.max(there, up.filter((id) => s.atBuffet(id)).length);
    }
    return { seen: [...seen], most, there, atOnce: s.tuning.buffetAtOnce };
  });
  expect(grazing.most).toBe(grazing.atOnce);
  expect(grazing.there).toBeGreaterThanOrEqual(2);
  expect(grazing.seen.length).toBeGreaterThanOrEqual(4);
  expect(grazing.seen).not.toContain('hughJass');
  await hooks(page, (s) => s.advance(0));
  expect(await logLines(page)).toContain('The class has found the buffet. A few at a time, they are out of their seats.');

  // a new period: nothing of it is left
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused && window.__substitute.game.elapsed < 1);
  const fresh = await hooks(page, async (s) => {
    await s.advance(0);
    return { f: s.fiesta(), brim: s.camera.getObjectByName('teacherSombrero').visible, hats: Object.values(s.world.students).filter((g) => g.getObjectByName('sombrero')).length, buffet: s.game.buffet.open };
  });
  expect(fresh.f).toMatchObject({ pinata: false, sombreros: [], teacher: false });
  expect(fresh.f.tables.every((t) => !t.visible && !t.solid)).toBe(true);
  expect(fresh).toMatchObject({ brim: false, hats: 0, buffet: false });
});

test('cut short, everything they came to do is done all the same; and the music stops with the period', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ food: 1 })));
  await begin(page);
  await call(page);
  await activate(page, 'steve', 80);
  await hooks(page, (s) => Object.assign(s.game.students.steve, { up: true, warnedHigh: true, eggedOnNoted: true }));
  await hooks(page, (s) => s.runVisit((t) => t >= 2));
  expect(await hooks(page, (s) => s.loop('mariachi').gain)).toBeGreaterThan(0);
  await page.keyboard.press('n');
  const cut = await hooks(page, async (s) => {
    await s.advance(0);
    await s.advance(0);
    return { f: s.fiesta(), phone: s.game.phone, loop: s.loop('mariachi'), steve: s.game.students.steve.escalation, buffet: s.game.buffet.open, cheer: s.tuning.bandCheer + s.tuning.buffetCheer };
  });
  expect(cut.f.people.every((p) => p.doing === 'gone' && !p.visible)).toBe(true);
  expect(cut.f.tables.every((t) => t.visible && t.solid && t.dishes === t.of && t.y === 0)).toBe(true);
  expect(cut.f).toMatchObject({ laid: true, pinata: true, teacher: true, flying: 0 });
  expect(cut.f.sombreros).toHaveLength(8);
  expect(cut).toMatchObject({ phone: { called: [2], ringing: null, visit: null }, loop: null, buffet: true });
  expect(cut.steve).toBeCloseTo(80 - cut.cheer, 5);
});

test('a period that ends with the band still in the room takes the music with it', async ({ page }) => {
  await begin(page);
  await call(page);
  await hooks(page, (s) => s.runVisit((t) => t >= 3));
  expect(await hooks(page, (s) => s.loop('mariachi').gain)).toBeGreaterThan(0);
  await hooks(page, (s) => { s.game.elapsed = s.game.tuning.period - 0.05; s.fastForward(1); });
  await expect(page.locator('#endOverlay')).toBeVisible();
  expect(await hooks(page, async (s) => { await s.advance(0); await s.advance(0); return s.loop('mariachi'); })).toBe(null);
});

test('whoever eats from the buffet pays for it: gas, a line about it now and then, and a haze that an open window clears', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => localStorage.setItem('substitute.visitsSeen', JSON.stringify({ food: 1, hypnotist: 1 })));
  await begin(page);
  await call(page);
  await hooks(page, (s) => s.runVisit((t) => t >= 0.3));
  await page.keyboard.press('n');
  await hooks(page, async (s) => { await s.advance(0); await s.advance(0); });
  expect(await hooks(page, (s) => ({ open: s.game.buffet.open, gas: s.gas().affected, tally: s.game.tally.gassed }))).toEqual({ open: true, gas: [], tally: 0 });

  // the first of the class to reach the tables eats; nobody who has not been up has anything coming
  const first = await hooks(page, async (s) => {
    for (let i = 0; i < 400; i++) {
      s.rules.tick(s.game, 0.1, {});
      s.stepStudents(0.1, 1);
      const there = s.game.roster.map((r) => r.id).find((id) => s.atBuffet(id));
      if (there) {
        await s.advance(0);
        await s.advance(0);
        return { id: there, eaten: s.game.roster.filter((r) => s.game.students[r.id].gas).map((r) => r.id), bouts: s.game.students[there].gas.count, next: s.game.students[there].gas.next - s.game.elapsed };
      }
    }
    return null;
  });
  expect(first).not.toBe(null);
  expect(first.eaten).toContain(first.id);
  expect(first.bouts).toBe(0);
  expect(first.next).toBeGreaterThan(3); // (not at once)
  expect(await hooks(page, (s) => s.game.tally.gassed)).toBe(first.eaten.length);
  // (no more of them go up while we watch this one)
  await hooks(page, (s) => { s.game.buffet.open = false; for (const r of s.game.roster) s.game.students[r.id].grazingUntil = -1; });

  // a few seconds later: a puff of green from their seat, the sound of it, and they double over
  const bout = await hooks(page, async (s, id) => {
    const cues = () => s.audio.cues().filter((c) => c === 'fart').length;
    const had = cues();
    for (let i = 0; i < 300 && s.game.students[id].gas.count === 0; i++) { s.rules.tick(s.game, 0.1, {}); s.stepStudents(0.1, 1); }
    s.fastForward(0);
    const pending = s.gas().pending;
    s.stepStudents(0.1, 6);
    const spine = s.world.students[id].userData.parts.joints.Spine.rotation.x;
    // they rock in their seat with it: what is on their desk does not rock with them
    const g = s.world.students[id], items = g.userData.parts.deskItems;
    const upright = new s.THREE.Vector3(), turn = new s.THREE.Quaternion(), where = new s.THREE.Vector3();
    const desk = { seated: items.parent === g, rocked: 0, tilted: 0, moved: 0 };
    /** @type {any} */
    let lay = null;
    for (let i = 0; i < 12; i++) {
      s.stepStudents(0.05, 1);
      g.updateMatrixWorld(true);
      desk.rocked = Math.max(desk.rocked, Math.abs(g.rotation.z));
      upright.set(0, 1, 0).applyQuaternion(items.getWorldQuaternion(turn));
      desk.tilted = Math.max(desk.tilted, Math.acos(Math.min(1, upright.y)));
      items.getWorldPosition(where);
      if (lay) desk.moved = Math.max(desk.moved, where.distanceTo(lay));
      else lay = where.clone();
    }
    await s.advance(300);
    await s.advance(300);
    return { count: s.game.students[id].gas.count, cues: cues() - had, pending, spine, desk, shown: s.gas().puffs, affected: s.gas().affected, noted: s.gas().noted };
  }, first.id);
  expect(bout.desk.seated).toBe(true);
  expect(bout.desk.rocked).toBeGreaterThan(0.01);
  expect(bout.desk.tilted).toBeLessThan(0.001);
  expect(bout.desk.moved).toBeLessThan(0.001);
  expect(bout.count).toBeGreaterThanOrEqual(1);
  expect(bout.cues).toBeGreaterThanOrEqual(1);
  expect(bout.pending).toBeGreaterThanOrEqual(6);
  expect(bout.shown).toBeGreaterThanOrEqual(5);
  expect(bout.spine).toBeGreaterThan(0.1);
  expect(bout.affected).toContain(first.id);
  expect(bout.noted).toContain(first.id);
  const who = await hooks(page, (s, id) => s.game.roster.find((r) => r.id === id).name, first.id);
  expect(await logLines(page)).toContain(`The buffet is not agreeing with ${who}.`);

  // again and again; and now and then one of them, or whoever is beside them, says something about it
  const GAS = ['I don’t feel so good.', 'What was in that food?', 'It wasn’t me.', 'Can I go to the nurse?', 'Somebody open a window.', 'I regret the beans.', 'Excuse me.'];
  const NEAR = ['Ew!', 'Oh, come on!', 'Who was that?'];
  const said = await hooks(page, (s) => {
    for (const id of ['steve', 'moeLester', 'benDover', 'dixieNormous', 'gabeIches']) s.rules.eat(s.game, id);
    for (let i = 0; i < 700; i++) { s.rules.tick(s.game, 0.1, {}); if (i % 5 === 0) s.fastForward(0); }
    s.fastForward(0);
    return { lines: s.voice.lines().map((l) => l.text), bouts: s.game.roster.map((r) => (s.game.students[r.id].gas ? s.game.students[r.id].gas.count : 0)), tally: s.game.tally.gassed };
  });
  expect(said.bouts.filter((n) => n >= 3).length).toBeGreaterThanOrEqual(5);
  expect(said.lines.filter((line) => GAS.includes(line)).length).toBeGreaterThanOrEqual(2);
  expect(said.lines.filter((line) => NEAR.includes(line)).length).toBeGreaterThanOrEqual(1);
  expect(said.lines.every((line) => !/\[/.test(line))).toBe(true);
  expect(said.tally).toBeGreaterThanOrEqual(5);

  // with that many of them at it, and the windows shut, a green haze has gathered low in the room
  const hazy = await hooks(page, async (s) => { for (let i = 0; i < 40; i++) await s.advance(500); return s.gas(); });
  expect(hazy.open).toBe(0);
  expect(hazy.affected.length).toBeGreaterThanOrEqual(5);
  expect(hazy.haze).toBeGreaterThan(0.6);
  expect(hazy.hazeShown).toBe(true);
  expect(await logLines(page)).toContain('There is a green haze gathering low in the room. A window would help.');
  // a window is opened: it thins in a few seconds, though they are all still at it
  await hooks(page, async (s) => { s.lookAt(4.76, 1.5, -1.7, 3.6, -1.7); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => ({ ...s.context() }))).toEqual({ kind: 'window', id: '1' });
  await page.keyboard.press('e');
  const aired = await hooks(page, async (s) => { for (let i = 0; i < 16; i++) await s.advance(500); return s.gas(); });
  expect(aired.open).toBe(1);
  expect(aired.haze).toBeLessThan(hazy.haze * 0.35);

  // hypnotised, they still go off, and nobody makes anything of it
  await hooks(page, (s) => { s.rules.hypnotise(s.game); s.fastForward(0); });
  const quiet = await hooks(page, (s) => {
    // (the log of what was said and played keeps only the latest: what is said is told by its last entry)
    const last = JSON.stringify(s.voice.lines().at(-1));
    const seen = [];
    let puffed = 0;
    for (let i = 0; i < 200; i++) {
      s.rules.tick(s.game, 0.1, {});
      const went = s.game.events.filter((e) => e.type === 'gas');
      for (const e of went) seen.push(e.quiet);
      s.fastForward(0);
      // (the sound of it is the last thing played, and its puff is in the air)
      if (went.length && s.audio.cues().at(-1) === 'fart' && s.gas().pending > 0) puffed++;
    }
    // (whoever was up when the spell took them walks back to their seat first: however long that takes them)
    s.stepStudents(0.1, 150);
    return { seen, spoke: JSON.stringify(s.voice.lines().at(-1)) !== last, puffed, under: s.rules.entranced(s.game, 'steve'), spine: s.world.students.steve.userData.parts.joints.Spine.rotation.x };
  });
  expect(quiet.under).toBe('under');
  expect(quiet.seen.length).toBeGreaterThanOrEqual(3);
  expect(quiet.seen.every((q) => q === true)).toBe(true);
  expect(quiet.puffed).toBeGreaterThanOrEqual(3);
  expect(quiet.spoke).toBe(false);
  expect(quiet.spine).toBeLessThan(0.05); // (bolt upright, as the spell has them)

  // a new period: the air is clear, and nobody has eaten anything
  await page.keyboard.press('Escape');
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  await page.locator('#restartFromPause').click();
  await page.locator('#confirmYes').click();
  await page.waitForFunction(() => window.__substitute.running && !window.__substitute.paused && window.__substitute.game.elapsed < 1);
  const fresh = await hooks(page, async (s) => { await s.advance(0); return { g: s.gas(), eaten: s.game.roster.filter((r) => s.game.students[r.id].gas).length, tally: s.game.tally.gassed }; });
  expect(fresh.g).toMatchObject({ haze: 0, hazeShown: false, puffs: 0, affected: [], noted: [] });
  expect(fresh).toMatchObject({ eaten: 0, tally: 0 });
});

// (played in real time, with the recordings that ship)
test('“And one for the teacher!” is said to its end before “All yours. Enjoy!” starts (or the other way about)', async ({ page }) => {
  test.setTimeout(180_000);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
  });
  // how long each of the two recordings runs
  const lengths = await page.evaluate(async () => {
    const ctx = new AudioContext();
    const out = {};
    for (const [id, file] of [['hatMan', 'hatMan/forTeacher.0'], ['caterer', 'caterer/enjoy.0']]) {
      const data = await (await fetch(`assets/voices/en/${file}.mp3`)).arrayBuffer();
      out[id] = (await ctx.decodeAudioData(data)).duration;
    }
    await ctx.close();
    return out;
  });
  expect(lengths.hatMan).toBeGreaterThan(0.8);
  expect(lengths.caterer).toBeGreaterThan(0.8);

  await call(page);
  // nothing is wound on until one of them speaks. The moment one does, the visit is wound on to
  // where the other has their line ready too (so that it comes up while the first is still being
  // said, as it sometimes does by itself); from there it plays at its own pace again, and is timed
  const heard = await page.evaluate(() => new Promise((resolve) => {
    const s = window.__substitute;
    const theirs = () => s.voice.lines().filter((l) => l.id === 'hatMan' || l.id === 'caterer');
    /** @type {number[]} */
    const at = [];
    let unsaid = 0;
    const started = performance.now();
    const timer = setInterval(() => {
      const mine = theirs();
      if (mine.length === 1 && !at.length) {
        at.push(performance.now() / 1000);
        s.runVisit(() => s.fiesta().unsaid > 0, 30);
        unsaid = s.fiesta().unsaid;
      }
      if (mine.length === 2 && at.length === 1) at.push(performance.now() / 1000);
      if (at.length === 2 || performance.now() - started > 90_000) {
        clearInterval(timer);
        resolve({ at, unsaid, held: s.fiesta().held, said: mine.map((l) => [l.id, l.text, l.source]) });
      }
    }, 20);
  }));
  expect(heard.said.map((l) => l[1]).sort()).toEqual(['All yours. Enjoy!', 'And one for the teacher!']);
  expect(heard.said.map((l) => l[2])).toEqual(['file', 'file']);
  // the second came up while the first was still being said, and waited for it
  expect(heard.unsaid).toBe(1);
  expect(heard.held).toBeGreaterThan(0.3);
  const first = lengths[heard.said[0][0]], gap = heard.at[1] - heard.at[0];
  expect(gap, `the first line was given ${gap.toFixed(2)} s of the ${first.toFixed(2)} s it runs`).toBeGreaterThan(first - 0.2);
  expect(gap, `the second line was kept waiting ${gap.toFixed(2)} s for one that runs ${first.toFixed(2)} s`).toBeLessThan(first + 2.5);
});

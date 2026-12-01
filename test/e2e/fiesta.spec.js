import { test, expect } from '@playwright/test';
import { activate, fakeSpeech, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// Line 2 of the phone (src/fiesta.js): "Order food". A mariachi band, three caterers with a
// buffet, and a man with a sombrero for every head in the room.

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

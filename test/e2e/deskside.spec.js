import { test, expect } from '@playwright/test';
import { fakeMicrophone, fakeSpeech, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// The teacher's desk (src/deskside.js): sit down, call a student up, send them back.

// Attendance is behind us and nobody starts anything, so the only thing going on is the desk.
function quietLesson(page) {
  return hooks(page, (s) => {
    s.game.attendance.remaining = [];
    s.game.attendance.delivered = s.game.roster.length;
    s.game.phase = 'lesson';
    s.game.spawnTimer = Infinity;
    s.game.attendance.callReadyAt = 0;
  });
}

// Walks round the desk, looks at the chair and sits in it.
async function sitDown(page) {
  await hooks(page, (s) => s.lookAt(-3.15, 0.8, -5.47, -1.9, -5.3));
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('chair');
  await expect(page.locator('#prompt')).toContainText('Sit at your desk');
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(true);
}

async function say(page, words) {
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  await page.evaluate((heard) => window.__mic.say(heard), words);
}

test('the teacher sits down and calls a student up by name; they stand at the desk, no trouble to anybody, until they are sent back', async ({ page }) => {
  // (nothing the teacher says is sent anywhere: there is no host to ask)
  const sent = [];
  await page.route('**/api/**', (route) => { sent.push(route.request().url()); return route.fulfill({ status: 404, body: 'Not found' }); });
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await quietLesson(page);
  await sitDown(page);
  await expect(page.locator('#prompt')).toContainText('Say a name to call them up to your desk');
  // sitting down, looking at the class from lower down
  expect(await hooks(page, (s) => s.camera.position.y)).toBeLessThan(1.3);

  await say(page, 'Steve come up here');
  await expect(page.locator('#log')).toContainText('You call Steve up to your desk.');
  await expect(page.locator('#prompt')).toContainText('Steve is on the way up');
  await expect.poll(() => hooks(page, (s) => s.desk().here), { timeout: 30_000 }).toBe(true);
  // he is standing in front of the desk, and says something on arriving
  const at = await hooks(page, (s) => ({ x: s.world.students.steve.position.x, z: s.world.students.steve.position.z }));
  expect(Math.hypot(at.x - -3.15, at.z - -3.77)).toBeLessThan(0.1);
  expect(['You wanted to see me?', 'Am I in trouble?', 'What did I do?']).toContain((await hooks(page, (s) => s.shout())).text);
  await expect(page.locator('#prompt')).toContainText('Say “go sit down” to send Steve back');
  // being up here, he is no trouble, and nobody else's name is taken for a shout
  expect(await hooks(page, (s) => s.game.students.steve.atDesk)).toBe(true);
  const spoken = await hooks(page, (s) => s.voice.lines().length);
  await say(page, 'Why were you late Ben Dover says you missed the bus');
  // (a real moment, not a step of the test's clock: the clock is left running for the walk back)
  await page.waitForTimeout(800);
  await expect(page.locator('#log')).not.toContainText('Ben Dover looks up');
  // (and he has nothing to say to it: nobody writes him an answer)
  expect(await hooks(page, (s) => s.voice.lines().length)).toBe(spoken);
  expect(await hooks(page, (s) => s.desk())).toEqual({ seated: true, visitor: 'steve', here: true });

  // sent back
  await say(page, 'okay go sit down');
  await expect(page.locator('#log')).toContainText('Steve goes back to their seat.');
  expect(await hooks(page, (s) => s.desk().visitor)).toBe(null);
  await expect.poll(() => hooks(page, (s) => s.world.students.steve.position.z), { timeout: 30_000 }).toBeGreaterThan(-3.2);

  // walking gets the teacher out of the chair
  await page.keyboard.down('w');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(false);
  await page.keyboard.up('w');
  expect(await hooks(page, (s) => s.camera.position.y)).toBeGreaterThan(1.3);
  expect(sent).toEqual([]);
});

test('from the chair, a student still on the attendance sheet answers to their name and then comes up', async ({ page }) => {
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await sitDown(page);
  expect(await hooks(page, (s) => s.game.phase)).toBe('attendance');
  await hooks(page, (s) => { s.game.tuning.hearQuiet = 30; });
  await say(page, 'Gabe Iches');
  await expect(page.locator('#log')).toContainText('Gabe Iches answered from');
  await expect(page.locator('#log')).toContainText('You call Gabe Iches up to your desk.');
  expect(await hooks(page, (s) => ({ left: s.game.attendance.remaining.length, visitor: s.desk().visitor }))).toEqual({ left: 7, visitor: 'gabeIches' });
});

test('without a microphone, the call key calls up whoever is looked at, and getting up sends them back without a question', async ({ page }) => {
  await fakeMicrophone(page, { refuses: true });
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await quietLesson(page);
  // (the first press finds out that the microphone is refused)
  await page.keyboard.press('q');
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await sitDown(page);
  await expect(page.locator('#prompt')).toContainText('Call up the student you’re looking at');
  const seat = await hooks(page, (s) => {
    const head = s.world.students.gabeIches.position;
    s.player.yaw = Math.atan2(-(head.x - s.player.x), -(head.z - s.player.z));
    s.player.pitch = -0.02;
    return { x: head.x, z: head.z };
  });
  expect(seat.z).toBeGreaterThan(-4);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.keyboard.press('q');
  await expect(page.locator('#log')).toContainText('You call Gabe Iches up to your desk.');
  await expect.poll(() => hooks(page, (s) => s.desk().here), { timeout: 30_000 }).toBe(true);
  // there is nothing to type, and nothing but "go sit down" means anything to them
  await expect(page.locator('#deskSayBox')).toHaveCount(0);
  expect(await hooks(page, (s) => s.tellVisitor('What are you eating?'))).toBe(false);
  expect(await hooks(page, (s) => s.desk())).toEqual({ seated: true, visitor: 'gabeIches', here: true });
  await expect(page.locator('#prompt')).toContainText('QSend Gabe Iches back');
  await expect(page.locator('#prompt')).toContainText('Get up (anyone at your desk goes back to their seat)');
  // getting up is not asked about: they go back, and the teacher is on their feet
  await page.keyboard.down('w');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(false);
  await page.keyboard.up('w');
  await expect(page.locator('#confirmOverlay')).toBeHidden();
  await expect(page.locator('#log')).toContainText('Gabe Iches goes back to their seat.');
  expect(await hooks(page, (s) => s.desk().visitor)).toBe(null);

  // ...and so does the call key, with somebody standing there
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await sitDown(page);
  await hooks(page, (s) => {
    const head = s.world.students.gabeIches.position;
    s.player.yaw = Math.atan2(-(head.x - s.player.x), -(head.z - s.player.z));
    s.player.pitch = -0.02;
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.keyboard.press('q');
  await expect.poll(() => hooks(page, (s) => s.desk().here), { timeout: 30_000 }).toBe(true);
  await page.keyboard.press('q');
  await expect.poll(() => hooks(page, (s) => s.desk().visitor)).toBe(null);
  expect(await hooks(page, (s) => s.desk().seated)).toBe(true);
});

test('a computer stands on the teacher’s desk, clear of the instructions and the clipboard and out of the way of the class', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, async (s) => { s.holdTime(); s.unreadInstructions(); await s.advance(100); await s.advance(100); });
  const desk = { x: -3.15, z: -4.75, halfWidth: 0.75, halfDepth: 0.38, top: 0.76 };
  const found = await hooks(page, (s) => {
    const box = (o) => { const b = new s.THREE.Box3().setFromObject(o); return { minX: b.min.x, maxX: b.max.x, minY: b.min.y, maxY: b.max.y, minZ: b.min.z, maxZ: b.max.z }; };
    const computer = s.scene.getObjectByName('teacherComputer');
    // (the sheet of instructions is the one page of its size lying in the room)
    let note = null;
    s.scene.traverse((o) => { if (o.isMesh && o.geometry.parameters && o.geometry.parameters.width === 0.3 && o.geometry.parameters.height === 0.42) note = o; });
    const meshes = [];
    computer.traverse((o) => { if (o.isMesh) meshes.push(o); });
    return {
      computer: box(computer),
      parts: computer.children.map((part) => box(part)),
      meshes: meshes.length,
      lit: meshes.some((m) => m.material.emissiveMap && m.material.emissiveIntensity > 0),
      note: box(note),
      clipboard: { ...box(s.scene.getObjectByName('attendanceSheet')), visible: s.scene.getObjectByName('attendanceSheet').visible },
    };
  });
  // a monitor on its stand, a keyboard and a mouse: all of it on the desk top, none of it hanging over an edge
  expect(found.parts).toHaveLength(3);
  expect(found.meshes).toBeGreaterThanOrEqual(7);
  expect(found.lit, 'the screen is on').toBe(true);
  expect(found.computer.minY).toBeCloseTo(desk.top, 2);
  expect(found.computer.minX).toBeGreaterThan(desk.x - desk.halfWidth);
  expect(found.computer.maxX).toBeLessThan(desk.x + desk.halfWidth);
  expect(found.computer.minZ).toBeGreaterThan(desk.z - desk.halfDepth);
  expect(found.computer.maxZ).toBeLessThan(desk.z + desk.halfDepth);
  const [monitor, keyboard, mouse] = found.parts;
  expect(monitor.maxY - desk.top, 'a monitor: the tall part').toBeGreaterThan(0.3);
  expect(keyboard.maxY - desk.top).toBeLessThan(0.03);
  expect(mouse.maxY - desk.top).toBeLessThan(0.05);
  // a seated teacher's eyes (1.2 m up) are above the top of it
  expect(monitor.maxY).toBeLessThan(1.2);
  // none of it lies on the instructions or on the attendance sheet beside them
  const apart = (a, b) => a.maxX <= b.minX || b.maxX <= a.minX || a.maxZ <= b.minZ || b.maxZ <= a.minZ;
  expect(found.clipboard.visible).toBe(true);
  for (const part of found.parts) {
    expect(apart(part, found.note), 'clear of the instructions').toBe(true);
    expect(apart(part, found.clipboard), 'clear of the clipboard').toBe(true);
  }

  // from the chair: as the teacher sits down (facing the room), and turned to take in the whole
  // class, nobody is behind the computer; and turned to the class, every one of them is in view
  await sitDown(page);
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(250); });
  const seen = () => hooks(page, (s) => {
    const at = (x, y, z) => { const p = new s.THREE.Vector3(x, y, z).project(s.camera); return { x: p.x, y: p.y, front: p.z < 1 }; };
    const b = new s.THREE.Box3().setFromObject(s.scene.getObjectByName('teacherComputer'));
    const corners = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push(at(x, y, z));
    return {
      seated: s.desk().seated,
      eye: s.camera.position.y,
      computer: { minX: Math.min(...corners.map((c) => c.x)), maxX: Math.max(...corners.map((c) => c.x)), minY: Math.min(...corners.map((c) => c.y)), maxY: Math.max(...corners.map((c) => c.y)) },
      heads: s.game.roster.map((r) => { const h = s.world.students[r.id].userData.headWorld; return { id: r.id, ...at(h.x, h.y, h.z) }; }),
    };
  });
  const inFrame = (head) => head.front && Math.abs(head.x) < 1 && Math.abs(head.y) < 1;
  const hidden = (view, head) => head.front && head.x > view.computer.minX - 0.03 && head.x < view.computer.maxX + 0.03 && head.y > view.computer.minY - 0.03 && head.y < view.computer.maxY + 0.03;
  const ahead = await seen();
  expect(ahead.seated).toBe(true);
  expect(ahead.eye).toBeLessThan(1.3);
  expect(ahead.heads.filter(inFrame).length).toBeGreaterThanOrEqual(2);
  for (const head of ahead.heads) expect(hidden(ahead, head), head.id + ' is not hidden by the computer').toBe(false);
  await hooks(page, async (s) => { s.lookAt(-1.2, 1.3, -1.7, s.player.x, s.player.z); await s.advance(100); await s.advance(100); });
  const turned = await seen();
  expect(turned.seated).toBe(true);
  for (const head of turned.heads) {
    expect(inFrame(head), head.id + ' is in view from the chair').toBe(true);
    expect(hidden(turned, head), head.id + ' is not hidden by the computer').toBe(false);
  }
  // the instructions and the clipboard can still be looked at and used from where the teacher stands to read them
  await page.keyboard.press('e');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(false);
  await hooks(page, async (s) => { s.lookAt(-3.13, 0.765, -4.65, -3.13, -3.6); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context()?.kind)).toBe('note');
  await hooks(page, async (s) => { s.lookAt(-2.79, 0.8, -4.6, -2.79, -3.6); await s.advance(100); await s.advance(100); });
  expect(await hooks(page, (s) => s.context()?.kind)).toBe('clipboard');
});

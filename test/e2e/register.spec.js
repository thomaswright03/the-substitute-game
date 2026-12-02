import { test, expect } from '@playwright/test';
import { freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// The attendance sheet itself (src/register.js): the page on the clipboard the teacher holds, and
// on the one that lies on their desk. The two Mikes are highlighted, with a note saying why, and
// anybody who is shot is crossed out in red.

// The colours on the page around each name: just past the end of the name (where the highlighter
// runs on), through the middle of the name (where a red line would cross it), and further along
// the row (where "slimed out" would be written).
const page_ = (page) => hooks(page, (s) => {
  const now = s.register();
  const { canvas } = now;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const count = (x0, y0, x1, y1, is) => {
    const box = ctx.getImageData(Math.round(x0), Math.round(y0), Math.max(1, Math.round(x1 - x0)), Math.max(1, Math.round(y1 - y0))).data;
    let n = 0;
    for (let i = 0; i < box.length; i += 4) if (is(box[i], box[i + 1], box[i + 2])) n++;
    return n;
  };
  const yellow = (r, g, b) => r > 215 && g > 190 && b < 150;
  const red = (r, g, b) => r > 170 && g < 100 && b < 90;
  const blue = (r, g, b) => b > 110 && r < 90 && g < 110;
  return {
    heldUp: now.heldUp,
    note: now.note && { text: now.note.text, ink: count(w * 0.25, now.note.y * h - 14, w * 0.95, now.note.y * h + 14, blue), dab: count(w * 0.15, now.note.y * h - 10, w * 0.22, now.note.y * h + 10, yellow) },
    rows: now.rows.map((row) => ({
      id: row.id, name: row.name, ticked: row.ticked, highlighted: row.highlighted, struck: row.struck, label: row.label,
      yellow: count(row.x1 * w + 2, row.y * h - 12, row.x1 * w + 7, row.y * h + 12, yellow),
      line: count(row.x0 * w, row.y * h - 10, row.x1 * w, row.y * h + 14, red),
      beside: count(row.x1 * w + 24, row.y * h - 20, w - 12, row.y * h + 16, red),
    })),
  };
});

const frames = (page, n = 2, ms = 250) => hooks(page, async (s, a) => { for (let i = 0; i < a.n; i++) await s.advance(a.ms); }, { n, ms });

// Where the page is being shown: on the clipboard in the teacher's hand, and on the one on their desk.
const clipboards = (page) => hooks(page, (s) => {
  const texture = s.register().canvas;
  let inHand = false;
  s.camera.getObjectByName('hands').traverse((o) => {
    if (o.isMesh && o.material.map && o.material.map.image === texture) inHand = o.parent.visible;
  });
  const onDesk = s.scene.getObjectByName('attendanceSheet');
  let deskPage = false;
  onDesk.traverse((o) => { if (o.isMesh && o.material.map && o.material.map.image === texture) deskPage = true; });
  return { inHand, onDesk: onDesk.visible, deskPage };
});

test.beforeEach(async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
});

test('the two Mikes are highlighted on the attendance sheet, with a note saying to use both their names', async ({ page }) => {
  await frames(page);
  const sheet = await page_(page);
  expect(sheet.rows.map((r) => r.name)).toEqual(['Dixie Normous', 'Ben Dover', 'Moe Lester', 'Steve', 'Hugh Jass', 'Mike Hunt', 'Gabe Iches', 'Mike Oxlong']);
  expect(sheet.rows.filter((r) => r.highlighted).map((r) => r.id)).toEqual(['mikeHunt', 'mikeOxlong']);
  for (const row of sheet.rows) {
    if (row.highlighted) expect(row.yellow, row.name + ' is gone over with the highlighter').toBeGreaterThan(60);
    else expect(row.yellow, row.name + ' is not').toBe(0);
    expect(row.line + row.beside, row.name + ' is not crossed out').toBe(0);
  }
  // the note, in pen, beside a dab of the same highlighter
  expect(sheet.note.text).toBe('Two Mikes: say first + last name');
  expect(sheet.note.ink).toBeGreaterThan(300);
  expect(sheet.note.dab).toBeGreaterThan(100);
  // it is the page on the clipboard in the teacher's hand (and the one on the desk is the same page)
  expect(await clipboards(page)).toEqual({ inHand: true, onDesk: false, deskPage: true });
  // a name answered is ticked, and its highlight stays
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, 'mikeHunt', 1); });
  await frames(page);
  const after = await page_(page);
  expect(after.rows.find((r) => r.id === 'mikeHunt')).toMatchObject({ ticked: true, highlighted: true });
  expect(after.rows.find((r) => r.id === 'mikeHunt').yellow).toBeGreaterThan(60);
});

test('a student who is shot is crossed out in red with “slimed out” beside the name, during attendance and after it', async ({ page }) => {
  const shoot = (id) => hooks(page, (s, who) => {
    s.game.gun.held = true;
    s.game.gun.rounds = 6;
    return s.rules.fire(s.game, who);
  }, id);
  // while names are still being called: one who has not answered yet
  expect(await shoot('dixieNormous')).toBe('hit');
  await frames(page, 1, 100);
  // the teacher has the sheet up to do it, and the line is drawn across the name
  let sheet = await page_(page);
  expect(sheet.heldUp).toBe(true);
  expect(sheet.rows[0].struck).toBeGreaterThan(0);
  await frames(page, 2, 300);
  sheet = await page_(page);
  expect(sheet.rows[0]).toMatchObject({ id: 'dixieNormous', struck: 1, label: 'slimed out', ticked: false });
  expect(sheet.rows[0].line, 'a red line through the name').toBeGreaterThan(400);
  expect(sheet.rows[0].beside, '“slimed out” in red beside it').toBeGreaterThan(150);
  for (const row of sheet.rows.slice(1)) expect(row.line + row.beside, row.name).toBe(0);

  // the rest of the names are called, and the sheet goes back on the desk
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
  });
  await frames(page, 10, 500);
  expect(await hooks(page, (s) => s.game.phase)).toBe('lesson');
  expect((await page_(page)).heldUp).toBe(false);
  expect(await clipboards(page)).toEqual({ inHand: false, onDesk: true, deskPage: true });

  // somebody shot after attendance is crossed off all the same: out comes the sheet again
  expect(await shoot('mikeOxlong')).toBe('hit');
  await frames(page, 3, 300);
  sheet = await page_(page);
  expect(sheet.heldUp).toBe(true);
  expect(await clipboards(page)).toEqual({ inHand: true, onDesk: false, deskPage: true });
  const mike = sheet.rows.find((r) => r.id === 'mikeOxlong');
  expect(mike).toMatchObject({ struck: 1, label: 'slimed out', highlighted: true });
  expect(mike.line).toBeGreaterThan(400);
  expect(mike.beside).toBeGreaterThan(100);
  expect(sheet.rows.filter((r) => r.struck).map((r) => r.id)).toEqual(['dixieNormous', 'mikeOxlong']);
  // ...and then it is put away again, the red line still on it
  await frames(page, 8, 500);
  expect((await page_(page)).heldUp).toBe(false);
  expect(await clipboards(page)).toEqual({ inHand: false, onDesk: true, deskPage: true });
  expect((await page_(page)).rows.find((r) => r.id === 'mikeOxlong').line).toBeGreaterThan(400);
});

test('a student sent to the office is crossed out in blue pen, with “sent to office” beside the name', async ({ page }) => {
  // (as well as the red the other rows are looked over for: the blue of the pen, along the name and beside it)
  const blueInk = (id) => hooks(page, (s, who) => {
    const now = s.register();
    const row = now.rows.find((r) => r.id === who);
    const ctx = now.canvas.getContext('2d');
    const w = now.canvas.width, h = now.canvas.height;
    const count = (x0, y0, x1, y1) => {
      const box = ctx.getImageData(Math.round(x0), Math.round(y0), Math.max(1, Math.round(x1 - x0)), Math.max(1, Math.round(y1 - y0))).data;
      let n = 0;
      for (let i = 0; i < box.length; i += 4) if (box[i + 2] > 110 && box[i] < 90 && box[i + 1] < 110) n++;
      return n;
    };
    return { line: count(row.x0 * w, row.y * h - 10, row.x1 * w, row.y * h + 14), beside: count(row.x1 * w + 24, row.y * h - 20, w - 12, row.y * h + 16) };
  }, id);
  expect(await blueInk('benDover')).toEqual({ line: 0, beside: 0 });
  // the roll is taken, Ben acts up, and the principal is sent for
  await hooks(page, (s) => {
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    const st = s.game.students.benDover;
    st.active = true;
    st.escalation = 50;
    st.activatedAt = s.game.elapsed;
    if (!s.rules.discipline(s.game, 'benDover', 'principal')) throw new Error('the principal was not called');
  });
  await hooks(page, (s) => s.runCutscene());
  await frames(page, 4, 300);
  const sheet = await page_(page);
  const ben = sheet.rows.find((r) => r.id === 'benDover');
  expect(ben).toMatchObject({ struck: 1, label: 'sent to office', ticked: false });
  // in blue, not in red: nobody was hurt
  expect(ben.line + ben.beside, 'no red on the row').toBe(0);
  const ink = await blueInk('benDover');
  expect(ink.line, 'a blue line through the name').toBeGreaterThan(400);
  expect(ink.beside, '“sent to office” in blue beside it').toBeGreaterThan(150);
  expect(await hooks(page, (s) => s.register().rows.find((r) => r.id === 'benDover').pen)).toBe('blue');
  // nobody else is crossed off
  expect(sheet.rows.filter((r) => r.struck).map((r) => r.id)).toEqual(['benDover']);
  // one who gets out of the room by themselves is not "sent to office"
  await hooks(page, (s) => { const st = s.game.students.moeLester; st.removed = true; st.escaped = true; });
  await frames(page, 2, 300);
  expect((await page_(page)).rows.find((r) => r.id === 'moeLester')).toMatchObject({ struck: 0, label: '' });
});

import { test, expect } from '@playwright/test';
import { fakeSpeech, freezeRandomness, hooks, openGame, startRound } from './helpers.js';

// One roll-call answer is not left to chance (src/rollcall.js): every period one student, picked
// at random from those there to answer, says "Start diggin in yo butt twin" to their name.

const TWIN = 'Start diggin in yo butt twin';

// Calls one name from right beside its owner, and lets the answer be given.
const call = (page, id) => hooks(page, async (s, who) => {
  s.game.attendance.callReadyAt = 0;
  const result = s.rules.callName(s.game, who, 1);
  await s.advance(100);
  await s.advance(100);
  return { result, speech: s.speech && { id: s.speech.id, line: s.speech.line }, bubble: document.getElementById('bubbleText').textContent, twin: s.twin() };
}, id);

// Every line a student has been given to say so far: who, and what.
const spoken = (page) => hooks(page, (s) => s.voice.lines().map((line) => ({ id: line.id, text: line.text })));

// A student is shot (which takes them off the roll: the office marks them present).
const shoot = (page, id) => hooks(page, async (s, who) => {
  s.game.gun.held = true;
  s.game.gun.rounds = 6;
  s.rules.fire(s.game, who);
  for (let i = 0; i < 3; i++) await s.advance(100);
}, id);

const roster = (page) => hooks(page, (s) => s.game.roster.map((r) => r.id));

test.beforeEach(async ({ page }) => {
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await hooks(page, (s) => s.holdTime());
});

// (the dice at their lowest pick the first to answer; at their highest, the last name on the sheet)
for (const [roll, pick] of [[0, 0], [0.999, -1], [0.5, null]]) {
  test(`exactly one student answers the roll with the line (the dice at ${roll})`, async ({ page }) => {
    test.slow();
    const ids = await roster(page);
    await hooks(page, (s, r) => s.rollCallLuck(() => r), roll);
    expect(await hooks(page, (s) => s.twin())).toEqual({ who: null, said: false });
    const said = [];
    for (const id of ids) {
      const heard = await call(page, id);
      expect(heard.result).toBe('present');
      expect(heard.speech.id).toBe(id);
      said.push({ id, text: heard.bubble, line: heard.speech.line });
    }
    const twins = said.filter((a) => a.text === TWIN);
    expect(twins, JSON.stringify(said)).toHaveLength(1);
    expect(twins[0].line).toBe(8);
    if (pick !== null) expect(twins[0].id).toBe(ids.at(pick));
    expect(await hooks(page, (s) => s.twin())).toEqual({ who: twins[0].id, said: true });
    // said aloud, by that student, once; and written in the log
    expect((await spoken(page)).filter((line) => line.text === TWIN)).toEqual([{ id: twins[0].id, text: TWIN }]);
    await expect(page.locator('#log')).toContainText(TWIN);
    // nobody says the same thing as the one before them
    for (let i = 1; i < said.length; i++) expect(said[i].line, 'not the line used last').not.toBe(said[i - 1].line);
    expect(await hooks(page, (s) => s.game.phase)).toBe('lesson');
    // ...and it is not said again once the roll is done
    await hooks(page, async (s) => { for (let i = 0; i < 4; i++) await s.advance(500); });
    expect((await spoken(page)).filter((line) => line.text === TWIN)).toHaveLength(1);
  });
}

test('if the one picked is gone before their name comes up, it falls to somebody else', async ({ page }) => {
  test.slow();
  const ids = await roster(page);
  const last = ids.at(-1);
  // the dice pick the last name on the sheet
  await hooks(page, (s) => s.rollCallLuck(() => 0.999));
  const first = await call(page, ids[0]);
  expect(first.bubble).not.toBe(TWIN);
  expect(first.twin).toEqual({ who: last, said: false });
  // ...who is shot before their name comes up
  await shoot(page, last);
  expect(await hooks(page, (s) => s.game.phase)).toBe('attendance');
  const said = [];
  for (const id of ids.slice(1, -1)) said.push({ id, text: (await call(page, id)).bubble });
  const twins = said.filter((a) => a.text === TWIN);
  expect(twins, JSON.stringify(said)).toHaveLength(1);
  // (the dice still at their highest: the last of those still to answer)
  expect(twins[0].id).toBe(ids.at(-2));
  expect(await hooks(page, (s) => s.twin())).toEqual({ who: ids.at(-2), said: true });
});

test('if the roll is finished without it, one of the class says it then', async ({ page }) => {
  test.slow();
  const ids = await roster(page);
  const last = ids.at(-1);
  await hooks(page, (s) => s.rollCallLuck(() => 0.999));
  // everybody but the one picked answers...
  for (const id of ids.slice(0, -1)) expect((await call(page, id)).bubble).not.toBe(TWIN);
  expect(await hooks(page, (s) => s.twin())).toEqual({ who: last, said: false });
  expect((await spoken(page)).map((line) => line.text)).not.toContain(TWIN);
  // ...and then they are shot, which ends the roll with the line unsaid
  await shoot(page, last);
  expect(await hooks(page, (s) => s.game.phase)).toBe('lesson');
  const after = await hooks(page, (s) => ({ twin: s.twin(), speech: s.speech && { id: s.speech.id, line: s.speech.line }, removed: s.game.students[s.twin().who]?.removed }));
  expect(after.twin.said).toBe(true);
  expect(after.twin.who).not.toBe(last);
  expect(after.removed).toBe(false);
  expect(after.speech).toEqual({ id: after.twin.who, line: 8 });
  expect((await spoken(page)).filter((line) => line.text === TWIN)).toEqual([{ id: after.twin.who, text: TWIN }]);
  await expect(page.locator('#bubbleText')).toHaveText(TWIN);
  // once, and not again
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(500); });
  expect((await spoken(page)).filter((line) => line.text === TWIN)).toHaveLength(1);
});

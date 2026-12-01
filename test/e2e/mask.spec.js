import { test, expect } from '@playwright/test';
import { fakeMicrophone, fakeSpeech, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// Rude words in what the microphone heard are masked wherever the game shows the teacher's own
// words (src/mask.js): the pill at the bottom of the screen, the attendance hint and the log. The
// word itself is not in the page at all, so no screenshot and no copy of the page's text has it.

const BAR = '█';
// everything a screenshot, a text selection or "view source" could show of the page as it is now
const pageSays = (page) => page.evaluate(() => (document.documentElement.outerHTML + '\n' + document.body.innerText + '\n' + document.body.textContent).toLowerCase());

test('a swear word said into the microphone is a blurred bar in the pill, the hint and the log, and is nowhere in the page', async ({ page }) => {
  await fakeMicrophone(page);
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);

  // while the sentence is still being said: the pill has it, masked
  await page.evaluate(() => window.__mic.hear('oh shit'));
  await expect(page.locator('#heardPill')).toHaveText(`Heard: “oh ${BAR.repeat(4)}”`);
  await expect(page.locator('#heardPill .masked')).toHaveText(BAR.repeat(4));
  expect(await pageSays(page)).not.toContain('shit');

  // the whole sentence: nearly somebody's name, so the log quotes it, and so does the attendance hint
  await page.evaluate(() => window.__mic.say('shit Gary Inches'));
  await expect(lastLog(page)).toHaveText(`Nobody answers to “${BAR.repeat(4)} Gary Inches”.`);
  await expect(page.locator('#log .masked')).toHaveText(BAR.repeat(4));
  await expect(page.locator('#heardPill')).toHaveText(`Heard: “${BAR.repeat(4)} Gary Inches”`);
  await expect(page.locator('#attHint')).toHaveText(`Heard: “${BAR.repeat(4)} Gary Inches”`);
  await expect(page.locator('#attHint .masked')).toHaveCount(1);
  // the bar is drawn soft, and is as long as the word was
  const bar = await page.locator('#heardPill .masked').evaluate((node) => ({ blur: getComputedStyle(node).filter, letters: node.textContent.length }));
  expect(bar.blur).toMatch(/^blur\(/);
  expect(bar.letters).toBe(4);
  expect(await pageSays(page)).not.toContain('shit');
  // what the game goes on working from is exactly what was heard: the student it sounded like objects
  expect(await hooks(page, (s) => s.calling().heard)).toBe('shit Gary Inches');
  expect((await hooks(page, (s) => s.shout())).id).toBe('gabeIches');

  // a class name heard as the rude thing it sounds like: the name is still called, the rude word is masked
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; });
  await page.evaluate(() => window.__mic.say('huge ass'));
  await expect(page.locator('#heardPill')).toHaveText(`Heard: “huge ${BAR.repeat(3)}”`);
  await expect(page.locator('#log')).toContainText('Hugh Jass');
  expect(await pageSays(page)).not.toContain('huge ass');
  // ...and said as the name it is, it is shown as the name it is
  await page.evaluate(() => window.__mic.hear('Hugh Jass'));
  await expect(page.locator('#heardPill')).toHaveText('Heard: “Hugh Jass”');
  await expect(page.locator('#heardPill .masked')).toHaveCount(0);

  // already starred out by the browser, and in the game's other languages
  await page.evaluate(() => window.__mic.hear('what the f***'));
  await expect(page.locator('#heardPill')).toHaveText(`Heard: “what the ${BAR.repeat(4)}”`);
  await page.evaluate(() => window.__mic.hear('qué mierda'));
  await expect(page.locator('#heardPill')).toHaveText(`Heard: “qué ${BAR.repeat(6)}”`);
  await page.evaluate(() => window.__mic.hear('merde alors'));
  await expect(page.locator('#heardPill')).toHaveText(`Heard: “${BAR.repeat(5)} alors”`);
  // nothing rude: nothing masked
  await page.evaluate(() => window.__mic.hear('pass the class glass to Scunthorpe'));
  await expect(page.locator('#heardPill')).toHaveText('Heard: “pass the class glass to Scunthorpe”');
  await expect(page.locator('.masked')).toHaveCount(await page.locator('#log .masked').count());
  const all = await pageSays(page);
  for (const word of ['shit', 'mierda', 'merde', 'f***']) expect(all).not.toContain(word);
});

test('a rude word typed for hangman is turned down before it can go up on the board', async ({ page }) => {
  test.slow();
  await fakeSpeech(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const play = (seconds) => hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(500); }, Math.round(seconds * 2));
  await hooks(page, (s) => {
    s.holdTime();
    for (const id of [...s.game.attendance.remaining]) {
      s.game.attendance.callReadyAt = 0;
      s.rules.callName(s.game, id, 1);
    }
    // (no solo to wait for: hangman is next on the plan)
    s.game.students.steve.detained = true;
  });
  await expect.poll(async () => {
    await play(1);
    return (await hooks(page, (s) => s.hangman())).stage;
  }, { timeout: 90_000 }).toBe('ask');
  const word = page.locator('#hangmanWord'), pill = page.locator('#showPill');
  await play(0.5);
  await expect(page.locator('#hangmanBox')).toBeVisible();
  await expect(pill).toContainText('What’s the hangman word?');
  await page.keyboard.press('Enter');
  await expect(word).toBeFocused();
  await word.fill('bullshit');
  await page.keyboard.press('Enter');
  await play(0.5);
  await expect(pill).toHaveText('Not that one: it’s going up on the board. Pick another word.');
  expect(await hooks(page, (s) => s.hangman())).toMatchObject({ stage: 'ask', word: null });
  await expect(page.locator('#log')).not.toContainText('bullshit');
  // an ordinary word with a rude one inside it is a perfectly good hangman word
  await word.fill('glasses');
  await page.keyboard.press('Enter');
  await play(0.5);
  expect((await hooks(page, (s) => s.hangman())).stage).not.toBe('ask');
});

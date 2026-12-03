import { test, expect } from '@playwright/test';
import { freezeRandomness, hooks, openGame, startRound, watchPage } from './helpers.js';

// The computer on the teacher's desk (src/computer/): walked up to and used, its desktop fills
// the screen and the class does not wait. On it: checkers against a machine that never loses,
// a five-letter word game, a folder that says not to open it (and the folders inside that one),
// the weather, a calculator, the Wi-Fi, the calendar, and the one site that really opens.

const pc = (page) => hooks(page, (s) => s.computer());
const screen = (page) => page.locator('#computerOverlay');
const icon = (page, app) => page.locator(`#computerOverlay .pcDesktop [data-app="${app}"]`);
const win = (page, app) => page.locator(`#computerOverlay .pcWindow[data-app="${app}"]`);
const close = (page, app) => win(page, app).locator('.pcClose').click();
// Lets `seconds` of play pass, a quarter of a second to a frame.
const play = (page, seconds) => hooks(page, async (s, n) => { for (let i = 0; i < n; i++) await s.advance(250); }, Math.round(seconds * 4));

// The page with nothing let out of it: a new tab is asked for, and noted, and not opened.
async function begin(page) {
  await page.addInitScript(() => {
    window.__opened = [];
    window.open = (...args) => { window.__opened.push(args); return null; };
  });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
}

// Sits the teacher down at the computer without the walk to the desk.
async function logOn(page) {
  await hooks(page, (s) => s.computer.open());
  await expect(screen(page)).toBeVisible();
}

test('the computer on the desk is walked up to and used: its desktop fills the screen, the class does not wait, and Esc or Log off leaves', async ({ page }) => {
  const problems = watchPage(page);
  await begin(page);
  await expect(screen(page)).toBeHidden();
  // looked at from close by, it offers itself
  await hooks(page, async (s) => { s.lookAt(-3.57, 1.02, -4.5, -3.4, -3.8); await s.advance(100); await s.advance(100); });
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('computer');
  await expect(page.locator('#prompt')).toHaveText(/E\s*Use the computer/);
  await page.keyboard.press('e');
  await expect(screen(page)).toBeVisible();
  expect(await pc(page)).toMatchObject({ open: true, windows: [], top: null });
  // it fills the stage
  const fills = await page.evaluate(() => {
    const o = document.getElementById('computerOverlay').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect();
    return Math.abs(o.width - s.width) < 2 && Math.abs(o.height - s.height) < 2;
  });
  expect(fills).toBe(true);
  // every icon is there, the folder and the site under their own names
  await expect(page.locator('#computerOverlay .pcDesktop .pcIconName')).toHaveText(['Checkers', 'Chalkword', 'hidden', 'Weather', 'Calculator', 'Wi-Fi', 'Calendar', 'wright-ai-solutions.com']);
  await expect(page.locator('#computerLogOff')).toHaveText('Log off (Esc)');

  // the class has not stopped: the clock runs, nothing is paused, and the bar says how loud the room is
  await hooks(page, (s) => s.holdTime());
  const t0 = await hooks(page, (s) => s.game.elapsed);
  await play(page, 2);
  const now = await hooks(page, (s) => ({ elapsed: s.game.elapsed, paused: s.paused }));
  expect(now.elapsed).toBeGreaterThan(t0 + 1.5);
  expect(now.paused).toBe(false);
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await expect(page.locator('#computerOverlay .pcNoiseText')).toHaveText('Room 204 noise: 0%');
  await hooks(page, (s) => { for (const id of ['benDover', 'moeLester', 'steve']) { const st = s.game.students[id]; st.active = true; st.escalation = 90; st.activatedAt = s.game.elapsed; } });
  await play(page, 0.5);
  await expect(page.locator('#computerOverlay .pcNoiseText')).not.toHaveText('Room 204 noise: 0%');
  await expect(page.locator('#computerOverlay .pcClock')).toHaveText(/^9:\d\d$/);
  // ...and what the room does comes up on the screen as a notice
  await hooks(page, (s) => { s.game.attendance.callReadyAt = 0; s.rules.callName(s.game, 'dixieNormous', 1); });
  await play(page, 0.5);
  await expect(page.locator('#computerOverlay .pcToast')).toContainText('Meanwhile, in Room 204');
  await expect(page.locator('#computerOverlay .pcToast')).toContainText('Dixie Normous answered');
  // the keys are the computer's: nobody walks, and nothing in the room is used
  const stood = await hooks(page, (s) => ({ x: s.player.x, z: s.player.z }));
  await page.keyboard.down('w');
  await play(page, 0.5);
  await page.keyboard.up('w');
  await page.keyboard.press('r');
  expect(await hooks(page, (s) => ({ x: s.player.x, z: s.player.z }))).toEqual(stood);
  await expect(page.locator('#seatChart')).toBeHidden();

  // Esc gets up from it (and pauses nothing)
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  expect((await pc(page)).open).toBe(false);
  // ...and so does Log off
  await page.keyboard.press('e');
  await expect(screen(page)).toBeVisible();
  await page.locator('#computerLogOff').click();
  await expect(screen(page)).toBeHidden();
  // the period ending takes the teacher off it
  await logOn(page);
  await hooks(page, (s) => s.fastForward(400));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(screen(page)).toBeHidden();
  expect(problems.errors).toEqual([]);
});

test('the small apps: the weather, a calculator that works, the Wi-Fi, the calendar, and the site that really opens', async ({ page }) => {
  await begin(page);
  await logOn(page);

  await icon(page, 'weather').click();
  await expect(win(page, 'weather')).toBeVisible();
  await expect(win(page, 'weather').locator('.pcTitleText')).toHaveText('Weather');
  await expect(win(page, 'weather').locator('.wxNow')).toHaveText('Unsettled');
  expect((await pc(page)).top).toBe('weather');
  await close(page, 'weather');
  await expect(win(page, 'weather')).toHaveCount(0);

  // the calculator: by its own keys, and by the keyboard
  await icon(page, 'calc').click();
  const calc = win(page, 'calc');
  for (const key of ['6', '*', '7', '=']) await calc.locator(`[data-key="${key}"]`).click();
  await expect(calc.locator('.clScreen')).toHaveText('42');
  await calc.locator('[data-key="C"]').click();
  await page.keyboard.type('12.5+7.5');
  await page.keyboard.press('Enter');
  await expect(calc.locator('.clScreen')).toHaveText('20');
  await page.keyboard.type('/0=');
  await expect(calc.locator('.clScreen')).toHaveText('Error');
  expect((await pc(page)).calc).toBe('Error');
  await close(page, 'calc');

  await icon(page, 'wifi').click();
  await expect(win(page, 'wifi').locator('.wfStatus')).toHaveText('Connected to Room204_Guest. No internet, as usual.');
  await expect(win(page, 'wifi').locator('.wfNet')).toHaveCount(5);
  await expect(win(page, 'wifi').locator('.wfNet.joined strong')).toHaveText('Room204_Guest');
  // (the bar's own Wi-Fi button is the same window)
  await page.locator('#computerOverlay .pcTray').click();
  await expect(win(page, 'wifi')).toHaveCount(1);
  await close(page, 'wifi');

  // the calendar: the school week; in Free Play no day is today
  await icon(page, 'calendar').click();
  await expect(win(page, 'calendar').locator('.cdDay strong')).toHaveText(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  await expect(win(page, 'calendar').locator('.cdDay.today')).toHaveCount(0);
  await expect(win(page, 'calendar').locator('.cdToday')).toHaveText('Free Play: not a school day, strictly speaking.');

  // two windows open: the one clicked is on top, and the bar has a button for each
  await icon(page, 'weather').click();
  expect(await pc(page)).toMatchObject({ windows: ['calendar', 'weather'], top: 'weather' });
  await page.locator('#computerOverlay .pcTab', { hasText: 'Calendar' }).click();
  expect((await pc(page)).top).toBe('calendar');
  await close(page, 'calendar');
  await close(page, 'weather');

  // the site: asked for in a new tab, by the icon, and again by the button on the page
  expect(await page.evaluate(() => window.__opened)).toEqual([]);
  await icon(page, 'browser').click();
  await expect(win(page, 'browser').locator('.brAddress')).toHaveText('https://wright-ai-solutions.com/');
  expect(await page.evaluate(() => window.__opened)).toEqual([['https://wright-ai-solutions.com/', '_blank', 'noopener']]);
  await win(page, 'browser').locator('.brGo').click();
  expect(await page.evaluate(() => window.__opened.length)).toBe(2);
  expect((await pc(page)).visits).toBe(2);
  // nothing of it is loaded into the game's own page
  await expect(page.locator('#computerOverlay iframe')).toHaveCount(0);
});

test('the hidden folder: eight folders down, each asking not to be opened, to a marketplace where nothing can be bought', async ({ page }) => {
  await begin(page);
  await logOn(page);
  await icon(page, 'files').click();
  const files = win(page, 'files');
  await expect(files.locator('.pcTitleText')).toHaveText('hidden');
  await expect(files.locator('.flPath')).toHaveText('Desktop>hidden');
  // down the folders, each named as the next thing not to do
  const chain = ['hidden', 'private', 'stop', 'dont open', 'are you stupid', 'dude seriously', 'STOP!!!', 'LAST CHANCE'];
  for (let depth = 1; depth < chain.length; depth++) {
    await expect(files.locator('.flItem .pcIconName')).toHaveText(chain[depth]);
    await files.locator('.flItem').click();
    await expect(files.locator('.pcTitleText')).toHaveText(chain[depth]);
    expect((await pc(page)).files).toMatchObject({ depth: depth + 1, path: chain.slice(0, depth + 1) });
  }
  await expect(files.locator('.flPath')).toHaveText('Desktop>' + chain.join('>'));
  // a folder on the way can be gone back up to
  await files.locator('.flCrumb.link', { hasText: /^stop$/ }).click();
  await expect(files.locator('.flItem .pcIconName')).toHaveText('dont open');
  for (let depth = 3; depth < chain.length; depth++) await files.locator('.flItem').click();

  // at the bottom of them: the marketplace
  await expect(files.locator('.flItem .pcIconName')).toHaveText('dark web marketplace');
  await files.locator('.flItem').click();
  const market = win(page, 'market');
  await expect(market).toBeVisible();
  await expect(market.locator('.mkTitle')).toHaveText('THE DARK WEB MARKETPLACE');
  const listings = (await pc(page)).market.listings;
  expect(listings).toBeGreaterThanOrEqual(12);
  await expect(market.locator('.mkCard')).toHaveCount(listings);
  // every listing has a name, a description and a price
  for (const part of ['.mkName', '.mkBlurb', '.mkPrice']) await expect(market.locator('.mkCard ' + part)).toHaveCount(listings);
  await expect(market.locator('.mkBuy')).toBeDisabled();
  await expect(market.locator('.mkLines')).toHaveText('Nothing yet. Good.');

  // into the cart: a forged hall pass, twice, and a haunted stapler
  await market.locator('[data-listing="hallpass"] .mkAdd').click();
  await market.locator('[data-listing="hallpass"] .mkAdd').click();
  await market.locator('[data-listing="stapler"] .mkAdd').click();
  await expect(market.locator('.mkLines li')).toHaveText(['2 × Forged hall pass (lifetime)', 'Haunted stapler']);
  await expect(market.locator('.mkTotal')).toHaveText('Total: $96');
  expect((await pc(page)).market).toMatchObject({ cart: ['hallpass', 'hallpass', 'stapler'], total: 96, outcome: -1 });
  // "buy": nothing is bought, and the till says so in its own way
  await market.locator('.mkBuy').click();
  await expect(market.locator('.mkOutcome')).toHaveText('Payment declined. That is a library card. It is also overdue.');
  expect((await pc(page)).market).toMatchObject({ cart: [], total: 0, outcome: 0, bought: 1 });
  await expect(market.locator('.mkBuy')).toBeDisabled();
  // ...a different way each time
  await market.locator('[data-listing="kidney"] .mkAdd').click();
  await expect(market.locator('.mkOutcome')).toBeHidden();
  await market.locator('.mkBuy').click();
  await expect(market.locator('.mkOutcome')).toContainText('six to eight business semesters');
  // no link leads out of it, and nothing was asked of any other site
  await expect(market.locator('a')).toHaveCount(0);
  expect(await page.evaluate(() => window.__opened)).toEqual([]);
});

test('checkers: a move is clicked, a jump must be taken, and the machine cheats in the open sooner than lose', async ({ page }) => {
  test.slow();
  await begin(page);
  await logOn(page);
  await icon(page, 'checkers').click();
  const board = win(page, 'checkers');
  const square = (at) => board.locator(`.ckSquare[data-at="${at}"]`);
  await expect(board.locator('.ckSquare')).toHaveCount(64);
  await expect(board.locator('.ckSquare.piece.yours')).toHaveCount(12);
  await expect(board.locator('.ckSquare.piece.theirs')).toHaveCount(12);
  await expect(board.locator('.ckStatus')).toHaveText('Your move. You are red.');
  expect((await pc(page)).checkers.moves).toHaveLength(7);

  // a man is picked up, where it can go is shown, and it goes there; then the machine moves
  await square('52').click();
  await expect(square('52')).toHaveClass(/selected/);
  await expect(board.locator('.ckSquare.target')).toHaveCount(2);
  await square('43').click();
  await expect(square('43')).toHaveClass(/yours/);
  await expect(square('52')).not.toHaveClass(/piece/);
  await expect.poll(async () => (await pc(page)).checkers, { timeout: 30_000 }).toMatchObject({ busy: false, turn: 1 });
  let game = (await pc(page)).checkers;
  expect(game.rows.slice(0, 4).join('')).not.toBe('.m.m.m.mm.m.m.m..m.m.m.m........');
  expect(game.over).toBe(null);
  expect(game.cheats).toEqual([]);
  // ...and a second move of each
  const next = game.moves[0];
  await square(next.from).click();
  await square(next.to).click();
  await expect.poll(async () => (await pc(page)).checkers, { timeout: 30_000 }).toMatchObject({ busy: false, turn: 1 });

  // a jump on offer has to be taken: no other piece can be picked up
  await hooks(page, (s) => s.computer.checkers(['.m......', '........', '........', '....m...', '...p....', '........', '.....p..', '......p.']));
  await square('65').click();
  await expect(board.locator('.ckStatus')).toHaveText('You have a jump, so you have to take it. Those are the rules.');
  await expect(board.locator('.ckSquare.selected')).toHaveCount(0);
  await square('43').click();
  await expect(board.locator('.ckSquare.target')).toHaveCount(1);
  await square('25').click();
  await expect.poll(async () => (await pc(page)).checkers.busy, { timeout: 30_000 }).toBe(false);
  game = (await pc(page)).checkers;
  expect(game.theirs).toBeGreaterThanOrEqual(1);

  // the machine's last piece is taken. It does not lose: it has more, and says so
  await hooks(page, (s) => s.computer.checkers(['........', '........', '........', '....m...', '...p....', '........', '.p.p....', 'p.p.....']));
  expect((await pc(page)).checkers).toMatchObject({ yours: 5, theirs: 1 });
  await square('43').click();
  await square('25').click();
  await expect.poll(async () => (await pc(page)).checkers.busy, { timeout: 30_000 }).toBe(false);
  game = (await pc(page)).checkers;
  expect(game.cheats).toContain('reinforcements');
  expect(game.theirs).toBeGreaterThanOrEqual(3);
  expect(game.over === null || game.over === 'machine' || game.over === 'draw').toBe(true);
  await expect(board.locator('.ckStatus')).toHaveClass(/cheated/);
  await expect(board.locator('.ckPromise')).toHaveText('This program has never lost a game of checkers. It says so itself.');

  // played on at random for a good while, the player is never the winner
  for (let i = 0; i < 25; i++) {
    game = (await pc(page)).checkers;
    if (game.over) break;
    const move = game.moves[i % game.moves.length];
    await square(move.from).click();
    await square(move.to).click();
    await expect.poll(async () => (await pc(page)).checkers.busy, { timeout: 30_000 }).toBe(false);
  }
  game = (await pc(page)).checkers;
  expect(['machine', 'draw', null]).toContain(game.over);
  // a new game puts the board back
  await board.locator('.pcButton', { hasText: 'New game' }).click();
  expect((await pc(page)).checkers).toMatchObject({ yours: 12, theirs: 12, cheats: [], over: null });
  // the game is still there after getting up and sitting down again
  await square('50').click();
  await square('41').click();
  await expect.poll(async () => (await pc(page)).checkers, { timeout: 30_000 }).toMatchObject({ busy: false, turn: 1 });
  const left = (await pc(page)).checkers.rows;
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await logOn(page);
  await expect(win(page, 'checkers')).toBeVisible();
  expect((await pc(page)).checkers.rows).toEqual(left);
});

test('Chalkword: five letters, six tries, each letter marked; typed on the keyboard or on its own keys', async ({ page }) => {
  await begin(page);
  await logOn(page);
  await icon(page, 'words').click();
  const game = win(page, 'words');
  await expect(game.locator('.pcTitleText')).toHaveText('Chalkword');
  await expect(game.locator('.cwTile')).toHaveCount(30);
  await expect(game.locator('.cwKey')).toHaveCount(28);
  // (the word is one of the game's own list; the test picks it)
  expect((await pc(page)).words.answer).toMatch(/^[a-z]{5}$/);
  await hooks(page, (s) => s.computer.words('chalk'));
  await expect(game.locator('.cwStatus')).toHaveText('Five letters. Tries left: 6.');

  // typed on the keyboard: too short is not a try
  await page.keyboard.type('lat');
  await page.keyboard.press('Enter');
  await expect(game.locator('.cwStatus')).toHaveText('It has to be five letters.');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('tch');
  await expect(game.locator('.cwRow').first().locator('.cwTile')).toHaveText(['L', 'A', 'T', 'C', 'H']);
  await page.keyboard.press('Enter');
  expect((await pc(page)).words.tries).toEqual([{ word: 'latch', marks: ['near', 'near', 'no', 'near', 'near'] }]);
  await expect(game.locator('.cwRow').first().locator('.cwTile.near')).toHaveCount(4);
  await expect(game.locator('.cwRow').first().locator('.cwTile.no')).toHaveText('T');
  await expect(game.locator('.cwStatus')).toHaveText('Five letters. Tries left: 5.');
  // the keys underneath remember
  await expect(game.locator('.cwKey', { hasText: /^T$/ })).toHaveClass(/\bno\b/);
  await expect(game.locator('.cwKey', { hasText: /^L$/ })).toHaveClass(/\bnear\b/);
  // nobody in the room walked anywhere for all that typing, and nothing was paused
  expect(await hooks(page, (s) => s.paused)).toBe(false);

  // on its own keys: the word itself
  for (const letter of 'CHALK') await game.locator('.cwKey', { hasText: new RegExp('^' + letter + '$') }).click();
  await game.locator('.cwKey.go').click();
  await expect(game.locator('.cwRow').nth(1).locator('.cwTile.right')).toHaveCount(5);
  await expect(game.locator('.cwStatus')).toHaveText('Chalked up in 2. Gold star.');
  expect((await pc(page)).words).toMatchObject({ state: 'won', played: 1, won: 1 });

  // another word, and six wrong tries lose it
  await game.locator('.pcButton', { hasText: 'Another word' }).click();
  await hooks(page, (s) => s.computer.words('desks'));
  for (let i = 0; i < 6; i++) {
    await page.keyboard.type('brown');
    await page.keyboard.press('Enter');
  }
  await expect(game.locator('.cwStatus')).toHaveText('Out of chalk. It was DESKS.');
  expect((await pc(page)).words).toMatchObject({ state: 'lost', played: 2, won: 1 });
});

test('on a day of the school week the computer knows what day it is', async ({ page }) => {
  await page.addInitScript(() => {
    window.open = () => null;
    if (localStorage.getItem('substitute.mode') === null) localStorage.setItem('substitute.mode', 'week');
    if (localStorage.getItem('substitute.week') === null) localStorage.setItem('substitute.week', JSON.stringify({ grades: { monday: 'B', tuesday: 'B', wednesday: 'B' } }));
  });
  await openGame(page);
  await expect(page.locator('#weekStartBtn')).toContainText('Thursday');
  await page.locator('#weekStartBtn').click();
  await page.waitForFunction(() => window.__substitute && window.__substitute.running);
  await freezeRandomness(page);
  expect(await hooks(page, (s) => s.game.day.id)).toBe('thursday');
  await logOn(page);
  await icon(page, 'calendar').click();
  await expect(win(page, 'calendar').locator('.cdToday')).toHaveText('Today is Thursday.');
  await expect(win(page, 'calendar').locator('.cdDay.today')).toHaveCount(1);
  await expect(win(page, 'calendar').locator('.cdDay.today strong')).toHaveText('Thursday');
  await expect(win(page, 'calendar').locator('.cdDay.today em')).toHaveText('Today');
  await close(page, 'calendar');
  await icon(page, 'weather').click();
  await expect(win(page, 'weather').locator('.wxNow')).toHaveText('100% chance of chanting');
  await close(page, 'weather');
  await icon(page, 'wifi').click();
  await expect(win(page, 'wifi').locator('.wfStatus')).toHaveText('Connected to Room204_Guest. The signal is being jammed by megaphones.');
});

test('in Spanish the computer speaks Spanish, and the folders keep their names', async ({ page }) => {
  await page.addInitScript(() => { window.open = () => null; localStorage.setItem('substitute.language', 'es'); });
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await logOn(page);
  await expect(page.locator('#computerOverlay .pcDesktop .pcIconName')).toHaveText(['Damas', 'Tizapalabra', 'hidden', 'El tiempo', 'Calculadora', 'Wifi', 'Calendario', 'wright-ai-solutions.com']);
  await icon(page, 'files').click();
  for (let i = 0; i < 7; i++) await win(page, 'files').locator('.flItem').click();
  await expect(win(page, 'files').locator('.flPath')).toHaveText('Escritorio>hidden>private>stop>dont open>are you stupid>dude seriously>STOP!!!>LAST CHANCE');
  await win(page, 'files').locator('.flItem').click();
  await expect(win(page, 'market').locator('.mkTitle')).toHaveText('EL MERCADO DE LA WEB OSCURA');
  await expect(win(page, 'market').locator('[data-listing="hallpass"] .mkName')).toHaveText('Pase de pasillo falsificado (vitalicio)');
});

test('on a phone the computer is used by tapping, a window takes the whole screen, and Log off is in reach', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.addInitScript(() => { window.open = () => null; });
  await openGame(page);
  await page.locator('#startBtn').tap();
  await page.waitForFunction(() => window.__substitute.running);
  await freezeRandomness(page);
  // looked at from close by, the action button uses it
  await hooks(page, async (s) => { s.lookAt(-3.57, 1.02, -4.5, -3.4, -3.8); await s.advance(100); await s.advance(100); });
  await expect(page.locator('#actPrimary')).toHaveText('Use');
  await page.locator('#actPrimary').tap();
  await expect(screen(page)).toBeVisible();
  await expect(page.locator('#computerLogOff')).toHaveText('Log off');
  const off = await page.locator('#computerLogOff').boundingBox();
  expect(off.height).toBeGreaterThanOrEqual(44);
  // every icon is on the screen
  const stage = await page.locator('#stage').boundingBox();
  for (const app of ['checkers', 'words', 'files', 'weather', 'calc', 'wifi', 'calendar', 'browser']) {
    const box = await icon(page, app).boundingBox();
    expect(box.x, app).toBeGreaterThanOrEqual(stage.x);
    expect(box.x + box.width, app).toBeLessThanOrEqual(stage.x + stage.width + 1);
    expect(box.height, app).toBeGreaterThanOrEqual(44);
  }
  // a window is the whole screen above the bar, and its close button is a finger wide
  await icon(page, 'checkers').tap();
  // (once it has finished opening)
  await expect.poll(async () => (await win(page, 'checkers').boundingBox()).width).toBeGreaterThan(stage.width - 0.05);
  const x = await win(page, 'checkers').locator('.pcClose').boundingBox();
  expect(Math.round(Math.min(x.width, x.height))).toBeGreaterThanOrEqual(44);
  // the board fits across it, and a man moves at a tap
  const boardBox = await win(page, 'checkers').locator('.ckBoard').boundingBox();
  expect(boardBox.x + boardBox.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
  await win(page, 'checkers').locator('.ckSquare[data-at="52"]').tap();
  await win(page, 'checkers').locator('.ckSquare[data-at="43"]').tap();
  await expect(win(page, 'checkers').locator('.ckSquare[data-at="43"]')).toHaveClass(/yours/);
  await win(page, 'checkers').locator('.pcClose').tap();
  await page.locator('#computerLogOff').tap();
  await expect(screen(page)).toBeHidden();
  await context.close();
});

import { test, expect } from '@playwright/test';
import { freezeRandomness, hooks, openGame, startRound, watchPage } from './helpers.js';

// The computer on the teacher's desk (src/computer/): walked up to and used, the teacher sits down
// at it and its monitor stands in the view, with the class still in sight beside it; the class
// does not wait. On it: checkers against a machine that never loses, a five-letter word game, a
// folder that says not to open it (and the folders inside that one), the weather, a calculator,
// the Wi-Fi, the calendar, and the one site that really opens.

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

// Where the monitor is in the game's window, and how many of the class can be seen past it: the
// students whose heads are drawn inside the window and not behind the monitor.
const view = (page) => hooks(page, (s) => {
  const stage = document.getElementById('stage').getBoundingClientRect();
  const m = document.querySelector('#computerOverlay .pcMonitor').getBoundingClientRect();
  const heads = s.game.roster.map((r) => {
    const p = s.world.students[r.id].userData.headWorld.clone().project(s.camera);
    return { id: r.id, front: p.z < 1, x: stage.left + (p.x + 1) / 2 * stage.width, y: stage.top + (1 - p.y) / 2 * stage.height };
  });
  const inSight = heads.filter((p) => p.front && p.x > stage.left + 8 && p.x < stage.right - 8 && p.y > stage.top + 8 && p.y < stage.bottom - 8
    && !(p.x > m.left && p.x < m.right && p.y > m.top && p.y < m.bottom));
  return {
    stage: { w: stage.width, h: stage.height },
    monitor: { left: (m.left - stage.left) / stage.width, right: (m.right - stage.left) / stage.width, top: (m.top - stage.top) / stage.height, bottom: (m.bottom - stage.top) / stage.height },
    inSight: inSight.map((p) => p.id),
    shifted: !!(s.camera.view && s.camera.view.enabled),
  };
});

// Sits the teacher down at the computer without the walk to the desk.
async function logOn(page) {
  await hooks(page, (s) => s.computer.open());
  await expect(screen(page)).toBeVisible();
}

test('the computer on the desk is walked up to and used: the teacher sits at it with the class in sight past the monitor, the class does not wait, and Esc or Log off leaves', async ({ page }) => {
  const problems = watchPage(page);
  await begin(page);
  await expect(screen(page)).toBeHidden();
  // looked at from close by, it offers itself
  await hooks(page, async (s) => { s.lookAt(-3.57, 1.02, -4.5, -3.4, -3.8); await s.advance(100); await s.advance(100); });
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('computer');
  await expect(page.locator('#prompt')).toHaveText(/E\s*Use the computer/);
  await page.keyboard.press('e');
  await expect(screen(page)).toBeVisible();
  expect(await pc(page)).toMatchObject({ open: true, seated: true, windows: [], top: null });
  // the teacher is in their chair, and the monitor is not the whole of the view: it stands on
  // the left of it, and most of the class is in sight to the right
  await hooks(page, (s) => s.holdTime());
  await play(page, 1.5);
  expect(await hooks(page, (s) => s.camera.position.y)).toBeLessThan(1.3);
  let seen = await view(page);
  expect(seen.monitor.left).toBeGreaterThanOrEqual(0);
  expect(seen.monitor.right).toBeLessThan(0.7);
  expect(seen.monitor.right - seen.monitor.left, 'wide enough to read').toBeGreaterThan(0.5);
  expect(seen.monitor.bottom - seen.monitor.top).toBeGreaterThan(0.75);
  expect(seen.shifted).toBe(true);
  expect(seen.inSight.length, 'students in sight past the monitor: ' + seen.inSight).toBeGreaterThanOrEqual(5);
  // their name tags are drawn there too, in the open
  const tags = await page.evaluate(() => {
    const m = document.querySelector('#computerOverlay .pcMonitor').getBoundingClientRect();
    return [...document.querySelectorAll('#studentLayer .tag')].filter((tag) => { const r = tag.getBoundingClientRect(); return tag.checkVisibility() && r.width > 0 && r.left > m.right; }).length;
  });
  expect(tags).toBeGreaterThanOrEqual(4);
  // the same in a smaller window
  await page.setViewportSize({ width: 1024, height: 640 });
  await expect.poll(async () => (await view(page)).stage.w).toBeLessThan(1100);
  await play(page, 0.5);
  seen = await view(page);
  expect(seen.monitor.right).toBeLessThan(0.72);
  expect(seen.inSight.length, 'in a smaller window: ' + seen.inSight).toBeGreaterThanOrEqual(4);
  await page.setViewportSize({ width: 1280, height: 720 });
  await play(page, 0.5);
  // every icon is there, the folder and the site under their own names
  await expect(page.locator('#computerOverlay .pcDesktop .pcIconName')).toHaveText(['Checkers', 'Chalkword', 'hidden', 'Staff only', 'Weather', 'Calculator', 'Wi-Fi', 'Calendar', 'wright-ai-solutions.com']);
  await expect(page.locator('#computerLogOff')).toHaveText('Log off (Esc)');

  // the class has not stopped: the clock runs, nothing is paused, and the bar says how loud the room is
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

  // Esc looks up from it (and pauses nothing): the teacher is still in their chair, and the view is the whole of the room again
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  expect(await pc(page)).toMatchObject({ open: false, seated: true });
  expect(await hooks(page, (s) => !!(s.camera.view && s.camera.view.enabled))).toBe(false);
  // ...and so does Log off (the screen is to the teacher's right, from the chair)
  await hooks(page, async (s) => {
    s.lookAt(-3.57, 1.02, -4.5, s.player.x, s.player.z);
    s.player.pitch = Math.atan2(1.02 - s.player.eye, Math.hypot(-3.57 - s.player.x, -4.5 - s.player.z));
    await s.advance(100);
    await s.advance(100);
  });
  await expect.poll(() => hooks(page, (s) => s.context()?.kind)).toBe('computer');
  await page.keyboard.press('e');
  await expect(screen(page)).toBeVisible();
  await page.locator('#computerLogOff').click();
  await expect(screen(page)).toBeHidden();
  // walking gets the teacher up from the desk
  await page.keyboard.down('w');
  await expect.poll(() => hooks(page, (s) => s.desk().seated)).toBe(false);
  await page.keyboard.up('w');
  // the period ending takes the teacher off it
  await logOn(page);
  await hooks(page, (s) => s.fastForward(400));
  await expect(page.locator('#endOverlay')).toBeVisible();
  await expect(screen(page)).toBeHidden();
  expect(problems.errors).toEqual([]);
});

test('the clock on the computer is the period’s own: the same minute as the one at the top of the game’s screen, stopped when it is, and past the bell with it', async ({ page }) => {
  await begin(page);
  await logOn(page);
  await hooks(page, (s) => s.holdTime());
  const clocks = async () => { await play(page, 0.5); return { pc: await page.locator('#computerOverlay .pcClock').textContent(), hud: await page.locator('#clockValue').textContent() }; };
  let now = await clocks();
  expect(now.pc).toBe(now.hud);
  expect(now.hud).toBe('9:05');
  // minute by minute through the period
  for (const seconds of [5, 20, 33, 47]) {
    await hooks(page, (s, n) => { s.game.spawnTimer = Infinity; s.fastForward(n, {}, 'ask'); }, seconds);
    now = await clocks();
    expect(now.pc, 'after another ' + seconds + ' seconds').toBe(now.hud);
  }
  expect(now.hud).not.toBe('9:05');
  // stopped (the game paused): both stay where they are
  await page.locator('#computerLogOff').focus();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#pauseOverlay')).toBeVisible();
  const paused = await clocks();
  expect(paused).toEqual(now);
  await page.locator('#resumeBtn').click();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await expect(screen(page)).toBeVisible();
  // the bell, and on past it: the teacher stays, and so does the computer
  await hooks(page, (s) => s.fastForward(400, {}, 'ask'));
  await expect(page.locator('#bellOverlay')).toBeVisible();
  await page.locator('#bellStayBtn').click();
  await expect(screen(page)).toBeVisible();
  await hooks(page, (s) => s.rules.tick(s.game, 30, {}));
  now = await clocks();
  expect(now.pc).toBe(now.hud);
  expect(now.hud).toMatch(/^9:5[1-9]|^10:/);
});

test('the small apps: the weather, a calculator that works, the Wi-Fi, the calendar, and the site that really opens', async ({ page }) => {
  await begin(page);
  await logOn(page);

  await icon(page, 'weather').click();
  await expect(win(page, 'weather')).toBeVisible();
  await expect(win(page, 'weather').locator('.pcTitleText')).toHaveText('Weather');
  // 72 degrees and sunny, and a forecast of more of the same
  await expect(win(page, 'weather').locator('.wxTemp')).toHaveText('72°');
  await expect(win(page, 'weather').locator('.wxNow')).toHaveText('Sunny');
  await expect(win(page, 'weather').locator('.wxDay')).toHaveCount(5);
  await expect(win(page, 'weather').locator('.wxDay strong')).toHaveText(['Tomorrow', 'The day after', 'In three days', 'In four days', 'Next week']);
  await expect(win(page, 'weather').locator('.wxDay .wxDayTemp')).toHaveText(['72°', '72°', '72°', '72°', '72°']);
  await expect(win(page, 'weather').locator('.wxDay small').first()).toHaveText('Sunny. Again.');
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
  await expect(board.locator('.ckPromise').first()).toHaveText('This program has never lost a game of checkers. It says so itself.');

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
  const left = (await pc(page)).checkers;
  await expect(board.locator('.ckNote')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await logOn(page);
  await expect(win(page, 'checkers')).toBeVisible();
  const back = (await pc(page)).checkers;
  expect({ rows: back.rows, turn: back.turn, cheats: back.cheats, moves: back.moves }).toEqual({ rows: left.rows, turn: left.turn, cheats: left.cheats, moves: left.moves });
  // ...and says so, until the next move
  await expect(board.locator('.ckNote')).toHaveText('Picked up where you left it.');
  await expect(board.locator('.ckPromise').last()).toHaveText('Get up whenever you like: the game waits for you until the bell.');
  await square(back.moves[0].from).click();
  await expect(board.locator('.ckNote')).toBeHidden();
});

test('checkers: a jump is seen, hop by hop, with the taken pieces leaving the board; and a game left in the middle of the machine’s turn waits', async ({ page }) => {
  test.slow();
  await begin(page);
  await logOn(page);
  await icon(page, 'checkers').click();
  const board = win(page, 'checkers');
  const square = (at) => board.locator(`.ckSquare[data-at="${at}"]`);
  // everything that is put in the air over the board is noted
  const watchBoard = () => page.evaluate(() => {
    window.__flown = [];
    new MutationObserver((changes) => { for (const c of changes) for (const n of c.addedNodes) if (n.className) window.__flown.push(n.className); })
      .observe(document.querySelector('#computerOverlay .ckBoard'), { childList: true });
  });
  // a double jump for the player: over 43 to 34, and on over 25 to 16 (as a player sees it: nothing is hurried)
  const position = ['.m......', '........', '.....m..', '........', '...m....', '..p.....', '........', 'p.......'];
  await hooks(page, (s, rows) => s.computer.checkers(rows, true), position);
  await watchBoard();
  await square('52').click();
  await expect(board.locator('.ckSquare.target')).toHaveCount(1);
  await square('16').click();
  await expect.poll(async () => (await pc(page)).checkers.seen.slice(0, 4)).toEqual(['hop 52-34', 'gone 43', 'hop 34-16', 'gone 25']);
  await expect.poll(async () => (await pc(page)).checkers.busy, { timeout: 30_000 }).toBe(false);
  let game = (await pc(page)).checkers;
  // both of them were taken, and the machine's own move was seen too
  expect(game.rows[4][3] + game.rows[2][5]).toBe('..');
  expect(game.seen.length).toBeGreaterThanOrEqual(5);
  expect(game.seen.slice(4).some((what) => /^(step|hop) /.test(what)), 'the machine’s own move: ' + game.seen).toBe(true);
  const flown = await page.evaluate(() => window.__flown);
  expect(flown.filter((c) => /ckFly/.test(c) && /yours/.test(c) && !/ckGone/.test(c)).length, 'the jumping piece, once for each hop').toBe(2);
  expect(flown.filter((c) => /ckGone/.test(c) && /theirs/.test(c)).length, 'each piece taken leaves the board').toBe(2);
  expect(flown.some((c) => /ckFly/.test(c) && /theirs/.test(c) && !/ckGone/.test(c)), 'the machine’s piece is seen to move').toBe(true);
  // nothing is left in the air
  await expect(board.locator('.ckFly')).toHaveCount(0);

  // the machine's last piece taken: its reinforcements are seen to arrive
  await hooks(page, (s) => s.computer.checkers(['........', '........', '........', '....m...', '...p....', '........', '.p.p....', 'p.p.....'], true));
  await square('43').click();
  await square('25').click();
  await expect(board.locator('.ckSquare.arrived').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await pc(page)).checkers.busy, { timeout: 30_000 }).toBe(false);
  expect((await pc(page)).checkers.cheats).toContain('reinforcements');

  // with less motion asked for, nothing flies: the hops are made, in turn, where they stand
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await hooks(page, (s, rows) => s.computer.checkers(rows, true), position);
  await watchBoard();
  await square('52').click();
  await square('16').click();
  await expect.poll(async () => (await pc(page)).checkers.busy, { timeout: 30_000 }).toBe(false);
  game = (await pc(page)).checkers;
  expect(game.rows[4][3] + game.rows[2][5]).toBe('..');
  expect(game.seen).toEqual([]);
  expect(await page.evaluate(() => window.__flown)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // getting up in the middle of the machine's turn: the game waits, exactly as it stood
  await board.locator('.pcButton', { hasText: 'New game' }).click();
  await hooks(page, (s) => s.computer.checkers(null));
  await square('52').click();
  await square('43').click();
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await page.waitForTimeout(2500);
  game = (await pc(page)).checkers;
  expect(game.busy, 'the machine has not moved while the teacher was away').toBe(true);
  expect(game.rows.slice(0, 3)).toEqual(['.m.m.m.m', 'm.m.m.m.', '.m.m.m.m']);
  expect(game.rows[4]).toBe('...p....');
  // back at the desk, it makes its move
  await logOn(page);
  await expect.poll(async () => (await pc(page)).checkers, { timeout: 30_000 }).toMatchObject({ busy: false, turn: 1 });
  expect((await pc(page)).checkers.rows.slice(0, 4).join('')).not.toBe('.m.m.m.mm.m.m.m..m.m.m.m........');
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

  // left in the middle of a word and come back to: it is where it was, and says so
  await page.keyboard.type('ch');
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await logOn(page);
  expect((await pc(page)).words).toMatchObject({ answer: 'chalk', typing: 'ch', state: 'playing', resumed: true });
  await expect(game.locator('.cwStatus')).toHaveText('Picked up where you left it. Five letters. Tries left: 5.');
  await expect(game.locator('.cwRow').nth(1).locator('.cwTile').first()).toHaveText('C');
  await expect(game.locator('.pcButton', { hasText: 'New word' })).toBeVisible();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(game.locator('.cwStatus')).toHaveText('Five letters. Tries left: 5.');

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
  // (the weather is the same whatever is going on outside the window)
  await expect(win(page, 'weather').locator('.wxTemp')).toHaveText('72°');
  await expect(win(page, 'weather').locator('.wxNow')).toHaveText('Sunny');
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
  await expect(page.locator('#computerOverlay .pcDesktop .pcIconName')).toHaveText(['Damas', 'Tizapalabra', 'hidden', 'Solo personal', 'El tiempo', 'Calculadora', 'Wifi', 'Calendario', 'wright-ai-solutions.com']);
  await icon(page, 'files').click();
  for (let i = 0; i < 7; i++) await win(page, 'files').locator('.flItem').click();
  await expect(win(page, 'files').locator('.flPath')).toHaveText('Escritorio>hidden>private>stop>dont open>are you stupid>dude seriously>STOP!!!>LAST CHANCE');
  await win(page, 'files').locator('.flItem').click();
  await expect(win(page, 'market').locator('.mkTitle')).toHaveText('EL MERCADO DE LA WEB OSCURA');
  await expect(win(page, 'market').locator('[data-listing="hallpass"] .mkName')).toHaveText('Pase de pasillo falsificado (vitalicio)');
});

test('on a phone the computer is used by tapping: the monitor is the bottom of the view with the class above it, a window takes the whole monitor, and Log off is in reach', async ({ browser }) => {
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
  // the monitor is the bottom of the view, all the way across; the class is in the strip above it
  await hooks(page, async (s) => { for (let i = 0; i < 6; i++) await s.advance(200); });
  const seen = await view(page);
  expect(seen.monitor.left).toBeLessThan(0.01);
  expect(seen.monitor.right).toBeGreaterThan(0.99);
  expect(seen.monitor.top).toBeGreaterThan(0.2);
  expect(seen.monitor.top).toBeLessThan(0.35);
  expect(seen.monitor.bottom).toBeGreaterThan(0.99);
  expect(seen.inSight.length, 'students in sight above the monitor: ' + seen.inSight).toBeGreaterThanOrEqual(3);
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
  // a window is the whole of the monitor above the bar, and its close button is a finger wide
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

test('the computer asks who is there: the way in is on the sticky note on the monitor, a wrong password says so and can be tried again, the keys typed there move nobody, and once in, the teacher stays in', async ({ page }) => {
  await begin(page);
  // (a test starts already on the desktop: this one starts where a player does)
  await hooks(page, (s) => s.computer.login(false));
  // the note is on the monitor in the room too
  expect(await hooks(page, (s) => { let found = false; s.scene.traverse((o) => { if (o.name === 'computerNote') found = o.visible; }); return found; })).toBe(true);
  await logOn(page);
  const login = page.locator('#computerOverlay .pcLogin');
  await expect(login).toBeVisible();
  await expect(page.locator('#computerOverlay .pcDesktop')).toBeHidden();
  await expect(page.locator('#computerOverlay .pcTaskbar')).toBeHidden();
  await expect(page.locator('#computerUser')).toBeFocused();
  await expect(page.locator('#computerLoginWrong')).toBeHidden();
  // the note is on the monitor's frame, in sight, with the user and the password on it
  const note = page.locator('#computerNote');
  await expect(note).toBeVisible();
  await expect(note.locator('.pcStickyValue')).toHaveText(['substitute@wright-ai-solutions.com', 'Password123']);
  expect(await note.evaluate((n) => { const r = n.getBoundingClientRect(); const s = document.getElementById('stage').getBoundingClientRect(); return r.left >= s.left && r.right <= s.right && r.top >= s.top && r.bottom <= s.bottom; })).toBe(true);

  // what is typed is typed: the teacher does not walk, and nothing in the room is used
  const stood = await hooks(page, (s) => ({ x: s.player.x, z: s.player.z }));
  await page.keyboard.type('wasd');
  await page.keyboard.down('w');
  await play(page, 0.5);
  await page.keyboard.up('w');
  await page.keyboard.press('r');
  expect(await hooks(page, (s) => ({ x: s.player.x, z: s.player.z }))).toEqual(stood);
  await expect(page.locator('#seatChart')).toBeHidden();
  await expect(page.locator('#computerUser')).toHaveValue('wasdwr');

  // the wrong password: it says so, and nothing is locked
  await page.locator('#computerUser').fill('substitute@wright-ai-solutions.com');
  await page.locator('#computerPassword').fill('password123');
  await page.keyboard.press('Enter');
  await expect(page.locator('#computerLoginWrong')).toBeVisible();
  await expect(login).toBeVisible();
  expect(await pc(page)).toMatchObject({ signedIn: false, wrong: true });
  for (let i = 0; i < 4; i++) await page.locator('#computerSignIn').click();
  await expect(login).toBeVisible();
  await expect(page.locator('#computerPassword')).toBeEnabled();
  // the right password and somebody else's name: no
  await page.locator('#computerUser').fill('principal@wright-ai-solutions.com');
  await page.locator('#computerPassword').fill('Password123');
  await page.locator('#computerSignIn').click();
  await expect(login).toBeVisible();

  // the user in any case, the password as written: the desktop
  await page.locator('#computerUser').fill('  Substitute@Wright-AI-Solutions.com ');
  await page.locator('#computerPassword').fill('Password123');
  await page.keyboard.press('Enter');
  await expect(login).toBeHidden();
  await expect(page.locator('#computerOverlay .pcDesktop')).toBeVisible();
  await expect(icon(page, 'checkers')).toBeVisible();
  expect(await pc(page)).toMatchObject({ signedIn: true });
  // (the note is out of the way of the windows now: it is still on the monitor in the room)
  await expect(note).toBeHidden();

  // looked up from and sat back down at: still in, and it is kept with the save
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await logOn(page);
  await expect(login).toBeHidden();
  await expect(page.locator('#computerOverlay .pcDesktop')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('substitute.computerLogin'))).toBe('1');
});

test('the way out of the login is the way out of the chair: Esc, or its own button, and nobody is let in by leaving', async ({ page }) => {
  await begin(page);
  await hooks(page, (s) => s.computer.login(false));
  await logOn(page);
  await expect(page.locator('#computerOverlay .pcLogin')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(screen(page)).toBeHidden();
  await expect(page.locator('#pauseOverlay')).toBeHidden();
  await logOn(page);
  await page.locator('#computerOverlay .pcLogin .pcButton:not(.primary)').click();
  await expect(screen(page)).toBeHidden();
  expect(await pc(page)).toMatchObject({ open: false, signedIn: false });
});

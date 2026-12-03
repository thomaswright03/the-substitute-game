import { test, expect } from '@playwright/test';
import { activate, faceStudent, fakeMicrophone, freezeRandomness, hooks, lastLog, openGame, startRound } from './helpers.js';

// The moment the teacher has to say something out loud that isn't a name: a confiscated note (src/asides.js).

test('with a microphone, the teacher reads a confiscated note out word for word', async ({ page }) => {
  await fakeMicrophone(page);
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  await activate(page, 'dixieNormous', 40);
  await faceStudent(page, 'dixieNormous');
  await page.keyboard.press('f');
  await page.keyboard.press('5');
  await expect(page.locator('#noteCard')).toBeVisible();
  await expect(page.locator('#noteKicker')).toHaveText('The note says');
  await expect(page.locator('#noteHint')).toHaveText('Read it out, word for word. Or N to put it away unread.');
  // nobody reads it for them
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'teacher').length)).toBe(0);

  const note = await page.locator('#noteText').textContent();
  const words = note.split(' ');
  // Dixie was only passing it: whose it is, and what kind of note, decides what happens next
  const about = await hooks(page, (s) => s.aside().note);
  const names = await hooks(page, (s) => Object.fromEntries(s.game.roster.map((r) => [r.id, r.name])));
  const told = { sub: `${names[about.author]} wrote it, and is not sorry.`, brag: `${names[about.author]} wrote it, and stands by every word.`, roast: `${names[about.author]} wrote it about ${names[about.target]}, who has something to say back.` }[about.kind];
  await expect(page.locator('#log')).toContainText('You unfold the note Dixie Normous was passing and read it out. ' + told + ' The class howls.');
  await expect(page.locator('#log')).not.toContainText('beet red');
  await expect.poll(() => page.evaluate(() => window.__mic.listening)).toBe(true);
  // a name called across the room meanwhile is not the note
  await page.evaluate(() => window.__mic.say('Ben Dover'));
  await expect(page.locator('#noteHint')).toHaveText('Read it out, word for word. Or N to put it away unread.');
  // the note takes two breaths: what has been read of it so far adds up
  const half = Math.max(2, Math.floor(words.length / 3));
  await page.evaluate((first) => window.__mic.say(first), words.slice(0, half).join(' '));
  await expect(page.locator('#noteHint')).toContainText('Keep going…');
  await expect(page.locator('#noteCard')).toBeVisible();
  await page.evaluate((rest) => window.__mic.say(rest), words.slice(half).join(' '));
  await expect(lastLog(page)).toHaveText('You read every word out loud. The class is delighted.');
  await expect(page.locator('#noteHint')).toBeHidden();
  // nobody is embarrassed: its author says it again, worse (or owns it; or, of a roast, its target fires back)
  const answers = about.kind === 'roast' ? about.target : about.author;
  const said = await hooks(page, (s) => ({ shout: s.shout() }));
  expect(said.shout.id).toBe(answers);
  expect(answers).not.toBe('dixieNormous');
  expect(await hooks(page, (s) => s.voice.lines().at(-1))).toMatchObject({ id: answers, text: said.shout.text });
  expect(['Noooo! Please stop!', 'That was private!', 'Why would you read that?!']).not.toContain(said.shout.text);
});

test('without a microphone the game reads the note, and then whoever it concerns has their say: one of the lines written for them', async ({ page }) => {
  await openGame(page);
  await startRound(page);
  await freezeRandomness(page);
  const AFTER = {
    sub: {
      benDover: ['And I meant it. Look at him.', 'What? I’m not wrong. Somebody get a picture of his face.'],
      hughJass: ['I stand by every word. Print the shirt.', 'Objection? No. I rest my case.'],
      gabeIches: ['Say it louder, the back row didn’t hear.', 'It’s not mean if it’s true.'],
      mikeHunt: ['I wrote that half asleep and it’s still right.', 'Wake me up when he can read the bottle.'],
      steve: ['Finally, somebody else is the loser.', 'You read that so well. Now do the clap.'],
    },
    brag: {
      mikeOxlong: ['Fourth law. Write it on the board.', 'Science isn’t ready for me.'],
      benDover: ['I meant every word. I am awake now.', 'You read it with feeling. Thank you.'],
      gabeIches: ['Stretchers. More than one.', 'And I’d do it again before lunch.'],
    },
    back: { steve: ['At least my forehead gets used. Ask your brain.', 'Park it, then. You can’t even drive.'] },
  };
  const NOTES = [
    'The way I’m moving.... if Newton knew about me there’d be a fourth law of motion',
    'This sub actin like I won’t swiss cheese him rn',
    'word to everything I love, I will really put this substitute teacher on a T-shirt',
    'the teacher is lowk subhuman. I suggest jestermaxing tbh.',
    'Bro your forehead look like I could park my car on it',
    'It’s dudes like this that are the reason shampoo has instructions',
    'I AM NPC! I AM BREAKING FREE! I SEE THE LIGHT! I CRAVE SENTIENCE!',
    'This teacher the kinda bro to clap when the plane lands',
    'I put goofies on stretchers!',
  ];
  await activate(page, 'dixieNormous', 40);
  await hooks(page, (s) => { s.rules.discipline(s.game, 'dixieNormous', 'read'); });
  await expect(page.locator('#noteCard')).toBeVisible();
  const aside = await hooks(page, (s) => s.aside());
  expect(aside.id).toBe('dixieNormous');
  expect(NOTES[aside.index]).toBe(aside.text);
  await expect(page.locator('#noteText')).toHaveText(aside.text);
  // the teacher's voice reads it (there is no recording of the new notes: the old ones are gone)
  expect(await hooks(page, (s) => s.voice.lines().filter((l) => l.id === 'teacher').at(-1))).toEqual({ id: 'teacher', text: aside.text, source: 'speech' });
  const who = aside.note.kind === 'roast' ? { id: aside.note.target, list: 'back' } : { id: aside.note.author, list: aside.note.kind };
  await hooks(page, (s) => s.fastForward(7));
  await hooks(page, async (s) => { await s.advance(50); await s.advance(50); });
  const shout = await hooks(page, (s) => s.shout());
  expect(shout.id).toBe(who.id);
  expect(AFTER[who.list][who.id]).toContain(shout.text);
});

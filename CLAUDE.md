# Working on The Substitute

Read this before changing anything. It holds the owner's standing rules for this game, for
anyone working on it and for their Claude. The README holds everything else: how to run it,
how it is tested and where things are (see "Where to look" below).

The game is a paid Steam release made for streamers, so everything in it must be safe to sell
and safe to show on a stream.

## How changes get in

- Work on your own branch and open a pull request. Do not push to `main`: a push to `main`
  publishes a copy of the game to GitHub Pages straight away, and the owner's own sessions push
  to `main` too.
- Never deploy. The live site (Vercel) is deployed only by the owner.
- Before you open the pull request, run `npm run lint`, `npm run test:unit` and the Playwright
  specs for what you changed (`npx playwright test test/e2e/<name>.spec.js`). The full browser
  suite is slow; CI runs it. If several Claude sessions share one machine, run one Playwright
  run at a time.
- Say plainly in the pull request what you checked and what you did not, including whether
  anyone has actually watched or listened to the change in the game.
- Commit messages describe the change in plain sentences, like the ones already in the history.

## Recorded voices (ElevenLabs): credits are the owner's

- Every line spoken in the game is a recording made with the owner's ElevenLabs account. A
  recording run spends his credits, so nobody starts one without his yes for that run.
- He wants to see new or changed lines before anything is recorded. Write the lines into the
  game and show him the count: `npm run -s voices:generate -- --dry-run --directed` prints the
  lines still to record and their characters, and sends nothing.
- The "Record voices (ElevenLabs)" workflow waits for the owner's approval before every run, so
  starting it does nothing until he approves.
- Never re-record or replace Mike Hunt's existing recordings (the sleepy voice). The owner
  chose them and likes them as they are.
- `assets/voices/cast.json` never carries an ElevenLabs voice's account name for a cast
  member; use a neutral label such as "the owner's pick of <date>". After a recording run,
  remove any `caterer` or `hatMan` entries the recorder adds.

## Keys and secrets

- Never put an API key, token or password in a file, a commit, a log or a chat. Keys live only
  in GitHub repository or environment secrets and in Vercel environment variables.
- No `.env` files with keys. `npx vercel link` writes `_site/.env.local`; it is not to be
  committed.

## Sounds and music

- Only CC0, public domain, CC BY, or the owner's own files. Never CC BY-NC or any other
  non-commercial licence, never anything taken from YouTube, never Envato.
- Check the licence on the source page before using a file, and add it to
  `THIRD_PARTY_NOTICES.md` (page, uploader, licence).
- The owner picks sounds himself (he browses Freesound and sends links). Do not download sounds
  or other files without his yes.
- He prefers real recordings to synthesized sound effects.

## Content

- No real person's name, voice or likeness, including for parody characters.
- Notes and lines read aloud say "bro", never the n-word.
- Nothing sexual between students.

## Do not commit

`avatar-options.html`, `audition.html`, `audition-tags.html`, `audition-audio/`, `_site/`,
`test-results/`, or any downloaded file the owner has not approved.

## Where to look

- `README.md`: "Run it locally", "How to play", "Development" (commands and the project
  layout table), "Desktop application and Steam", "Privacy and data", "Asset credits".
- `src/strings.js`: every line of text and dialogue (Spanish and French in `src/i18n/`).
- `scripts/voices.mjs`, `scripts/elevenlabs.mjs`, `assets/voices/`: the cast and recordings.
- `test/unit/` and `test/e2e/`: unit tests (node:test) and browser tests (Playwright).

# Third-party notices

The project's own code and documentation are released under the MIT licence (see `LICENSE`).
This file lists the third-party material bundled in the repository and where its licence is.

| Component | Where | Licence | Copyright |
|---|---|---|---|
| three.js r186 (core, `BufferGeometryUtils`, the post-processing passes, the room environment) | `lib/three/` | MIT | © 2010-2026 three.js authors |
| Fredoka font | `assets/fonts/fredoka.woff2` | SIL Open Font License 1.1 | © 2016 The Fredoka Project Authors |
| Nunito font | `assets/fonts/nunito.woff2` | SIL Open Font License 1.1 | © 2014 The Nunito Project Authors |
| JetBrains Mono font | `assets/fonts/jetbrains-mono.woff2` | SIL Open Font License 1.1 | © 2020 The JetBrains Mono Project Authors |

Development tools (ESLint, Playwright, esbuild) are installed by
`npm install` into `node_modules/`. They are not part of the published game and are not
committed.

The **desktop application** (`npm run desktop:build`) carries more, none of it in the
repository or in the web page. `scripts/desktop-build.mjs` writes the licences of the first two
into the packaged build's `THIRD_PARTY_NOTICES.txt`; Electron puts its own (`LICENSE`,
`LICENSES.chromium.html`) beside the application.

| Component | Comes from | Licence | What it is for |
|---|---|---|---|
| Electron 45 (Chromium, Node.js) | the `electron` npm package, which fetches the runtime from Electron's GitHub releases | MIT, with Chromium's and Node's own licences | The application's window and runtime |
| vosk-browser 0.0.8 (Vosk and Kaldi, compiled to WebAssembly) | the `vosk-browser` npm package | Apache-2.0 | Hears the teacher, on the player's machine (`src/listen-local.js`) |
| Vosk small English model 0.15 | https://alphacephei.com/vosk/models, fetched by `npm run desktop:model` (SHA-256 pinned in `scripts/desktop-model.mjs`) | Apache-2.0 (© 2020 Alpha Cephei Inc) | The speech model the recogniser uses |
| steamworks.js 0.4.0, with Valve's `steam_api` redistributable library | the `steamworks.js` npm package | MIT; the library under the Steamworks SDK's terms | Achievements and scores on Steam, when an app id is configured (`desktop/steam.mjs`) |

## three.js (r186) — MIT

- **Source:** https://github.com/mrdoob/three.js, the `three` npm package pinned in
  `package.json`.
- **How it got here:** `npm run vendor-three` (`scripts/vendor-three.mjs`) copies the minified
  files from that package into `lib/three/`. A unit test checks that `lib/three/` matches the
  pinned version. Nothing is edited by hand.
- **Licence text:** `lib/three/LICENSE`.

## Removed: character models — Quaternius

Earlier versions shipped nine character models from Quaternius's "Ultimate Modular Men/Women"
packs (`assets/characters/*.glb`: seven CC0 1.0, two CC BY), with their credits in
`assets/characters/CREDITS.txt`. The characters are now built in code (`src/characters.js`,
`src/face.js`), and the model files, their credits file and the tooling that packed them were
removed from the current tree. They are still in git history, where the CC BY attribution
("Character model by Quaternius (quaternius.com)") continues to apply to the two CC BY files.

## Fonts — SIL Open Font License 1.1

The full licence text for each font is in `assets/fonts/OFL-Fredoka.txt`,
`assets/fonts/OFL-Nunito.txt` and `assets/fonts/OFL-JetBrainsMono.txt`. The fonts are served
from this repository; the page does not load them from Google or any other host.

## Menu music (`assets/music/`) — Creative Commons Attribution 4.0

"Bossa Antigua" Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By
Attribution 4.0 License. http://creativecommons.org/licenses/by/4.0/

`bossa-antigua.mp3` is the track as published at incompetech.com (the licence was confirmed on
the track's own page on 2026-11-30), with the silence trimmed from its start and end and
re-encoded at 112 kbps for streaming. The same credit is shown in the game, at the foot of the
How to play sheet.

## The motivational speaker's music (`assets/sfx/guruTheme.mp3`) — Creative Commons Attribution 4.0

"Hitman" Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0
License. http://creativecommons.org/licenses/by/4.0/

`guruTheme.mp3` is cut from the track as published at incompetech.com (the licence was confirmed
on the track's own page on 2026-11-30): 82 seconds of it, from 45 seconds in, with the start and
the end faded, re-encoded at 128 kbps. In the game it is the music playing in the motivational
speaker's car, turned up, down and muffled as his visit goes. The same credit is shown in the
game, at the foot of the How to play sheet.

## Sound effects (`assets/sfx/`)

Four recordings, chosen and downloaded by the repository owner on 2026-11-23, replace the
synthesized sounds of the same name. Going by their file names they come from Pixabay's sound
effects library (which needs no credit); the uploaders are named here anyway.

- `footstep.mp3`: "Footstep 1" (`freesound_community-footstep-1-83098.mp3`), uploader
  freesound_community. Made louder and saved in mono.
- `batDrag.mp3`: "Dragging baseball bat" (`freesound_community-dragging-baseball-bat-86213.mp3`),
  uploader freesound_community. Cut to the two seconds of dragging in the middle of it, made
  louder and saved in mono.
- `batHit-1.mp3` to `batHit-4.mp3`: four single blows cut from "Hitting wood against floor"
  (`freesound_community-hitting-wood-against-floor-68272.mp3`), uploader freesound_community,
  saved in mono.
- `breathing.mp3`: "Heavy breathing sound effect type 01"
  (`ribhavagrawal-heavy-breathing-sound-effect-type-01-294190.mp3`), uploader ribhavagrawal.
  Cut to its first five seconds, made louder, and faded out.

Three more, chosen by the repository owner on 2026-11-24, are the class laughing. They come
from Freesound, where each is released into the public domain (Creative Commons 0), so no credit is needed; the uploaders
are named here anyway.

- `laugh.mp3`: "Laugh_male_quiet" (freesound.org/s/166141), from an account since deleted. Cut
  to the second of laughter and made much louder.
- `laughClass.mp3`: "Crowd laugh" (freesound.org/s/324894), from the same account. Cut to the
  two seconds of laughter and made louder.
- `laughBig.mp3`: "Medium Group Laughing" (freesound.org/s/653919), uploader IENBA. Cut to its
  first nine seconds, made louder, and faded out.

One more, supplied by the repository owner on 2026-11-24, is the school bell.

- `bell.mp3`: "School Bell Sound Effect No Copyright", from the YouTube channel Lil BEATS
  (youtube.com/watch?v=w0MIJnSlRyo), which offers it as free to use. Cut to the ring itself,
  made a little louder and saved in mono.

Four more belong to Steve's flute solo. The flute was supplied by the repository owner on
2026-11-24 (going by its file name it comes from Pixabay's library, which needs no credit); the
splats come from Freesound, where each is released into the public domain (Creative Commons 0).

- `flute.mp3`: "Teasing funny" (`wings_of_freedom-teasing-funny-403860.mp3`), uploader
  wings_of_freedom. Made quieter and saved in mono; the game plays it round for eight seconds,
  fading in and out.
- `splat-1.mp3`, `splat-2.mp3`: "Wet Splat 1" and "Wet Splat 2" (freesound.org/s/495118 and
  /s/495117), uploader nebulasnails. Made a little louder and saved in mono.
- `splat-3.mp3`: "Mud Splat" (freesound.org/s/445109), uploader Breviceps. Made a little louder
  and saved in mono.

Eight more, added on 2026-11-24, are the end-of-period breakdown and the protest outside. They
come from Freesound too, each checked on its own page as released into the public domain
(Creative Commons 0), and each cut from the page's high-quality MP3 preview; the uploaders are
named here anyway.

- `statLand.mp3`: "traditional stamp" (freesound.org/s/470710), uploader I.fekry. Cut to the
  one blow of the stamp and saved in mono.
- `drumroll.mp3` and `reveal.mp3`: "Drum Roll, Please!" (freesound.org/s/424927), uploader
  HoBoTrails. The roll is its last three and a half seconds before the cymbal, made to grow
  louder as it goes; the reveal is the cymbal itself, faded out. Both made louder and saved in
  mono.
- `sadTrombone.mp3`: "wah wah sad trombone" (freesound.org/s/175409), uploader kirbydx. Trimmed
  to the tune, made a little louder and saved in mono.
- `crowd.mp3`: "Crowd Shouting" (freesound.org/s/101871), uploader DickBlox. Twenty-eight
  seconds from the middle of it, saved in mono; the game fades its end into its beginning so
  that it loops.
- `windowOpen.mp3` and `windowShut.mp3`: "Old window open & close" (freesound.org/s/757653),
  uploader xkeril. The opening and the closing, each cut out, made louder and saved in mono.

Seven more, added on 2026-11-24, are the game of hangman. From Freesound again, each checked on
its own page as Creative Commons 0 and cut from the page's high-quality MP3 preview.

- `chalkDraw.mp3` and `chalk-1.mp3` to `chalk-4.mp3`: "Chalk on chalkboard" (freesound.org/s/264944),
  uploader fattirewhitey. Two seconds of writing, and four single strokes of about half a second
  each; the rumble under them taken out, made much louder, and saved in mono.
- `cheer.mp3`: "Children Cheering Inside School" (freesound.org/s/640855), uploader Moulaythami.
  Its first four and a half seconds, faded out, saved in mono.
- `aww.mp3`: "crowd `oh - - disappointed.mp3" (freesound.org/s/619007), uploader mrrap4food. The
  "oh" itself, 1.55 seconds of it (`GROAN` in `src/hangman.js`), faded at the end and saved in mono.
- `slap.mp3`: "whip and crack sound" (freesound.org/s/615761), uploader JayRom01 (itself made from
  "Whip Crack.m4a", freesound.org/s/529925, uploader SciFiSounds, also Creative Commons 0). The
  whole of it, made as loud as it will go and saved in mono: the teacher's slap is the crack of a
  whip.

(Both replace recordings the repository owner had supplied, which turned out to have no licence
that covers a game that is sold. The same goes for `yell.mp3`, `cry.mp3`, `gunshot.mp3`,
`throw-1.mp3` to `throw-4.mp3` and `petBite.mp3` below. All were replaced on 2026-12-01 with
sounds from Freesound that he chose by ear, each checked on its own page as Creative Commons 0
and cut from the page's high-quality MP3 preview; the earlier files are still in the
repository's history.)

Three more, added on 2026-11-27, are the teacher yelling at a student and a student crying in
the timeout corner.

- `yell.mp3`: see the sounds of 2026-12-02 below (it was "Man Screaming in Pain.wav",
  freesound.org/s/460036, uploader AlpacaGuy, Creative Commons 0, until then; that file is in the
  repository's history).
- `cry.mp3`: "Female Child Crying.m4a" (freesound.org/s/684941), uploader Mpuddler. Twenty-one
  seconds from the middle of it, made quieter and saved in mono; the game fades its end into its
  beginning so that it loops.
- `whoosh.mp3`: "Woosh" (freesound.org/s/683096), uploader florianreichelt, from Freesound,
  checked on its page as Creative Commons 0 and cut from the page's high-quality MP3 preview.
  Trimmed, made quieter (it plays under the yell) and saved in mono.
- `thunder.mp3`: "Closeup Thunder Strike 01" (freesound.org/s/840628), uploader loganzsound, from
  Freesound, shown on its page as Creative Commons 0 and cut from the page's high-quality MP3
  preview (chosen by the repository owner on 2026-11-30). Cut to the 5.6 seconds from just before
  the crack, with the end faded out; the crack falls 0.05 s in, which is `THUNDER_CRACK_AT` in
  `src/lightning.js`.

The pistol's dry click, added on 2026-11-27, is from Freesound, checked on its page as Creative
Commons 0 and cut from the page's high-quality MP3 preview.

- `gunClick.mp3`: "Taurus G2c Dry Trigger Pull" (freesound.org/s/589848), uploader NoonerBear.
  The first pull of the trigger, made louder and saved in mono.

The shot itself and the sounds of things being thrown, from Freesound (see the note above):

- `gunshot.mp3`: "9mm pistol shot" (freesound.org/s/427592), uploader michorvath. The silence
  before it cut off, its peak held down, faded at its end.
- `throw-1.mp3` to `throw-4.mp3`: four of the thirteen swings in "Short Whoosh, 13x"
  (freesound.org/s/427979), uploader Kinoton. Each cut out with a little air round it, about
  half a second, and saved in mono.

Seven more effects, added on 2026-11-30, are from Freesound: each was checked on its own page as
Creative Commons 0 and cut from the page's high-quality MP3 preview, and each was chosen by the
repository owner, who listened to it there.

- `engine.mp3`: "Big Block V8 Rev.mp3" (freesound.org/s/127980), uploader Henaway. The first 3.4
  seconds, faded at the end, made quieter and saved in mono.
- `sizzle.mp3`: "Sizzle.wav" (freesound.org/s/234124), uploader CHEATSman115. Made quieter, faded
  at the end.
- `spell.mp3`: see the sounds of 2026-12-02 below (it was "Magic Spell 09.wav",
  freesound.org/s/523204, uploader LilMati, Creative Commons 0, until then).
- `portalOpen.mp3` and `portalShut.mp3`: "Retro, Portal Opens Up or Closes.wav"
  (freesound.org/s/659369), uploader LilMati. Played at a quarter of its speed (two octaves lower)
  and made quieter; the closing is the same thing backwards, its last 1.8 seconds.
- `phoneRing.mp3`: "Ringtone: GVC desk phone" (freesound.org/s/345808), uploader knufds. The ends
  of two of its rings, a short gap between them, played at 0.8 of their speed (about four
  semitones lower): four seconds in all, which is how long a call rings before somebody comes.
- `hoof.mp3`: "Horse Clip Clopping Downhill (stereo)" (freesound.org/s/182504), uploader swiftoid.
  Seconds 8 to 11 of it, cut from just before one hoof-fall to just before another so that it
  goes round without a join, and saved in mono.

The class pet's bite, and what the buffet does to whoever eats from it, from Freesound (each
checked on its own page as Creative Commons 0, cut from the page's high-quality MP3 preview, and
chosen by the repository owner by ear):

- `petBite.mp3`: "Eating Sound Effects (Chomp, Bite, Chewing)" (freesound.org/s/843304), uploader
  BorzSounds. Seconds 2.17 to 3.23 of it (the owner's pick), made louder and saved in mono.
- `fart-1.mp3` to `fart-7.mp3`: the seven of "Farts, loud and flabby x7" (freesound.org/s/202528),
  uploader peridactyloptrix. Cut apart and saved in mono; the game draws one each time.

Eight sounds chosen by the repository owner on 2026-12-02, each from its own Freesound page,
where he listened to it; the licence on each page was read that day, and each file is that
page's high-quality MP3 preview, cut as described and saved in mono. All but one are Creative
Commons 0 (https://creativecommons.org/publicdomain/zero/1.0/), which asks for no credit; the
uploaders are named anyway.

- `pitScream.mp3` (a student going into the principal's pit): "Wilhelm Scream Alternative 2"
  (https://freesound.org/s/813304/), uploader qubodup. Creative Commons 0. Its first 1.2 seconds,
  the end faded, 1.2 dB quieter.
- `spell.mp3` (the hypnotist's snap; until 2026-12-03 also the principal opening and closing
  his pit, which has sounds of its own now: see below): "Magic attack (small)"
  (https://freesound.org/s/703249/), uploader xkeril. Creative Commons 0. Its first 1.8 seconds
  played at 0.45 of its speed (so that it is lower and lasts 4 seconds), its quiet tail brought
  up, faded at the end.
- `lava.mp3` (what is in the pit, for as long as it is open): "Mud Volcanos - Salton Sea"
  (https://freesound.org/s/415609/), uploader RTB45. Creative Commons 0. Seven seconds of it,
  from 2 seconds in, the rumble under 40 Hz taken off, its quiet and loud bubbles brought
  closer together and the whole made louder with its few sharp pops held down (recut on
  2026-12-03, 7 dB louder than the first cut, which could not be heard under the spell); the
  game fades its end into its beginning so that it loops.
- `heartbeat.mp3` (Triple T's visit): "Heartbeats 61.wav" (https://freesound.org/s/369017/),
  uploader patobottos. Creative Commons 0. One beat of it (its first half second), with its
  low end brought up 5 dB; the game plays it beat by beat.
- `doorBlast.mp3` (Triple T's way in): "Explosion Test" (https://freesound.org/s/335152/),
  uploader Apenguin73. Creative Commons 0. Its first 2.4 seconds, the tail faded, 1.5 dB quieter.
- `yell.mp3` (the teacher yelling at a student): "Kingly Yell - NO reverb.wav"
  (https://freesound.org/s/623449/), uploader WelvynZPorterSamples. Creative Commons 0. The
  whole yell (3.7 seconds, from 0.3 seconds in), blown out on purpose at the owner's asking: a
  low shelf of +14 dB at 180 Hz, a copy of it an octave down mixed in under it, the two driven
  20 dB into a soft clipper, and the result held under full scale by a limiter.
- `boo.mp3` (the class booing Steve after his solo): "boo 01.wav"
  (https://freesound.org/s/336997/) by tim.kahn. Licensed under Creative Commons: By Attribution
  4.0 License. http://creativecommons.org/licenses/by/4.0/ Changes: the four seconds from 0.3
  seconds in, its level evened out and raised, faded at both ends; the game cuts it into
  overlapping pieces to make a continuous bed. The same credit is shown in the game, at the
  foot of the How to play sheet.
- `mariachi.mp3`: see the next entry.

The band that comes with the food order, replaced on 2026-11-30 (the recording the game's
owner first supplied, "Classic Mariachi", came by way of a "No Copyright Music" re-upload whose
licence could not be shown to cover a game that is sold; the game no longer has it, though
the file is still in the repository's history).

- `mariachi.mp3`: "Jarabe Tapatío / Mariachi" (https://freesound.org/people/Lenguaverde/sounds/177304/),
  recorded and uploaded by Lenguaverde: a mariachi group playing in the street in Oakland,
  California, on 2011-08-20. Checked on its own page on 2026-11-30 as released into the public
  domain (Creative Commons 0, https://creativecommons.org/publicdomain/zero/1.0/), and cut from
  that page's high-quality MP3 preview. The tune is the Jarabe Tapatío (the "Mexican Hat
  Dance"), by Jesús González Rubio, who died in 1874: it is in the public domain. No credit is
  required; the uploader is named here anyway.
  Since 2026-12-02 the game plays a 28-second cut of it that the repository owner picked: the
  one re-uploaded as freesound.org/s/541645 (also marked Creative Commons 0 on its page), taken
  from that page's high-quality MP3 preview, whole, made 3.6 dB quieter (to the loudness of the
  cut it replaces) and saved in mono; the game fades its end into its beginning so that it loops.

Sounds of 2026-12-03.

- `tripleTMusic.mp3` (the music under Triple T's hunt): "Space Radio Interference.wav"
  (https://freesound.org/s/466423/), uploader Alex_hears_things. Creative Commons 0
  (https://creativecommons.org/publicdomain/zero/1.0/), read on its page that day by the
  repository owner's assistant; chosen by the repository owner. Taken from the page's
  high-quality MP3 preview: the 45 seconds from 1 minute 35 in, its quiet and loud passages
  brought closer together, made louder and saved in mono. The game fades its end into its
  beginning so that it loops, and plays it at six tenths of that level. No credit is required;
  the uploader is named anyway.
- `pitOpen.mp3`, `pitHum.mp3`, `pitShut.mp3` (the principal's pit opening, standing open, and
  shutting): the repository owner's own files, `portal_open.wav`, `portal_idle_loop.wav` and
  `portal_close.wav`, which he had generated for this game with an AI model (in his words,
  "all built by opus 5.5"). They are not from a sound library and carry no third party's
  licence. Cut for the game: of the opening, the five seconds from 0.75 seconds in, with its
  last two seconds faded out; the loop whole; of the closing, its first four seconds. Each
  saved in mono.
- `jumpscare.mp3` (Triple T's eyes coming back, face to face with the teacher): "TRTF2
  Jumpscare Sound Remake 2.wav" (https://freesound.org/s/678610/), uploader usar2. Creative
  Commons 0 (https://creativecommons.org/publicdomain/zero/1.0/), read on its page that day by
  the repository owner's assistant; chosen by the repository owner. Taken from the page's
  high-quality MP3 preview: its first 2.2 seconds, saved in mono, with its peaks (which ran
  over full scale) held 1.5 dB under it and its last moment faded. The game plays it at 1.8
  times that level, over everything else. No credit is required; the uploader is named anyway.
- `drop-1.mp3`, `drop-2.mp3` (something the teacher threw landing on the floor, a desk or a
  wall: one of the two, drawn each time): two of the drops in "Small Items Drop to Carpet fall
  falling" (https://freesound.org/s/721026/), uploader bowlingballout. Creative Commons 0
  (https://creativecommons.org/publicdomain/zero/1.0/), read on its page that day by the
  repository owner's assistant; the two chosen by the repository owner from fifteen cut from
  the page's high-quality MP3 preview. Each whole (0.72 and 1.05 seconds), its lead-in of
  silence taken off, saved in mono and made louder. No credit is required; the uploader is
  named anyway.
- `thud.mp3` (something the teacher threw landing on a student): the repository owner's own
  file, `thud_1.wav`, which he had generated for this game with an AI model (in his words,
  "another opus generated sound"). It is not from a sound library and carries no third party's
  licence. The whole of it (a third of a second), saved in mono, half a decibel quieter.

## Removed: expressive face model (`assets/face.glb`) — licence unknown

An earlier version of this repository (root commit `43e1b65`, still in git history) contained
`assets/face.glb`, a 52-blend-shape head grafted onto each character. It was a modified copy
of the "Face Cap" model from three.js's examples (`examples/models/gltf/facecap.glb`; the
example page credits it to Bannaflak, https://www.bannaflak.com/face-cap). No licence allowing
redistribution was found, so the file is no longer in the current tree, and **the game does
not use it**. Facial expressions now come from `src/face.js`, which adds blend shapes to each
character's own eye and brow meshes and generates a mouth.

Still open (owner): the file remains in git history. Removing it needs a history rewrite and
force-push, which is the repository owner's decision.

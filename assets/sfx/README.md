# Recorded sound effects

Every sound effect in the game is synthesized in code (`src/audio.js`). A recording dropped in
this folder replaces the synthesized sound of the same name.

1. Put the file here (`.mp3`, `.ogg`, `.wav` or `.m4a`; short, trimmed to start on the sound).
2. List it in `manifest.json` under the name of the sound it replaces. Several files for one
   sound are takes: one is picked at random each time.

```json
{
  "sounds": {
    "footstep": ["footstep-1.mp3", "footstep-2.mp3", "footstep-3.mp3"],
    "breathing": ["breathing.mp3"],
    "generator": ["power-down.mp3"]
  }
}
```

Names worth replacing first (the Triple T visit): `batDrag` (about two seconds of a bat scraping along a floor), `batHit` (one blow of
the bat), `footstep` (one step), `breathing` (five
seconds of it), `generator` (about three seconds of something winding down), `heartbeat` (one
beat), `tungFar` and `tung` (three drum beats), `crash` (the door), `stinger` (the scare),
`drone`, `flicker`, `powerDown`. Elsewhere: `bonk` (something thrown bouncing off Triple T or the class pet; off a student it is `thud`, and on the floor, a desk or a wall it is `drop`, which has two recordings and plays one of them: both are recordings), `hit`, `slap`, `laugh` (one student), `laughClass` (a couple of seconds of the class)
and `laughBig` (all of them, up to nine seconds), `boo` (a small crowd booing, four seconds or more: it runs under `laughBig` while Steve is laughed at, and until there is a recording of it there is no booing at all), `gasp`, `bell`,
`alarm`, `rumble`, `ufo`, `beam`, `intercom`, `buzz`, `knock`, `thunder` (the lightning: `THUNDER_CRACK_AT` in `src/lightning.js` says how many seconds into the recording the crack falls), `zapCharge`; `flute` (five seconds of it: the game loops it) and `splat` (Steve's solo), `spell` and `sizzle` (the principal's business in the corner); and for a
student who loses it and leaves: `glass` (a window breaking), `slam` (a door), `portalOpen` and
`portalShut` (under a second each).

The end-of-period breakdown has `statLand` (the stamp on each number: it is played a little
higher for each line), `drumroll` (about three and a half seconds: the last line waits for it
to end), `reveal` (the cymbal the roll ends on) and `sadTrombone`. The teacher opening and
closing a window: `windowOpen` and `windowShut`.

The game of hangman: `chalk` (one stroke on the board, about half a second: several takes are
worth having), `chalkDraw` (two seconds of it, for drawing the gallows up), `cheer` (the class
getting the word, about four and a half seconds: the class is on its feet for as long as it
lasts, which is `CHEER` in `src/hangman.js`; a second or so of it, from just after it has
swelled and turned well down, is also the little cheer a right letter gets) and `aww` (the class groaning at a wrong guess, about a second
and a half: the whole class slumps for as long as it lasts, which is `GROAN` in
`src/hangman.js`). When the man is hanged, `sadTrombone` follows the last groan (`TROMBONE` is
how long it lasts: the class stays down until it is over).

Yelling at a student: `yell` (a scream: the wind blows and the student stays on the floor for
`YELL_SECONDS` in `src/knock.js`, which is the length of the recording: 3.7 seconds) and `whoosh` (the gust of wind
that goes with it, quieter: it plays at the same moment, slowed down to last as long).

The pistol: `gunshot` (one shot, under a second) and `gunClick` (the trigger pulled on an empty
chamber).

The motivational speaker's car: `guruTheme` is its music, not an effect ("Hitman" by Kevin
MacLeod, cut to the 82 seconds a visit can use). `src/guru.js` starts it at a place of its own,
so that the second named there (`BURST_AT`) falls on the car coming through the wall: a
different recording, or a different cut of this one, needs that number changed to match.

`spell` is the hypnotist's (the moment the class goes under: about four seconds). The
principal's pit: `pitScream` (the student on the way down, a second or so; it is played a little
faster or slower for whose voice it is) and `lava` (what is under the floor: a loop, heard for
as long as the floor is open and louder the nearer the teacher stands; the game fades its end
into its beginning). Triple T: `heartbeat` is ONE beat (half a second), played beat by beat at
whatever rate the scene wants, and `doorBlast` is the door coming off (about two seconds).
`boo` is the class booing Steve, under `laughBig`. The principal's pit has five: `pitOpen` (his
magic as the floor opens: about five seconds, with its climax two seconds in, when the floor
stands open), `pitHum` and `lava` (two loops for as long as it is open: the portal's hum, and
what is bubbling at the bottom of it), `sizzle` (the student going in) and `pitShut` (about
four seconds, its slam 1.75 seconds in, when the flaps meet). `jumpscare` is his eyes coming back at the very end (about two seconds, played over everything
else at 1.8 times its recording), and a student he lays out screams with `pitScream`.
`tripleTMusic` is a loop too: the
music under Triple T's hunt, from the door going until the last student is down, played at six
tenths of its recording.

The buffet's revenge: `fart` (under a second each; list several and one is picked each time, so a
run of them is not one sound over and over).

The class pet: `petBite` (its bite, under a second: a chomp and the swallow after it), played
every time it eats, whatever it eats, from where it is, and louder for everything it has eaten
already (0.283 of the recording for its first meal, two decibels more for each one since, and
no more than 2.4 times the recording: `biteLevel` in `src/pet.js`). Still synthesized: `glassCrack` (its tank cracking: one sharp tick) and
`petRoar` (about a second, as it breaks out; it is still small then). The tank bursting is
`glass`, and its feet on the floor are `footstep`, slowed down as it grows.

`hoof` is a loop too (a horse walking in: `src/chief.js`), but one that is played exactly as it
is recorded, round and round, with no fading of its end into its beginning: the file has to be
cut from just before one hoof-fall to just before another.

Two names are loops, not single sounds. `cry` is a student in the timeout corner: a few
seconds or more of somebody crying quietly to themselves, played from where they sit, never
loud (the game turns it well down), one copy for each student who is there.

The other is `crowd`, the protest outside the windows, which plays
for the whole period. Any recording of a steady crowd will do (twenty seconds or more): the
game fades the end of it into the beginning, so the file itself need not loop cleanly.

Only use recordings you have the right to ship: your own, ones generated for you, or ones under
a licence that allows it (and add the credit to `THIRD_PARTY_NOTICES.md` where the licence asks
for one).

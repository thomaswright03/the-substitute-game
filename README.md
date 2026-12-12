# The Substitute

A browser-based 3D classroom-management game built with Three.js. You're the substitute
teacher in Room 204: take attendance, keep the class from boiling over, and make it to the
bell at 9:50.

## Play it

Once GitHub Pages is switched on (see [Hosting](#hosting)), the game is at
<https://thomaswright03.github.io/the-substitute-game/>. It needs a browser with WebGL (any
recent Chrome, Edge, Firefox or Safari with hardware acceleration switched on). Without WebGL
the page says so instead of loading.

## Run it locally

It's a static site with no build step. From the project folder:

```bash
npm start
```

Then open <http://localhost:8000>. `npm start` runs a small static server
(`scripts/serve.mjs`) with no dependencies, so you don't need `npm install` just to play.
Any other static server works too, for example `python3 -m http.server 8000`.

The game has to be served over `http://`. Browsers block the game's scripts
when `index.html` is opened directly from disk (`file://`). If you open it that way, the page
explains this and shows the command above.

## How to play

The start menu has two ways in. **Free Play** is the whole game in one period, with everything
in it, and is always there. **School Week** is the campaign: Monday to Friday in the one
classroom, a day at a time, each day opened by passing the one before.

- **The week's one rule:** the moment a student gets out of the room, the day is lost and
  starts again. Nothing else loses a day: the timeout corner does not, and neither does a
  student who is shot, eaten or sent to the principal. A day is passed by reaching the bell
  with the roll taken and nobody out of the room. There is no staying on past the bell.
- **A gold star** goes to a day passed with all eight still in the room and unharmed. It is
  kept with the day and shown on its tile in the menu.
- **Each day has only what that day has.** What a day does not have is not in the room, not on
  the regular teacher's sheet and not on the menus: on Monday there is no phone on the desk, no
  class pet, no protest outside and no emergency button. What is in the room stays for the rest
  of the week; what is on the plan is the day's own. A line of the phone that is not connected
  yet says so. On any day of the week the pistol's six rounds are the six for the day.

| Day | New that day | What it does to the day |
| --- | --- | --- |
| **Monday** (3 min) | Steve's flute solo | A restless class, and that is all. |
| **Tuesday** (3 min) | The phone, with lunch booked for 9:20 | More restless. The food does what it does, and while the room stinks of it everybody who is acting up gets worse faster: open a window. |
| **Wednesday** (3 min) | Hangman, the class pet, notes read out, a student called to the desk; food can be ordered | A right letter calms the room, a wrong one winds it up, and nobody with a hand up starts anything. The class stops to watch the pet eat; one feed too many and it is out. A student at the desk cannot bolt. |
| **Thursday** (3 min) | The protest, the pistol, lightning, the speaker (booked for 9:25) | The crowd drowns your voice, more with a window open and less with fewer of them standing. Each burst of gunfire outside jolts the class until the pistol is yours. The speaker flattens the class, and his car leaves a hole in the back wall, taped off when he has gone. |
| **Friday** (3½ min) | All four lines of the phone, the principal and his pit, the emergency button, Triple T | Everything, with hangman on the plan (the solo is Monday's alone). Triple T comes at 9:32 whether or not anybody says his name, goes round the class for a quarter of a minute and leaves; whoever he was near is acting up when he goes. Say his name while he is there (or on any other day he is known, or in Free Play), or shoot at him, and it is another matter: he stays for all of them and then for you, the game cannot be paused or restarted until it is over, and the period's clock runs under him, so that it ends with you on the floor or with the bell, whichever comes first. The emergency button ends the day, and not well. |

On every day a student who bolts makes for a way out that is already open, if there is one: a
window that is up or has no glass in it.

A day is one entry in `src/week.js` (its numbers, what is in the room, who is booked to turn
up, what loses it): a new day is a new entry. The days' numbers are set by simulated players
in `test/unit/week.test.js`.

The rest of this section describes a period of Free Play: one 3rd-period class, 9:05 to 9:50 on the clock, two minutes of real time on Standard, four on Relaxed.

1. **Take attendance first, out loud.** You walk in with two things from the regular teacher:
   the attendance sheet on its clipboard, in your left hand, and a **checklist** of what they
   want done today. The checklist comes up in front of your face by itself at the first bell;
   **C** puts it away and brings it back whenever you like (on a phone, the Checklist button, and
   a tap on the paper to put it away). The class does not wait while you read it. Each job on it
   (take attendance, Steve's solo, hangman, whoever is booked to visit, keeping the peace until
   the bell) is ticked and crossed out the moment it is done, and the log says so; its warnings
   ("do not mention him", "the class pet does NOT need feeding") are never ticked, and the code
   for the emergency button is on it too. Nothing has to be read or picked up at the desk first:
   read a name off the attendance sheet into your microphone, and the student who hears their name puts a hand up,
   answers, and is ticked off the sheet. Everyone must be marked before the bell. Otherwise the
   period doesn't count and you lose.
   - **The class hears everything you say**, for as long as a period is running: there is no
     key to hold to talk. Hold **Q** to mute your microphone when you'd rather they didn't
     hear (pausing mutes it too).
   - Your voice only carries so far: across a quiet room, but only to the nearest desks when
     the class is in uproar. If nobody answers, go closer or calm the class.
   - A student who is acting up is too busy to hear their name. Settle them first.
   - The game listens with your browser's own speech recognition, and knows what the names
     tend to be heard as. No microphone, or no wish to use one? Turn off **Talk to the class by
     voice** in Settings (or just refuse the microphone), and each press of Q reads out the next
     name on the sheet for you.
2. **The class won't wait.** Students start acting up during attendance too (a little more
   gently than later on). Each one has a physical tell and a ring that fills as they
   escalate. Walk over and **help** (E). Anyone who reaches 100% leaves: they dive out of a window
   (the glass goes with them), race out of the door, or open a portal in the wall and step through
   it. Each one costs points on the report card. (Even with nobody left in the room, the period
   runs on to the bell.)
   - The phone takes two presses: a warning, then taking the phone.
   - The arguer can only be calmed while he pauses for breath (his ring glows green).
     Interrupting him makes it worse.
3. **Watch your back.** A student you can't see (anyone behind you) may throw something. If
   it hits you, the thrower and everyone acting up get rowdier. Turn around in time and you
   catch the thrower, who you can then discipline. (On Relaxed, nobody throws until the first
   student has been marked present.) Every desk holds the same three things (an eraser, an apple, a ruler...),
   and a hit doesn't say who threw it: turn around, see what landed on the floor, then look over
   the desks for the one that's missing it. Catching the thrower confiscates the item.
4. **Split up friends.** Three pairs of friends start out sitting side by side, and a friend
   next door makes a misbehaving student escalate 60% faster. Open the **seating chart** (R)
   to swap seats. The log tells you when a swap splits friends up (or puts them together).
5. **Discipline has a price.** Discipline (F) only works on a student who is acting up, or
   one you just caught throwing. The menu shows each option's cost before you choose:
   - *Yell at them!*: −50% escalation, and the yell blows them clean out of their chair.
     Free, but it may not fully settle them.
   - *Timeout*: the student goes and sits on the one chair in the corner by the door, facing
     into the corner and crying, but the class grumbles (+10% to others acting up). A second
     timeout sends the first student back to their desk and gives the newcomer the chair.
     Two per period. You can also end a timeout yourself: walk up to the student in the
     corner, look at them and press E (the action button on a phone; or say "go sit down"),
     and they dry their eyes and go back to their desk as calm as the timeout made them. It
     still counts as one of the period's two, and on the report card.
   - *Call the principal*: the student is marched out and the room sobers up (−20% to
     others). Once per period, and it costs report points. Their name is crossed off the
     attendance sheet in blue pen, with "sent to office" beside it. You can walk about and watch from
     wherever you like while he works, but go near the pit while it is open and you are rooted
     to the spot until it closes.
   - *Zap*: you raise a hand and a storm cloud gathers over the student, who has a second and
     a half to regret everything before the bolt lands (skeleton and all) and leaves them
     smoking. Instant calm, but the commotion sets another student off. 20-second cooldown.
   - *Read the note to the class* (5, only for the note-passer): settles her for good and puts the note
     up on screen, read aloud in the teacher's voice, but the class howls (+8% to the others acting up).
     She was only passing it along: each note has an author, and what follows the reading is
     that note's own scene (`src/notes.js`), one thing at a time, each line said to its end.
     The author of one about the substitute says it again, worse; the author of a boast owns
     every word; and a roast's target fires back. Two are Steve's, and are not so lucky: his
     crush on the teacher turns every head in the room to him, wherever he is, to laugh; and
     his love letter to the girl caught holding it gets three seconds of silence, her answer,
     and a short laugh from the class.

6. **Get hands-on.** Your own hands are in view the whole time, and you can use them:
   - *Slap* (G, up close): settles a student who was acting up, but the class is shocked and
     gets rowdier (+6%), and it costs report points. Slap a student who was behaving and they
     get furious. 3-second cooldown.
   - *Throw* (T): throw whatever you're carrying at whatever your crosshair is on: things you
     confiscated, ones that hit you, or what is on your own desk (walk over a thing on the floor
     to pick it up). You carry one thing in each hand: the attendance sheet has the left one
     while attendance lasts, the pistol has the right, and with both full you pick nothing up
     until you have thrown something. A thrown thing flies, bounces off the walls and the desks
     and lies where it lands. If a student is in its way it calms one who was acting up (−40%)
     for a few report points, and annoys one who was behaving; a throw that hits nobody costs
     nothing, and a thing on the floor hurts nobody who walks into it.
   - *The pistol* (X): one of the men at the protest outside has one, and while it is his he
     fires it into the air now and then: two to four shots, 1.0 to 3.1 seconds apart, first at
     eight seconds into the period and then 48 seconds after each burst ends. Open the window he is
     standing at, the third from the board (E, close to it), and ask him for it ("Can I have
     that?" or "Give me that"; without a microphone, Q at that window) and he hands it in: six
     rounds. NOT A GUN is stencilled along its slide in pale paint, on both sides and
     the top, wherever it is (in his fist, in your hand, thrown): lettering on the thing
     itself, the same in every language. Its muzzle is blaze orange, the way a toy's is
     marked: a matte orange tip over the end of the slide and standing out past it, on every
     copy too. No other window will do. He will load it again as often as he is asked: at that
     window, open or with no glass in it, with the pistol in your hand and a round or more gone
     from it, ask for more bullets ("More bullets", "Reload", "I'm out"; without a microphone, Q
     at the window). You hand it out, he puts the rounds in, and it comes back full, two or three
     seconds later; until then it is neither fired nor thrown. A full pistol gets a word from him
     and nothing more, and a man who has been shot reloads nothing. X fires at whoever your crosshairs are on, from anywhere
     in the room: the shot has to meet their body, with no desk in the way, or it is a miss. It is a cartoon: a student who is hit goes over backwards and lies there for the
     rest of the period, out of the class as far as everything else goes. The class goes very
     quiet, and the report card takes 25 points for each. Empty, it clicks. The men
     outside can be shot too, but only through an open window (the gap under a raised sash, or a
     window with no glass left in it): the one the shot meets drops and lies there for the rest
     of the period. Every man down is that much less of a crowd to hear: the protest is as loud
     as the share of it still standing, half of them half as loud, and with the last of them
     down there is silence out there and nobody to read a sign out. Glass stops a bullet once: the round is spent on it and the window shatters,
     as it does when a student goes through one, and stays that way for the period. A window with
     no glass lets the crowd in like an open one, cannot be opened or shut, and will do for asking
     the man for his pistol if it is his. None of it costs anything on the report.
     With nothing else in your hands, T throws the pistol itself, loaded or not: it flies and
     lands like anything else, a student it hits takes it as a thrown thing (not a shot), and
     when you walk over it you have it again, with the rounds it had.

**The class pet** is a baby monster in a glass tank in the front corner by the windows. It is
hungry. Look into the tank from close by with something in your hand and E feeds it that (the
pistol is not food); anything you throw that hits the tank is eaten too. Every feed makes it
bigger (the first feed of a period says so: "He's so hungry, I bet he'd eat anything"). The
fourth cracks the glass, and the fifth is one too many: the tank bursts and it is out. That is
a scene, and you are made to watch it: you cannot move or look away, and nobody in the class
moves either, while Steve walks over to it, says "Hey… I think he's friendly!" and pets it. It
lets him, for a few seconds. Then it eats him a limb at a time (cartoon: each is simply gone),
grows, and roars. (With no Steve in the room, whoever sits nearest goes up instead, and says
nothing. Once you have seen it, the skip key looks away until it is over.)
From then on it goes for whoever is nearest, you included, and eats whoever it reaches.
A student it eats is gone for the period (crossed off the attendance sheet as "eaten", 20 report points
each), and each one makes it bigger and a little faster: it starts at less than half your
speed and never quite reaches it. The class runs from it, and nobody acts up while it is loose.
Nothing stops it: a round from the pistol or a thrown thing only rocks it back for a moment.
If it gets to you the period ends there, with an ending of its own. It stands still while a
menu, the principal or another visitor has the room, and the bell still comes.

**A student's name.** Say a student's name, any time after they have answered the roll,
and they answer: "Yes?" (one who was acting up stops in their tracks instead). Without a
microphone, look at a student and press Q. Be careful what else you
say out loud: your checklist has a name on it that should never be mentioned.

**Steve's flute solo** is next on the checklist once attendance is done, and the whole class
is wanted for it: it will not start while anybody still in the room is acting up or out of their
seat. Settle them, say "Steve, come on up", and sit down at your desk to watch: a second and a
half after you sit, he starts. When the principal brings the class its bags of rotten tomatoes
he tosses a box of them onto your desk too, and for as long as the class is throwing, the throw
key sends one wherever you are looking. He gives his verdict from the end of the row, in plain
sight of your chair.

**Hangman with the class** comes after the solo (or straight after attendance, when there is no
Steve to give one): type a word, draw it up at the chalkboard, and call on the hands that go up.
Whoever is called on says a letter, and nothing but a letter. One game in three (the toss of a
coin, and never two games running), the first student called on gets the whole word instead:
they spell it out, every letter of it is chalked in, and the class celebrates as it does for a
word it has worked for.
The class takes every turn of it to heart. A right letter gets a quick cheer and a little
celebration each (a fist pump, a bounce in the seat, a clap). When they get the word they are
out of their seats, arms up and jumping, a few of them high-fiving the neighbour beside them,
and the board throws confetti for as long as the cheer lasts. A wrong letter gets a groan and a
slump (a head down on the desk, a face in a hand, arms thrown up at the ceiling), and when the
man is hanged they go down for a good deal longer, somebody throws their pencil at the desk,
and a trombone has the last word. Students who are not playing (gone, acting up, in the timeout
corner) take no part. On a device that asks for less motion, nobody leaves their seat and
there is no confetti: hands go up instead.

**A word at your desk.** Look at the chair behind the teacher's desk and press E to sit down.
From the chair, say a student's name (or, without a microphone, look at a student and press Q)
and they walk up to the front and stand at your desk. "Go sit down" (without a microphone, Q
again) sends them back, and so does getting up (E, or walking off). A student at your desk is
no trouble, but the rest of the class carries on behind them.

**The computer on your desk.** Look at its screen from close by and press E, and you sit down
at it: its monitor comes up over the left of the view, turned a little that way, with a mouse
pointer to click with, and the class is still in sight to the right of it (on an upright phone
the monitor is the bottom of the view and the class is the strip above it). **The class does not
wait while you are on it**: the bar along the bottom has the period's own clock (the same minute
as the one at the top of the game's screen), a meter of how loud Room 204 has got, and what the
room does comes up as a notice ("Meanwhile, in Room 204…"). Esc, or *Log off*, looks up from it
(you are still in your chair: walking gets you up). What you left open is still open when you sit
down again that period, and a game of checkers or a word left in the middle waits exactly where
it was, the machine's turn included, until you come back or start a new one. On it:
- **Checkers**, against a program that has never lost. The rules are the usual ones (men move
  forward, kings both ways, a jump must be taken and goes on while it can, a man crowned on the
  far row stops there). It looks a long way ahead; and when that is not enough it cheats, in the
  open, and says so: a man crowned where he stands, a taken piece that "was only resting", one of
  yours confiscated, two turns in a row, or reinforcements from the supply closet. You can lose or
  draw. You cannot win (`src/computer/checkers.js`; `test/unit/checkers.test.js` plays it against
  better players than itself and it still does not lose). A move is seen to be made: a piece
  slides to the next square, or hops over the piece it takes, one hop at a time, and the piece
  taken spins off the board (with reduced motion nothing flies: each hop is simply made).
- **Chalkword**: a five-letter word in six tries, chalked on a board. Each letter of a try is
  boxed in blue (right letter, right place), ringed in orange (in the word, somewhere else) or
  rubbed out (not in it). The answers are from a list of common words put together for this game
  (`src/computer/words.js`); any five letters count as a try.
- **A folder called `hidden`**, with `private` in it, then `stop`, `dont open`, `are you stupid`,
  `dude seriously`, `STOP!!!` and `LAST CHANCE`, and at the bottom of them a **"dark web
  marketplace"**: a parody shop of things that do not exist (a forged hall pass, one kidney
  (bean), a haunted stapler), with a cart and a *Buy it all* button that never buys anything.
  **The listings are one data file, `src/computer/listings.js`** (name, description and price
  for each, in English, Spanish and French): edit that file to change the shop.
- **Weather**: 72 degrees and sunny, always, with a forecast of more of the same. **Wi-Fi** and
  **Calendar** know what day of the school week it is (the calendar marks today), and the
  **Calculator** works (the keyboard types into it).
- **wright-ai-solutions.com**: the one site the school's filter lets through. The site itself
  refuses to be shown inside another page (`frame-ancestors 'none'`), so the icon opens the real
  site in a new browser tab; in the desktop application it opens in the system's browser. The
  game pauses while its window is not the one in front, so the class waits for you.

**The phone on your desk.** Look at it and press E (from your chair, or standing by the desk)
and it shows its six lines, each with a label: press its number, or click it, to call. The call
rings, and a few seconds later whoever answers that line is in the room. Each line is good for
one call a period, one call at a time, and nobody comes out while the principal is at his work,
during Steve's solo, or once anything worse has the room. Whoever comes, the period carries on
round them: you can walk about and the clock runs. A visit you have seen before can be cut short
with N. Four lines are labelled so far (*Motivational speaker*, *Order food*, *Chief Sunfire*,
*Mentalist*); the other two are out of order.
- *Motivational speaker* (1): a supercar comes through the back wall, between the emergency
  panel and the bookshelf, and stops among the rubble. A bald man in sunglasses, with a cigar,
  gets out, walks to the front, tells the class what he thinks of it, and takes three questions:
  three of five, drawn afresh each visit, each asked by a student with a hand up (each question
  has a student whose it is; somebody else asks it when they are not in their seat). Four of the
  five he answers in a sentence. Whoever asks whether he has ever been arrested is not answered:
  he walks down the room, picks them up and throws them out of the nearest window (they are out
  for the period; on a school day that is not an escape, so the day goes on, without its gold
  star). Then his verdict, said pointing at you. Every turn of his takes 14% off everybody who is
  acting up (five turns in all), and the class slumps in its seats for as long
  as he talks. Then he reverses out. (To a room with nobody in it to talk to, he gets out,
  looks it over, says "Damn, everybody got slimed out. Nice.", gets back in and goes: no
  lecture, and nothing else comes of it. Nobody means nobody: everyone gone, in the timeout
  corner or laid out, when he steps out of the car.) The hole in the wall, and the rubble, stay for the rest of
  the period, with caution tape strung across the hole: nobody leaves by it. His car has music on ("Hitman" by Kevin MacLeod, credited in
  `THIRD_PARTY_NOTICES.md` and at the foot of the How to play sheet): heard from the corridor
  for ten seconds first, quiet and muffled; at its top, on the downbeat where the whole band
  comes in, the instant the wall goes; a fifth of that under his voice; back up when he has
  done; and fading with the car as it backs out of sight.
- *Order food* (2): what turns up for one phone call. At once a mariachi band (trumpet, violin,
  guitar, guitarrón) comes in at the door, playing, and lines up along the wall by the cubbies;
  three caterers carry tables in over their heads and lay a whole Mexican buffet along the
  windows, with a piñata over it; and a man under a tower of sombreros sends one spinning onto
  every head in the room, yours last (you see its brim along the top of your view). In about a
  quarter of a minute they are done, and gone. The band takes 15% off everybody who is acting
  up and the food another 25%. The buffet and the sombreros stay for the period, and from then
  on the class is up at the buffet a few at a time (three at most, about eleven seconds each):
  happy, and out of their seats, which Steve's solo will not start with. And the food does not
  agree with them. A few seconds after a student eats, it starts, and it goes on for the rest
  of the period: a puff of green gas from their seat, again and again (often at first, then
  less), while they double over and clutch their stomach, and now and then say so ("I don't
  feel so good.", "What was in that food?"); whoever sits beside them leans away with a hand
  over their nose. A student in the middle of a bout is not getting any worse, but everybody
  else who is acting up gets 2% rowdier for the laugh. With several of them at it a green haze
  gathers low in the room; open a window and it clears in a few seconds, leave them shut and it
  lingers. (A hypnotised student still goes off, and nobody so much as blinks; nobody does
  while Chief Sunfire is speaking, or while the class pet is loose.)
- *Chief Sunfire* (3): he rides into the classroom on a paint horse: in at the door, bowing
  under the frame, or through the hole in the back wall if the supercar has left one. At the
  front he turns his horse to face the class and begins a land acknowledgement on behalf of
  his people, the Sunfire Nation (an invented one). He is entirely serious, and so, for once,
  is the class: for as long as he is in front of them and five seconds after, nobody starts
  anything, gets any worse, throws anything or leaves their seat, and the sombreros come off
  if there are any. His horse is not listening, and eats something off the desk in front of
  it. About eight seconds in, a boy puts his hand up (Moe Lester, or the next boy who is in
  his seat), and the chief breaks off to take the question, which is whether he is the boy's
  father. He says not. The boy asks whether he knew his mother, Samantha; the chief remembers
  her out loud, catches himself, has never met a Samantha, and has to run. He rides out the
  way he came, faster, with one finger up behind him, and the boy turns round in his seat to
  shout "Get back here!" (With nobody in the room to ask, he says his two lines, nods to you,
  and rides out.)
- *Mentalist* (4): a tall man in a tailcoat, cape and top hat lets himself in, goes to the
  front, and does five things nobody can explain. (1) He has one of the class think of a number
  and whisper it to another; he says it, 417, has the door shut, and it is painted across the
  back of the door, where it has been every day. (2) He has you think of a number, double it,
  add eight, halve it and take away what you started with, and holds up four fingers. (3) Six
  playing cards hang in the air; you think of one; he sweeps them up and lays five back, and
  yours is gone (none of the five was among the six: the cards cannot be touched). (4) He
  chalks on the board the time it really is where you are, and where that is: your state, in
  the United States, or your country anywhere else, never anything nearer (see *Privacy and
  data*). (5) In the desktop application under Steam he chalks up the name Steam knows you by;
  on the web page there is none to know, and he goes straight on. The time, the place and the
  name are only ever written: nothing he says aloud has them in it, and neither does the log
  (the place and the name are on the board and nowhere else). Last he chalks a row of numbers,
  underlined twice: the code to the folder marked *Staff only* on the computer on your desk
  (`STAFF_CODE` in `src/computer/login.js`: change it there and he writes the new one), in
  which are three notes the staff keep for each other. Cut short with N, he leaves the code
  all the same.
  At the door he snaps his fingers (`SNAP` in `src/hypno.js`: one switch, and he does not).
  For 30 seconds after that every student in the room is a perfect
  student: in their seat (anyone wandering walks back), sitting up, hands folded, and nobody
  starts anything, gets any worse or throws anything. Then for 20 seconds they are chickens:
  clucking, flapping their elbows, pecking at their desks and strutting about. Then they shake
  it off and are exactly as rowdy as they were before he came. You are not hypnotised at any
  point. Anyone gone or shot is left out of it; one on the timeout chair stays as they are
  while the rest are under, and clucks where they sit after.

When the bell goes the game stops and asks, **Class finished!**: *Keep going* carries on with
the same period and no time limit (the clock runs past 9:50, and the pause menu gains *See
period summary* to end it whenever you like); *See period summary* ends it there. Either way
the summary judges the period as it stands when you open it, and gives you a report card (A to
D). Points come off for hits taken, heavy discipline and close calls.

### Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Walk | WASD or ↑/↓ | left stick |
| Turn | ←/→ or mouse (click the view to lock the pointer) | drag the view |
| Look up / down | Shift+↑/↓ or Page Up / Page Down, or the mouse | drag the view |
| Help / pick up / give card | E | action button |
| Discipline | F, then 1–5 | Discipline button |
| The phone on your desk | E (looking at it), then 1–6; N cuts short a visit you have seen before | action button, then tap a line |
| The computer on your desk | E (looking at its screen), then the mouse; Esc logs off | action button, then tap |
| Slap / throw | G (close) / T | Slap / Throw buttons |
| Fire the pistol (once you have it) | X | Fire button |
| Seating chart | R (Tab / Enter to pick seats) | Seats button |
| The checklist | C pulls it up and puts it away | Checklist button; tap the paper to put it away |
| Talk to the class | just say it; hold Q to mute your microphone (without one: press Q for the next name) | hold the button to mute |
| Pause | Esc or P | pause button |
| Sound on / off | M, or the speaker button | speaker button (on a narrow phone, the start and pause screens) |

Keys are bound by where they sit on the keyboard, not by the letter printed on them, so on a
French AZERTY keyboard you walk with ZQSD, and calling a name is the key marked A. The controls
card, the hint bar and the prompts name the keys as printed on the player's own keyboard: the
browser reports the layout where it can (Chrome and Edge), a French or Belgian browser starts
from AZERTY names otherwise, and pressing a key corrects its name.

The keys in the table are the ones the game comes with. Settings has a **Keys** list where each
action (walking, stepping, turning, help, discipline, slap, throw, fire, the seating chart, the
checklist, the microphone key, putting a note away, pause, sound) can be given another key: click it, press the
new key. A key another action has swaps with it; Esc, Enter, Tab, the menu digits 1–6, Shift, the
up and down arrows and Page Up / Page Down are kept by the game and cannot be given away. "Reset
to defaults" puts them back. The choice is kept in the browser, and everything on screen that
names a key follows it.

Above the keys, **Looking around** has two sliders for how fast the view turns: *Mouse
sensitivity* (the mouse, or a finger dragged across a touch screen) and *Turning with the keys*.
The middle of each is the speed the game always had; the ends are a quarter of it and four
times it, written beside the slider ("0.5×", "2×"). They take effect at once and are kept in
the browser (`src/looking.js`).

The whole game can be played with the keyboard alone. Menus take focus when they open and
give it back when they close. While the mouse is captured for looking, the Seats and Call
buttons turn into key hints, since there is no cursor to click them with; Esc frees the mouse.

## Hosting

The game is published to GitHub Pages by `.github/workflows/pages.yml`. Every push to `main`
runs the quick checks (lint, types and the unit tests), builds the site and deploys it; the
browser tests run separately, in `.github/workflows/ci.yml`. Nothing else deploys.

**Switching it on (once).** In the repository on GitHub, open *Settings > Pages* and under
*Build and deployment* set *Source* to **GitHub Actions**. The next push to `main` publishes
the game at <https://thomaswright03.github.io/the-substitute-game/> (the pattern is
`https://<owner>.github.io/<repository>/`). The deploy job's summary in the *Actions* tab
shows the URL too.

**What gets published.** `npm run build` writes `_site/`: `index.html`, `css/`, `src/`, `lib/`
and `assets/` copied as they are, a `.nojekyll` marker, and `sw.js`, a service worker listing
a content hash for every file, and `404.html`. Every URL in the game is relative, so it works
under the `/the-substitute-game/` sub-path. To try the published build locally, run
`npm run preview` and open <http://localhost:8080/the-substitute-game/>.

**A new build on a returning player's machine.** The service worker answers for every file it
knows by name out of its own cache, and until a new build's worker has taken over, the old one
is in charge: so the first visit after a deploy used to be the build before it (old scripts,
old sounds) under a new page. The new worker now has every open page loaded again the moment it
replaces an older one. A page of a build that knows about this says it will see to it itself
(`src/offline.js`): at once on the start menu, and otherwise when the period in play is over; a
page that says nothing is simply reloaded. `test/unit/sw.test.js` plays a deploy through with a
made-up cache and network.

**The 404 page.** GitHub Pages answers an address that isn't part of the site with the site's
`404.html`, from any depth, so that page can't use relative links. `scripts/404.html` is a
self-contained page in the game's chalkboard-and-glass look, in English, Spanish and French, and the
build fills in the site's root path from `--base` (`npm run build -- --base /the-substitute-game/`;
the Pages workflow passes the path that `actions/configure-pages` reports). `npm run preview`
and the local server send it with a 404 status, as Pages does.

**First deploy (owner's step).** The deploy has only been exercised locally (`npm run preview`
and the browser tests run against the built site under the sub-path). After *Source* is set to
GitHub Actions and the first push to `main`, check that the *Deploy to GitHub Pages* run is green,
that the game loads at the URL above, and that a made-up address under it shows the 404 page.

**Compression and caching.** GitHub Pages sends `.html`, `.js` and `.css` files
gzip-compressed (about 1 MB for a first visit) with a 10-minute browser cache and ETags. On
top of that, the service worker keeps every file in the browser under its content hash, so a
repeat visit loads the scripts, fonts and three.js from that cache without touching the
network, and a new deploy only downloads the files that changed. The page itself is always
fetched fresh first, so players see a new deploy on their next visit. `npm start` never
registers the service worker. To check a live deploy:

```bash
curl -sI -H 'Accept-Encoding: gzip' https://thomaswright03.github.io/the-substitute-game/lib/three/three.core.js | grep -i -E 'content-encoding|cache-control'
```

**Redeploying and rolling back.** To redeploy the current `main`, push to it (an empty
commit works: `git commit --allow-empty -m "Redeploy" && git push`). To roll back, either
revert the bad commit on `main` and push, or open *Actions > Deploy to GitHub Pages*, pick the
last good run and choose *Re-run all jobs*, which rebuilds and redeploys that run's commit.

## Desktop application and Steam

The same game runs as a desktop application: an [Electron](https://www.electronjs.org/) window
on the site's own files, with a speech recogniser that runs on the player's machine. It lives in
`desktop/` and changes nothing about the web page.

```bash
npm install
npm run desktop:model    # once: fetches the 40 MB English speech model into desktop/speech/
npm run desktop          # the game from this checkout, in a window, with dev tools on F12
npm run desktop:check    # starts it, calls the roll by voice with the teacher's recordings, checks the rest
npm run desktop:build    # a packaged application under _desktop/ for this machine
npm run desktop:build -- --platform win32 --arch x64      # ...for Windows
```

The first run on a machine fetches Electron's runtime (about 115 MB, from Electron's releases
on GitHub; `npm install` itself does not). `npm run desktop` takes `-- --windowed` (it otherwise opens the way it was last left, full
screen the first time), `-- --test` (the game's test API), `-- --fake-microphone file.wav` (a
recording played in as the microphone, over and over) and `-- --user-data dir` (settings kept
somewhere else).

**What the application does that the page doesn't.**

- *It listens on the player's machine.* The browser's speech recognition does not work inside
  Electron: it starts, fails with a network error a second or two later, and would be started
  again for ever. So `src/listen.js` chooses between two ways of listening that the rest of the
  game cannot tell apart: the browser's (`listen-browser.js`, the web page) and
  [Vosk](https://alphacephei.com/vosk/) compiled to WebAssembly (`listen-local.js`, the
  desktop application). No service, no key, nothing sent: the application refuses every request
  that is not for one of its own files.
- *The window is its own.* F11, Alt+Enter and the game's full-screen button put the window in
  and out of full screen; Esc pauses, as on the page. The window's size and whether it was full
  screen are remembered. A packaged build has no menu bar (macOS keeps its application menu),
  no reload and no dev tools. Closing the window quits, mid-period too.
- *The microphone and the pointer are allowed, and nothing else.* macOS asks the player for the
  microphone the first time (the question's wording is in `scripts/desktop-build.mjs`, in
  English only); Windows has no such question for desktop applications, only the system
  setting *Privacy > Microphone > Let desktop apps access your microphone*.
- *The microphone chosen in Settings is the one it listens to* (the browser's recogniser cannot
  be told which to use; this one can), and a spelling taught there for a name is added to what
  it listens for. Where the page's text talks about the browser ("allow it in the browser's
  site settings"), the application has its own wording: a key in `src/strings.js` with a
  sibling named `<key>Desktop` uses that text in the application, as `<key>Touch` does on a
  touch screen.
- *Settings and best grades* are kept as on the page (`localStorage`), which for the application
  is a folder of the player's own: `%APPDATA%\The Substitute` on Windows,
  `~/Library/Application Support/The Substitute` on macOS, `~/.config/The Substitute` on Linux.
- *It needs no network at all*, and no service worker.

**How it hears, and how to keep it hearing.** The recogniser is told what to listen for, and
hears nothing else. `src/vocabulary.js` builds the list: the class's names the way they are
misheard (from `hearing.js`), the lines read out word for word (the notes, "go sit down"),
every word in the game's own text for the language being played, and a few hundred everyday
words so that chatter has somewhere to go that isn't a name. That is what makes it right about
"Mike Oxlong" where a recogniser that knows the whole language is not (the measurements are in
`docs/desktop-speech.md`), and it is also the one rule to remember:

> **A phrase the game waits to hear has to be made of words that are in `src/strings.js` (or
> the language's table in `src/i18n/`) or in `EVERYDAY` in `src/vocabulary.js`.** A matcher
> that keeps its words in code (as `asking.js` does) needs them added to `EVERYDAY`, or the
> desktop application will never hear them. `test/unit/vocabulary.test.js` has a list of
> lines that must be hearable: add the new one there.

Spanish and French: the application listens in a language only if there is a model for it in
`desktop/speech/`. English is the only one set up. For another, add its Vosk small model's name
and checksum to `scripts/desktop-model.mjs` (`vosk-model-small-es-0.42` and
`vosk-model-small-fr-0.22` are the ones to try, about 40 MB each, Apache-2.0) and its everyday
words to `EVERYDAY`; the rest of the list comes from the language's own string table. Until
then a player in Spanish or French is told the microphone isn't available and calls by key.

**Steam.** Everything Steam is behind `src/platform.js`: the game reports how each period
ended, and on the web page that does nothing. In the application, `desktop/steam.mjs` talks to
Steam through [steamworks.js](https://github.com/ceifa/steamworks.js) when `desktop/config.json`
has an app id (`"steamAppId": 1234560`; beside it, `"siteUrl": "https://…/"` is where the application asks roughly where the player is for the mentalist's act, and with Steam running the player's Steam name is passed to the page for the same act), or the build was made with `--steam-app-id`, or
`SUBSTITUTE_STEAM_APP_ID` is set; with none of those the binding is never loaded. With it:

| What happens | Steam API name |
|---|---|
| A period kept to the bell | achievement `FIRST_BELL` |
| ...with an A | achievement `STRAIGHT_A` |
| ...with an A at Standard | achievement `STANDARD_A` |
| The period ends with Triple T in the room | achievement `SAID_HIS_NAME` |
| ...with the class abducted | achievement `ABDUCTED` |
| ...with the teacher eaten | achievement `EATEN` |
| The report card's score, best kept, per difficulty | `BEST_SCORE_STANDARD`, `BEST_SCORE_RELAXED` |
| The overlay opens (Shift+Tab) | the game pauses behind it |

Two things steamworks.js (0.4.0) cannot do, both worked around in `desktop/steam.mjs` and both
to be revisited once there is an app id to test against: it has **no leaderboards**, so the
score is kept as a Steam *stat* of that name (create `BEST_SCORE_STANDARD` and
`BEST_SCORE_RELAXED` as integer stats; a ranked board needs a binding with
`ISteamUserStats` leaderboards, such as `steamworks-ffi-node`, which in turn needs the
Steamworks SDK's redistributable files from the partner site); and it **does not say when the
overlay opens**, so the game pauses when the overlay's key is pressed and the player resumes
when they are back.

**What only the owner can do.** None of this has been tried against Steam: there is no app id.

1. Join [Steamworks](https://partner.steamgames.com/) as a partner: identity and tax
   paperwork, a bank account, and the **$100 Steam Direct fee** for the game (returned after
   $1,000 of sales). Allow a few days for verification.
2. Create the app. That gives the **app id**: put it in `desktop/config.json`.
3. In the app's Steamworks settings: create the six achievements and the two stats under the
   API names above, each with a name, a description and two icons; set the supported systems
   and launch options (the executable is `The Substitute.exe` on Windows); turn on the overlay.
4. Build the store page: capsule images in Steam's sizes, screenshots, a trailer, the
   description, the price, and the **content survey**. The class's names and the pistol make
   that survey matter: answer it for what the game is.
5. Depots and upload: one depot per system. `npm run desktop:build -- --platform win32 --arch
   x64 --steam-app-id <id>` makes the folder; upload it with SteamPipe (`steamcmd` and an app
   build script from the Steamworks SDK, or the SDK's GUI uploader), set the build live on a
   beta branch, and install it through Steam to try it.
6. Steam reviews the store page and the build before release (a few working days each, more
   if they ask for changes), and the page has to have been up as "coming soon" for two weeks.

**Windows, which this was not built or run on.** The application was developed and tried on
macOS (Apple silicon). Everything in it is the same code on Windows (Chromium, WebAssembly,
the same model file), but none of the following has been seen working there:

- the packaged Windows build starting, and `npm run desktop:check` passing on a Windows
  machine (run it there: it is the same check);
- a real microphone, and Windows' microphone privacy setting when it is off (the game should
  say the microphone isn't available and fall back to the key);
- the Steam overlay drawing over the window, which is the part of Electron-on-Steam that most
  often needs attention (`desktop/steam.mjs` starts Chromium the way steamworks.js asks for it);
- the look of the game on Windows' graphics drivers, and full screen on more than one monitor.

A Windows build can be *packaged* on a Mac (it fetches Electron for Windows, about 115 MB, the
first time) but its `.exe` is unsigned: Windows SmartScreen warns about unsigned programs
downloaded from the web, though not about games installed through Steam. A macOS release
would need an Apple Developer ID ($99 a year), signing with the hardened runtime and the
microphone entitlement, and notarisation; the build script only signs ad hoc, for this machine.

## Development

**Working on the game, or asking Claude or another AI assistant to?** Read
[`CLAUDE.md`](CLAUDE.md) first: it has the owner's standing rules (branches and pull requests,
no deploying, ElevenLabs credits, keys, sound licences, content). Claude Code reads it
automatically.

```bash
npm install        # dev tools only: ESLint, TypeScript (type checking only), Playwright, glTF tools
npm test               # lint + unit tests with the coverage floor + browser tests
npm run lint           # ESLint, the import-cycle check, the type check and the dead-export check
npm run typecheck      # tsc on src/ (JSDoc types and @types/three; nothing is compiled)
npm run deadcode       # knip: fails on an export, file or dependency nothing uses
npm run test:unit      # rules tests (node:test), a few seconds
npm run test:coverage  # the unit tests again, failing if src/rules.js falls below its floor
npm run test:e2e       # Playwright tests in headless Chromium with software WebGL
```

The browser tests need Chromium for Playwright. On a fresh machine, install it once with
`npx playwright install chromium`. CI (`.github/workflows/ci.yml`) runs the whole suite on
every push and pull request.

**Coverage floor.** `npm run test:coverage` measures `src/rules.js`, the game's rules, with
Node's built-in coverage and fails below 95% of lines, 85% of branches or 90% of functions. The
report lists the uncovered lines, so a new rule without a test shows up by line number. CI runs
this step in place of the plain unit tests.

**Dead exports.** `knip.json` tells knip where the code starts: `src/main.js` and `src/boot.js`
(the two scripts `index.html` loads), the service worker, the scripts and the tests. Its
`paths` repeat the page's import map (`three` and `three/addons/` in `lib/three/`), so imports
of three.js resolve the way the browser resolves them. An export nothing imports fails
`npm run lint`: unexport it or delete it. Functions the browser tests reach through
`window.__substitute` count as used because `src/testhooks.js` imports them.

**Protecting `main`.** Pushing to `main` publishes the GitHub Pages copy of the site (the Vercel site is deployed by hand), so `main` should only take commits
that passed CI. That is a repository setting only the owner can turn on: *Settings > Branches >
Add branch ruleset* (or *branch protection rule*) for `main`, with *Require status checks to
pass* and the `CI / test` check selected. Until it is on, a pull request with failing tests can
still be merged: the deploy then stops at its own test run, but `main` holds the broken commit.

The type check (`tsconfig.json`) reads the JavaScript as it is, with `checkJs`: types come from
three.js's type definitions, from what TypeScript infers and from the JSDoc in `src/` (the
rules' `Game`, `GameEvent` and `Outcome` in `rules.js`, the roster's `StudentConfig` in
`data.js`, a character's `CharacterData` in `characters.js`). It runs in `strict` mode, so null
checks are on and nothing is implicitly `any`: a page element, a model part or a translation
that might be missing has to be checked for before it is used. Page elements are looked up
through `$()` in `src/dom.js`, which names a missing id at start-up, and
`test/unit/dom.test.js` checks that every id the code asks for is in `index.html`.

### Project layout

| Path | What it is |
|---|---|
| `index.html`, `css/game.css` | Page markup and styles |
| `src/boot.js` | Start-up checks that run before anything else: `file://`, WebGL, load failures, progress |
| `src/three-setup.js` | Imported first: sets three.js up to keep the look the game was designed with (see [Tech](#tech)) |
| `src/rules.js` | The rules of a period, as pure functions with no DOM or three.js. Unit-tested. |
| `src/week.js`, `src/menu.js` | The school week: what each day is (its numbers, what is in the room, who is booked, what loses it) and the progress kept between visits, as pure functions; and the start menu's two ways in, with the row of days. Unit-tested (`week.js`). |
| `src/data.js` | The roster, seating, friendships and every tuning number |
| `src/strings.js`, `src/i18n/` | Every piece of user-facing text in one table, and its Spanish and French translations (see below) |
| `src/main.js` | Start-up and the frame loop |
| `src/world.js`, `src/quality.js`, `src/player.js` | The three.js renderer and classroom, the students' poses each frame; the graphics levels and the automatic step-down; the teacher's movement |
| `src/input.js`, `src/keys.js`, `src/aim.js` | Keyboard, mouse, touch and stick input; the key bindings and the names of the player's keys; what the teacher is aiming at and what E / F do |
| `src/looking.js`, `src/lean.js` | How fast the view turns with the mouse and with the keys (the two sliders in Settings: what a slider's value means, and where it is kept); whether the game is being drawn the cheap way, for anything with particles or glow of its own to ask |
| `src/call.js`, `src/listen.js`, `src/hearing.js` | The teacher's voice: the always-open microphone, the mute key and what each sentence is taken for; the microphone itself, by whichever way of listening this build has; working out which student a phrase names |
| `src/listen-browser.js`, `src/listen-local.js`, `src/mic-worklet.js`, `src/vocabulary.js` | The two ways of listening: the browser's speech recognition (the web page), and a recogniser on the player's own machine (the desktop application) with its tap on the microphone and the list of what it is told to listen for |
| `src/micsettings.js`, `src/miccheck.js`, `src/spellings.js` | The Microphone part of Settings (which microphone, the level meter, what was recognised, teaching a name); the sums behind the meter and the watch for a microphone that has gone dead; the spellings a player has taught for each student's name, and where they are kept |
| `src/platform.js` | What the game asks of whatever it runs on: achievements, a score, the overlay, full screen. Nothing on the web page; Steam in the desktop application |
| `desktop/`, `scripts/desktop-*.mjs` | The desktop application: Electron's main process, the bridge to the page, Steam, icons; fetching the speech model, packaging, and the check that tries it all |
| `src/deskside.js` | The teacher's desk: the chair, what is on the desk for the taking, calling a student up and sending them back |
| `src/checklist.js` | The checklist the substitute carries: what is on it today (from the day's features and its own lines in `src/week.js`), how each job is known to be done, and the paper that is pulled up and put away |
| `src/computer/` | The computer on the teacher's desk. `computer.js` is the shell (sitting down at it and getting up, the desktop, windows, the bar); `app-checkers.js`, `app-words.js`, `app-shop.js` (the folders and the marketplace) and `app-small.js` (weather, calculator, Wi-Fi, calendar, the site) are what is in the windows. The rules behind them touch no page and are unit-tested: `checkers.js` (the rules, the search, and the cheating that keeps the machine from losing), `wordgame.js` with `words.js`, `calc.js`, and the shop's shelves in `listings.js`. `login.js` is the check on who is getting on to it: the user and the password are a joke that is written on the sticky note on the monitor (they are in the string tables, `computer.login.account` and `computer.login.secret`, and go nowhere), the user in any case and the password exactly as written, with no lockout, and once in the teacher stays in for the whole save (`substitute.computerLogin` in the browser's storage). Its styles are `css/computer.css` |
| `src/phone.js`, `src/visits.js` | The phone on the teacher's desk: the model, its six lines, the call and the wait; and the list of who each line brings (one module to a visit: `start`, `update`, `finished`, `skip`, `reset`), which is all the phone knows of them |
| `src/gas.js`, `src/haze.js` | What the buffet does to whoever eats from it: the puffs of green gas, who doubles over and who leans away, what they say; and how thick the haze in the room is for the number of them and the windows (the timing of the bouts is `eat` and `updateGas` in the rules) |
| `src/fiesta.js` | Line 2, "Order food": the mariachi band, the caterers and their buffet, the man with the sombreros, and what they leave behind (the tables, the piñata, a sombrero on every head and the brim of the teacher's own) |
| `src/chief.js` | Line 3, Chief Sunfire: the horse, the man on it, the ride in, the start of his land acknowledgement, the boy who puts a hand up to ask whether he is his father, what the horse does meanwhile, and the ride out with one finger up |
| `src/hypno.js` | Line 4, the mentalist (the file, and his voice's folder, keep the name of the hypnotist he was): the man, his five tricks, what he chalks on the board; and the sound of a class that thinks it is chickens (what the snap of his fingers does is `hypnotise` in the rules). The sums behind the act touch no page and are unit-tested in `src/mentalist.js`: the part of the day, the place (a state or a country, from the site's answer and the device's time zone), the name made fit to write, and the cards. `src/whereabouts.js` asks the site, once |
| `api/place.js` | The one function the site has: the country and region the host worked out for a request, for the mentalist's act. `scripts/build-site.mjs` copies it into the built site; a host that runs a folder called `api` as functions (Vercel) serves it at `/api/place`, and anywhere else the game does without it |
| `src/guru.js`, `src/breach.js` | Line 1, the motivational speaker: his supercar, the man himself and his lecture; and the hole the car leaves in the back wall (the wall recut with a gap in it, the brick round its edge, the rubble, the corridor beyond) |
| `src/ears.js` | How loud, and from which side, a sound in the room reaches the teacher |
| `src/turnout.js` | How loud the protest is for the men still standing: the share of the crowd on its feet, and how the loudness follows it over a moment |
| `src/gun.js`, `src/asking.js`, `src/volley.js`, `src/sightline.js` | The protester's pistol: asking for it through his window, the hand-over, asking him to reload it, firing it along a real line of fire (students, desks, the window wall, the men outside); what counts as asking; when he fires it into the air himself; and the geometry of a shot that leaves the room |
| `src/hands.js`, `src/register.js`, `src/lightning.js` | The teacher's hands (the attendance clipboard, the slap, the throw, the raised hand); the page on that clipboard (ticks, the highlighted Mikes, anyone shot crossed out); the lightning (below) |
| `src/hud.js`, `src/dialogs.js`, `src/sheets.js`, `src/rollcall.js` | HUD, log, prompts and buttons; modal dialogs and focus; the sheets that open over the start and pause screens (how to play, settings, Voice studio); roll-call bubble and arrow |
| `src/seating.js`, `src/discipline.js`, `src/principal.js`, `src/effects.js` | Seating chart, discipline menu, the principal's visit, hit / zap / throw effects |
| `src/monster.js`, `src/pet.js` | The class pet: its tank, what it looks like, feeding it, the glass going and what it does loose; and the sums of it (how big it is, how fast, who it goes for), which run without a room to draw |
| `src/hangman.js`, `src/gallows.js`, `src/reactions.js`, `src/confetti.js` | Hangman with the class: the word, the board and the hands that go up; the rules of the game itself; how the class takes each turn (who does which pose and when, how a jump goes, where each piece of confetti is: no drawing, so it can be tested alone); and the confetti off the board |
| `src/flight.js` | What the teacher throws: where the crosshair sends it, its flight under gravity, what it bounces off, where it stops and who it hits on the way |
| `src/events.js`, `src/round.js`, `src/session.js`, `src/dom.js` | Rule events to log lines and effects; starting, pausing and ending a round; shared UI state; the page elements the game drives |
| `src/bus.js`, `src/pointer.js`, `src/log.js` | The small event bus that keeps the UI modules free of import cycles (`npm run lint` checks for cycles); pointer lock; the play log in the bottom left (its words are 45% bigger than the HUD's small print on a desktop or laptop, a quarter bigger on a phone or in a small window; a new line slides in lit up while the lines above it glide up, or is simply lit where it stands with reduced motion) |
| `src/audio.js`, `src/settings.js` | Synthesised sound cues (including the students' grunts, sighs and yelps); the sound, voices, volume, language, graphics and difficulty controls |
| `src/voice.js`, `src/shout.js` | The students' spoken lines (a recording when there is one, else the browser's speech voice with a pitch and speed per student); what they blurt out and the bubble that shows who said it |
| `src/clips.js`, `src/studio.js` | The recordings of students' lines (uploaded in the browser, or listed in `assets/voices/manifest.json`); the Voice studio screen |
| `src/offline.js` | Registers the service worker on a deployed build only |
| `src/testhooks.js` | The `?test` API for the browser tests |
| `src/scene.js`, `src/decor.js`, `src/textures.js`, `src/atmosphere.js` | The classroom: its shell, lights and desks; its furniture and decorations; the surfaces drawn on canvas; the sunbeams and dust |
| `src/characters.js`, `src/face.js` | The characters, built in code: their looks, seating, arm poses and body language; their faces |
| `src/face.js`, `src/props.js` | The expressive face (blend shapes on each costume's own head, and its mouth); the props for each behaviour |
| `test/unit`, `test/e2e` | Rules tests and browser tests |
| `tsconfig.json`, `types/` | The type check's settings, and the globals shared with `src/boot.js` |
| `lib/three/` | The vendored three.js modules |
| `docs/playtests.md` | How to run a playtest, and the notes from each one |
| `assets/voices/` | Recordings of the students' lines that ship with the game, and the manifest listing them (see [Voice studio](#voice-studio-and-recorded-lines)) |
| `scripts/` | Static server, site build and service worker, three.js vendoring, the asset optimizer, and the voices manifest |

The rules advance on real elapsed time, not frames, so a period lasts the same on any machine:
two minutes of unpaused play on Standard, four on Relaxed. The game pauses itself when the tab
is hidden.

**Difficulty and balance.** The start screen offers Relaxed (a four-minute period, a calmer
class, fewer throws and a gentle first minute; see `docs/playtests.md`) and Standard (the
two-minute period the game was designed around). A first visit starts on Relaxed and the choice is
remembered; each difficulty keeps its own best grade. `test/unit/balance.test.js` plays many
seeded periods with a simulated first-time player that has to find each card's owner by roll
call and walking, and sometimes tries the wrong desk, and checks the win-rate targets stated
there. Notes from real playtests go in `docs/playtests.md`.

**Graphics.** The Settings sheet (opened from the start and pause screens) has a Graphics setting,
kept in the browser like the other settings. Automatic (the default) starts with the full look and, when frames keep
taking longer than 50 ms (under 20 frames a second) for three seconds, steps down one level
at a time: a pixel ratio of 1, then no glow (and with it no ambient occlusion and no shafts of
sunlight), then no shadows (and no finishing passes), then drawing at 60% of the resolution. The setting then reads, for example, "Automatic · Low". Choosing a level fixes it.
The first time Automatic steps down in a visit, the play log says so once ("The game was
running slowly, so the graphics have been turned down…"). **Low graphics mode**, the tick box
under it, is the cheapest level by a plain name: ticking it chooses Minimum, and unticking it
gives the choice back to Automatic. At the two lowest levels (no shadows) whatever has extras
of its own draws less as well: the lightning bolt loses its sleeves of glow and the hangman
confetti is 60 pieces, not 170. Anything new that draws particles or see-through layers
should ask `leanGraphics()` (`src/lean.js`) and do the same.
Since the period runs on real time, this keeps a slow device playable rather than letting the
bell ring while the teacher can barely move.

**The lightning.** `src/lightning.js` plays the zap as a storm indoors, slowed down enough to
watch. Clouds roll in under the ceiling until they cover all of it and the daylight dims; a
faint stepped leader works its way down over the student for about half a second, forking as
it comes; the return stroke lights the whole channel at once (a light at the channel throws
hard shadows, the windows flash, things on nearby desks jump, the student shows as a skeleton),
and two dimmer re-strikes follow before the clouds thin away. The bolt is geometry (rods with a
sleeve of glow), a new shape every time: `src/bolt.js` makes the shape and holds the timing,
and is unit-tested (it reaches, it forks, it never repeats, and nothing flashes more than three
times in a second). The rules are untouched: the leader sets out early enough to connect at
the rules' own `zapStrike`. The sound is the `thunder` cue, a recording of a close strike
(`assets/sfx/thunder.mp3`); `THUNDER_CRACK_AT` in `src/lightning.js` is how many seconds into
the recording the crack falls, and the return stroke is put on it. The storm's light is one
more light in the room, and a renderer builds a shader for every material for every set of
lights it is drawn under, so the storm is put up once behind the start screen with nothing of
it showing (`warmLightning`, and again after a change of graphics level): choosing lightning
builds nothing. The light's shadows are redrawn when it comes on and when it moves, not on
every frame it shines. With **Flashing lights** off in Settings (`src/flashes.js`), or a device
that asks for less motion, nothing flickers: the light swells once and fades, and the lights
failing before Triple T fade instead of stuttering.

**The microphone in Settings.** A game played by voice has to show that it can hear you, so
Settings has a **Microphone** section (`src/micsettings.js`):

- *Which microphone*: the inputs the browser offers, remembered. The browser's speech
  recognition cannot be told which microphone to use (it listens to the browser's or the
  system's default input, and the Web Speech API has no way to say otherwise), so this choice
  is for the level meter, and the section says so in as many words.
- *Test the microphone*: a live level meter (the microphone is opened with `getUserMedia` and
  read through an analyser; nothing is played or kept), and under it what the recogniser made
  of what was said ("It heard: …"). A microphone with nothing at all coming from it for four
  seconds is said to be muted, unplugged or the wrong one; one the browser refuses is said to
  be refused, with where to allow it. Closing Settings stops the test and lets the microphone go.
- *Names it gets wrong*: for each student, the spellings this player's voice comes out as.
  Type one and press Add, or press "Teach it" and say the name once: it listens for one
  sentence and adds what it heard. They are kept in the browser (`src/spellings.js`, up to
  eight a student) and given to the matcher in `src/hearing.js` beside the built-in
  mishearings, so a taught spelling calls that student wherever a name would.

In play, a watch is kept on the microphone (`src/miccheck.js`, run from `src/call.js`). If it
has been open for 45 seconds in all and has never made out a single word, or the recogniser has
stopped and will not start again, a note goes up over the classroom saying so and how to carry
on with the keyboard. It is said once in a visit, stays about a quarter of a minute (or goes
the moment something is heard), and a microphone that has heard anything at all is never
called dead for being quiet.

**Rude words on screen.** The microphone is open for the whole period and what it hears is
shown (the pill at the bottom, the attendance hint, a log line, and in Settings the test's "It heard" line and the spellings taught for a name), so `src/mask.js` masks swear
words and slurs at the point of display: each is replaced, letter for letter, by a block
character in a span drawn as a soft blurred bar, and the word itself is not in the page.
Matching (names, the solo, the pistol, a note read out) still works from exactly what was
heard. Whole words only, in English, Spanish and French; a word the browser has already
starred out is masked as it stands; the class's joke names are left alone, but the rude phrase
a name is heard as is masked like any other. The word list is not in the repository in clear:
`src/rude.js` holds a hash of each word, made by `scripts/rude-hashes.mjs` from a list kept
outside it (the script's comment says how). A rude word typed as the hangman word is turned
down, since it would go up on the board.

**Sound.** `src/audio.js` synthesises every cue with the Web Audio API, so there are no
audio files: the school bell at the start and end of the period, a tick for each of the last
ten seconds, a thrower's wind-up (panned toward where they sit), the hit or the catch, the zap
and the principal's knock. Students react out loud: being yelled at gets a grunt and a
sigh, a timeout a groan, a zap a yelp, and a hit the thrower's laugh, each at that student's
own pitch. What they say (roll-call answers, lines when they start acting up or get told off)
is read aloud by `src/voice.js` with the browser's built-in speech voices, each student with
their own voice where the device has several and always their own pitch and speed, while
`src/shout.js` shows the line in a bubble over their head with their name. Nothing plays until
the first tap, click or key press. Sound can be switched off and the volume set on the start
and pause screens' Settings sheet, with the HUD speaker button or with M, and "Student voices"
turns off just the speaking; the choices are kept in the browser's local storage.

The start menu has music ("Bossa Antigua" by Kevin MacLeod, credited in `THIRD_PARTY_NOTICES.md`
and at the foot of the How to play sheet). `src/music.js` streams it with an audio element,
and asks it to play as soon as the page is up. A browser plays nothing until the player has
done something on the page, so on the website it starts at the first press, tap, click or key
anywhere on it; the desktop application is started with Chromium's autoplay switch
(`desktop/main.mjs`) and plays it as the window opens. It loops on
the menu (with Settings or How to play open over it too), waits while the Voice studio is open,
stops dead when class starts, and starts from the top when the player comes back to the menu.
"Menu music" in Settings is its own level, a share of the main volume; the mute switch
silences it too. The service worker leaves ranged requests like this one to the browser.

The class laughing at Steve is a bed of sound, not a loop (`startBed` in `src/audio.js`, the
plan and the numbers in `src/bed.js`): two or three voices at once, each a chain of pieces cut
from the body of the laugh recording and cross-faded on equal-power curves, every piece from a
different place in it and a little faster or slower than the last, staggered so that one voice
is always at full strength. Together they are as loud as one copy, however many there are.
The solo sets its level as the scene goes: it builds across the pelting, lifts when a tomato
lands, and now and then the thrower's own laugh rings out from their desk. A second bed, `boo`,
runs under the laughter at 0.6 of its level and follows it; it makes no sound until a recording
of a crowd booing is listed as `boo` in `assets/sfx/manifest.json`. Fewer students in
the room, a thinner and quieter bed.

Pausing stops every sound of the period where it is, and resuming carries each one on from
there: all of them are made on one audio context, which the pause suspends (the browser's
speech voice has its own pause). While the game is paused only the interface makes a sound
(the Voice studio playing a line back, the bell behind "Class finished!"), on a second context
of its own. Restarting the period or going back to the menu throws the old period's sounds
away, paused, playing or still to come: the mix they were on is disconnected, loops are
stopped and a line half said is cancelled.

**Text and translation.** The game is in English, Spanish and French. Static page text is
tagged with `data-i18n` and filled from `src/strings.js`, and all text built during play
(including the chalkboard, roll-call answers and every student's lines) goes through the same
table. The Spanish and French tables in `src/i18n/` have exactly the English keys, list lengths
and `{placeholders}`, which a unit test checks, and a second test fails if a key in the table
isn't used by the source or the page. A language switcher sits on the start screen and in the
Settings sheet; the choice is remembered, a first visit follows the browser's language, and the page's `lang`
attribute follows it. A key with a sibling named `<key>Touch` (for example `seating.close` and
`seating.closeTouch`) supplies the text used on touch screens, so no phone player is told to
press a key. To add a language, add a table with the same keys to `src/i18n/` and list it in
`LANGUAGES` in `src/strings.js`.

**Look and styling.** The game has one art direction on purpose: a chalkboard-green interface of
frosted glass, with chalk lettering, pencil-yellow for the main actions and a colour for each
student (their name tag, speech bubble and seat). The 3D classroom fills the window, the HUD is
drawn over it, and the start menu, the sheets (how to play, settings, the Voice studio) and the
end screen are cards on the same board; the report card is the one piece of cream paper, pinned
to it and stamped with the grade. The look was redone in October 2026 at the owner's request
(it had been a wooden frame with cream paper panels). It doesn't switch with the system's light
or dark setting, because the classroom is lit the same either way. Whether to keep a single
theme is the project owner's call, recorded here so that nobody adds a light theme by accident;
changing it means changing this paragraph. `css/game.css` takes every colour from the
tokens at its top (translucent shades mix a token with `transparent`) and every margin, padding
and gap from a twelve-step spacing scale; a unit test (`test/unit/css.test.js`) fails on a raw
colour or an off-scale space anywhere else. Sizes are multiples of `--px`, which is 1px except
on the in-game HUD and the screens over it: there it grows with the stage, from 1px on a stage
about 1100px wide to 2px, so the HUD keeps its share of a large monitor and phones keep text at
12px or more. Icons are drawn once, as an SVG sprite at the top of `index.html`, and used with
`<use href="#i-name">`.

**Voice studio and recorded lines.** Every line a student says (the ones they blurt out, and
their roll-call answers) can have a recording of its own. Until it does, the browser's speech
voice reads it as a placeholder. Open the **Voice studio** from the start menu or from the
Settings sheet (which the start and pause screens both open): pick a student (or "Whole class"), then Play, Upload (or drop a file on the
line), or Remove. A student's own recording beats the whole class's, which beats the placeholder.
Recordings are filed per language, so the Spanish and French lines can have their own.

There are two places a recording can come from, and an upload wins over a file of the same
student and line:

- *Uploads* are kept in the browser (IndexedDB) and never leave it, so they show up on the
  machine they were made on. MP3, WAV, OGG, M4A and the like, up to 6 MB; the browser has to be
  able to play the file, which the studio checks before keeping it.
- *Files in the game's folder* ship with the game for everyone. Put a recording at
  `assets/voices/<language>/<student id or "all">/<line>.<extension>`, for example
  `assets/voices/en/benDover/talk.1.mp3`, and run `npm run voices` to list it in
  `assets/voices/manifest.json`. A line's name is its situation and number (`talk.1`,
  `active.phone.0`, `rollcall.3`); the studio shows the lines in order, and the script reports
  any file whose name matches no line.

Student ids are `dixieNormous`, `benDover`, `moeLester`, `steve`, `hughJass`, `mikeHunt`,
`gabeIches` and `mikeOxlong`. The folder `teacher` holds the teacher reading each confiscated
note out (`note.0`, `note.1`...). The men at the protest outside have folders too:
`protester1` to `protester5` are the five who read their signs out through an open window
(`sign.0`, `sign.1`... in the order of `protest.signs` in the string tables; any of the five
can read any sign), and `gunman` is the one with the pistol (`sure.0`... as he hands it over,
`reload.0`... as he takes it back to reload it, `full.0`... when it is full). Their
recordings are played from where they stand outside, as loud as their placeholder voices
were; a line with no recording is still shouted by the browser's voice.

**Whoever the phone brings** has recordings too, under their own names: the motivational
speaker (`assets/voices/en/guru/`: `intro.0`, `answers.0` to `answers.3`, `outro.0`, `empty.0`), Chief
Sunfire (`chief/lines.0` and `lines.1`, then `replies.0` to `replies.2`), the caterer (`caterer/enjoy.0`), the sombrero man
(`hatMan/forTeacher.0`) and the mentalist (`hypnotist/act.0` to `act.19`, under the name of the hypnotist he was; the four of the class who have a line in his act have it as `mindAsk.0` to `mindAsk.3`, each their own). The speaker's, the
chief's and the hypnotist's voices are named in `cast.json` by their ElevenLabs ids, each with a
`speed` of his own (1.1, 0.9 and 0.95), which is sent with every line of theirs; the other two are given one of ElevenLabs' own voices that nobody else has. Directed,
their lines carry several directions each, a sentence at a time (`[flat] [contemptuous] You have
absolutely no chance. [bored] [fast] Next question.`); the chief's are of mood and pace only for
as long as he is giving his land acknowledgement. The questions the class puts to the speaker,
and what one boy says to the chief, are students' lines, recorded in the voice of the student
whose line each is (`guruAsk.0` to `guruAsk.4`, `chiefAsk.0` to `chiefAsk.2`). `--who visitors` is all five.

**Recording every line with ElevenLabs.** `npm run voices:generate` records every line with
voices from your ElevenLabs account and files them in `assets/voices/`, so they ship with the
game like any other recording (nothing calls ElevenLabs while the game is played, and the key
never goes near the browser). It needs an API key in the `ELEVENLABS_API_KEY` environment
variable, and reads it from nowhere else: in this project the key is a GitHub repository
secret and the recording is run from the workflow described below.

```bash
npm run voices:generate -- --dry-run
```

shows what would be recorded and how many characters it comes to (about 9,700 for English,
32,000 for all three languages) without sending anything. Without `--dry-run` it records what
is missing; add `--lang en,es,fr` for more languages, `--who steve` for one speaker (`--who
protesters` for all six men outside), `--force` to record lines again, and `--list-voices` to
see the voices your account has. The first run
casts the class (a different voice for each student, matched by gender, the younger the
better) and writes the choice to `assets/voices/cast.json`; put another voice's name there and
run again with `--force --who <student>` to recast someone. The men outside are cast by name in
`cast.json`, none of them with a voice anybody in the classroom has (nor each other's): the
script stops before recording anything if one of those voices is not on the account, or turns
out to be somebody else's. The model is
`eleven_multilingual_v2` unless `cast.json` or `--model` says otherwise. With `--directed` each
line is sent with a one-word direction in square brackets in front of it (`[annoyed] Ugh.
Fine.`): what is happening when the line is said, or else how that student always sounds. That
needs a model that acts such tags instead of reading them out (`--model eleven_v3` or
`eleven_v4`); the script refuses to send them to any other.

The same script runs on GitHub without the key ever being on your machine: save the key as the
repository secret `ELEVENLABS_API_KEY` (Settings > Secrets and variables > Actions), then run
the **Record voices (ElevenLabs)** workflow from the Actions tab. It records onto a new branch
(`voices/run-N`) and links to a pull request for it, so you can listen before the lines go
live.

**Test hooks.** Adding `?test` to the URL exposes `window.__substitute` for the browser
tests. Nothing is exposed without it.

## Tech

Vanilla HTML/CSS/JS, loaded as native ES modules with no build step. three.js r186 (pinned in
`package.json`) is vendored, minified, into `lib/three/` and mapped with an import map in
`index.html`: the core, `BufferGeometryUtils`, the post-processing passes (ambient occlusion,
bloom, output) and the room environment. To move to another three.js release, change the pinned version, run
`npm install && npm run vendor-three`, and run the tests (a unit test checks that `lib/three/`
matches the pinned version). Everything the game loads ships in this repository, including the
fonts, so it makes no requests to other hosts at runtime.

**The look.** The classroom is lit as an afternoon room: a low sun comes in through four real
openings in the window wall (so its light and the shadows of the window bars fall across the
floor and the desks), the sky and the floor fill in the rest, and the room's own blurred
reflection gives the floor and the metal their sheen. The frame is drawn in linear light into a
floating-point buffer and finished in passes (`src/world.js`): ambient occlusion at half size,
bloom, a grade (vignette, warmth, grain), then ACES tone mapping. Every surface is drawn on a
canvas when the game loads (`src/textures.js`: floorboards, panelled walls, ceiling tiles, the
view of the schoolyard, the posters), and the furniture and decorations (`src/decor.js`) are
welded into one mesh per material so the whole room draws in a few dozen steps.
`src/atmosphere.js` adds the shafts of sunlight and the dust in them. Nothing is downloaded for
any of it.

**The characters** are built in code too (`src/characters.js`): each student and the principal
is a small skeleton of joints with rounded parts hanging off them, in the same soft, toy-like
style as the room. Every student has their own colouring, hair and clothes, and wears the
colour of their name tag in the HUD, so the class reads the same in 3D as in the interface.
- Students are built sitting, with their hands resting on the desk; the arm poses for each
  behaviour are solved once when the character is built. The principal stands, and walks with a
  stride made in code.
- `src/face.js` builds the face: big googly eyes with loose pupils and lids, brows, a round
  nose and a mouth that bends and opens. Expressions are sets of weights with the ARKit names
  (`eyeBlink_L`, `mouthSmile_R`, `jawOpen`...), and each behaviour poses the face with them;
  calm students blink and look about.

There are no model files to download: the first load is the page, three.js, the fonts and the
scripts (about 1 MB on the wire). `npm start` and GitHub Pages send scripts and styles
gzip-compressed. If you host the game somewhere else, turn on gzip or Brotli compression for
`.html`, `.js` and `.css` files there too.

## Privacy and data

- **No personal data is collected.** There are no accounts, forms, analytics, ads, cookies or
  third-party requests from the page. It loads only its own files by relative path (scripts,
  models, fonts), from whichever server you load it from.
- **Your rough location is used for one scene, and is not stored.** When a day begins the game
  asks its own site one question (`api/place`): which country, and which region of it (a state,
  in the United States), the request came from. The host works that out from the connection;
  the game is never given your address, and the answer has no city in it. It is used for one
  thing: the mentalist (line 4 of the phone) chalks your state or your country on the
  classroom's board. It is held in memory until you close the game, and is not stored, logged
  or sent anywhere else. If the site does not answer, or what it says disagrees with your
  device's own time zone, the game goes by the time zone's country (or continent) and asks
  nobody. The same scene reads your device's clock, and in the desktop application under Steam
  the name Steam shows for you, to write them on the same board; neither leaves your machine.
- **Nothing you say is sent anywhere by the game.** The only thing on a server is the one
  question above: every line a student says is written into the game or recorded in advance.
- **The microphone is only used if you allow it, and then it is open for the whole of a
  period**: from the bell until the period ends, except while the game is paused, the page is
  hidden, or you hold the mute key (Q). The game keeps no recording. Turning speech into text
  is done by your browser's built-in speech recognition, and some browsers (Chrome among them)
  send the audio to their maker's servers to do it; that is between you and your browser. If
  you would rather not, turn off "Talk to the class by voice" in Settings or refuse the
  microphone, and you play with the keyboard instead. The **desktop application** is different:
  it turns speech into text itself, on your computer, and the page in it makes no network requests at all. The application itself makes one, and only if it has been told where the game's site is (`"siteUrl"` in `desktop/config.json`; take it out and the application asks nobody): the question above.
- **Settings are stored on your device only**, in the browser's `localStorage`: language,
  difficulty, graphics quality, how fast the view turns, your keys, sound on/off and volume, whether you talk to the class by voice, which microphone the level meter uses and the spellings you have taught it for the students' names, which of the phone's visitors you have already seen, your best report-card grade per
  difficulty, which of School Week and Free Play you last chose, and the days of the week you have passed (each with its best grade and whether it has its gold star). None of it leaves your browser; clear this site's data in your browser to remove it.
- **Offline cache:** on the published site a service worker (`sw.js`) keeps the game's own files
  in your browser's cache so repeat visits load faster. It never caches other sites.
- **Hosting:** whoever serves the files (GitHub Pages, or your own machine) receives ordinary
  web-server requests for them, like any web page. See GitHub's privacy statement for what
  GitHub Pages logs.

## Content note and intended audience

All characters are fictional. The game's humour includes crude, innuendo-style pun names for
students and a cartoon "lightning zap" discipline option. **It is intended for adults and is
not designed for or directed at children.** Review the content against the target platform's
rules before hosting or distributing it anywhere else.

## Licence

The project's own code and documentation are released under the [MIT License](LICENSE),
© 2026 Thomas Wright. Bundled third-party files keep their own licences: see
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for sources and where each licence text is.

## Asset credits

- **Characters, the classroom and every texture** are made in code; nothing is downloaded for
  them. Earlier versions used Quaternius character models, which were removed from the current
  tree (see `THIRD_PARTY_NOTICES.md`).
- **three.js r186** (`lib/three/`): © 2010-2026 three.js authors, MIT. See `lib/three/LICENSE`.
- **Fonts**: Fredoka, Nunito and JetBrains Mono, under the SIL Open Font License 1.1. The
  licence texts are in `assets/fonts/`.
- An earlier version of the faces used a
  third-party head model whose licence could not be established; it was removed from the
  current tree but is still in git history. Details in `THIRD_PARTY_NOTICES.md`.

## Status

The core loop, attendance, discipline, seating, characters and facial expressions are all
in place, with automated tests. Deployment to GitHub Pages is set up and runs once Pages is
switched on in the repository settings (see [Hosting](#hosting)).

# How the desktop application hears: what was tried, and what was measured

The web page listens with the browser's speech recognition. The desktop application cannot,
and has a recogniser of its own that runs on the player's machine (`src/listen-local.js`). This
is the record of why, of the engines that were compared, and of the numbers the choice rests
on. Measured on 30 November and 1 December 2026 on a MacBook with an Apple M3, macOS 26.3,
while other work was using the machine (so the timings are on the slow side, not the fast).

## The browser's recognition in a desktop shell

A page that starts `webkitSpeechRecognition` (continuous, interim results) and logs every event:

| Shell | What happened |
|---|---|
| Electron 45.5.0 (Chromium 156) | `start`, `audiostart`, then **`error: network`** and `end`, 0.8 to 3 s after every start, on every attempt. Never a result. On-device mode: `available()` says `unavailable`, starting gives `language-not-supported`. |
| WKWebView (macOS's own, which Tauri uses) | The API is there (prefixed only). `start()` asked for the microphone and then failed with `not-allowed: Page is not visible to user` on three runs: the test window could not be brought to the front from an automated session, so this is **not settled either way**. It would also need the macOS "Speech Recognition" permission. |
| WebView2 (Windows's own, which Tauri uses there) | Could not be tried on a Mac. |
| Google Chrome 158, same page | Works: starts and returns interim and final results. |

In Electron each failed stretch lasts longer than the 1.2 s that `listen-browser.js` counts as
"stopped as soon as it started", so its give-up rule would rarely trip: the game would show an
open microphone and hear nothing, for ever. The desktop application therefore never uses it.

**Electron rather than Tauri.** The same Chromium on Windows and macOS, so graphics, sound,
pointer lock and full screen behave as in the Chrome the game is developed in (Tauri is a
different engine on each system); `steamworks.js` is made for it; it needs no toolchain beyond
npm, and a Windows build can be packaged from a Mac. The price is size: the runtime is 271 MB
unpacked against Tauri's 10 or so, which matters little on Steam. The recogniser below would be
needed in either.

## The engines

All run on the player's machine with no service and no key.

| Engine | How it ran | What ships |
|---|---|---|
| **Vosk** small English 0.15, told what to listen for | WebAssembly (`vosk-browser` 0.0.8), in a worker in the page | 41 MB model + 6 MB library; no native code |
| Vosk, same model, not told anything (its own language model) | the same | the same |
| Whisper tiny.en (int8) | native, `sherpa-onnx-node` 2.0.3, sentences cut by the Silero voice-activity detector | 99 MB model + a 23 to 35 MB native library per system |
| Whisper base.en (int8) | the same | 153 MB + the library |
| Moonshine tiny (int8) | the same | 118 MB + the library |
| Streaming Zipformer 20M (2023-02-17) | native, streaming | 44 MB + the library |

## What they were given to hear

- **627 clips** from 19 of macOS's English voices (`say`), each saying 33 things at one of three
  speeds: the eight names bare ("Mike Oxlong.") and in a sentence ("Is Mike Oxlong here?"),
  eight phrases the game answers to ("Triple T.", "Can I have that?", "More bullets.",
  "Reload.", "Go sit down.", "Steve, come on up." and two more), eight sentences of ordinary
  chatter that should set nothing off, and one of the notes read out.
- The tables below are over the **nine natural-sounding voices whose recordings are sound**
  (Samantha, Daniel, Karen, Moira, Rishi, Tessa, and the enhanced Allison, Ava and Evan: US,
  British, Australian, Irish, Indian and South African English). Eight are robotic synthesiser
  voices, and two Indian-English voices produced garbled audio for several lines, which every
  engine failed alike.
- A **noisy** copy of the same clips, with the class's laughter and the menu's music mixed in
  about 10 dB under the voice.
- The **game's own recordings of the teacher** (`assets/voices/en/teacher/`): every name called
  and shouted, and a note read: a different voice from all of the above.
- Scored by the game's own code: a name counts if `whoWasCalled()` finds that student, a phrase
  if its matcher fires, a note if `shareSaid()` says enough of it was read.

These are synthetic voices. **Nobody has spoken to it through a real microphone yet.**

## What was measured

Clean recordings, nine voices (72 clips a row, 9 for the note):

| | Vosk, told what to listen for | Vosk, not told | Whisper tiny | Whisper base | Moonshine tiny |
|---|---|---|---|---|---|
| A name, bare | **100%** | 81% | 75% | 86% | 57% |
| A name, in a sentence | **96%** | 69% | 68% | 82% | 71% |
| "Hugh Jass" / "Mike Hunt" (of 18 each) | **16 / 18** | 10 / 4 | 1 / 4 | 8 / 11 | 6 / 0 |
| The wrong student | 0% | 0% | 0% | 0% | 0% |
| A phrase | **100%** | 93% | 97% | 96% | 83% |
| The note read out | 100% | 89% | 100% | 100% | 89% |
| Chatter taken for a name, outside the roll | 0% | 0% | 0% | 0% | 0% |
| Chatter taken for a phrase | 0% | 0% | 0% | 0% | 0% |
| From the end of speech to the finished sentence, median / 90th percentile | 0.91 s / 0.95 s | | 0.52 s / 0.66 s | 0.81 s / 1.21 s | 0.41 s / 0.50 s |
| ...to the name already being right in what it has made out so far | **-0.08 s / 0.34 s** | | (no interim results as run) | | |

With the laughter and music mixed in: Vosk (told) 100% and 94% of names, 100% of phrases;
Whisper tiny 65% and 68%, 94%; Whisper base 85% and 82%, 94%. On the teacher's own recordings:
Vosk (told) 16 of 16 names and the note word for word; Whisper tiny 15 of 16; Whisper base 14;
Moonshine 13.

During the roll, "I have been teaching for twenty years" calls Ben with every engine (one
chatter sentence in eight, 12.5%): that is the game's own rule, which takes anything like a
name for a name while the sheet is being read, and is strict the rest of the time.

**The streaming Zipformer** lost the first syllable or two of nearly every short utterance
("Can I have that?" came out as "t", "Reload." as "ode"): 10% of bare names, 14% of phrases. It
was not pursued; it may be a matter of configuration.

**Why the general recognisers lose on names.** They write down the likeliest English, and "Hugh
Jass" is not English: Whisper hears "you just", "Mike Hunt" becomes "my count" or "my content".
The game already maps mishearings back to names (`HEARD_AS` in `hearing.js`), and more could
be added for each engine, but Vosk with a list does not need them: the list *is* those
spellings, so it can only hear "hugh jass" or something else on the list.

**What the list costs.** A recogniser that hears only what is on its list forces everything
into it. Given only the names and phrases, Vosk took chatter for a name 11% of the time outside
the roll and for a phrase 10%. Giving it every word of the game's own text and a few hundred
everyday words (`src/vocabulary.js`) brought both to 0% without costing a name. Two things
came out of the measuring and are in that file: "Hugh" by itself is not listened for (it is
what "you" sounds like: "did you see that" was calling him), and the usual ways of asking for
something are listened for as whole phrases ("can I have that" otherwise came out as "can I
have dead" now and then: 93% of phrases before, 100% after).

**Processor.** A whole four-minute period in the desktop application, the roll called by a
recording, against the same period with voice switched off: the page's process used 38% of
one core against 28%, so listening costs about a tenth of one core on this machine (the
graphics process, 27% and 34%, does not change with it). It kept hearing to the bell: 11 to 17
utterances in every half minute, and no errors. Vosk works through sound six or seven times
faster than it arrives; Whisper tiny took 0.17 s of two cores for each sentence, Whisper base
0.5 s.

## The choice: Vosk, told what to listen for

It is the most accurate on what this game needs by a wide margin, the quickest to have the
name (as the word ends, which is what calls a student while the roll is still being read), the
smallest to ship, and the only one with no native code, so the Windows build runs the very
same files. What it gives up: it can only hear words it has been given (the rule in the
README's desktop section, and `test/unit/vocabulary.test.js`), the finished sentence comes 0.9
s after the last word where Whisper tiny manages 0.5, and `vosk-browser` has not had a release
since 2022 (it is self-contained and works in Chromium 156; if it ever stops, the same model
runs under Vosk's native library).

## Other languages

Vosk has small models for Spanish and French of about the same size. The list is built from the
language's own string table, so each needs its model's name and checksum in
`scripts/desktop-model.mjs`, a paragraph of everyday words and its usual ways of asking in
`src/vocabulary.js`, and the same measurements run with Spanish and French voices. The names
stay English names said in a Spanish or French sentence, which neither a Spanish nor a French
model has been tried on: that is the part to measure first. Not done.

// Every piece of user-facing text in the game, in one table.
//
// Static page text is tagged in index.html with data-i18n="key" (textContent) or
// data-i18n-attr="attr:key;attr:key" and is filled from this table at start-up by
// applyStaticStrings(). Text built while playing goes through t(key, params).
// Translations live in src/i18n/ with exactly the same keys (a unit test checks this); to add
// one, add its table to LANGUAGES below, and its start-up card text to src/boot-strings.js.

import './boot-strings.js';
import ES from './i18n/es.js';
import FR from './i18n/fr.js';
import { keyNames } from './keys.js';

// the start-up cards' text is shared with src/boot.js, which shows them before this module loads
const BOOT = globalThis.SubstituteBootStrings;

const EN = {
  common: {
    listSeparator: ', ',
    listAnd: ' and ',
    // how the HUD and the end screen write a percentage and a time of day
    percent: '{value}%',
    clock: '{hours}:{minutes}',
    close: 'Close',
    done: 'Done',
  },
  // keyed by each student's `pronoun` in data.js
  pronoun: {
    he: { possessive: 'his' },
    she: { possessive: 'her' },
  },
  boot: BOOT.en,
  // written on the chalkboard at the front of the room
  board: {
    room: 'Room 204',
    motto: '3rd Period · Be Kind, Rewind',
    note1: 'Mr. Higgins is out today.',
    note2: 'Be nice to the substitute!',
    signed: '— Mr. H',
    scrawl1: 'TUNG TUNG TUNG',
    scrawl2: 'HE IS IN THE HOUSE',
  },
  // the protest outside the windows (protest.js): the banner across the front of it, and the signs
  protest: {
    banner: 'STOP PERIOD CRAMPS',
    signs: [
      'STOP PERIOD CRAMPS',
      'MEN AGAINST CRAMPS',
      'CRAMPS: NOT ON OUR WATCH',
      'DADS FOR HEATING PADS',
      'HONK IF YOU HATE CRAMPS',
      'WE DON’T GET IT BUT WE’RE MAD',
      'MY WIFE SENT ME',
      'END THE CRAMPS NOW',
      'BROS BEFORE CRAMPS',
      'HOT WATER BOTTLES FOR ALL',
      'WHAT DO WE WANT? NO CRAMPS!',
      'I’M JUST HERE FOR THE SNACKS',
    ],
  },
  hud: {
    clock: 'Bell Schedule',
    clockOver: 'Past the Bell',
    culprit: 'Culprit',
    rounds: 'Pistol: {count} rounds left',
    title: 'The Substitute',
    room: 'Rm 204 · 3rd Period',
    chaos: 'Chaos Level',
    pause: 'Pause',
    resume: 'Resume',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit fullscreen',
    canvas: 'The classroom, seen through the substitute teacher’s eyes',
    hintKeys: '{moveKeys} move · {turnKeys} or mouse turn · {helpKey} help · {disciplineKey} discipline · {slapKey} slap · {peltKey} throw · {fireKey} fire · {seatsKey} seats · {checklistKey} checklist · {rollCallKey} mute mic (no mic: call a name) · Esc pause',
    sheet: 'Attendance sheet',
    pistol: 'Pistol {rounds}/{of}',
    // what a hand is carrying to throw, as a label (no article)
    held: {
      book: 'Book',
      mug: 'Mug',
      eraser: 'Eraser',
      pencil: 'Pencil',
      paperBall: 'Paper ball',
      apple: 'Apple',
      marker: 'Marker',
      ruler: 'Ruler',
    },
  },
  start: {
    kicker: 'First Day Sub Plans',
    title: 'The Substitute',
    intro: 'Keep Room 204 in one piece until the bell at 9:50.',
    step1: 'Your checklist says what to do today: look at it whenever you like',
    step2: 'Call every name on your attendance sheet',
    step3: 'Keep the peace until the bell',
    rules: [
      {
        lead: 'Take attendance first.',
        body: 'Read a name off your attendance sheet, out loud. A student who hears their name answers, and is marked present. Everyone has to be marked before the bell, or the period doesn’t count. The class hears everything you say: hold {rollCallKey} when you’d rather they didn’t.',
      },
      {
        lead: 'The class won’t wait.',
        body: 'Students start acting up during attendance too. Walk over and help before their ring fills up. Anyone who reaches 100% leaves: out of a window, out of the door, or through a hole in the wall. It costs you on the report card.',
      },
      {
        lead: 'Watch your back.',
        body: 'Turn your back on a student and they may throw something off their desk: listen for the wind-up. A hit makes the thrower and the rest of the class rowdier, and nobody tells you who it was. Turn around, see what landed, then find the desk missing one. Turn around in time and you catch them.',
      },
      {
        lead: 'Split up friends.',
        body: 'Friends sitting side by side egg each other on and escalate 60% faster. Open the seating chart to swap seats.',
      },
      {
        lead: 'Discipline has a price.',
        body: 'Discipline only works on a student who is acting up. You get 2 timeouts and 1 principal call per period, and a zap sets someone else off.',
      },
    ],
    controlsTitle: 'Controls',
    speakerMusic: 'The motivational speaker’s music',
    booCredit: 'The booing after Steve’s solo',
    rulesTitle: 'How to play',
    best: 'Best grade',
    bestNone: '—',
    start: 'Start class',
  },
  controls: {
    keyboard: [
      ['{moveKeys} / ↑↓', 'walk'],
      ['{turnKeys} or mouse', 'turn'],
      ['Shift+↑↓ or PgUp/PgDn', 'look up / down'],
      ['{helpKey}', 'help'],
      ['{disciplineKey}', 'discipline'],
      ['{slapKey}', 'slap (up close)'],
      ['{peltKey}', 'throw what you are carrying'],
      ['{fireKey}', 'fire the pistol (once somebody has given you one)'],
      ['{seatsKey}', 'seating chart'],
      ['{checklistKey}', 'look at your checklist'],
      ['{rollCallKey}', 'hold to mute your microphone (without one: press to call a name)'],
      ['1–6', 'choose in menus'],
      ['Esc / {pauseKey}', 'pause'],
      ['{muteKey}', 'sound on / off'],
    ],
    touch: [
      ['Left stick', 'walk'],
      ['Drag the view', 'look around'],
      ['Action button', 'help'],
      ['Discipline', 'for a student acting up'],
      ['Seats', 'seating chart'],
      ['Checklist', 'what to do today'],
      ['Fire', 'the pistol, once you have one'],
      ['Call', 'hold, and say a name'],
      ['Pause button', 'pause'],
      ['Pause screen', 'sound and volume'],
    ],
  },
  settings: {
    difficulty: 'Difficulty',
    relaxed: 'Relaxed',
    relaxedNote: 'A four-minute period and a calmer class',
    standard: 'Standard',
    standardNote: 'Two minutes, and they don’t wait',
    sound: 'Sound',
    volume: 'Volume',
    music: 'Menu music',
    mute: 'Mute',
    voices: 'Student voices',
    language: 'Language',
    graphics: 'Graphics',
    flashes: 'Flashing lights',
    flashesNote: 'Off: lightning and failing lights come as one gentle change of light, with no flicker',
    lowGraphics: 'Low graphics mode',
    lowGraphicsNote: 'For a slower computer: no shadows or glow, fewer particles and a softer picture. Left on Automatic, the game turns the graphics down by itself if it is running slowly.',
    lookGroup: 'Looking around',
    mouseSpeed: 'Mouse sensitivity',
    mouseSpeedNote: 'How fast the view turns with the mouse, or a finger on a touch screen',
    keyTurnSpeed: 'Turning with the keys',
    keyTurnSpeedNote: 'How fast the view turns with the keyboard',
    title: 'Settings',
    soundGroup: 'Sound',
    gameGroup: 'Game',
    voicesNote: 'Students say their lines out loud',
    voiceCalls: 'Talk to the class by voice',
    voiceCallsNote: 'While a period is running the microphone stays open, and the class hears everything you say: hold the mute key when you’d rather they didn’t. Your browser turns speech into text (Chrome sends it to its own servers to do that), and what you say to a student goes to the game’s server, where an AI model writes their answer. Without this, you play with the keyboard.',
    studioLead: 'Your own voices',
    studioNote: 'Upload a recording for any line a student says',
    studioOpen: 'Open',
    // the list of keys, each of which the player can change (keys.js)
    mic: {
      title: 'Microphone',
      note: 'You run the class by talking to it. Check here, before a period starts, that the game can hear you.',
      device: 'Microphone',
      deviceNote: 'This choice is for the level meter. To turn what you say into words your browser always listens to its own default microphone: if that is the wrong one, change it in the browser’s or the computer’s sound settings.',
      deviceNoteDesktop: 'The game listens to the microphone chosen here.',
      deviceDefault: 'The browser’s default',
      deviceDefaultDesktop: 'The computer’s default',
      deviceNumber: 'Microphone {n}',
      level: 'Input level',
      start: 'Test the microphone',
      stop: 'Stop the test',
      asking: 'Waiting for the browser to allow the microphone…',
      askingDesktop: 'Waiting for the computer to allow the microphone…',
      listening: 'Listening. Speak, and the bar should move.',
      silent: 'Nothing at all is coming from this microphone. Is it muted, unplugged, or the wrong one?',
      denied: 'The microphone is switched off for this page. Allow it in the browser’s site settings (the padlock by the address) and try again.',
      deniedDesktop: 'The microphone is switched off for this game. Allow it in the computer’s privacy settings (Microphone) and try again.',
      unavailable: 'No microphone could be opened. Is one plugged in, and not in use by another program?',
      noMedia: 'This browser can’t open a microphone here.',
      noRecogniser: 'This browser can’t turn speech into text, so here the game is played with the keyboard.',
      noRecogniserDesktop: 'The game’s speech model is missing, so here the game is played with the keyboard.',
      voiceOff: '“Talk to the class by voice” is switched off, so nothing is being recognised.',
      recogniserFailed: 'The browser’s speech recognition stopped and would not start again. Reloading the page sometimes helps; the keyboard always works.',
      recogniserFailedDesktop: 'The microphone stopped and would not start again. Restarting the game sometimes helps; the keyboard always works.',
      saySomething: 'Say something…',
      heard: 'It heard: “{heard}”',
      namesTitle: 'Names it gets wrong',
      namesNote: 'If a student doesn’t answer to their name, tell the game what your microphone hears when you say it. Type it and press Add, or press “Teach it” and say the name once.',
      hears: 'it hears…',
      hearsFor: 'What the microphone hears for {name}',
      add: 'Add',
      teach: 'Teach it',
      teaching: 'Listening…',
      teachFor: 'Teach it {name}: it listens once and adds what it hears',
      forget: 'Forget this spelling of {name}',
      sayIt: 'Say “{name}” now…',
      taught: 'Added: “{heard}” now calls {name}.',
      knewIt: '“{heard}” already calls {name}: nothing to add.',
      forgotten: 'Forgotten: {name} has one spelling fewer.',
      heardNothing: 'It didn’t hear anything. Try “Teach it” again, a little louder, or type what it should be.',
      empty: 'There is nothing there to add: it needs at least one letter.',
      known: '{name} has that one already.',
      full: '{name} has as many as there is room for. Forget one first.',
    },
    keys: {
      title: 'Keys',
      note: 'Click a key to change it, then press the key you want instead. Esc cancels.',
      press: 'Press a key…',
      reset: 'Reset to defaults',
      set: '{action} is now {key}.',
      swapped: '{action} is now {key}. {other} had that key, so it is now {otherKey}.',
      refused: '{key} can’t be used: the game keeps it for pausing, menus or looking around. Press another key, or Esc to cancel.',
      wereReset: 'All keys are back to their defaults.',
      change: '{action}: {key}. Change the key',
      space: 'Space',
      action: {
        forward: 'Walk forward',
        back: 'Walk backward',
        left: 'Step left',
        right: 'Step right',
        turnLeft: 'Turn left',
        turnRight: 'Turn right',
        help: 'Help / use',
        discipline: 'Discipline',
        slap: 'Slap',
        pelt: 'Throw',
        fire: 'Fire the pistol',
        seats: 'Seating chart',
        checklist: 'Look at the checklist',
        rollCall: 'Mute the microphone / call a name',
        skip: 'Put a note away unread / cut a visit short',
        pause: 'Pause',
        mute: 'Sound on / off',
      },
    },
    // Automatic starts at High and steps down on a device that can't keep up
    quality: {
      auto: 'Automatic',
      autoNow: 'Automatic · {level}',
      high: 'High',
      medium: 'Medium',
      low: 'Low',
      veryLow: 'Very low',
      minimum: 'Minimum',
    },
  },
  pause: {
    kicker: 'Class Paused',
    title: 'Take a Breath',
    body: 'The clock and the kids are frozen. Resume whenever you’re ready.',
    resume: 'Resume',
    restart: 'Restart the period',
    menu: 'Back to menu',
    summary: 'See period summary',
  },
  // asked when the bell goes (round.js): the period can run on past it, with no time limit
  bell: {
    title: 'Class finished!',
    body: 'The bell has rung. Keep going for as long as you like, or see how the period went.',
    stay: 'Keep going',
    summary: 'See period summary',
  },
  // asked before a period in progress is thrown away
  confirm: {
    restartTitle: 'Restart the period?',
    restartBody: 'This period’s progress is lost and the clock goes back to 9:05.',
    restartYes: 'Restart',
    menuTitle: 'Leave this period?',
    menuBody: 'This period’s progress is lost. You go back to the menu, where you can change the difficulty.',
    menuYes: 'Leave the period',
    cancel: 'Keep this period',
  },
  end: {
    wonKicker: 'Bell Rings · 9:50',
    wonTitle: 'You Made It',
    tripleTKicker: 'You Said the Words',
    tripleTTitle: 'Triple T Was in the House',
    tripleTText: 'The door never stood a chance, and neither did anyone else. Another classroom falls to Tung, tung, tung Sahur.',
    abductedKicker: 'Emergency Button Pressed',
    abductedTitle: 'You Wake Up on an Alien Starship',
    abductedText: 'The roof came off, the sky went dark, and one by one the class went up into the light. You were last. Attendance is no longer your biggest problem.',
    eatenKicker: 'You Fed the Class Pet',
    eatenTitle: 'The Class Pet Ate You',
    eatenText: 'It was so small, and so hungry, and you kept feeding it. Then it was not small any more, and it was still hungry. The office will want to know who is going to feed it now.',
    lostAttendanceKicker: 'Bell Rings · 9:50',
    lostAttendanceTitle: 'Attendance Not Taken',
    lostAttendanceText: 'The bell rang with {count} {students} still unmarked. Without an attendance sheet, the office can’t count the period. Call every name before 9:50.',
    student: 'student',
    students: 'students',
    wonAllStayed: 'Every kid stayed in their seat and in one piece for the whole period.',
    wonRemoved: '{names} spent the rest of the period in the principal’s office. Everyone else made it through in one piece.',
    wonShot: '{names} spent the rest of the period on the floor.',
    wonEaten: 'The class pet ate {names}.',
    wonThrown: '{names} left by a window: a visitor threw them out of it.',
    wonEscaped: '{names} left early: by a window, by the door or by a hole in the wall.',
    wonDetainedOne: '{name} sat out a timeout in the corner.',
    wonDetainedMany: '{names} sat out timeouts in the corner.',
    wonHits: 'You took {count} {hits} to the back of the head.',
    hit: 'hit',
    hits: 'hits',
    wonCoffee: 'Somewhere, a real teacher owes you a coffee.',
    grade: 'Sub report',
    gradeClean: 'A clean period. Nothing to deduct.',
    deduction: {
      hits: 'hit by thrown objects ×{count}: −{points}',
      detentions: 'timeouts ×{count}: −{points}',
      principal: 'principal calls ×{count}: −{points}',
      zaps: 'zaps ×{count}: −{points}',
      slaps: 'slaps ×{count}: −{points}',
      pelts: 'things thrown at students ×{count}: −{points}',
      escapes: 'students who got away ×{count}: −{points}',
      shot: 'students shot ×{count}: −{points}',
      eaten: 'students eaten by the class pet ×{count}: −{points}',
      closeCall: 'too close a call: −{points}',
    },
    statInterventions: 'Interventions',
    statChaos: 'Closest Call',
    // the breakdown (breakdown.js): the period by the numbers, read out one line at a time
    breakdown: 'The period, by the numbers',
    breakdownSkip: 'Tap or press any key to skip',
    stat: {
      slaps: 'Students slapped',
      sacrificed: 'Students sacrificed by the principal',
      aliens: 'Alien invasions',
      tripleT: 'Triple T encounters',
      hits: 'Objects you were hit by',
      pelts: 'Objects thrown',
      escapes: 'Students who escaped',
      shot: 'Students shot',
      eaten: 'Students eaten',
      summons: 'Students called to your desk',
      zaps: 'Lightning strikes',
      detentions: 'Timeouts',
      nuisance: 'Biggest nuisance',
      nobody: 'Nobody',
      loser: 'Biggest loser',
      drumroll: '…',
    },
    again: 'Sub again',
    menu: 'Back to menu',
    best: 'Best grade · {difficulty}',
    newBest: 'New personal best!',
    tipLabel: 'Tip:',
    // shown on a period lost to the clock
    tip: {
      attendance: 'Call names as you walk the room. A student only answers if they can hear you: the rowdier the class, the closer you have to be, and one who is acting up won’t hear at all.',
      attendanceTouch: 'Call names as you walk the room. A student only answers if they can hear you: the rowdier the class, the closer you have to be, and one who is acting up won’t hear at all.',
    },
  },
  attendance: {
    micSilent: 'The microphone is open, but it hasn’t heard a word. If it isn’t picking you up, pause ({pauseKey}) and test it in Settings; or switch off “Talk to the class by voice” there and play with the keyboard.',
    micStopped: 'The microphone isn’t working, so the keyboard does the talking now: {rollCallKey} calls a name. You can test the microphone in Settings.',
    sayShort: 'Say a name from your sheet · {count} left',
    micIdle: 'Mic on · hold {rollCallKey} to mute',
    kicker: 'Taking Attendance',
    namesLeft: '{count} {names} left to call',
    name: 'name',
    names: 'names',
    sayName: 'Read a name off your sheet, out loud. (Hold {rollCallKey} to mute your microphone.)',
    sayNameTouch: 'Read a name off your sheet, out loud.',
    muted: 'Muted: the class can’t hear you.',
    heard: 'Heard: “{heard}”',
    callNext: 'Press {rollCallKey} to call the next name: {name}.',
    callNextTouch: 'Tap Call to call the next name: {name}.',
    callOut: '{name}?',
    shoutOut: '{name}!',
    answered: '{name} answered from {where}: “{line}”',
    // on the attendance sheet itself: the regular teacher's note beside the highlighter, and what is written by a name crossed out
    twoMikes: 'Two Mikes: say first + last name',
    slimedOut: 'slimed out',
    eaten: 'eaten',
    sentToOffice: 'sent to office',
    thrownOut: 'thrown out',
  },
  where: {
    ahead: 'straight ahead',
    aheadLeft: 'ahead, to your left',
    aheadRight: 'ahead, to your right',
    left: 'your left',
    right: 'your right',
    behind: 'behind you',
    behindLeft: 'behind you, to the left',
    behindRight: 'behind you, to the right',
  },
  rollCall: {
    button: 'Call the next name',
    buttonVoice: 'Hold to mute',
    buttonShoutAt: 'Say {name}’s name',
    buttonCallUp: 'Call someone up',
    buttonAskGun: 'Ask for his gun',
    buttonAskBullets: 'Ask for more bullets',
    lines: [
      'Present and accounted for!',
      'Alive and unfortunately awake.',
      'Physically, yes. Mentally? Pending.',
      'Here, as always!',
      'In the building!',
      'Reporting for duty.',
      'I have materialized.',
      'Yep, over here!',
      'Start diggin in yo butt twin',
    ],
  },
  prompt: {
    usePhone: 'Use the phone',
    useComputer: 'Use the computer',
    take: 'Pick up {item}',
    handsFull: 'Your hands are full',
    windowOpen: 'Open the window',
    drawBoard: 'Draw it up',
    callOn: 'Call on {name}',
    feedPet: 'Feed it {item}',
    petHungry: 'The class pet. It looks hungry.',
    windowShut: 'Close the window',
    windowBroken: 'The glass is gone',
    askGun: 'Ask for his gun',
    askGunVoice: 'Say “Can I have that?”',
    askBullets: 'Ask for more bullets',
    askBulletsVoice: 'Say “More bullets”',
    fire: 'Shoot {name}',
    sit: 'Sit at your desk',
    standUp: 'Stand up',
    callUpVoice: 'Say a name to call them up to your desk',
    callUpKey: 'Call up the student you’re looking at',
    coming: '{name} is on the way up',
    sendBack: 'Send {name} back',
    getUp: 'Get up (anyone at your desk goes back to their seat)',
    dismissVoice: 'Say “go sit down” to send {name} back',
    panelLocked: 'Emergency panel. Enter the code',
    panelOpen: 'Press the emergency button',
    slap: 'Slap {name}',
    pelt: 'Throw {item} at {name}',
    help: 'Help {name}',
    helpPhoneFirst: 'Tell {name} to put the phone away. It takes two presses: warn, then take it.',
    helpPhoneFirstTouch: 'Tell {name} to put the phone away. It takes two taps: warn, then take it.',
    helpPhoneSecond: 'Press again now to take {name}’s phone',
    helpPhoneSecondTouch: 'Tap Help again now to take {name}’s phone',
    helpArgueWait: '{name} is mid-rant. Wait for the green glow, then help.',
    helpArgueReady: '{name} paused. Help now!',
    discipline: 'Discipline {name}',
    calmStudent: '{name} is behaving',
    detainedStudent: '{name} is in timeout',
    endTimeout: 'Send {name} back to their desk',
    endTimeoutVoice: 'or say “go sit down”',
    swapPick: 'Pick {name} to move',
    swapWith: 'Swap {first} with {name}',
    throwCue: 'Something’s coming. Turn around!',
    throwCueSeen: 'Incoming! Keep your eyes on them to catch it',
    friendNear: 'egged on by {name}',
  },
  actions: {
    phone: 'Phone',
    computer: 'Use',
    take: 'Pick up',
    windowOpen: 'Open window',
    drawBoard: 'Draw it up',
    callOn: 'Call on',
    feed: 'Feed it',
    windowShut: 'Close window',
    fire: 'Fire',
    sit: 'Sit',
    standUp: 'Stand up',
    sendBack: 'Send back',
    keypad: 'Enter code',
    alarm: 'Press it',
    slap: 'Slap',
    pelt: 'Throw',
    help: 'Help',
    discipline: 'Discipline',
    seats: 'Seats',
    swap: 'Choose',
  },
  discipline: {
    kicker: 'Disciplinary Action',
    talk: 'YELL AT THEM!',
    talkNote: '−{calm}% escalation, and out of their chair. Free, but may not fully settle them.',
    detention: 'Timeout',
    detentionNote: 'To the chair in the corner, facing the wall. Whoever is in it goes back to their desk. The class grumbles (+{bump}% to others acting up). {left} of {max} left.',
    detentionNoneLeft: 'No timeouts left this period.',
    principal: 'Call the principal',
    principalNote: 'Removed from class; the room sobers up (−{calm}% to others). {left} of {max} left. Costs {points} report points.',
    principalNoneLeft: 'The principal has already been called this period.',
    zap: 'Zap with lightning',
    zapNote: 'Instant calm, but the commotion sets another student off. {cooldown}s cooldown.',
    zapCooling: 'Recharging: ready in {seconds}s.',
    read: 'Read the note to the class',
    readNote: 'Settles them for good, but the class howls (+{bump}% to others acting up). Free.',
    cancel: 'Never mind (Esc)',
    cancelTouch: 'Never mind',
  },
  // the emergency panel on the back wall, and the note with its code
  // the phone on the teacher's desk (phone.js): its six lines, and what is said under each
  phone: {
    kicker: 'Outside Line',
    title: 'Who are you calling?',
    hangUp: 'Hang up (Esc)',
    hangUpTouch: 'Hang up',
    outOfOrder: 'Out of order',
    notConnected: 'Not connected',
    ready: 'One call a period.',
    used: 'Already called this period.',
    engaged: 'One call at a time.',
    booked: 'Booked for today. It is on its way.',
    notNow: 'Nobody will come out to this.',
    lines: {
      speaker: 'Motivational speaker',
      food: 'Order food',
      chief: 'Chief Sunfire',
      hypnotist: 'Mentalist',
    },
  },
  // the motivational speaker (guru.js): his lecture, line by line
  guru: {
    tape: 'CAUTION',
    // (the owner's script, word for word in English. `intro` and `outro` are said every visit;
    // three of the five `questions` are asked, each by a student; `answers` are his, in the order
    // lecture.js pairs them with the questions: the third question gets none, only a window)
    intro: ['I’ll keep this short because I don’t have time for you little shits. I’m rich, I get loads of women, and everyone knows who I am. I’ve forgotten more about being a G than you’ll ever know. Questions?'],
    // (...and `empty` is all he says when he gets out of his car to a room with nobody in it:
    // the owner's line, whatever emptied the room)
    empty: ['Damn, everybody got slimed out. Nice.'],
    questions: [
      'What can I do to become like you some day?',
      'I don’t know, you seem like kind of a bad guy.',
      'Have you ever been arrested?',
      'What’s your best advice?',
      'What can I do to become more of a man?',
    ],
    answers: [
      'You have absolutely no chance. Next question.',
      'What color is your Bugatti?',
      'Cut off your day ones.',
      'Do whatever you’ve been doing, but the opposite.',
    ],
    outro: ['Those were easily the most unintelligent questions I’ve ever been asked, and to be honest you guys sound like children. You’re on a trajectory to end up like your teacher! No women, no Bugatti, and no money. Do better.'],
  },
  // "Order food" (fiesta.js): who speaks, and the little they say
  fiesta: {
    caterer: 'Caterer',
    hatMan: 'Sombrero man',
    enjoy: ['All yours. Enjoy!'],
    forTeacher: ['And one for the teacher!'],
  },
  // Chief Sunfire (chief.js). `lines` is his land acknowledgement, as far as he gets with it
  // (the Sunfire Nation is invented); `replies` what he says to the boy who puts a hand up in
  // the middle of it, and `son` what the boy says: his question, his next one, and what he
  // shouts after him. (The scene is the owner's own.)
  chief: {
    lines: [
      'I am Chief Sunfire, of the Sunfire Nation. I ask you to hear me.',
      'We acknowledge that these mountains, and these rivers, are the land of my ancestors.',
    ],
    replies: [
      'Oh, um, sure, what’s your question?',
      'Of course not.',
      'Oh shit, I remember Samantha, she had the big ol’..... never mind...... no, I’ve never met a Samantha. I gotta run.',
    ],
    son: [
      'Are... are you my dad?',
      'Did you know my mom? Samantha? I think you guys went to high school together.',
      'Get back here!',
    ],
  },
  // the mentalist (hypno.js): his act, in the order he says it (`act`: lines 14 to 16 are the
  // one of three that fits the hour where the player is); what four of the class say in it
  // (`class`: mentalist.js says whose each is); and the continents, for a player of whose
  // whereabouts nothing nearer is known
  mind: {
    act: [
      'You. Think of any number from one to a thousand. Don’t tell me. Whisper it to her.',
      'It’s not a round number. It’s odd. Four hundred... and seventeen.',
      'Somebody close that door.',
      'It’s been there all week.',
      'Substitute. Think of any number. Don’t say it.',
      'Double it.',
      'Add eight.',
      'Halve it.',
      'Now take away the number you started with.',
      'You’re thinking of four.',
      'Pick one. Don’t touch it. Don’t even look at it too long.',
      'Got it? Good.',
      'I took yours.',
      'And you. The substitute. You’ve been very quiet.',
      'It’s late where you are, isn’t it.',
      'It’s early where you are. You haven’t even eaten.',
      'It’s the middle of the day where you are. Shouldn’t you be at work?',
      'And you’re sitting somewhere in...',
      'One more. In here they call you the teacher. That’s not your name.',
      'Nice to finally meet you.',
    ],
    class: ['No way. NO WAY.', 'That’s what he said! That’s EXACTLY what he said!', 'I want to go home.', 'Who is THAT?'],
    continents: { americas: 'the Americas', europe: 'Europe', asia: 'Asia', africa: 'Africa', oceania: 'Oceania', atlantic: 'the Atlantic', indian: 'the Indian Ocean' },
  },
  // the checklist the substitute carries (checklist.js): what it is called, and the hint at its foot
  checklist: {
    name: 'Checklist',
    putAway: '{checklistKey} puts it away, and brings it back whenever you want it. The class won’t wait while you read.',
    putAwayTouch: 'Tap the paper to put it away. The Checklist button brings it back. The class won’t wait while you read.',
    done: 'done',
    toDo: 'still to do',
  },
  alarm: {
    kicker: 'Emergency Use Only',
    title: 'Enter the security code',
    sheetTitle: 'While I’m out:',
    sheetItems: ['Take attendance', 'Let Steve perform his flute solo', 'Feel free to take disciplinary action:'],
    sheetOptions: ['the principal', 'lightning', 'yell at them! (preferred)', 'etc.'],
    sheetMore: ['Try to keep the peace', 'Ignore the protesters outside'],
    sheetCode: 'Emergency code: {code}',
    sheetNever: 'Whatever you do,',
    sheetNeverLoud: 'DO NOT MENTION TRIPLE T',
    denied: 'WRONG CODE',
    clear: 'Clear',
    enter: 'Enter',
  },
  // what students keep on their desks (and throw), with the article, for "On the floor: an apple"
  aliens: {
    remark: {
      first: 'It appears this one shit its pants',
      second: 'lmao',
      third: 'gross',
    },
  },
  // the school week (week.js, menu.js): the campaign, a day at a time
  week: {
    modes: 'Game mode',
    title: 'School Week',
    free: 'Free Play',
    rule: 'Five days, one class. The moment a student gets out of the room, the day starts again.',
    day: 'Day of the week',
    days: { monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday' },
    short: { monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri' },
    note: { open: 'Open', locked: 'Locked', soon: 'Soon' },
    tile: {
      passed: '{day}: passed, grade {grade}',
      starred: '{day}: passed, grade {grade}, with a gold star',
      open: '{day}: open',
      locked: '{day}: locked',
      soon: '{day}: coming soon',
    },
    blurb: {
      monday: 'They are restless. Leave one of them to it and they are out of the window.',
      tuesday: 'More restless than yesterday, and lunch has been ordered in for {time}.',
      wednesday: 'Hangman keeps them in their seats, and there is a class pet. Do not overfeed it.',
      thursday: 'A protest outside, a man with a pistol, and a speaker booked for {time}.',
      friday: 'Everything at once. Whatever you do, do not mention him.',
      locked: 'Get through {day} first.',
      soon: 'The rest of the week is still to come.',
    },
    start: 'Start {day}',
    again: 'Play {day} again',
    retry: 'Try {day} again',
    next: 'On to {day}',
    best: 'Best on {day}:',
    passedKicker: '{day} · Bell Rings · 9:50',
    passedSoon: 'That is as far as the week goes for now: the rest of it is on its way.',
    star: '★ Gold star: all eight still in the room, and not a mark on any of them.',
    starKept: 'No gold star today. You keep the one this day already has.',
    starMissed: 'No gold star: that is for a day with all eight still in the room, and unharmed.',
    lostKicker: '{day} · Day Lost',
    lost: {
      escaped: '{name} Got Out',
      shot: '{name} Got Shot',
      eaten: '{name} Got Eaten',
      sacrificed: '{name} Went in the Pit',
    },
    lostText: 'One student short is one too many this week. {day} starts again from the first bell.',
    special: {
      tripleT: 'Nobody got out, strictly speaking. {day} starts again all the same.',
      abducted: 'Not one of them escaped: they were taken. The office does not see the difference. {day} starts again.',
      eaten: 'The class is all present. You are not. {day} starts again.',
    },
    sheetLoud: 'DO NOT LET ANYONE LEAVE',
    sheetRule: 'Nobody leaves the room before the bell. Nobody.',
    sheet: {
      lunch: 'I’ve ordered lunch in for the class. It comes at {time}.',
      hangman: 'Play hangman with them: it keeps them in their seats',
      pet: 'The class pet has been fed. It does NOT need feeding',
      speaker: 'A motivational speaker is coming at {time}. He does not use the door',
    },
  },
  pet: {
    label: 'Class pet',
  },
  items: {
    book: 'a book',
    mug: 'a mug',
    eraser: 'an eraser',
    pencil: 'a pencil',
    paperBall: 'a paper ball',
    apple: 'an apple',
    marker: 'a marker',
    ruler: 'a ruler',
    gun: 'the pistol',
  },
  note: {
    title: 'The note says',
    texts: [
      'This sub actin like I won’t swiss cheese him rn',
      'word to everything I love, I will really put this substitute teacher on a T-shirt',
      'Bro your forehead look like I could park my car on it',
      'It’s dudes like this that are the reason shampoo has instructions',
      'This teacher the kind to clap when the plane lands',
      'I put goofies on stretchers!',
      'Hey I have a crush on the teacher',
      'I love you Dixie and I always have. Do you want to hang out sometime?',
    ],
    // What is said when one has been read out (notes.js has the scenes): `note.after.<list>.<who>`.
    // `swiss`, `shirt`, `plane`, `sub`: the author of that note about the substitute, doubling
    // down. `brag`: the author of the boast, owning it. `back`: the one a roast was about.
    // `crush`: Steve, with the whole class laughing at him. `love`: Steve and Dixie, about his
    // letter to her, in the order they say them.
    after: {
      swiss: { gabeIches: ['I really do it to folks!', 'Come find out about this switch and I ain’t talm bout the lights, bitch'] },
      shirt: { gabeIches: ['I mean it! You wanna meet God homie?'] },
      plane: { gabeIches: ['Don’t be mad at me cus you look goofy!', 'Don’t act like it ain’t true!'] },
      sub: { hughJass: ['Am I wrong?! You’re a SUBSTITUTE!'] },
      brag: { gabeIches: ['I really do, so act goofy and you can be next!', 'That’s a fact!'] },
      back: { steve: ['At least my forehead gets used. Ask your brain.', 'Park it, then. You can’t even drive.'] },
      crush: { steve: ['You guys are so mean!'] },
      love: {
        dixieNormous: ['Ew! No!', 'Cus..... you’re chopped!'],
        steve: ['Why not?!'],
      },
    },
  },
  // hangman with the class (hangman.js): what the pill asks and says, what goes on the board, and what the students say
  hangman: {
    typeHere: 'The hangman word, then Enter',
    typeLabel: 'The hangman word',
    ask: 'Next on the lesson plan: hangman with the class. What’s the hangman word? Press Enter and type it.',
    askTouch: 'Next on the lesson plan: hangman with the class. What’s the hangman word? Tap the box and type it.',
    refuse: {
      empty: 'Type a word first, then Enter.',
      letters: 'Letters only: no numbers or symbols. What’s the hangman word?',
      spaces: 'One word only: no spaces. What’s the hangman word?',
      short: 'Too short: it needs at least 3 letters.',
      long: 'Too long: 14 letters at most.',
      rude: 'Not that one: it’s going up on the board. Pick another word.',
    },
    toBoard: 'Now go to the chalkboard and draw it up ({helpKey}).',
    toBoardTouch: 'Now go to the chalkboard and tap Draw it up.',
    play: 'Ask the class for letters. When a hand goes up, look at that student and press {helpKey}, or say their name.',
    playTouch: 'Ask the class for letters. When a hand goes up, look at that student and tap Call on, or say their name.',
    won: 'They got it: {word}!',
    lost: 'The man is hanged. It was {word}.',
    wiped: 'The board is wiped clean. Back to the lesson.',
    boardTitle: 'HANGMAN',
    // a guess that is a letter
    guess: ['Is there a letter {letter}?', '{letter}!', 'I’ll say {letter}.', 'Um… {letter}?'],
  },
  // the pistol (gun.js): what the man at the window says as he hands it over
  gun: {
    sure: ['Sure. I wasn’t using it.', 'Knock yourself out.', 'It’s for the cramps. But okay.'],
    // ...as he takes it back to reload it, and when there is nothing to put in it
    reload: ['Hand it here.', 'Sure. Pass it out.', 'Give it here. I’ve got plenty.'],
    full: ['It’s full.', 'That one’s full, pal.'],
  },
  solo: {
    offerVoice: 'Next on the lesson plan: Steve’s flute solo. Say “Steve, come on up”.',
    offerKey: 'Next on the lesson plan: Steve’s flute solo. Look at Steve and press {rollCallKey}.',
    settleFirst: 'Next on the lesson plan: Steve’s flute solo. The whole class has to be in their seats and settled first. Still to settle: {names}.',
    sit: 'Steve is ready. Sit down at your desk so he can begin ({helpKey} at your chair).',
    throw: 'There is a box of them on your desk too. Look at Steve and press {peltKey} to throw one.',
    throwTouch: 'There is a box of them on your desk too. Look at Steve and tap here to throw one.',
    bag: 'ROTTEN TOMATOES',
    verdict: 'Steve. You are a loser.',
  },
  desk: {
    arrive: ['You wanted to see me?', 'Am I in trouble?', 'What did I do?'],
    leave: ['Finally.', 'Okay.', 'That’s it?'],
    // said to the student at the desk, any of these sends them back
    dismissals: ['go sit down', 'sit down', 'sit back down', 'back to your seat', 'you can go', 'you may go', 'that’s all', 'that is all', 'dismissed', 'never mind'],
  },
  asides: {
    readHint: 'Read it out, word for word. Or {skipKey} to put it away unread.',
    readHintTouch: 'Read it out, word for word.',
    readProgress: 'Keep going… {percent}%',
  },
  seating: {
    title: 'Seating chart',
    // the class isn't paused while the chart is open, and the chart says so
    live: 'The class keeps going while you plan: the clock is still running.',
    hint: 'Pick two students to swap their seats. Friends (same colour) sitting side by side egg each other on.',
    front: 'Front of the room · chalkboard',
    empty: 'Empty desk',
    together: 'next to friend',
    close: 'Done ({seatsKey})',
    closeTouch: 'Done',
    legend: 'Same colour = friends',
    picked: 'Now pick who swaps with {name}.',
  },
  // the Voice studio, where the player gives students recordings of their lines
  studio: {
    title: 'Voice studio',
    students: 'Students',
    wholeClass: 'Whole class',
    intro: 'Upload your own recording for any of these lines. Until a line has one, a placeholder computer voice reads it aloud. Recordings stay in this browser and are saved separately for each language (now: {language}).',
    wholeClassNote: 'Recordings on this tab are used by any student who has none of their own for that line.',
    count: '{own} of {total} lines recorded',
    clear: 'Remove my recordings',
    clearSure: 'Tap again to remove them',
    soundOff: 'Sound is muted, so you won’t hear previews.',
    voicesOff: 'Student voices are switched off, so you won’t hear previews.',
    turnOn: 'Turn it on',
    noStorage: 'This browser won’t keep uploads between visits (a private window, or blocked storage). They last until you close the page.',
    placeholder: 'Placeholder voice',
    yours: 'Your recording',
    fromFiles: 'From the game’s files',
    classVoice: 'Using the whole class’s recording',
    play: 'Play',
    upload: 'Upload',
    replace: 'Replace',
    remove: 'Remove',
    errTooBig: '{file} is too big. Recordings can be up to {max}.',
    errEmpty: '{file} is empty.',
    errUnreadable: 'Your browser couldn’t read {file}. Try an MP3, WAV, OGG or M4A file.',
    folder: 'To ship recordings with the game, put them in assets/voices/ and run npm run voices. The README explains the names.',
    activeFor: 'When they start acting up: {behaviour}',
    behaviour: {
      notes: 'Passing notes',
      phone: 'On the phone',
      plane: 'Paper planes',
      tip: 'Tipping the chair',
      argue: 'Arguing',
      sleep: 'Sleeping',
      snack: 'Snacking',
      spin: 'Spinning',
    },
    situation: {
      active: 'When they start acting up',
      warn: 'When warned',
      calm: 'When they calm down',
      talk: 'After being yelled at',
      detention: 'When given a timeout',
      principal: 'When the principal is called',
      zap: 'When zapped',
      afterNote: 'After a note of theirs is read out',
      slap: 'After you slap them',
      pelt: 'After you throw something at them',
      caught: 'When caught throwing',
      hit: 'After hitting you',
      wrongStudent: 'When you get their name wrong',
      called: 'When called while acting up',
      shouted: 'When you shout their name',
      zapFear: 'As the storm gathers over them',
      nearlyLost: 'About to lose it',
      pet: 'Going up to the class pet (Steve)',
      guessLead: 'At hangman, before the letter',
      letter: 'At hangman, the letter',
      guruAsk: 'A question for the motivational speaker',
      chiefAsk: 'A question for Chief Sunfire',
      mindAsk: 'When the mentalist is in the room',
      tripleT: 'When Triple T is at the door',
      gas: 'When the buffet disagrees with them',
      gasNear: 'When it disagrees with the student next to them',
      rollcall: 'Roll-call answer',
    },
  },
  log: {
    gasFirst: 'The buffet is not agreeing with {name}.',
    gasHaze: 'There is a green haze gathering low in the room. A window would help.',
    graphicsLowered: 'The game was running slowly, so the graphics have been turned down ({level}). You can choose for yourself in Settings.',
    hypnoComing: 'A tall man in a tailcoat and a cape lets himself in. He has a pocket watch on a chain.',
    hypnoUnder: 'The whole class goes under. Every one of them is sitting up straight, hands folded.',
    hypnoLeaves: 'At the door the mentalist snaps his fingers, once, and is gone.',
    mindGone: 'The mentalist tips his hat to you, and is gone.',
    mindWhisper: '{name} whispers something to {other}, behind a hand.',
    mindDoor: 'The door swings shut. Across the back of it, in red paint that is long dry: 417.',
    mindFour: 'He holds up four fingers.',
    mindCards: 'Six playing cards hang in the air in front of him, faces out.',
    mindCardsBack: 'He sweeps them up, and lays five back. Not one of them was there before.',
    mindTime: 'He turns to the board and chalks up the time: {time}.',
    mindPlace: 'Under it he chalks a place. He does not look round to see if he is right.',
    mindName: 'A letter at a time, he chalks a name on the board. It is not “the teacher”.',
    mindCode: 'Last, he chalks a row of numbers and underlines it twice: {code}. It has the look of a password.',
    hypnoChickens: 'The class comes out of it. As chickens.',
    hypnoOver: 'They shake it off, and are themselves again. Which is a pity.',
    chiefComing: 'Hooves, in the corridor. Unhurried.',
    chiefInByDoor: 'Chief Sunfire rides in at the door, bowing under the frame with great dignity.',
    chiefInByHole: 'Chief Sunfire rides in through the hole in the wall, as if it had been made for him.',
    chiefHats: 'The class takes its sombreros off.',
    chiefHorseEats: 'His horse is not listening. It eats {item} off {name}’s desk.',
    chiefHorseNothing: 'His horse is not listening. It looks over {name}’s desk and finds nothing worth eating.',
    chiefGone: 'He nods to you, once, and rides out. Nobody says anything for a while.',
    chiefFlees: 'Chief Sunfire rides out a good deal faster than he rode in, with one finger up behind him.',
    fiestaBand: 'A trumpet in the corridor. Then all of it: a mariachi band comes in at the door, playing.',
    fiestaCaterers: 'Three caterers follow, each with a table over their head. They have done this before.',
    fiestaHats: 'And a man under a tower of sombreros: one for every head in the room.',
    fiestaTeacher: 'You are wearing a sombrero now.',
    fiestaBuffet: 'The buffet is laid: hot trays, tortillas, a salsa bar, a piñata. For one phone call.',
    fiestaGrazing: 'The class has found the buffet. A few at a time, they are out of their seats.',
    fiestaGone: 'All done. They wave, and they go. The buffet stays, and so do the sombreros.',
    guruComing: 'An engine, out in the corridor. Getting closer. A lot closer.',
    guruCrash: 'A supercar comes through the back wall. Nobody is hurt. The wall is.',
    guruOut: 'The motivational speaker gets out, and takes the room in. He is not impressed.',
    guruNobody: 'The motivational speaker gets out, and takes the room in. There is nobody in it to talk to.',
    guruDone: 'He has said his piece. The class has gone very quiet.',
    guruThrows: 'He does not answer that one. He walks down the room, picks {name} up in both hands, and throws {name} out of the window.',
    guruGone: 'The motivational speaker reverses out the way he came in. The hole stays, with caution tape strung across it.',
    phoneCalled: 'You call “{line}”. It rings…',
    phoneNoAnswer: 'You call “{line}”. It rings and rings. Nobody picks up.',
    visitTurnedBack: 'Whoever you called takes one look in at the door and thinks better of it.',
    visitBooked: 'Nobody rang for this. It was booked: {line}.',
    dayLost: '{name} is out of the room. That is the day gone.',
    gunNoReload: 'He shakes his head. Six is what you get today.',
    visitSkipHint: 'You have seen this one before: {skipKey} sends them on their way.',
    visitSkipped: 'You wave them off. They take it well.',
    noteReadOut: 'You read every word out loud. The class is delighted.',
    noteReadQuiet: 'You read every word out loud. You could hear a pin drop.',
    noteMumbled: 'You mumble. Read it like you mean it!',
    noteSkipped: 'You think better of it, and put the note away unread.',
    windowOpened: 'You push the window up. The protest comes in with the air.',
    hangmanNext: 'Next on the lesson plan: hangman.',
    hangmanWord: 'You have your word: {count} letters. Nobody has seen it.',
    hangmanDrawn: 'You chalk up a gallows and {count} dashes.',
    hangmanCalled: 'You call on {name}.',
    hangmanHit: '{letter} is in it. You chalk it in.',
    hangmanMiss: 'No {letter}. The man gets another piece.',
    hangmanInOne: '{name} gets it in one: {word}!',
    hangmanWon: 'The class got it: {word}!',
    hangmanLost: 'The man is hanged. The word was {word}.',
    hangmanWiped: 'You wipe the board.',
    windowShut: 'You pull the window down.',
    gunOutside: 'Outside, the man with the pistol fires it into the air.',
    gunAsked: 'You ask the man at the window for his pistol. “{line}”',
    gunTaken: 'He hands it in through the window. You have a pistol: {count} rounds.',
    gunHandedOut: 'You ask for more bullets and hand the pistol out of the window. “{line}”',
    gunReloaded: 'He hands it back loaded: {count} rounds.',
    gunFull: 'You ask for more bullets. “{line}”',
    gunHit: 'BANG. {name} goes down, and is out for the period.',
    gunMissed: 'BANG. A miss: nobody is hit.',
    gunTripleT: 'BANG. Triple T rocks back on his heels. Now it is you he wants.',
    gunTripleTAgain: 'BANG. Triple T rocks back, and goes on looking at you.',
    gunPet: 'BANG. The class pet flinches. That is all it does.',
    gunGlass: 'BANG. The window shatters.',
    gunProtester: 'BANG. One of the men outside goes down, and stays down.',
    gunEmpty: 'Click. It’s empty.',
    gunBack: 'You pick the pistol up again. Rounds left in it: {count}.',
    crowdReads: 'A man outside reads his sign: “{sign}”',
    alarmUnlocked: 'The cover clicks open. The button is glowing.',
    alarmDenied: 'The panel buzzes. Wrong code.',
    alarmPressed: 'You press the emergency button.',
    alienRoof: 'The roof is coming off!',
    alienSky: 'The sky goes dark. Something is up there.',
    alienTaken: '{name} goes up into the light.',
    alienYou: 'The light swings over to you.',
    alienSays: 'One of the crew: “{line}”',
    bell: 'The bell rings. Take attendance: the class is already restless.',
    overtime: 'The bell has gone and you carry on. The pause menu has the period summary when you want it.',
    calledBusy: '{name} is too busy acting up to hear their name. Settle them first.',
    calledUnheard: '{name} can’t hear you over the noise. Go closer, or quieten the class.',
    calledAlready: '{name} is already marked present.',
    soloCalled: 'Steve picks up his flute and comes to the front.',
    soloNotYet: 'Not yet: the whole class has to be sitting quietly for this. Settle {names} first.',
    soloBags: '*knock knock*: the principal, with a bag for everybody.',
    soloAlone: '*knock knock*: the principal. There is nobody left to throw anything, so he has brought the tomatoes himself.',
    soloBox: 'He tosses a box of them onto your desk as he goes by. It seems you are throwing too.',
    soloVerdict: 'The principal stops at the end of the row and turns round. “Steve. You are a loser.”',
    soloOver: 'Steve goes back to his seat. He does not wipe anything off.',
    summoned: 'You call {name} up to your desk.',
    dismissed: '{name} goes back to their seat.',
    calledNobody: 'Nobody answers to “{heard}”.',
    shoutStopped: '“{name}!” {name} freezes mid-throw. Caught!',
    shoutFroze: '“{name}!” {name} stops dead.',
    shoutIgnored: '{name} has heard that one already, and carries on.',
    tripleTHeard: '…did somebody just say Triple T?',
    tripleTDark: 'The lights go out. Something is drumming in the corridor.',
    tripleTEnters: 'The door comes off its hinges. Triple T is in the house!',
    tripleTBonk: 'TUNG! Triple T flattens {name}.',
    tripleTDoorRun: '{name} makes a run for the doorway.',
    tripleTInDoor: 'Triple T is standing in the doorway. {name} stops dead, and runs back.',
    tripleTMiss: '{name} ducks round Triple T. The bat finds nothing.',
    tripleTLeaving: 'Triple T lowers the bat. He has seen enough of this class.',
    tripleTNamed: 'You said his name. He is not leaving now.',
    tripleTNoPause: 'There is no pausing this, and no starting again. He heard his name.',
    tripleTGone: 'He is gone, and the lights come back. Whoever he was near is not going to sit still now.',
    petFed: 'The class pet swallows {item} in one gulp. It is a little bigger.',
    petAnything: 'He’s so hungry, I bet he’d eat anything.',
    petFriend: '{name} gets up and goes over to it. Nobody else moves. You can’t either: you can’t even look away.',
    petPetting: '{name} is petting the class pet. It seems to like that.',
    petLimbs: 'It likes {name} better than that. It starts with the arm.',
    petFinished: 'That was the last of {name}. The class pet is bigger, and it is looking round the room.',
    petSkipHint: 'You have seen this before: {skipKey} looks away until it is over.',
    petSkipped: 'You look away. When you look back, {name} is gone and the class pet is bigger.',
    petCracked: 'The class pet swallows {item}. It fills its tank now, and the glass has cracked.',
    petLoose: 'One feed too many: {item}. The tank bursts. The class pet is loose, and it is still hungry.',
    petAte: 'The class pet swallows {name} whole. It is bigger.',
    petAteYou: 'The class pet is on you. Its mouth is the last thing you see.',
    petPelted: 'You throw {item}. It bounces off the class pet.',
    tripleTYou: 'Triple T turns to you.',
    tripleTEyes: 'His eyes go out.',
    markedByOffice: 'The office marks {name} as present. One less name to call.',
    micDenied: 'The microphone is switched off for this page, so press {rollCallKey} to call each name instead.',
    micDeniedDesktop: 'The microphone is switched off for this game, so press {rollCallKey} to call each name instead.',
    micUnavailable: 'The microphone isn’t available here, so press {rollCallKey} to call each name instead.',
    zapGather: 'You raise a hand, and storm clouds roll in across the ceiling. {name} looks up…',
    attendanceComplete: 'Attendance complete. Time to teach, and to keep an eye on them.',
    nearlyLost: '{name} is about to lose it!',
    gotUp: '{name} is out of their seat and wandering the room.',
    escaping: '{name} is making a break for it! Stop them before they get out.',
    escaped: {
      window: '{name} dives out of the window! So much for the glass.',
      door: '{name} races out of the door and is gone!',
      portal: '{name} opens a portal in the wall and walks through it. It closes behind them.',
    },
    eggedOn: '{name} and {friend} are egging each other on. Swap seats ({seatsKey}) to split them up.',
    eggedOnTouch: '{name} and {friend} are egging each other on. Swap seats (Seats) to split them up.',
    swap: '{a} and {b} swap seats.',
    swapSeparated: '{a} and {b} are split up. They’ll settle down faster now.',
    swapTogether: 'Careful: {a} and {b} are friends, and now they sit side by side.',
    moveToEmpty: '{a} moves to the empty desk.',
    helpMissed: '{name} argues back even harder! Wait for the pause.',
    talk: 'You yell at {name}, who is blown clean out of the chair. {name} settles down.',
    talkPartial: 'You yell at {name}, who is blown clean out of the chair. {name} settles down… some.',
    detention: '{name} gets a timeout and trudges off to the corner. The class grumbles about it.',
    released: '{name} is let out of the corner and heads back to their desk.',
    sentBack: 'You let {name} out of the corner. They wipe their eyes and head back to their desk.',
    principal: '*knock knock*: the principal steps in for {name}.',
    pitHeld: 'Too close. You can’t move, and you can’t look away, until the floor closes.',
    principalDone: 'The floor closes over {name}. The principal straightens his tie and leaves. The room goes very quiet.',
    principalDelayed: 'The principal is on the way…',
    principalNoShow: 'The principal is held up in the office, so {name} walks down there alone.',
    zap: 'CRACK! The bolt lands on {name}, who is left smoking gently. Attitude: adjusted.',
    zapSetOff: 'The commotion sets {name} off!',
    slap: 'SMACK! You slap {name} silly.',
    slapFumes: '{name} wasn’t even doing anything and is furious.',
    pelt: 'You pelt {name} with {item}. Bonk!',
    thrownMissed: 'You throw {item}. It hits nobody, and lies where it lands.',
    peltTripleT: 'You hit Triple T with {item}. It bounces off him. He rocks back, turns, and looks at you.',
    peltFumes: '{name} wasn’t even doing anything and is not happy.',
    pickedUp: 'You pick up {item}. Keep it to throw back.',
    handsFull: 'Both your hands are full. Throw something ({peltKey}) to free one.',
    checked: 'Checked off your list: {line}',
    handsFullTouch: 'Both your hands are full. Throw something to free one.',
    dropped: 'With both hands full, {item} ends up on the floor at your feet.',
    // a note read out: whose it was and what kind of note (notes.js); `unsigned` when its author is not in the room
    readNote: {
      sub: 'You unfold the note {name} was passing and read it out. {author} wrote it, and is not sorry. The class howls.',
      brag: 'You unfold the note {name} was passing and read it out. {author} wrote it, and stands by every word. The class howls.',
      roast: 'You unfold the note {name} was passing and read it out. {author} wrote it about {target}, who has something to say back. The class howls.',
      crush: 'You unfold the note {name} was passing and read it out. {author} wrote it, and it is about you. Every head in the room turns to find him.',
      love: 'You unfold the note {name} had just been handed and read it out. {author} wrote it, and it is for her. Nobody makes a sound.',
      unsigned: 'You unfold the note {name} was passing and read it out. Whoever wrote it is not here to enjoy it. The class howls.',
    },
    throwWindup: 'You hear someone winding up behind you…',
    throwCancelled: 'Whoever it was thinks better of it.',
    hit: 'Thwack! Something hits you in the back of the head and the class laughs. On the floor: {item}. Whose desk is missing one?',
    hitFirst: 'Getting hit costs you: the thrower escalates and the whole class gets bolder. Turn around, see what landed, then look over the desks for the one missing it.',
    throwWindupSeen: '{name} leans back and winds up, right in front of you…',
    hitSeen: 'Thwack! {name} gets you right in the face, and the class laughs. On the floor: {item}.',
    caughtSeen: 'Caught! You saw it coming: {name} is caught red-handed, and you confiscate {item}.',
    caught: 'Caught! You turn just in time to catch {name} red-handed, and confiscate {item}.',
    notEligible: '{name} isn’t acting up. You can only discipline a student who is.',
    detainedAlready: '{name} is already in timeout.',
  },
  // What students blurt out (shown over their head and said aloud). Each line is a slot that every
  // student has a recording of (clips.js): a line is never reworded in place, or the recording
  // would say the old words under the new ones; new lines are added at the end of a list. The
  // lines from the fourth on in talk (which is being yelled at), detention (the timeout corner),
  // principal, zap (the lightning), slap and pelt were written to fit the punishment itself.
  shout: {
    active: {
      notes: ['Pass it on, pass it on!', 'Don’t read it, just pass it!', 'Okay, this one’s juicy.'],
      phone: ['Hold on, I gotta take this.', 'One sec, it’s my mom!', 'No way, did you see this?'],
      plane: ['Incoming!', 'Clear the runway!', 'Watch this one fly!'],
      tip: ['Look, no hands!', 'Bet I can go further!', 'Whoa, whoa, I got it!'],
      argue: ['Actually, that’s not even right!', 'Says who?', 'Prove it!'],
      sleep: ['Five more minutes…', 'Wake me up at the bell.', 'I’m just resting my eyes.'],
      snack: ['What? I’m hungry!', 'Anyone want a chip?', 'I skipped breakfast, okay?'],
      spin: ['Wheee!', 'The room is spinning!', 'Faster, faster!'],
    },
    talk: ['Ugh. Fine.', 'Okay, okay, jeez.', 'Whatever.', 'Ow, my ears!', 'You don’t have to SCREAM!', 'I think I’ve gone deaf.'],
    detention: ['Not the corner!', 'This is bullshit!'],
    principal: ['Oh, come on!', 'This is so lame.', 'I didn’t even do anything!', 'Not the principal! Anything but the principal!', 'Wait, wait, I’ll be good!', 'Tell my mom I love her.'],
    zap: ['What the HELL was THAT?!', 'Everything hurts!', 'What the hell, man?! You’re CRAZY!'],
    slap: ['OW! My face!', 'Ow! Is it really that deep?', 'Ow! Have you lost your MIND?!', 'What’s your problem, man?!'],
    pelt: ['You THREW that at me?!', 'Right in the head!', 'Control yourself, dude!', 'Damn, that hurt!'],
    caught: ['It wasn’t me!', 'It slipped!', 'I was aiming at the bin!'],
    hit: ['Bullseye!', 'Got you!', 'Ha! Didn’t see that coming!'],
    warn: ['Five more seconds!', 'I’m almost done!', 'Just one more text!'],
    calm: ['Fine…', 'Okay, sorry.'],
    wrongStudent: ['That’s not my name.', 'Wrong kid!', 'Do I look like that?'],
    called: ['Huh? What?', 'Not now!', 'One sec!'],
    shouted: ['What?!', 'I wasn’t doing anything!', 'Okay, okay!'],
    zapFear: ['Uh oh.', 'Is that… a cloud?', 'Wait, wait, wait!'],
    nearlyLost: ['I can’t take this anymore!', 'I’m about to lose it!', 'I’m so out of here!'],
    pet: ['Hey… I think he’s friendly!'],
    tripleT: ['What have you done?!'],
    // what the buffet does to whoever eats from it (gas.js): the first two are the owner's own
    gas: ['I don’t feel so good.', 'What was in that food?', 'It wasn’t me.', 'Can I go to the nurse?', 'Somebody open a window.', 'I regret the beans.', 'Excuse me.'],
    gasNear: ['Ew!', 'Oh, come on!', 'Who was that?'],
  },
  students: {
    dixieNormous: {
      active: 'Dixie Normous starts scribbling a secret note…',
      calm: 'You catch Dixie Normous mid-fold. She puts the note away.',
    },
    benDover: {
      active: 'Ben Dover’s phone lights up under the desk.',
      warn: '“Phone away, Ben Dover.” He hesitates, thumb still on the screen.',
      calm: 'Ben Dover finally pockets the phone.',
    },
    moeLester: {
      active: 'Moe Lester folds a suspiciously aerodynamic paper triangle.',
      calm: 'You confiscate Moe Lester’s plane before liftoff.',
    },
    steve: {
      active: 'Steve leans back on two chair legs, grinning at the class.',
      calm: '“Four legs, please.” Steve settles his chair down.',
    },
    hughJass: {
      active: 'Hugh Jass raises a hand: “Actually, that’s not even right—”',
      calm: 'Hugh Jass actually hears you out. Progress.',
    },
    mikeHunt: {
      active: 'Mike Hunt’s eyelids are getting heavy…',
      calm: 'A gentle nudge, and Mike Hunt snaps back awake.',
    },
    gabeIches: {
      active: 'Gabe Iches unwraps something suspiciously crinkly.',
      calm: 'Gabe Iches’s wrapper disappears into his desk.',
    },
    mikeOxlong: {
      active: 'Mike Oxlong gives her chair a slow, testing spin.',
      calm: 'Mike Oxlong stops spinning and plants her feet on the floor.',
    },
  },
  // the computer on the teacher's desk (src/computer/): its desktop, and what is in its windows
  computer: {
    label: 'The teacher’s computer',
    logOff: 'Log off (Esc)',
    logOffTouch: 'Log off',
    // getting on to it (computer/login.js): `account` and `secret` are what is on the sticky note
    // stuck to the monitor, and what gets in. They are a joke, the same in every language
    login: {
      title: 'Staff sign-in',
      user: 'User',
      password: 'Password',
      submit: 'Sign in',
      wrong: 'Wrong user or password. Try again.',
      back: 'Get up (Esc)',
      backTouch: 'Get up',
      account: 'substitute@wright-ai-solutions.com',
      secret: 'Password123',
      noteUser: 'user:',
      notePassword: 'password:',
      note: 'A sticky note on the monitor. User: {user}. Password: {password}.',
    },
    close: 'Close {name}',
    noise: 'Room 204 noise: {percent}',
    fromRoom: 'Meanwhile, in Room 204',
    checkers: {
      name: 'Checkers',
      board: 'The checkers board',
      square: '{column}{row}',
      piece: { yours: 'your man', yoursKing: 'your king', theirs: 'the computer’s man', theirsKing: 'the computer’s king' },
      yourMove: 'Your move. You are red.',
      mustJump: 'You have a jump, so you have to take it. Those are the rules.',
      stuck: 'That one can’t move.',
      thinking: 'Thinking…',
      won: 'You have no moves left. I win. I always win.',
      draw: 'Nobody is getting anywhere. A draw. I am putting it down as a win.',
      tally: 'You: {yours} · Computer: {theirs}',
      newGame: 'New game',
      resumed: 'Picked up where you left it.',
      kept: 'Get up whenever you like: the game waits for you until the bell.',
      promise: 'This program has never lost a game of checkers. It says so itself.',
      cheat: {
        kingMe: [
          'KING ME. Nobody asked, I know. King me anyway.',
          'That one is a king now. He was always a king. Check the tape.',
          'Field promotion. Congratulations to him.',
        ],
        risen: ['That piece was only resting. It is back.', 'Found one down the back of the board. Finders keepers.', 'A spare. Every set comes with spares.'],
        confiscated: [
          'That piece of yours has been confiscated. You can have it back at the end of term.',
          'Your piece had its phone out. It has gone to the office.',
          'One of yours has been sent to detention.',
        ],
        again: ['School computer rules: I go twice.', 'It is still my turn. Daylight saving.', 'Two moves for me. You were not using yours properly.'],
        reinforcements: ['You thought that was all of them? I have substitutes too.', 'Reinforcements. They were in the supply closet.'],
      },
    },
    words: {
      name: 'Chalkword',
      board: 'Your tries',
      guess: 'Five letters. Tries left: {left}.',
      short: 'It has to be five letters.',
      won: 'Chalked up in {tries}. Gold star.',
      lost: 'Out of chalk. It was {word}.',
      enter: 'Chalk it up',
      back: 'Rub out',
      again: 'Another word',
      newWord: 'New word',
      resumed: 'Picked up where you left it.',
      legend: { right: 'right letter, right place', near: 'in the word, wrong place', no: 'not in the word' },
      anyLetters: 'Any five letters count as a try: the school’s spell-checker licence ran out years ago.',
    },
    files: {
      desktop: 'Desktop',
      path: 'Where this folder is',
      items: '1 item',
    },
    market: {
      name: 'Dark Web Marketplace',
      shortcut: 'dark web marketplace',
      title: 'THE DARK WEB MARKETPLACE',
      tagline: 'You were told not to open it. Everything must go. Nothing is real.',
      add: 'Add to cart',
      addNamed: 'Add to cart: {name}',
      cart: 'Your cart',
      nothing: 'Nothing yet. Good.',
      total: 'Total: {total}',
      buy: 'Buy it all',
      empty: 'Empty the cart',
      small: 'Parody. Nothing here exists, nothing can be bought, and the school’s IT department can see this screen.',
    },
    weather: {
      name: 'Weather',
      place: 'Room 204',
      temperature: '72°',
      now: 'Sunny',
      ahead: 'The days ahead',
      small: 'Forecast by the school weather club (one member, absent today). The thermometer has read 72 since it was glued to the wall.',
      forecast: [
        { day: 'Tomorrow', outlook: 'Sunny. Again.' },
        { day: 'The day after', outlook: 'Sunny, with a light breeze of homework.' },
        { day: 'In three days', outlook: 'Suspiciously sunny.' },
        { day: 'In four days', outlook: 'Sunny. The weather club has stopped looking out of the window.' },
        { day: 'Next week', outlook: 'Sunny, with a 100% chance of a pop quiz.' },
      ],
    },
    calc: {
      name: 'Calculator',
      error: 'Error',
      back: 'Rub out the last digit',
      clear: 'Clear',
    },
    // the locked folder (computer/app-staff.js): what it says while it is locked, and what is in it
    staff: {
      name: 'Staff only',
      locked: 'This folder is locked. Staff only.',
      code: 'Code',
      unlock: 'Unlock',
      wrong: 'That is not the code.',
      items: '{count} items',
      back: 'Back to the folder',
      files: [
        { name: 'Substitutes this year.txt', text: 'ROOM 204: SUBSTITUTES, THIS YEAR\n\n1. Lasted until 9:40. Sells boats now. Sounds happy.\n2. Left by the window. The window was shut.\n3. Still in the supply closet, as far as anyone knows. Slide lunch under the door.\n4. Was not a substitute. Nobody checked. We kept him two weeks.\n5. Today’s. (Pencil only. Do not learn the name.)' },
        { name: 'Checkers.txt', text: 'TO ALL STAFF\n\nDo not play the computer at checkers.\n\nIt cannot lose. I have read the logs. When it is about to lose, it does something about that.\n\nThree teachers have stayed past midnight trying. One of them still comes in on Saturdays.' },
        { name: 'RE the man on line 4.txt', text: 'For the last time: nobody here books him.\n\nLine 4 was disconnected in 1998. The phone company confirms there is no line 4.\n\nHe comes anyway. He always knows what time it is. He always knows where you are.\n\nIf he asks your name, do not tell him. It will not help. He has it already.\n\nThe number on the door does not wash off. We have tried.' },
      ],
    },
    wifi: {
      name: 'Wi-Fi',
      status: {
        free: 'Connected to Room204_Guest. No internet, as usual.',
        monday: 'Connected to Room204_Guest. No internet, as usual.',
        tuesday: 'Connected to Room204_Guest. Slow: somebody is streaming a mariachi band.',
        wednesday: 'Connected to Room204_Guest. Something in the tank is using most of it.',
        thursday: 'Connected to Room204_Guest. The signal is being jammed by megaphones.',
        friday: 'Connected to Room204_Guest. An unknown device with three initials is trying to join.',
      },
      networks: [
        { name: 'Room204_Guest', note: 'Connected, no internet' },
        { name: 'TeachersLounge_5G', note: 'The password is “password”. You are not a real teacher.' },
        { name: 'Principals_Pit_IoT', note: 'Secured. Something down there is online.' },
        { name: 'Definitely_Not_A_Van', note: 'Parked outside since Tuesday' },
        { name: 'TTT_Hotspot', note: 'Do not connect. Do not say it out loud.' },
      ],
    },
    calendar: {
      name: 'Calendar',
      today: 'Today is {day}.',
      free: 'Free Play: not a school day, strictly speaking.',
      mark: 'Today',
      weekend: 'Saturday and Sunday are not on this calendar. The school does not believe in them.',
      plan: {
        monday: 'Steve’s flute solo',
        tuesday: 'Lunch ordered in',
        wednesday: 'Hangman. Do NOT feed the pet',
        thursday: 'Guest speaker. Protest outside',
        friday: 'Everything. Whatever you do…',
      },
    },
    browser: {
      open: 'Open {site}',
      opened: 'The school’s filter lets exactly one site through. It opens in your own browser, and the class waits for you while you are away.',
      small: 'If nothing opened, your browser may have blocked the new tab: the button tries again.',
    },
  },
};

/** @typedef {Record<string, unknown>} StringTable a table of text, nested by key */
/** @typedef {Record<string, string | number>} Params values for a text's {placeholders} */

// Each language is listed under its own name, so a player can find theirs in any language.
/** @type {Record<string, {name: string, table: StringTable}>} */
export const LANGUAGES = {
  en: { name: 'English', table: EN },
  es: { name: 'Español', table: ES },
  fr: { name: 'Français', table: FR },
};

/** @type {StringTable} */
let table = EN;
let language = 'en';
let touch = false;
/** @type {((code: string) => void)[]} */
const languageListeners = [];

/**
 * Replaces the table the text comes from (the tests use this to check for text that isn't in it).
 * @param {StringTable | null} next
 */
export function setStrings(next) {
  table = next || EN;
}

export function currentLanguage() {
  return language;
}

/**
 * Switches every string to another language and tells the page and the modules that draw text.
 * @param {string} code
 */
export function setLanguage(code) {
  if (!LANGUAGES[code]) code = 'en';
  language = code;
  table = LANGUAGES[code].table;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = code;
    applyStaticStrings(document);
  }
  for (const fn of languageListeners) fn(code);
}

/** @param {(code: string) => void} fn */
export function onLanguageChange(fn) {
  languageListeners.push(fn);
}

// On touch screens a key with a sibling named <key>Touch uses that text instead, so nothing
// tells a phone player to press a key they do not have.
/** @param {boolean} on */
export function setTouchStrings(on) {
  touch = !!on;
}

// In the desktop application a key with a sibling named <key>Desktop uses that text instead:
// there is no browser there to send the player to, and no page to reload.
const desktopApp = typeof window !== 'undefined' && !!window.substituteDesktop;

/** @param {string} key */
function variant(key) {
  if (desktopApp) {
    const v = lookup(key + 'Desktop');
    if (v !== undefined) return v;
  }
  if (touch) {
    const v = lookup(key + 'Touch');
    if (v !== undefined) return v;
  }
  return lookup(key);
}

/**
 * @param {string} key
 * @returns {unknown} whatever the table holds there (text, a list, a group), or undefined
 */
export function lookup(key) {
  /** @type {unknown} */
  let node = table;
  for (const part of key.split('.')) {
    if (node == null || typeof node !== 'object' || !(part in node)) return undefined;
    node = /** @type {Record<string, unknown>} */ (node)[part];
  }
  return node;
}

// Fills {placeholders} from `params`, and the keyboard's own key names ({helpKey},
// {moveKeys}...; see keys.js) wherever they appear.
/**
 * @param {string} text
 * @param {Params} [params]
 */
export function fill(text, params) {
  if (text.indexOf('{') < 0) return text;
  /** @type {Record<string, string> | null} */
  let keys = null;
  return text.replace(/\{(\w+)\}/g, (m, name) => {
    if (params && name in params) return String(params[name]);
    keys = keys || keyNames();
    return name in keys ? keys[name] : m;
  });
}

// t('log.calledAlready', {name:'Mike Oxlong'}) -> "Mike Oxlong is already marked present.".
// A missing key is returned as-is so a gap in a translation is visible, not silent.
/**
 * @param {string} key
 * @param {Params} [params]
 */
export function t(key, params) {
  const value = variant(key);
  if (typeof value !== 'string') return key;
  return fill(value, params);
}

/**
 * @param {number} count
 * @param {string} singularKey
 * @param {string} pluralKey
 */
export function plural(count, singularKey, pluralKey) {
  return t(count === 1 ? singularKey : pluralKey);
}

// A percentage in the current language: 45% in English, 45 % in Spanish and French.
/** @param {number} value */
export function formatPercent(value) {
  return t('common.percent', { value });
}

// A time of day in the current language: 9:05 in English and Spanish, 9 h 05 in French.
/**
 * @param {number} hours
 * @param {number} minutes
 */
export function formatClock(hours, minutes) {
  return t('common.clock', { hours, minutes: String(minutes).padStart(2, '0') });
}

// Joins names as "A", "A and B", "A, B and C".
/** @param {string[]} names */
export function listNames(names) {
  if (names.length <= 1) return names.join('');
  return names.slice(0, -1).join(t('common.listSeparator')) + t('common.listAnd') + names[names.length - 1];
}

/** @param {ParentNode} root */
export function applyStaticStrings(root) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const value = variant(el.getAttribute('data-i18n') || '');
    if (typeof value === 'string') el.textContent = fill(value);
  });
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    for (const pair of (el.getAttribute('data-i18n-attr') || '').split(';')) {
      const [attr, key] = pair.split(':');
      const value = variant(key);
      if (attr && typeof value === 'string') el.setAttribute(attr, fill(value));
    }
  });
}

export const ENGLISH = EN;

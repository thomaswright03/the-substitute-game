// Static game data: the class roster, seating, and every tuning number the rules use.
// Nothing in here touches the DOM or three.js, so the rules can be unit-tested in Node.

// Seats are a 2 x 4 grid. Row 0 is the front row (nearest the chalkboard).
// Two students are "next to each other" when they share a row and their columns differ by one.
//
// `friend` names another student's id. Friends seated next to each other egg each other on
// (see TUNING.friendBoost). The starting chart deliberately seats three pairs of friends
// together, so reassigning seats is worth the player's time.

/** Things a student keeps on the desk, and may throw. Each class period uses ITEMS_PER_DESK of them, the same on every desk. */
export const ITEMS = /** @type {const} */ (['eraser', 'pencil', 'paperBall', 'apple', 'marker', 'ruler']);
export const ITEMS_PER_DESK = 3;
/** What is on the teacher's own desk when the period starts: theirs to pick up and throw (deskside.js). */
export const DESK_ITEMS = /** @type {const} */ (['book', 'book', 'book', 'mug', 'apple']);
/** @typedef {typeof ITEMS[number] | typeof DESK_ITEMS[number]} ItemId */

/** @typedef {'notes' | 'phone' | 'plane' | 'tip' | 'argue' | 'sleep' | 'snack' | 'spin'} Behaviour */

/**
 * One student in the roster.
 * @typedef {object} StudentConfig
 * @property {string} id
 * @property {string} name the name shown in the game
 * @property {'he' | 'she'} pronoun
 * @property {Behaviour} type how they act up
 * @property {number} rate escalation per second while acting up, in percent
 * @property {'LEAVE' | 'HURT'} fail what happens when they reach 100%
 * @property {number} row the seat they start in
 * @property {number} col
 * @property {string | null} friend the id of the friend who eggs them on, if any
 * @property {boolean} [loud] the one who is far too loud (see ears.js)
 */

/** @type {StudentConfig[]} */
export const STUDENTS = [
  {
    id: 'dixieNormous', name: 'Dixie Normous', pronoun: 'she',
    type: 'notes', rate: 4.0, fail: 'LEAVE', row: 0, col: 0, friend: 'benDover',
  },
  {
    id: 'benDover', name: 'Ben Dover', pronoun: 'he',
    type: 'phone', rate: 5.2, fail: 'LEAVE', row: 0, col: 1, friend: 'dixieNormous',
  },
  {
    id: 'moeLester', name: 'Moe Lester', pronoun: 'he',
    type: 'plane', rate: 7.4, fail: 'HURT', row: 0, col: 2, friend: 'steve',
  },
  {
    id: 'steve', name: 'Steve', pronoun: 'he',
    type: 'tip', rate: 6.3, fail: 'HURT', row: 0, col: 3, friend: 'moeLester',
  },
  {
    id: 'hughJass', name: 'Hugh Jass', pronoun: 'he',
    type: 'argue', rate: 4.6, fail: 'LEAVE', row: 1, col: 0, friend: null, loud: true,
  },
  {
    id: 'mikeHunt', name: 'Mike Hunt', pronoun: 'she',
    type: 'sleep', rate: 2.6, fail: 'LEAVE', row: 1, col: 1, friend: null,
  },
  {
    id: 'gabeIches', name: 'Gabe Iches', pronoun: 'she',
    type: 'snack', rate: 3.8, fail: 'LEAVE', row: 1, col: 2, friend: 'mikeOxlong',
  },
  {
    id: 'mikeOxlong', name: 'Mike Oxlong', pronoun: 'she',
    type: 'spin', rate: 6.7, fail: 'HURT', row: 1, col: 3, friend: 'gabeIches',
  },
];

/**
 * Which of the roll-call answers (`rollCall.lines` in the string tables: 'rollcall.8' among the
 * recordings, and every student has one) is "Start diggin in yo butt twin": the answer that one
 * student, a different one each period, is bound to give (rollcall.js).
 */
export const TWIN_LINE = 8;

/** A student's first name. @param {string} id */
function firstName(id) {
  const s = STUDENTS.find((x) => x.id === id);
  return s ? s.name.split(' ')[0] : id;
}

/** Whether somebody else in the class has this student's first name (there are two Mikes). @param {string} id */
export function sharesFirstName(id) {
  return STUDENTS.some((s) => s.id !== id && firstName(s.id) === firstName(id));
}

// The room's floor plan in metres (the chalkboard is at frontZ), shared by the 3D scene and the
// simulated player in the balance tests.
export const ROOM = {
  halfWidth: 4.6,
  frontZ: -6.2,
  backZ: 6.2,
  height: 3.15,
  // (desks a good stride apart, side to side and front to back: the teacher walks between them)
  colsX: [-2.98, -0.99, 0.99, 2.98],
  rowsZ: [-3.0, -0.45],
  doorX: -2.6,
};

// The teacher's desk: in the front corner by the door-side wall, clear of the chalkboard, and
// facing the class. Its footprint (half sizes, metres) is also what the teacher bumps into.
export const TEACHER_DESK = { x: -3.15, z: ROOM.frontZ + 1.45, halfWidth: 0.75, halfDepth: 0.38 };
// ...the chair behind it, where the teacher can sit (deskside.js), and the spot in front of it
// where a student called up for a word stands.
export const TEACHER_CHAIR = { x: TEACHER_DESK.x, z: TEACHER_DESK.z - TEACHER_DESK.halfDepth - 0.34 };
export const DESK_SPOT = { x: TEACHER_DESK.x, z: TEACHER_DESK.z + TEACHER_DESK.halfDepth + 0.6 };

// The timeout corner: the back corner beside the door. There is one chair in it, `out` metres
// from each wall and turned 45 degrees, so that whoever sits on it faces straight into the corner
// (`yaw`: the way they face). A student sent there walks in by the `gate` and stays until
// somebody else is sent, who takes the chair from them.
const TIMEOUT_OUT = 0.6;
export const TIMEOUT = {
  seat: { x: -ROOM.halfWidth + TIMEOUT_OUT, z: ROOM.backZ - TIMEOUT_OUT },
  yaw: -Math.PI / 4,
  gate: { x: -ROOM.halfWidth + 1.15, z: ROOM.backZ - 2.0 },
};

// Where a student stands to perform for the class (solo.js): out in front of the front row.
export const STAGE = { x: 0.4, z: ROOM.rowsZ[0] - 1.55 };

// What is under the floorboards in the back corner by the windows (the principal knows: see
// principal.js): a square of floor that opens, clear of the rug, the bookshelf and the wall, and
// how far down it goes.
// The stretch of the back wall that something can come through (breach.js): between the
// emergency panel and the bookshelf, behind the desks, with the length of the room in front of
// it. `top`: how high the hole it leaves reaches.
export const BREACH = { x0: -0.98, x1: 0.92, top: 2.0 };

// Where "Order food" puts its buffet (fiesta.js): three tables end to end along the window wall,
// behind the desks and short of the principal's corner, each `wide` out from the wall and `long`
// along it; and where the class stands to help itself, on the room side of them.
export const BUFFET = {
  tables: [1.3, 2.4, 3.5].map((z) => ({ x: 3.9, z })),
  wide: 0.66,
  long: 1.04,
  spots: [1.15, 1.95, 2.75, 3.55].map((z) => ({ x: 2.9, z })),
};

export const PIT = { x0: 2.92, x1: 4.52, z0: 4.05, z1: 5.65, depth: 1.7 };

// The class pet's tank: on a stand against the front wall, in the corner by the windows (clear of
// the board, the aisles and the tall plant), where it can be seen from every desk and from the
// teacher's. `standTop` is where the glass starts and `top` is its open rim, in metres.
export const PET_TANK = { x: 3.1, z: ROOM.frontZ + 0.36, halfWidth: 0.5, halfDepth: 0.3, standTop: 0.72, top: 1.2 };

// The teacher walks at this speed (m/s) and starts each period at the back of the room.
export const TEACHER = { speed: 3.4, startZ: ROOM.backZ - 1.7 };

// Difficulty presets, applied over TUNING. Standard is the two-minute period the game was
// designed around. The balance tests show that a player a little slower than the simulated
// first-timer (slower to react, to aim and to find each card's owner) loses about half of
// Standard periods, by running out of time for attendance; Relaxed doubles the period and
// calms the class so that player wins most rounds. It also starts gently, for a player still
// learning the controls: the first student acts up later, and until the first name card is
// handed out nobody throws anything and nobody sitting next to a friend starts (a friend beside
// them makes them escalate 60% faster). See test/unit/balance.test.js.
/** @typedef {'relaxed' | 'standard'} Difficulty */
/** @type {Record<Difficulty, Partial<Tuning>>} */
export const DIFFICULTY = {
  relaxed: {
    period: 240,
    firstSpawnDelay: 15,
    gentleStart: true,
    rateScale: 0.7,
    attendanceRateScale: 0.5,
    throwChanceAttendance: 0.08,
    throwChanceLesson: 0.15,
  },
  standard: {},
};
/** @type {Difficulty} */
export const DEFAULT_DIFFICULTY = 'relaxed';

/**
 * @param {unknown} value
 * @returns {value is Difficulty}
 */
export function isDifficulty(value) {
  return typeof value === 'string' && Object.hasOwn(DIFFICULTY, value);
}

/** @type {Record<Behaviour, string>} */
export const ICON = {
  notes: '📝', phone: '📱', plane: '✈️', tip: '🪑', argue: '💬', sleep: '💤', snack: '🍪', spin: '🌀',
};

/** @typedef {typeof TUNING} Tuning */
export const TUNING = {
  // One class period, in seconds of unpaused real time (shown as 9:05 -> 9:50).
  period: 120,

  // Misbehaviour spawning. The interval shrinks as the period goes on.
  firstSpawnDelay: 7,
  // true: until the first card is handed out, nobody throws and no one sitting next to a friend
  // starts acting up (by the spawn timer or a zap's commotion)
  gentleStart: false,
  // (the class mostly behaves these days: one of them starts something every half minute or so,
  // a little oftener toward the bell)
  spawnIntervalStart: 36,
  spawnIntervalShrink: 12,
  // While attendance is still being taken the class is still settling in: students act up
  // less often and escalate more slowly, but they do act up.
  attendanceSpawnScale: 1.35,
  attendanceRateScale: 0.7,

  // Multiplies every student's escalation rate (the relaxed difficulty lowers it).
  rateScale: 1,

  // Escalation thresholds (percent).
  upAt: 45, // an acting-up student this far gone gets out of their seat
  warnAt: 80,
  failAt: 100,

  // How the HUD shows escalation (percent): each student's ring and the chaos meter turn yellow
  // at `warning` and red at `danger`, where the ring also shakes and so does the student.
  hud: {
    warning: 40,
    danger: 75,
  },

  // A misbehaving student escalates this many times faster while their friend sits next to them.
  friendBoost: 1.6,

  // E / "Help": the teacherly response. Free and unlimited.
  helpCalm: 45,
  phoneWarnCalm: 14,
  phoneWarnWindow: 2.6,
  argueCycle: 3.0,
  argueReadyWindow: 0.95,
  argueCalm: 55,
  argueMissPenalty: 10,
  helpRepeatGuard: 0.28,

  // Discipline menu (F). Only for a student who is acting up, or who was just caught throwing.
  talkCalm: 50,
  detentionsPerPeriod: 2,
  detentionClassBump: 10,
  principalCallsPerPeriod: 1,
  principalClassCalm: 20,
  zapCooldown: 20,
  zapBuildUp: 1.6, // seconds the storm gathers before the bolt lands
  zapCommotionEscalation: 15,
  // Reading a caught note-passer's note aloud: it settles the writer, but the class howls.
  readClassBump: 8,
  // A student who reaches failAt leaves (by a window, the door, or a hole in the wall). Everyone
  // still acting up gets worse by this much for having watched.
  escapeClassBump: 6,
  // What walking out is worth when the breakdown names the biggest nuisance: this many seconds
  // of acting up, on top of the time they really spent at it.
  escapeTrouble: 30,
  // The pistol the teacher can talk a protester out of (gun.js): how many rounds are in it, and
  // how much quieter everybody else who is acting up gets when it goes off (half that, for a
  // shot that hits nobody).
  gunRounds: 6,
  gunClassCalm: 30,
  // The class pet (monster.js): how many times it can be fed before it is too big for its tank.
  // (The glass cracks at the feed before the last.)
  petFeeds: 5,
  // ...and when it does get out, whether somebody goes over to make friends with it first, with
  // the teacher made to watch (monster.js: the scene), or it simply starts on the class
  petScene: true,

  // Attendance: the teacher calls names, and a student who hears theirs answers. The voice
  // carries hearQuiet metres over a quiet class, down to hearLoud when chaos reaches 100%.
  hearQuiet: 7.3,
  hearLoud: 2.95,
  callCooldown: 1.2, // seconds between one name and the next
  // Shouting a name (any time): it carries further than a called name, stops the student for
  // shoutFreeze seconds and takes a little off, but the same student shrugs it off for a while after.
  shoutCarries: 1.5,
  shoutFreeze: 4,
  shoutCalm: 8,
  shoutAgain: 12,

  // Hands-on teaching: slapping a student (up close) and pelting them with something you carry.
  slapRange: 1.8, // metres
  slapCooldown: 3,
  slapClassBump: 6, // the class is shocked, and rowdier for it
  peltCalm: 40,
  // a student who wasn't acting up gets cross about it
  slapAnger: 35,
  peltAnger: 15,

  // Thrown objects: only while the teacher faces the board.
  throwChanceAttendance: 0.18,
  throwChanceLesson: 0.28,
  // the chance is at its full when this many students who might throw are out of sight
  throwFullCrowd: 3,
  // (a thrower leans back and winds up for all to see, and what they throw takes its time)
  throwWindup: 1.3,
  throwFlight: 1.1,
  // how much a student the teacher can see counts, next to one they can't, toward daring to throw
  throwSeenWeight: 0.06,
  hitThrowerBump: 20,
  hitClassBump: 8,
  caughtWindow: 6,

  // The phone on the teacher's desk (phone.js): how many lines it has, and how many seconds a
  // call rings before whoever was called turns up. Each line can be called once a period.
  phoneLines: 6,
  phoneArrives: 4,
  // The motivational speaker (guru.js): every line of his lecture takes this much off everybody
  // who is acting up. (There are six lines.)
  lectureShame: 14,
  // "Order food" (fiesta.js): how much the band striking up, and then the food being out, takes
  // off everybody who is acting up. Once it is out, one of the class who is behaving goes up to
  // the buffet every `buffetEvery` seconds and stays `buffetStay`, `buffetAtOnce` of them at most.
  // What the buffet does to whoever eats from it (gas.js): it starts `gasDelay` seconds after
  // they eat, give or take; a bout lasts `gasBout` seconds; the first few come `gasEvery` seconds
  // apart, give or take, and the gaps grow by `gasSlows` each time up to `gasEveryMost`. Each bout
  // makes everybody else who is acting up `gasClassBump` rowdier (they are laughing).
  gasDelay: 7,
  gasBout: 2.4,
  gasEvery: 4.5,
  gasSlows: 0.9,
  gasEveryMost: 12,
  gasClassBump: 2,
  // How much faster everybody who is acting up gets worse when the room is as thick with it as
  // it gets (rules.js: `haze`): 0.8 is 80% faster. Nothing, except on a day of the school week
  // that says otherwise (week.js).
  hazeRate: 0,
  // What else only a day of the school week switches on (week.js): in Free Play every one of
  // these is nothing, and the game is as it was.
  //  - hangman: how much a right letter takes off everybody who is acting up, and how much a wrong
  //    one puts on; and whether a student with a hand up for a guess is left alone by whatever
  //    sets students off (they have something better to do).
  hangmanRight: 0,
  hangmanWrong: 0,
  handsHold: false,
  //  - the class pet: for how many seconds the class stops to watch it eat, each time it is fed.
  petHush: 0,
  //  - the protest: how much of the teacher's voice the crowd drowns when it is at its loudest in
  //    the room (0.4: a name carries 40% less far); and how much rowdier everybody who is acting
  //    up gets at each burst of gunfire from the man outside.
  dinDeafens: 0,
  volleyBump: 0,
  //  - Triple T, uninvited: how many seconds he goes round the class before he leaves by himself
  //    (0: he does not leave); and what he leaves behind him: whoever he was near is acting up
  //    when he goes, this far gone for each second he was near them, up to `rattleMost`.
  tripleTStays: 0,
  rattleRate: 0,
  rattleMost: 0,
  // (...and for this many seconds after he has gone, nobody moves: the class gets its breath back)
  rattleBreath: 0,
  //  - a student who bolts makes for a way out that is already open, if there is one: a window
  //    that is up or has no glass in it, or a hole in the wall that something drove through.
  boltForOpen: false,
  // The hypnotist (hypno.js): for how long the class is under, a perfect class; and then for how
  // long it is chickens, before it is itself again.
  tranceSeconds: 30,
  chickenSeconds: 20,
  // "Chief Sunfire" (chief.js): for how long after his last word the class is still silent.
  hushAfter: 5,
  bandCheer: 15,
  buffetCheer: 25,
  buffetEvery: 5,
  buffetStay: 11,
  buffetAtOnce: 3,

  // End-of-period report card for a round that reaches the bell: points off 100 for each of
  // these, and the lowest score that earns each grade (below C is a D).
  report: {
    hit: 4,
    detention: 5,
    principal: 15,
    zap: 10,
    slap: 8,
    pelt: 3,
    escape: 15, // a student who lost it and left
    shot: 25, // a student shot (they are only out for the period, but the office takes a dim view)
    eaten: 20, // a student eaten by the class pet (somebody fed it)
    closeCall: 5, // the period's closest call reached closeCallAt
    closeCallAt: 75,
    veryCloseCall: 10, // the period's closest call reached veryCloseCallAt
    veryCloseCallAt: 90,
    grades: { A: 90, B: 80, C: 70 },
  },
};

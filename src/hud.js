// The heads-up display: clock, chaos meter, the rings over students' heads, the aim
// prompt, the action buttons and the attendance panel.
import { ICON, STUDENTS } from './data.js';
import * as R from './rules.js';
import { setWallClock } from './decor.js';
import { currentLanguage, formatClock, formatPercent, plural, t } from './strings.js';
import { el, keyedLabel, setMaskedText, setText } from './dom.js';
import { maskRude } from './mask.js';
import { S, frozen, name } from './session.js';
import { project, world } from './world.js';
import { characterData } from './characters.js';
import { canThrow, currentContext, disciplineAction, inSlapRange, peltAction, primaryAction, slapAction } from './aim.js';
import { thrownAt } from './effects.js';
import { tripleTAbout } from './triplet.js';
import { calling, callsByVoice, startCalling, stopCalling } from './call.js';
import { toggleSeatChart } from './seating.js';
import { alarmState } from './alarm.js';
import { windowGone, windowOpen } from './crowd.js';
import { canAskForBullets, canAskForGun, fireAction, gunKey, gunReady, gunTarget } from './gun.js';
import { asideWaiting } from './asides.js';
import { keyLabel, keyLabelsVersion } from './keys.js';

/**
 * How the HUD colours an escalation of `pct` percent (see TUNING.hud).
 * @param {import('./rules.js').Game} game
 * @param {number} pct
 * @returns {'calm' | 'warning' | 'danger'}
 */
function escalationLevel(game, pct) {
  const h = game.tuning.hud;
  return pct >= h.danger ? 'danger' : pct >= h.warning ? 'warning' : 'calm';
}

/* ---------------- rings and name tags over the students ---------------- */

/**
 * A student's tag, and what it shows now (each is written to the page only when it changes).
 * @typedef {object} Tag
 * @property {HTMLElement} tag
 * @property {HTMLElement | SVGElement} fill the ring's filled arc
 * @property {HTMLElement} note the "egged on by" line
 * @property {number} pct
 * @property {string | null | undefined} friend undefined: not drawn yet
 * @property {number} x
 * @property {number} y
 */
/** @type {Record<string, Tag>} */
const tagEls = {};
const RING_R = 18, RING_C = 2 * Math.PI * RING_R;

/**
 * The element matching `selector` inside a tag that buildTags() just made.
 * @param {HTMLElement} tag
 * @param {string} selector
 */
function part(tag, selector) {
  const node = tag.querySelector(selector);
  if (!(node instanceof HTMLElement || node instanceof SVGElement)) throw new Error('A student tag has no ' + selector);
  return node;
}

// A first name is enough over a head across the room; two students with the same one get the
// initial of their last name as well.
/** @param {string} full */
function shortName(full) {
  const [first, ...rest] = full.split(' ');
  const shared = STUDENTS.filter((s) => s.name.split(' ')[0] === first).length > 1;
  return shared && rest.length ? first + ' ' + rest[rest.length - 1][0] + '.' : first;
}

export function buildTags() {
  el.studentLayer.textContent = '';
  for (const [i, s] of STUDENTS.entries()) {
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.dataset.who = String(i + 1);
    tag.innerHTML =
      '<div class="ring-wrap"><svg class="ring" width="44" height="44" viewBox="0 0 44 44">' +
      '<circle class="track" cx="22" cy="22" r="' + RING_R + '" fill="none" stroke-width="4"></circle>' +
      '<circle class="fill" cx="22" cy="22" r="' + RING_R + '" fill="none" stroke-width="4" stroke-dasharray="' + RING_C + '" stroke-dashoffset="' + RING_C + '"></circle>' +
      '</svg><div class="icon"></div></div><div class="name"><span class="full"></span><span class="short"></span></div><div class="note"></div>';
    part(tag, '.icon').textContent = ICON[s.type];
    part(tag, '.name .full').textContent = s.name;
    part(tag, '.name .short').textContent = shortName(s.name);
    el.studentLayer.appendChild(tag);
    const note = part(tag, '.note');
    if (!(note instanceof HTMLElement)) throw new Error('A student tag\'s note is not an HTML element');
    tagEls[s.id] = { tag, fill: part(tag, '.ring .fill'), note, pct: -1, friend: undefined, x: NaN, y: NaN };
  }
}

// Runs every frame: each DOM write happens only when its value has changed.
export function updateTags() {
  const game = S.game;
  for (const s of STUDENTS) {
    const tagEl = tagEls[s.id];
    const { tag, fill, note } = tagEl;
    const st = game.students[s.id];
    const head = characterData(world.students[s.id]).headWorld;
    const targeted = S.aim.studentId === s.id;
    // everybody in the room has their name over their head; the ring is for those acting up
    const show = S.running && head && !st.removed;
    const busy = st.active && R.canMisbehave(game, s.id);
    const pos = show && head ? project(head) : null;
    if (!pos || !pos.onScreen) { tag.classList.remove('show'); continue; }
    tag.classList.add('show');
    tag.classList.toggle('target', targeted);
    tag.classList.toggle('calm', !busy);
    const x = Math.round(pos.x), y = Math.round(pos.y); // the stylesheet lifts the tag above this point
    if (x !== tagEl.x || y !== tagEl.y) {
      tagEl.x = x;
      tagEl.y = y;
      tag.style.translate = x + 'px ' + y + 'px'; // leaves `transform` to the stylesheet's scale
    }
    const pct = st.active ? Math.round(Math.min(100, st.escalation)) : 0;
    if (pct !== tagEl.pct) {
      tagEl.pct = pct;
      fill.setAttribute('stroke-dashoffset', String(RING_C - (pct / 100) * RING_C));
      const level = escalationLevel(game, pct);
      fill.style.stroke = level === 'danger' ? 'var(--marker-red-bright)' : level === 'warning' ? 'var(--pencil-yellow)' : 'var(--calm-green-bright)';
      tag.classList.toggle('critical', level === 'danger');
    }
    tag.classList.toggle('ready', st.active && s.type === 'argue' && R.argueReady(game, s.id));
    const friend = st.active ? R.adjacentFriend(game, s.id) : null;
    if (friend !== tagEl.friend) {
      tagEl.friend = friend;
      note.textContent = friend ? t('prompt.friendNear', { name: name(friend) }) : '';
      note.classList.toggle('on', !!friend);
    }
  }
}

// Forgets what the tags show, so the next frame rewrites them (after a change of language).
export function invalidateTags() {
  for (const id in tagEls) tagEls[id].friend = undefined;
}

/* ---------------- aim prompt and action buttons ---------------- */

/** @param {{key: string | null, text: string}[]} parts */
function renderPrompt(parts) {
  el.prompt.textContent = '';
  // one line per action, so a long hint never wraps into the middle of the next action
  for (const part of parts) {
    const line = document.createElement('span');
    line.className = 'promptLine';
    keyedLabel(line, part.key, part.text);
    el.prompt.append(line);
  }
  el.prompt.classList.toggle('show', parts.length > 0);
}

/** @param {string} id */
function helpPromptText(id) {
  const game = S.game;
  const cfg = R.studentConfig(game, id);
  const n = name(id);
  if (cfg && cfg.type === 'phone') return t(R.phoneWarned(game, id) ? 'prompt.helpPhoneSecond' : 'prompt.helpPhoneFirst', { name: n });
  if (cfg && cfg.type === 'argue') return t(R.argueReady(game, id) ? 'prompt.helpArgueReady' : 'prompt.helpArgueWait', { name: n });
  return t('prompt.help', { name: n });
}

/**
 * @param {HTMLElement} node
 * @param {string} key
 * @param {string} label
 */
function setButton(node, key, label) {
  const sig = key + ' ' + label + S.isTouch;
  if (node.dataset.label === sig) return;
  node.dataset.label = sig;
  keyedLabel(node, key, label);
}

// Everything the prompt and the buttons depend on, compared field by field each frame so they
// are only rebuilt when something changed.
/**
 * @typedef {object} PromptInputs
 * @property {string | null} kind
 * @property {string | null} id
 * @property {string | null} seatFirst
 * @property {number} phase
 * @property {boolean} canAsk
 * @property {boolean} running
 * @property {boolean} chart
 * @property {boolean} touch
 * @property {string | null} language
 * @property {number} keys
 * @property {string} hands what can be done to the student by hand: slap, and what is carried
 */
/** @type {PromptInputs} */
const shown = { kind: null, id: null, seatFirst: null, phase: 0, canAsk: false, running: false, chart: false, touch: false, language: null, keys: -1, hands: '' };
// Any student in the crosshairs can be slapped (up close) or have something thrown at them.
/** @param {{kind: string, id: string} | null} ctx */
function touchable(ctx) {
  return !!ctx && ['help', 'caught', 'calm', 'detained'].includes(ctx.kind);
}

/**
 * What the hands can do now, as a string that changes whenever it does.
 * @param {{kind: string, id: string} | null} ctx
 * @param {import('./rules.js').Game} game
 */
function handsKey(ctx, game) {
  // (the call button's label goes by the phase of the period and by whether the microphone is in use)
  const speaking = game.phase + (callsByVoice() ? 'v' : 'k') + '|';
  // (picking something up, or holding the instructions up to read, takes a free hand)
  const free = R.freeHands(game);
  if (ctx && (ctx.kind === 'note' || ctx.kind === 'panel')) return speaking + free + alarmState().code + alarmState().unlocked;
  if (ctx && ctx.kind === 'take') return speaking + free + game.desk.join(',');
  if (ctx && ctx.kind === 'clipboard') return speaking + free + S.instructionsRead;
  if (ctx && ctx.kind === 'pet') return speaking + game.pet.state + game.stash.join(',');
  // (and what there is to be done with the pistol: asking for it, and how many rounds are in it)
  const armed = gunKey() + '|';
  if (ctx && ctx.kind === 'window') return speaking + armed + windowOpen(Number(ctx.id)) + windowGone(Number(ctx.id));
  if (!touchable(ctx)) return speaking + armed;
  const slap = inSlapRange() && R.canSlap(game, ctx ? ctx.id : '') ? 's' : '';
  return speaking + armed + slap;
}

/**
 * @param {{kind: string, id: string} | null} ctx
 * @param {import('./rules.js').Game} game
 * @param {boolean} canAsk
 * @param {string} throwing what would be thrown now, and at whom
 */
function samePromptInputs(ctx, game, canAsk, throwing) {
  const kind = ctx ? ctx.kind : null, id = ctx ? ctx.id : null;
  // the help prompt for the phone and the arguer changes with their state
  let phase = 0;
  if (kind === 'help' && id) {
    const cfg = R.studentConfig(game, id);
    const type = cfg ? cfg.type : null;
    if (type === 'phone') phase = R.phoneWarned(game, id) ? 1 : 0;
    else if (type === 'argue') phase = R.argueReady(game, id) ? 1 : 0;
  }
  const hands = handsKey(ctx, game) + '|' + throwing;
  const same = kind === shown.kind && id === shown.id && S.seatFirst === shown.seatFirst
    && phase === shown.phase && canAsk === shown.canAsk && S.running === shown.running && S.seatChartOpen === shown.chart
    && S.isTouch === shown.touch && currentLanguage() === shown.language && keyLabelsVersion() === shown.keys && hands === shown.hands;
  if (same) return true;
  Object.assign(shown, { kind, id, seatFirst: S.seatFirst, phase, canAsk, running: S.running, chart: S.seatChartOpen, touch: S.isTouch, language: currentLanguage(), keys: keyLabelsVersion(), hands });
  return false;
}

/* ---------------- what is in each hand ---------------- */

const handLeft = /** @type {HTMLElement} */ (document.getElementById('handLeft'));
const handRight = /** @type {HTMLElement} */ (document.getElementById('handRight'));
let handsShown = '';

// What each hand holds (rules.js: one thing to a hand), and the key that uses it: the fire key on
// the pistol, the throw key on whatever is thrown next. The instructions, while they are held up
// to be read, are in whichever hand was free to pick them up.
function updateHands() {
  const game = S.game;
  const holds = S.running ? R.hands(game) : { left: null, right: null };
  // (the right hand throws, unless the pistol is in it)
  const throws = holds.right === 'gun' ? 'left' : 'right';
  /** @param {'left' | 'right'} side */
  const slot = (side) => {
    const what = holds[side];
    if (what === 'sheet') return { text: t('hud.sheet'), key: '' };
    if (what === 'gun') return { text: t('hud.pistol', { rounds: game.gun.rounds, of: game.tuning.gunRounds }), key: keyLabel('fire') };
    if (what) return { text: t('hud.held.' + what), key: side === throws ? keyLabel('pelt') : '' };
    return { text: '', key: '' };
  };
  const left = slot('left'), right = slot('right');
  if (S.running && S.sheetOpen) {
    const free = !left.text ? left : !right.text ? right : null;
    if (free) free.text = t('hud.instructions');
  }
  const sig = [left.text, left.key, right.text, right.key, S.isTouch].join('|');
  if (sig === handsShown) return;
  handsShown = sig;
  handLeft.hidden = !left.text;
  keyedLabel(handLeft, left.key, left.text);
  handRight.hidden = !right.text;
  keyedLabel(handRight, right.key, right.text);
  handRight.classList.toggle('empty', holds.right === 'gun' && game.gun.rounds === 0);
}

export function updatePromptAndActions() {
  const game = S.game;
  const ctx = S.running && !frozen() ? currentContext() : null;
  // the teacher can speak for the whole period. With a microphone the class hears all of it, and
  // the button (like its key) is held to mute; without one, the button does the talking
  const voice = callsByVoice();
  // (at an open window, with a man outside who has a pistol, it is how he is asked for it)
  const askGun = !!ctx && ctx.kind === 'window' && canAskForGun(Number(ctx.id));
  // (...and, once the teacher has it, for more bullets)
  const askBullets = !!ctx && ctx.kind === 'window' && !askGun && canAskForBullets(Number(ctx.id));
  const canAsk = S.running && (voice || (!frozen() && (game.phase === 'attendance' || touchable(ctx) || asideWaiting() || askGun || askBullets || (!!ctx && (ctx.kind === 'seated' || ctx.kind === 'visitor')))));
  // a pill shows what the microphone is making of the teacher's words, and when it is muted
  const pill = !S.running || !voice ? ''
    : calling.muted ? t('attendance.muted')
    : calling.heard ? t('attendance.heard', { heard: maskRude(calling.heard) })
    : S.isTouch || frozen() ? '' : t('attendance.micIdle', { rollCallKey: keyLabel('rollCall') });
  if (el.heardPill.hidden === !!pill) el.heardPill.hidden = !pill;
  // (what was heard is shown with any rude word in it masked: mask.js)
  if (pill) setMaskedText(el.heardPill, pill);
  el.heardPill.classList.toggle('muted', !!pill && calling.muted);
  el.heardPill.classList.toggle('idle', !!pill && !calling.muted && !calling.heard);
  // ...and, once in a visit, a note says that the microphone looks dead and how to play without it (call.js)
  const micNote = !S.running || !calling.warning ? '' : t(calling.warning === 'silent' ? 'attendance.micSilent' : 'attendance.micStopped');
  if (el.micNote.hidden === !!micNote) el.micNote.hidden = !micNote;
  if (micNote && el.micNote.textContent !== micNote) el.micNote.textContent = micNote;
  updateHands();
  // what is carried can be thrown wherever the teacher is looking: at the student the crosshair is on, if it is on one
  const thrown = canThrow() ? R.nextThrown(game) : null;
  const thrownTo = thrown ? thrownAt() : null;
  // (with a certain visitor in the room the crosshair is back for as long as there is something to throw at him)
  el.stage.classList.toggle('throwBack', !!thrown && tripleTAbout());
  if (samePromptInputs(ctx, game, canAsk, thrown ? thrown + '>' + thrownTo : '')) return;
  /** @type {{key: string | null, text: string}[]} */
  const parts = [];
  /** @type {string | null} */
  let primary = null;
  let showDiscipline = false;
  if (ctx) {
    const n = name(ctx.id);
    switch (ctx.kind) {
      case 'help':
        parts.push({ key: keyLabel('help'), text: helpPromptText(ctx.id) });
        parts.push({ key: keyLabel('discipline'), text: t('prompt.discipline', { name: n }) });
        primary = t('actions.help') + ' ' + n;
        showDiscipline = true;
        break;
      case 'caught':
        parts.push({ key: keyLabel('discipline'), text: t('prompt.discipline', { name: n }) });
        showDiscipline = true;
        break;
      case 'swap':
        parts.push({ key: keyLabel('help'), text: S.seatFirst ? t('prompt.swapWith', { first: name(S.seatFirst), name: n }) : t('prompt.swapPick', { name: n }) });
        primary = t('actions.swap') + ' ' + n;
        break;
      case 'detained':
        parts.push({ key: null, text: t('prompt.detainedStudent', { name: n }) });
        break;
      case 'note':
        if (R.freeHands(game) < 1) { parts.push({ key: null, text: t('prompt.handsFull') }); break; }
        parts.push({ key: keyLabel('seats'), text: t('prompt.readSheet') });
        primary = t('actions.read');
        break;
      case 'panel':
        parts.push({ key: keyLabel('help'), text: t(alarmState().unlocked ? 'prompt.panelOpen' : 'prompt.panelLocked') });
        primary = t(alarmState().unlocked ? 'actions.alarm' : 'actions.keypad');
        break;
      case 'clipboard':
        // (the instructions beside it come first)
        if (S.instructionsRead && R.freeHands(game) < 1) { parts.push({ key: null, text: t('prompt.handsFull') }); break; }
        parts.push(S.instructionsRead ? { key: keyLabel('help'), text: t('prompt.takeSheet') } : { key: null, text: t('prompt.sheetAfterReading') });
        if (S.instructionsRead) primary = t('actions.take');
        break;
      case 'take': {
        const item = game.desk[Number(ctx.id)];
        const full = R.freeHands(game) < 1;
        if (!item) break;
        parts.push(full ? { key: null, text: t('prompt.handsFull') } : { key: keyLabel('help'), text: t('prompt.take', { item: t('items.' + item) }) });
        if (!full) primary = t('actions.take');
        break;
      }
      case 'phone':
        parts.push({ key: keyLabel('help'), text: t('prompt.usePhone') });
        primary = t('actions.phone');
        break;
      case 'chair':
        parts.push({ key: keyLabel('help'), text: t('prompt.sit') });
        primary = t('actions.sit');
        break;
      case 'board':
        parts.push({ key: keyLabel('help'), text: t('prompt.drawBoard') });
        primary = t('actions.drawBoard');
        break;
      case 'guess':
        parts.push({ key: keyLabel('help'), text: t('prompt.callOn', { name: n }) });
        primary = t('actions.callOn') + ' ' + n;
        break;
      case 'pet': {
        // the class pet in its tank: anything the teacher is carrying will do (the pistol won't)
        const food = R.petFood(game);
        parts.push(food ? { key: keyLabel('help'), text: t('prompt.feedPet', { item: t('items.' + food) }) } : { key: null, text: t('prompt.petHungry') });
        if (food) primary = t('actions.feed');
        break;
      }
      case 'window': {
        const open = windowOpen(Number(ctx.id));
        // (one with no glass left in it is past opening and shutting)
        if (windowGone(Number(ctx.id))) parts.push({ key: null, text: t('prompt.windowBroken') });
        else {
          parts.push({ key: keyLabel('help'), text: t(open ? 'prompt.windowShut' : 'prompt.windowOpen') });
          primary = t(open ? 'actions.windowShut' : 'actions.windowOpen');
        }
        // the man out there with the pistol can be asked for it: aloud, or (with no microphone) on the call key
        if (askGun) parts.push(voice ? { key: null, text: t('prompt.askGunVoice') } : { key: keyLabel('rollCall'), text: t('prompt.askGun') });
        if (askBullets) parts.push(voice ? { key: null, text: t('prompt.askBulletsVoice') } : { key: keyLabel('rollCall'), text: t('prompt.askBullets') });
        break;
      }
      case 'seated':
        if (R.has(game, 'desk')) parts.push(voice ? { key: null, text: t('prompt.callUpVoice') } : { key: keyLabel('rollCall'), text: t('prompt.callUpKey') });
        parts.push({ key: keyLabel('help'), text: t('prompt.standUp') });
        primary = t('actions.standUp');
        break;
      case 'coming':
        parts.push({ key: null, text: t('prompt.coming', { name: n }) });
        parts.push({ key: keyLabel('help'), text: t('prompt.sendBack', { name: n }) });
        primary = t('actions.sendBack');
        break;
      case 'visitor':
        // (they stand there, no trouble to anybody, until they are sent back)
        parts.push(voice ? { key: null, text: t('prompt.dismissVoice', { name: n }) } : { key: keyLabel('rollCall'), text: t('prompt.sendBack', { name: n }) });
        parts.push({ key: keyLabel('help'), text: t('prompt.getUp') });
        primary = t('actions.standUp');
        break;
      default:
        parts.push({ key: null, text: t('prompt.calmStudent', { name: n }) });
    }
  }
  const canSlapNow = !!ctx && touchable(ctx) && inSlapRange() && R.canSlap(game, ctx.id);
  if (ctx && canSlapNow) parts.push({ key: keyLabel('slap'), text: t('prompt.slap', { name: name(ctx.id) }) });
  if (thrown && thrownTo) parts.push({ key: keyLabel('pelt'), text: t('prompt.pelt', { name: name(thrownTo), item: t('items.' + thrown) }) });
  // with the pistol in hand, whoever the crosshairs are on can be shot, from any distance (and the key fires it at nobody, too)
  const armed = gunReady();
  const inSights = armed ? gunTarget() : null;
  if (inSights) parts.push({ key: keyLabel('fire'), text: t('prompt.fire', { name: name(inSights) }) });
  renderPrompt(parts);
  el.crosshair.classList.toggle('target', !!ctx && ctx.kind !== 'calm' && ctx.kind !== 'detained' && (ctx.kind !== 'window' || askGun || askBullets || !windowGone(Number(ctx.id))));

  el.actPrimary.hidden = !primary;
  if (primary) setButton(el.actPrimary, keyLabel('help'), primary);
  el.actDiscipline.hidden = !showDiscipline;
  if (showDiscipline) setButton(el.actDiscipline, keyLabel('discipline'), t('actions.discipline'));
  el.actSlap.hidden = !canSlapNow;
  if (canSlapNow) setButton(el.actSlap, keyLabel('slap'), t('actions.slap'));
  el.actPelt.hidden = !thrown;
  if (thrown) setButton(el.actPelt, keyLabel('pelt'), t('actions.pelt') + ' ' + t('items.' + thrown));
  el.actFire.hidden = !armed;
  if (armed) setButton(el.actFire, keyLabel('fire'), t('actions.fire'));
  el.actRollCall.hidden = !canAsk;
  if (canAsk) {
    const label = voice ? t('rollCall.buttonVoice')
      : askGun ? t('rollCall.buttonAskGun')
      : askBullets ? t('rollCall.buttonAskBullets')
      : ctx && ctx.kind === 'seated' ? t('rollCall.buttonCallUp') : ctx && ctx.kind === 'visitor' ? t('actions.sendBack')
      : game.phase === 'attendance' ? t('rollCall.button') : t('rollCall.buttonShoutAt', { name: ctx ? name(ctx.id) : '' });
    setButton(el.actRollCall, keyLabel('rollCall'), label);
  }
  el.actSeats.hidden = !S.running;
  setButton(el.actSeats, keyLabel('seats'), t('actions.seats'));
  el.actSeats.setAttribute('aria-pressed', String(S.seatChartOpen));
}

export function setupActionButtons() {
  /** @type {[HTMLElement, () => void][]} */
  const buttons = [
    [el.actPrimary, primaryAction],
    [el.actDiscipline, disciplineAction],
    [el.actSlap, slapAction],
    [el.actPelt, peltAction],
    [el.actFire, fireAction],
    [el.actSeats, () => toggleSeatChart(false)],
  ];
  for (const [btn, fn] of buttons) {
    btn.addEventListener('click', fn);
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  // the call button is held down like its key: to mute the microphone, or (without one) to speak
  el.actRollCall.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    startCalling();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) el.actRollCall.addEventListener(type, stopCalling);
}

/* ---------------- attendance panel ---------------- */

/** @type {{valid: boolean, remaining: number, answer: string | null, pips: string, calling: number, language: string | null, first: 'read' | 'sheet' | null | undefined, touch: boolean, keys: number}} */
const attShown = { valid: false, remaining: -1, answer: null, pips: '', calling: -1, language: null, first: undefined, touch: false, keys: -1 };
export function invalidateAttendancePanel() {
  attShown.valid = false;
}

export function updateAttendancePanel() {
  const game = S.game;
  const a = S.running && game.phase === 'attendance' && !S.seatChartOpen ? game.attendance : null;
  el.attPanel.hidden = !a;
  if (!a) return;
  // first things first: the regular teacher left instructions on the desk, and the attendance
  // sheet beside them. Until the one has been read and the other picked up, in that order, that
  // is the job in hand, and nobody is marked
  const first = !S.instructionsRead ? 'read' : !S.sheetInHand ? 'sheet' : null;
  if (attShown.first !== first || (first && attShown.language !== currentLanguage())) {
    attShown.first = first;
    attShown.valid = false;
    el.attPanel.classList.toggle('firstTask', !!first);
    setText(el.attKicker, t(first === 'read' ? 'attendance.firstKicker' : first === 'sheet' ? 'attendance.sheetKicker' : 'attendance.kicker'));
  }
  if (first) {
    if (attShown.valid && attShown.language === currentLanguage() && attShown.touch === S.isTouch && attShown.keys === keyLabelsVersion()) return;
    Object.assign(attShown, { valid: true, language: currentLanguage(), touch: S.isTouch, remaining: -1, keys: keyLabelsVersion() });
    el.attPips.textContent = '';
    el.attAnswer.hidden = true;
    el.attPanel.classList.remove('listening');
    // one line: the key, and the job (the long version is the hint, for narrow screens and screen readers)
    if (first === 'read') {
      keyedLabel(el.attQuestion, keyLabel('seats'), t('attendance.firstShort'));
      setText(el.attHint, t(S.isTouch ? 'attendance.firstHintTouch' : 'attendance.firstHint', { seatsKey: keyLabel('seats') }));
    } else {
      keyedLabel(el.attQuestion, keyLabel('help'), t('attendance.sheetShort'));
      setText(el.attHint, t(S.isTouch ? 'attendance.sheetHintTouch' : 'attendance.sheetHint', { helpKey: keyLabel('help') }));
    }
    return;
  }
  const speech = S.speech;
  const answerNow = speech ? speech.answer : null;
  // one pip for each name on the sheet: marked present, or still to call
  const pips = STUDENTS.map((s) => (a.remaining.includes(s.id) ? 't' : 'd')).join('');
  if (attShown.valid && attShown.remaining === a.remaining.length && attShown.answer === answerNow && attShown.pips === pips
    && attShown.calling === calling.version && attShown.language === currentLanguage()) return;
  Object.assign(attShown, { valid: true, remaining: a.remaining.length, answer: answerNow, pips, calling: calling.version, language: currentLanguage() });
  el.attPips.textContent = '';
  for (const state of pips) {
    const pip = document.createElement('i');
    pip.className = 'attPip ' + (state === 'd' ? 'done' : '');
    el.attPips.append(pip);
  }
  const n = a.remaining.length;
  const voice = callsByVoice();
  // (with a microphone the line says what to do; what it hears is in the pill at the bottom)
  setText(el.attQuestion, voice ? t('attendance.sayShort', { count: n }) : t('attendance.namesLeft', { count: n, names: plural(n, 'attendance.name', 'attendance.names') }));
  el.attPanel.classList.toggle('byVoice', voice);
  const next = R.nextName(game);
  if (voice && calling.muted) setText(el.attHint, t('attendance.muted'));
  else if (voice && calling.heard) setMaskedText(el.attHint, t('attendance.heard', { heard: maskRude(calling.heard) }));
  else if (voice) setText(el.attHint, t(S.isTouch ? 'attendance.sayNameTouch' : 'attendance.sayName'));
  else setText(el.attHint, t(S.isTouch ? 'attendance.callNextTouch' : 'attendance.callNext', { name: next ? name(next) : '' }));
  el.attPanel.classList.toggle('listening', voice && calling.open);
  const answer = speech && speech.answer ? speech.answer : '';
  el.attAnswer.hidden = !answer;
  setText(el.attAnswer, answer);
}

/* ---------------- clock and chaos meter ---------------- */

/** @param {number} frac how far through the period: 0 to 1, and more than 1 past the bell */
function clockText(frac) {
  const startMin = 9 * 60 + 5, endMin = 9 * 60 + 50;
  const total = startMin + frac * (endMin - startMin);
  let h = Math.floor(total / 60);
  const m = Math.floor(total % 60);
  if (h > 12) h -= 12;
  return formatClock(h, m);
}

// Runs every frame, and writes to the page only when a shown value changes. When a period
// ends the HUD keeps its final clock and chaos, so a loss shows the 100% that caused it.
/** @type {{minute: number, clockTenths: number, chaos: number, chaosTenths: number, finalBell: boolean | null, overtime: boolean | null}} */
const hudShown = { minute: -1, clockTenths: -1, chaos: -1, chaosTenths: -1, finalBell: null, overtime: null };

// Forgets the clock and chaos text, so the next frame writes them again (after a change of language).
export function invalidateHud() {
  hudShown.minute = -1;
  hudShown.chaos = -1;
}
export function updateHud() {
  const game = S.game;
  // (the clock stops at the bell, at 9:50, unless the teacher has stayed on: then it runs past it)
  const frac = game.elapsed / game.tuning.period;
  const minute = Math.floor(frac * 45);
  if (minute !== hudShown.minute) {
    hudShown.minute = minute;
    setText(el.clockValue, clockText(frac));
  }
  const clockTenths = Math.round(frac * 1000);
  if (clockTenths !== hudShown.clockTenths) {
    hudShown.clockTenths = clockTenths;
    // the clock on the classroom wall keeps the same time
    setWallClock(9, 5 + frac * 45);
    el.clockFill.style.width = Math.min(1000, clockTenths) / 10 + '%';
  }
  // past the bell the badge says so (its label is one of the page's own strings, so it follows a
  // change of language by itself)
  const overtime = game.bell === 'overtime';
  if (overtime !== hudShown.overtime) {
    hudShown.overtime = overtime;
    const key = overtime ? 'hud.clockOver' : 'hud.clock';
    el.clockLabel.dataset.i18n = key;
    setText(el.clockLabel, t(key));
  }
  const c = R.chaos(game);
  const pct = Math.round(c);
  if (pct !== hudShown.chaos) {
    hudShown.chaos = pct;
    setText(el.chaosValue, formatPercent(pct));
    const level = escalationLevel(game, pct);
    el.chaosBadge.classList.toggle('mid', level === 'warning');
    el.chaosBadge.classList.toggle('hot', level === 'danger');
    el.chaosBadge.setAttribute('aria-valuenow', String(pct));
  }
  const chaosTenths = Math.round(Math.min(100, c) * 10);
  if (chaosTenths !== hudShown.chaosTenths) {
    hudShown.chaosTenths = chaosTenths;
    el.chaosFill.style.width = chaosTenths / 10 + '%';
  }
  const left = game.tuning.period - game.elapsed;
  const finalBell = S.running && left <= 15 && left > 0;
  if (finalBell !== hudShown.finalBell) {
    hudShown.finalBell = finalBell;
    el.cabinet.classList.toggle('final-bell', finalBell);
  }
}

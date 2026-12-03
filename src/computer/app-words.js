// "Chalkword", on the teacher's computer: a five-letter word, chalked up in six tries or not at
// all. The marking is in wordgame.js; this is the window: a chalkboard with the tries on it, and
// the alphabet underneath to type with (the keyboard works too).
import { t } from '../strings.js';
import { button, h } from './ui.js';
import { LETTERS, TRIES, known, newRound, press, state as stateOf } from './wordgame.js';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

/** The game on the screen: it outlives its window, and the teacher's getting up from the computer. @type {{round: import('./wordgame.js').Round, note: string, played: number, won: number, resumed: boolean}} */
const game = { round: newRound(), note: '', played: 0, won: 0, resumed: false };
/** @type {(() => void) | null} */
let redraw = null;

/** @param {string} key a letter, 'enter' or 'back' */
function type(key) {
  const before = stateOf(game.round);
  game.resumed = false;
  const did = press(game.round, key);
  game.note = did === 'short' ? 'computer.words.short' : '';
  const after = stateOf(game.round);
  if (before === 'playing' && after !== 'playing') {
    game.played++;
    if (after === 'won') game.won++;
  }
  if (redraw) redraw();
  return did !== 'ignored';
}

/** @type {import('./ui.js').App} */
export const WORDS_APP = {
  id: 'words',
  icon: '🔤',
  name: 'computer.words.name',
  desktop: true,
  size: 'medium',
  build(body) {
    body.classList.add('cwApp');
    const board = h('div', 'cwBoard');
    board.setAttribute('role', 'grid');
    board.setAttribute('aria-label', t('computer.words.board'));
    /** @type {HTMLElement[][]} */
    const rows = [];
    for (let r = 0; r < TRIES; r++) {
      const row = h('div', 'cwRow');
      row.setAttribute('role', 'row');
      /** @type {HTMLElement[]} */
      const tiles = [];
      for (let c = 0; c < LETTERS; c++) {
        const tile = h('span', 'cwTile');
        tile.setAttribute('role', 'gridcell');
        tiles.push(tile);
        row.append(tile);
      }
      rows.push(tiles);
      board.append(row);
    }
    const status = h('p', 'cwStatus');
    status.setAttribute('role', 'status');
    const keys = h('div', 'cwKeys');
    /** @type {Record<string, HTMLButtonElement>} */
    const letterKeys = {};
    for (const letter of ALPHABET) {
      letterKeys[letter] = button('cwKey', letter.toUpperCase(), () => type(letter));
      keys.append(letterKeys[letter]);
    }
    const back = button('cwKey wide', '⌫', () => type('back'));
    back.setAttribute('aria-label', t('computer.words.back'));
    const enter = button('cwKey wide go', t('computer.words.enter'), () => type('enter'));
    keys.append(back, enter);
    // (a new word whenever it is wanted: the one in hand is given up)
    const again = button('pcButton', t('computer.words.newWord'), () => {
      game.round = newRound();
      game.note = '';
      game.resumed = false;
      // (the keyboard goes back to the word: Enter is "chalk it up", not this button again)
      const win = body.closest('.pcWindow');
      if (win instanceof HTMLElement) win.focus({ preventScroll: true });
      draw();
    });
    const legend = h('p', 'cwLegend');
    for (const mark of ['right', 'near', 'no']) {
      const chip = h('span', 'cwChip ' + mark, t('computer.words.legend.' + mark));
      legend.append(chip);
    }
    const small = h('p', 'cwSmall', t('computer.words.anyLetters'));
    body.append(board, status, keys, again, legend, small);

    function draw() {
      const round = game.round;
      const now = stateOf(round);
      rows.forEach((tiles, r) => {
        const tried = round.tries[r];
        const typing = r === round.tries.length && now === 'playing' ? round.typing : '';
        tiles.forEach((tile, c) => {
          const letter = tried ? tried.word[c] : typing[c] || '';
          const cls = 'cwTile' + (tried ? ' ' + tried.marks[c] : letter ? ' typed' : '');
          if (tile.className !== cls) tile.className = cls;
          if (tile.textContent !== letter.toUpperCase()) tile.textContent = letter.toUpperCase();
          const label = tried ? letter.toUpperCase() + ': ' + t('computer.words.legend.' + tried.marks[c]) : letter.toUpperCase();
          if (tile.getAttribute('aria-label') !== label) tile.setAttribute('aria-label', label);
        });
      });
      const marks = known(round);
      for (const letter of ALPHABET) {
        const cls = 'cwKey' + (marks[letter] ? ' ' + marks[letter] : '');
        if (letterKeys[letter].className !== cls) letterKeys[letter].className = cls;
      }
      const text = now === 'won' ? t('computer.words.won', { tries: round.tries.length })
        : now === 'lost' ? t('computer.words.lost', { word: round.answer.toUpperCase() })
        : game.note ? t(game.note) : (game.resumed ? t('computer.words.resumed') + ' ' : '') + t('computer.words.guess', { left: TRIES - round.tries.length });
      if (status.textContent !== text) status.textContent = text;
      const label = t(now === 'playing' ? 'computer.words.newWord' : 'computer.words.again');
      if (again.textContent !== label) again.textContent = label;
    }
    redraw = draw;
    draw();
    return {
      key(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return false;
        if (e.key === 'Enter') {
          // (Enter on one of the window's own buttons presses that button)
          if (e.target instanceof HTMLButtonElement && !e.target.classList.contains('cwKey')) return false;
          type('enter');
          return true;
        }
        if (e.key === 'Backspace') return type('back') || true;
        if (/^[a-z]$/i.test(e.key)) return type(e.key) || true;
        return false;
      },
      // sat down at the computer again with a word half guessed: it is where it was left, and says so
      resume() {
        game.resumed = stateOf(game.round) === 'playing' && (game.round.tries.length > 0 || !!game.round.typing);
        draw();
      },
      close() { redraw = null; },
    };
  },
};

/** The game as it stands (for the tests). */
export function wordsNow() {
  const round = game.round;
  return { resumed: game.resumed, answer: round.answer, typing: round.typing, tries: round.tries.map((x) => ({ word: x.word, marks: [...x.marks] })), state: stateOf(round), played: game.played, won: game.won };
}

/** A new word: this one (for the tests), or one off the list. @param {string | null} answer */
export function wordsSet(answer) {
  game.round = newRound(Math.random, answer || undefined);
  game.note = '';
  game.resumed = false;
  if (redraw) redraw();
}

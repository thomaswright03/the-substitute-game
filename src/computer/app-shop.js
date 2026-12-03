// The folder on the teacher's desktop called "hidden", the folders inside it, each asking a
// little less politely not to be opened, and what is at the bottom of them: a marketplace where
// bad (and funny, and entirely made up) things are for sale. Nothing can actually be bought.
// What is on the shelves is in listings.js.
import { currentLanguage, t } from '../strings.js';
import { button, h } from './ui.js';
import { LISTINGS, OUTCOMES, listingText, outcomeText } from './listings.js';

// The folders, outermost first, named as the owner named them. (They are names, not words of the
// game's: they are the same in every language.)
const CHAIN = ['hidden', 'private', 'stop', 'dont open', 'are you stupid', 'dude seriously', 'STOP!!!', 'LAST CHANCE'];

/** How far down the folders the window has got (it outlives its window): 1 is inside "hidden". */
const where = { depth: 1 };
/** @type {(() => void) | null} */
let redrawFiles = null;

/** @type {import('./ui.js').App} */
export const FILES = {
  id: 'files',
  icon: '📁',
  name: CHAIN[0],
  fixedName: true,
  desktop: true,
  size: 'medium',
  build(body, shell) {
    body.classList.add('flApp');
    where.depth = 1;
    const path = h('nav', 'flPath');
    path.setAttribute('aria-label', t('computer.files.path'));
    const pane = h('div', 'flPane');
    const foot = h('p', 'flFoot');
    body.append(path, pane, foot);

    function draw() {
      path.textContent = '';
      // Desktop > hidden > private > ... : each a way back up
      const crumbs = [t('computer.files.desktop'), ...CHAIN.slice(0, where.depth)];
      crumbs.forEach((name, i) => {
        if (i) path.append(h('span', 'flSep', '>'));
        if (i === 0 || i === crumbs.length - 1) path.append(h('span', 'flCrumb' + (i ? ' here' : ''), name));
        else path.append(button('flCrumb link', name, () => { where.depth = i; draw(); }));
      });
      shell.title(CHAIN[where.depth - 1]);
      pane.textContent = '';
      const last = where.depth >= CHAIN.length;
      const name = last ? t('computer.market.shortcut') : CHAIN[where.depth];
      const item = button('pcIcon flItem', '', () => {
        if (last) shell.open('market');
        else { where.depth++; draw(); }
      });
      item.dataset.item = last ? 'market' : CHAIN[where.depth];
      const picture = h('span', 'pcIconPicture', last ? '🕸️' : '📁');
      picture.setAttribute('aria-hidden', 'true');
      item.append(picture, h('span', 'pcIconName', name));
      pane.append(item);
      foot.textContent = t('computer.files.items');
      item.focus({ preventScroll: true });
    }
    redrawFiles = draw;
    draw();
    return { close() { redrawFiles = null; } };
  },
};

/** Where the folder window is (for the tests). */
export function filesNow() {
  return { depth: where.depth, path: CHAIN.slice(0, where.depth), open: !!redrawFiles };
}

/* ---------------- the marketplace ---------------- */

/** The basket (it outlives its window), what the till last said, and how many times "buy" has been pressed. @type {{cart: string[], outcome: number, bought: number}} */
const shop = { cart: [], outcome: -1, bought: 0 };

/** @param {number} dollars */
function money(dollars) {
  return '$' + dollars.toLocaleString(currentLanguage() || 'en');
}

function total() {
  return shop.cart.reduce((sum, id) => sum + (LISTINGS.find((l) => l.id === id)?.price || 0), 0);
}

/** @type {import('./ui.js').App} */
export const MARKET = {
  id: 'market',
  icon: '🕸️',
  name: 'computer.market.name',
  size: 'large',
  build(body) {
    body.classList.add('mkApp');
    const language = currentLanguage() || 'en';
    const head = h('header', 'mkHead');
    head.append(h('h3', 'mkTitle', t('computer.market.title')), h('p', 'mkTag', t('computer.market.tagline')));
    const shelves = h('div', 'mkShelves');
    for (const listing of LISTINGS) {
      const text = listingText(listing, language);
      const card = h('article', 'mkCard');
      card.dataset.listing = listing.id;
      const picture = h('span', 'mkPicture', listing.icon);
      picture.setAttribute('aria-hidden', 'true');
      const add = button('pcButton mkAdd', t('computer.market.add'), () => { shop.cart.push(listing.id); shop.outcome = -1; draw(); });
      add.setAttribute('aria-label', t('computer.market.addNamed', { name: text.name }));
      card.append(picture, h('h4', 'mkName', text.name), h('p', 'mkBlurb', text.blurb), h('p', 'mkPrice', money(listing.price)), add);
      shelves.append(card);
    }
    const cart = h('aside', 'mkCart');
    const cartTitle = h('h4', 'mkCartTitle', t('computer.market.cart'));
    const lines = h('ul', 'mkLines');
    const sum = h('p', 'mkTotal');
    const buy = button('pcButton mkBuy', t('computer.market.buy'), () => {
      if (!shop.cart.length) return;
      // nothing is bought: the till says one of the things it says, in turn
      shop.outcome = shop.bought % OUTCOMES.length;
      shop.bought++;
      shop.cart = [];
      draw();
    });
    const clear = button('pcLink mkClear', t('computer.market.empty'), () => { shop.cart = []; draw(); });
    const outcome = h('p', 'mkOutcome');
    outcome.setAttribute('role', 'status');
    cart.append(cartTitle, lines, sum, buy, clear, outcome);
    body.append(head, shelves, cart, h('p', 'mkSmall', t('computer.market.small')));

    function draw() {
      lines.textContent = '';
      // (three of the same thing is one line that says so)
      for (const id of [...new Set(shop.cart)]) {
        const listing = LISTINGS.find((l) => l.id === id);
        if (!listing) continue;
        const n = shop.cart.filter((x) => x === id).length;
        lines.append(h('li', '', (n > 1 ? n + ' × ' : '') + listingText(listing, language).name));
      }
      if (!shop.cart.length) lines.append(h('li', 'none', t('computer.market.nothing')));
      sum.textContent = t('computer.market.total', { total: money(total()) });
      buy.disabled = !shop.cart.length;
      clear.hidden = !shop.cart.length;
      outcome.hidden = shop.outcome < 0;
      outcome.textContent = shop.outcome < 0 ? '' : outcomeText(OUTCOMES[shop.outcome], language);
    }
    draw();
    return {};
  },
};

/** What is in the basket, and what the till last said (for the tests). */
export function marketNow() {
  return { cart: [...shop.cart], total: total(), outcome: shop.outcome, bought: shop.bought, listings: LISTINGS.length };
}

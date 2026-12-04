// The folder on the teacher's desktop marked "staff only". It is locked, and the sticky note on
// the monitor is no help with it: its code is the row of numbers the man from line 4 of the phone
// chalks on the board on his way out (hypno.js; the code itself is in login.js). Inside are three
// notes the staff keep for each other, to be read and not acted on.
import { lookup, t } from '../strings.js';
import { button, h } from './ui.js';
import { checkStaffCode, rememberStaff, staffOpened } from './login.js';

/** Whether it has been unlocked (it stays unlocked: login.js keeps that with the save). */
let open = staffOpened();
/** Which note is being read, or -1 for the list of them (it outlives its window). */
let reading = -1;
/** @type {(() => void) | null} */
let redraw = null;

/** The notes: each a name and what it says. @returns {{name: string, text: string}[]} */
function notes() {
  const list = lookup('computer.staff.files');
  return (Array.isArray(list) ? list : []).flatMap((file) => {
    const f = /** @type {{name?: unknown, text?: unknown}} */ (file && typeof file === 'object' ? file : {});
    return typeof f.name === 'string' && typeof f.text === 'string' ? [{ name: f.name, text: f.text }] : [];
  });
}

/** @type {import('./ui.js').App} */
export const STAFF = {
  id: 'staff',
  icon: '🔒',
  name: 'computer.staff.name',
  desktop: true,
  size: 'medium',
  build(body) {
    body.classList.add('sfApp');

    function draw() {
      body.textContent = '';
      body.dataset.state = open ? (reading >= 0 ? 'note' : 'open') : 'locked';
      if (!open) {
        const picture = h('span', 'sfLock', '🔒');
        picture.setAttribute('aria-hidden', 'true');
        const input = document.createElement('input');
        input.className = 'pcField sfCode';
        input.id = 'staffCode';
        input.type = 'text';
        input.inputMode = 'numeric';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.maxLength = 12;
        const row = h('label', 'pcFieldRow');
        row.append(h('span', 'pcFieldName', t('computer.staff.code')), input);
        const wrong = h('p', 'pcLoginWrong', t('computer.staff.wrong'));
        wrong.id = 'staffWrong';
        wrong.setAttribute('role', 'alert');
        wrong.hidden = true;
        const attempt = () => {
          if (!checkStaffCode(input.value)) {
            wrong.hidden = false;
            input.select();
            return;
          }
          open = true;
          rememberStaff(true);
          reading = -1;
          draw();
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); attempt(); } });
        const unlock = button('pcButton primary', t('computer.staff.unlock'), attempt);
        unlock.id = 'staffUnlock';
        body.append(picture, h('p', 'sfLocked', t('computer.staff.locked')), row, wrong, unlock);
        input.focus({ preventScroll: true });
        return;
      }
      const files = notes();
      if (reading >= 0 && files[reading]) {
        const back = button('pcButton', t('computer.staff.back'), () => { reading = -1; draw(); });
        back.id = 'staffBack';
        const page = h('article', 'sfNote');
        page.append(h('h3', 'sfNoteName', files[reading].name), h('p', 'sfNoteText', files[reading].text));
        body.append(page, back);
        back.focus({ preventScroll: true });
        return;
      }
      const pane = h('div', 'flPane sfPane');
      files.forEach((file, i) => {
        const item = button('pcIcon flItem', '', () => { reading = i; draw(); });
        item.dataset.item = String(i);
        const picture = h('span', 'pcIconPicture', '📄');
        picture.setAttribute('aria-hidden', 'true');
        item.append(picture, h('span', 'pcIconName', file.name));
        pane.append(item);
      });
      body.append(pane, h('p', 'flFoot', t('computer.staff.items', { count: files.length })));
      /** @type {HTMLElement | null} */ (pane.querySelector('button'))?.focus({ preventScroll: true });
    }
    redraw = draw;
    draw();
    return { close() { redraw = null; } };
  },
};

/** Where the folder is (for the tests). */
export function staffNow() {
  return { open, reading };
}

/** For a test: the folder locked again, or opened without the code. @param {boolean} on */
export function staffSet(on) {
  open = on;
  rememberStaff(on);
  reading = -1;
  if (redraw) redraw();
}

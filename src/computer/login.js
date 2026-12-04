// Getting on to the teacher's computer: the user and the password on the sticky note that is
// stuck to its monitor. They are a joke, and part of the game's own text (strings.js): nothing
// that is typed is sent anywhere, or kept. What is kept is one flag, that the teacher has been
// in once: after that the computer opens on its desktop, for good.

const KEY = 'substitute.computerLogin';

/**
 * Whether what was typed gets in. The user is an address, so capitals in it do not matter, nor
 * a space left before or after it; the password is the password, letter for letter.
 * @param {string} user what was typed
 * @param {string} password
 * @param {{user: string, password: string}} account what is on the sticky note
 */
export function checkLogin(user, password, account) {
  return !!account.user && !!account.password && user.trim().toLowerCase() === account.user.trim().toLowerCase() && password === account.password;
}

/**
 * Whether the teacher has been on the computer before (on this device: it is kept with the rest of what the game remembers).
 * @param {Pick<Storage, 'getItem'> | null} [storage]
 */
export function rememberedLogin(storage) {
  try {
    return (storage === undefined ? localStorage : storage)?.getItem(KEY) === '1';
  } catch {
    return false; // storage blocked: asked again next visit
  }
}

/**
 * Remembers that they have (or, with `false`, forgets it).
 * @param {boolean} on
 * @param {Pick<Storage, 'setItem' | 'removeItem'> | null} [storage]
 */
export function rememberLogin(on, storage) {
  try {
    const store = storage === undefined ? localStorage : storage;
    if (on) store?.setItem(KEY, '1');
    else store?.removeItem(KEY);
  } catch { /* lasts for this visit */ }
}

/* ---------------- the locked folder ---------------- */

/**
 * The code that opens the folder marked "staff only" (app-staff.js). Nobody in the building
 * will say what it is; the man from line 4 of the phone chalks it on the board as he leaves
 * (hypno.js). Change it here and he writes the new one.
 */
export const STAFF_CODE = '4174';

const STAFF_KEY = 'substitute.staffFolder';

/**
 * Whether what was typed opens the folder: the code's own characters, with any spaces or dashes
 * typed among them let go.
 * @param {string} typed
 * @param {string} [code]
 */
export function checkStaffCode(typed, code = STAFF_CODE) {
  return !!code && typed.replace(/[\s-]/g, '') === code;
}

/** Whether the folder has been opened before, on this device. @param {Pick<Storage, 'getItem'> | null} [storage] */
export function staffOpened(storage) {
  try {
    return (storage === undefined ? localStorage : storage)?.getItem(STAFF_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remembers that it has (or, with `false`, locks it again). @param {boolean} on @param {Pick<Storage, 'setItem' | 'removeItem'> | null} [storage] */
export function rememberStaff(on, storage) {
  try {
    const store = storage === undefined ? localStorage : storage;
    if (on) store?.setItem(STAFF_KEY, '1');
    else store?.removeItem(STAFF_KEY);
  } catch { /* lasts for this visit */ }
}

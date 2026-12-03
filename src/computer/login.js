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

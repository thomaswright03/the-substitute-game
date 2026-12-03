// Small helpers for building the teacher's computer out of page elements.

/**
 * A new element.
 * @param {string} tag
 * @param {string} [cls]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
export function h(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * A new button.
 * @param {string} cls
 * @param {string} text
 * @param {() => void} onClick
 * @returns {HTMLButtonElement}
 */
export function button(cls, text, onClick) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = cls;
  node.textContent = text;
  node.addEventListener('click', onClick);
  return node;
}

/**
 * What an app is, to the computer: a name, a picture, and how to fill its window.
 * @typedef {object} App
 * @property {string} id
 * @property {string} icon an emoji
 * @property {string} name the string-table key of its name
 * @property {boolean} [desktop] it has an icon on the desktop
 * @property {boolean} [fixedName] its name is shown as it is written (a folder's, a site's), not looked up
 * @property {'small' | 'medium' | 'large'} [size] how big its window is
 * @property {(body: HTMLElement, shell: Shell) => Running} build fills its window
 */
/**
 * An app that is open.
 * @typedef {object} Running
 * @property {(e: KeyboardEvent) => boolean} [key] a key pressed while its window is on top: true if it was the app's
 * @property {() => void} [tick] every frame while its window is open
 * @property {() => void} [resume] the teacher has sat down at the computer again, with its window still open
 * @property {() => void} [close] its window is being closed
 */
/**
 * What the computer does for an app.
 * @typedef {object} Shell
 * @property {(id: string) => void} open opens another app (or brings its window to the front)
 * @property {(text: string) => void} title changes the title of the app's window
 * @property {() => import('../week.js').DayId | null} day the day of the school week being played (null: Free Play)
 */

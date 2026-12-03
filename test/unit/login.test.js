// Getting on to the teacher's computer (computer/login.js): what is on the sticky note gets in,
// nothing else does, and having been in once is remembered.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { checkLogin, rememberLogin, rememberedLogin } from '../../src/computer/login.js';
import { LANGUAGES } from '../../src/strings.js';

const NOTE = { user: 'substitute@wright-ai-solutions.com', password: 'Password123' };

describe('the login on the sticky note', () => {
  test('exactly what is on the note gets in', () => {
    assert.equal(checkLogin('substitute@wright-ai-solutions.com', 'Password123', NOTE), true);
  });

  test('the user is an address: capitals do not matter, nor a space before or after it', () => {
    assert.equal(checkLogin('Substitute@Wright-AI-Solutions.com', 'Password123', NOTE), true);
    assert.equal(checkLogin('  substitute@wright-ai-solutions.com ', 'Password123', NOTE), true);
  });

  test('the password is letter for letter', () => {
    for (const wrong of ['password123', 'PASSWORD123', 'Password123 ', ' Password123', 'Password12', 'Password1234', '']) {
      assert.equal(checkLogin(NOTE.user, wrong, NOTE), false, JSON.stringify(wrong));
    }
  });

  test('a wrong user does not get in, nor the two the wrong way round, nor nothing at all', () => {
    assert.equal(checkLogin('substitute', 'Password123', NOTE), false);
    assert.equal(checkLogin('teacher@wright-ai-solutions.com', 'Password123', NOTE), false);
    assert.equal(checkLogin('Password123', 'substitute@wright-ai-solutions.com', NOTE), false);
    assert.equal(checkLogin('', '', NOTE), false);
    // (a note with nothing on it lets nobody in, not everybody)
    assert.equal(checkLogin('', '', { user: '', password: '' }), false);
  });

  test('the note says the same in every language, and what it says gets in', () => {
    for (const [code, { table }] of Object.entries(LANGUAGES)) {
      const login = table.computer.login;
      assert.equal(login.account, NOTE.user, code);
      assert.equal(login.secret, NOTE.password, code);
      assert.equal(checkLogin(login.account, login.secret, { user: login.account, password: login.secret }), true, code);
    }
  });

  test('having been in once is remembered, and can be forgotten; with no storage it is asked again', () => {
    /** @type {Map<string, string>} */
    const kept = new Map();
    const storage = { getItem: (/** @type {string} */ k) => kept.get(k) ?? null, setItem: (/** @type {string} */ k, /** @type {string} */ v) => { kept.set(k, v); }, removeItem: (/** @type {string} */ k) => { kept.delete(k); } };
    assert.equal(rememberedLogin(storage), false);
    rememberLogin(true, storage);
    assert.equal(rememberedLogin(storage), true);
    rememberLogin(false, storage);
    assert.equal(rememberedLogin(storage), false);
    assert.equal(rememberedLogin(null), false);
    rememberLogin(true, null);
    const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
    rememberLogin(true, blocked);
    assert.equal(rememberedLogin(blocked), false);
  });
});

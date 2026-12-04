import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MIND_CAST, THE_NUMBER, clockText, dayPart, dealSix, forced, placeFor, replacementCards, sanitizeName } from '../../src/mentalist.js';
import { STUDENTS } from '../../src/data.js';
import { STAFF_CODE, checkStaffCode, rememberStaff, staffOpened } from '../../src/computer/login.js';
import { ENGLISH } from '../../src/strings.js';
import SPANISH from '../../src/i18n/es.js';
import FRENCH from '../../src/i18n/fr.js';

/** A random number generator that is the same every time. @param {number} seed */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 2 ** 32;
  };
}

describe('the mentalist: what part of the day it is', () => {
  test('the morning is from five, the day from eleven, and the night from six in the evening', () => {
    const parts = Array.from({ length: 24 }, (_, hour) => dayPart(hour));
    assert.deepEqual(parts.slice(0, 5), Array(5).fill('night'));
    assert.deepEqual(parts.slice(5, 11), Array(6).fill('morning'));
    assert.deepEqual(parts.slice(11, 18), Array(7).fill('day'));
    assert.deepEqual(parts.slice(18), Array(6).fill('night'));
  });

  test('the time is chalked up as an hour and a minute', () => {
    const when = new Date(2026, 11, 3, 21, 7, 44);
    assert.equal(clockText(when, 'en-US'), '9:07 PM');
    assert.equal(clockText(when, 'fr'), '21:07');
    assert.match(clockText(when), /7/);
  });
});

describe('the mentalist: where the player is', () => {
  test('in the United States it is the state, and never anything nearer', () => {
    assert.deepEqual(placeFor({ country: 'US', region: 'OH' }, 'America/New_York'), { kind: 'state', name: 'Ohio' });
    assert.deepEqual(placeFor({ country: 'US', region: 'ca', city: 'Fresno' }, 'America/Los_Angeles'), { kind: 'state', name: 'California' });
    assert.deepEqual(placeFor({ country: 'US', region: 'IN' }, 'America/Indiana/Knox'), { kind: 'state', name: 'Indiana' });
    // (a place has a kind and one name or code: there is nowhere in it for a city or an address to be)
    for (const place of [placeFor({ country: 'US', region: 'OH', city: 'Dayton', ip: '203.0.113.9' }, 'America/New_York'), placeFor({ country: 'FR', region: 'IDF', city: 'Paris' }, 'Europe/Paris')]) {
      assert.equal(Object.keys(place || {}).length, 2);
      assert.doesNotMatch(JSON.stringify(place), /Dayton|Paris|203/);
    }
  });

  test('anywhere else it is the country', () => {
    assert.deepEqual(placeFor({ country: 'FR', region: 'IDF' }, 'Europe/Paris'), { kind: 'country', code: 'FR' });
    assert.deepEqual(placeFor({ country: 'AU', region: 'NSW' }, 'Australia/Sydney'), { kind: 'country', code: 'AU' });
    // a time zone that is not one of the known ones says nothing against the site
    assert.deepEqual(placeFor({ country: 'MT', region: null }, 'Europe/Malta'), { kind: 'country', code: 'MT' });
  });

  test('with no answer from the site, it is the time zone’s country, or its continent', () => {
    assert.deepEqual(placeFor(null, 'Europe/Madrid'), { kind: 'country', code: 'ES' });
    assert.deepEqual(placeFor(undefined, 'America/Chicago'), { kind: 'country', code: 'US' });
    assert.deepEqual(placeFor({}, 'America/Argentina/Cordoba'), { kind: 'country', code: 'AR' });
    assert.deepEqual(placeFor(null, 'Europe/Malta'), { kind: 'continent', id: 'europe' });
    assert.deepEqual(placeFor({ country: 'nowhere' }, 'Pacific/Fiji'), { kind: 'continent', id: 'oceania' });
    assert.equal(placeFor(null, 'UTC'), null);
    assert.equal(placeFor(null, null), null);
    assert.equal(placeFor({ country: null, region: null }, undefined), null);
  });

  test('a site that disagrees with the device’s own clock is not believed', () => {
    // a connection that comes out in another country
    assert.deepEqual(placeFor({ country: 'NL', region: 'NH' }, 'America/New_York'), { kind: 'country', code: 'US' });
    assert.deepEqual(placeFor({ country: 'US', region: 'VA' }, 'Europe/Berlin'), { kind: 'country', code: 'DE' });
    // ...or in another part of the same one: the country, and no state
    assert.deepEqual(placeFor({ country: 'US', region: 'CA' }, 'America/New_York'), { kind: 'country', code: 'US' });
    assert.deepEqual(placeFor({ country: 'US', region: 'ZZ' }, 'America/Denver'), { kind: 'country', code: 'US' });
  });

  test('every continent he might write has a name in every language', () => {
    for (const zone of ['America/Nuuk', 'Europe/Malta', 'Asia/Kathmandu', 'Africa/Dakar', 'Pacific/Fiji', 'Atlantic/Bermuda', 'Indian/Maldives']) {
      const place = placeFor(null, zone);
      assert.equal(place?.kind, 'continent', zone);
      for (const strings of [ENGLISH, SPANISH, FRENCH]) assert.equal(typeof strings.mind.continents[/** @type {{id: keyof typeof ENGLISH.mind.continents}} */ (place).id], 'string', zone);
    }
  });
});

describe('the mentalist: the name he chalks up', () => {
  test('a name is written as it is', () => {
    assert.equal(sanitizeName('Thomas'), 'Thomas');
    assert.equal(sanitizeName('xX_Dark-Lord_Xx'), 'xX_Dark-Lord_Xx');
    assert.equal(sanitizeName('José Ñandú'), 'José Ñandú');
    assert.equal(sanitizeName('Игорь 99'), 'Игорь 99');
    assert.equal(sanitizeName('田中'), '田中');
  });

  test('it is tidied: spaces, pictures, and what would turn the writing round', () => {
    assert.equal(sanitizeName('  Big   Dave \n'), 'Big Dave');
    assert.equal(sanitizeName('Dave 🔥🔥 the 👑'), 'Dave the');
    assert.equal(sanitizeName('ab‮cd​\u0007ef'), 'abcdef');
    assert.equal(sanitizeName('<b>Bob</b>'), 'bBob/b');
    assert.equal(sanitizeName('é'), 'é');
  });

  test('it is no longer than twenty-four letters', () => {
    const long = sanitizeName('A'.repeat(23) + ' ' + 'B'.repeat(40));
    assert.equal(long, 'A'.repeat(23));
    assert.equal([...sanitizeName('é'.repeat(80))].length, 24);
  });

  test('and nothing at all is nothing to write: the trick is left out', () => {
    for (const none of ['', '   ', '🔥🔥🔥', '...', '​​', null, undefined, 42, {}]) assert.equal(sanitizeName(none), '', String(none));
  });
});

describe('the mentalist: the cards', () => {
  const key = (/** @type {{rank: string, suit: string}} */ c) => c.rank + c.suit;
  const colour = (/** @type {{suit: string}} */ c) => (c.suit === 'hearts' || c.suit === 'diamonds' ? 'red' : 'black');

  test('six court cards: a king, a queen and a jack in black and in red', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const six = dealSix(rng(seed));
      assert.equal(six.length, 6);
      assert.equal(new Set(six.map(key)).size, 6);
      assert.deepEqual(six.map((c) => c.rank + colour(c)).sort(), ['Jblack', 'Jred', 'Kblack', 'Kred', 'Qblack', 'Qred']);
    }
  });

  test('five come back, and not one of them was among the six: whichever was picked is gone', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const six = dealSix(rng(seed)), five = replacementCards(six, rng(seed + 1000));
      assert.equal(five.length, 5);
      assert.equal(new Set(five.map(key)).size, 5);
      const before = new Set(six.map(key));
      for (const card of five) assert.ok(!before.has(key(card)), key(card) + ' was there before');
      // ...and to a glance they are the same cards: each the same court card, in the same colour
      const looks = new Set(six.map((c) => c.rank + colour(c)));
      for (const card of five) assert.ok(looks.has(card.rank + colour(card)));
      assert.equal(new Set(five.map((c) => c.rank + colour(c))).size, 5);
    }
    assert.equal(six0().length, 6, 'the six are left as they were');
    function six0() { const six = dealSix(rng(3)); replacementCards(six, rng(4)); return six; }
  });
});

describe('the mentalist: the rest of it', () => {
  test('whatever number the teacher thinks of, what is left is four', () => {
    for (const n of [0, 1, 7, 417, 1000, -3, 2.5, 123456789]) assert.equal(forced(n), 4, String(n));
  });

  test('the number he says is the one on the door, and the one he says aloud', () => {
    assert.equal(THE_NUMBER, 417);
    assert.match(ENGLISH.mind.act[1], /Four hundred... and seventeen\./);
    assert.match(ENGLISH.log.mindDoor, /417/);
  });

  test('four of the class have a line each, and one of them is the "her" it is whispered to', () => {
    assert.equal(MIND_CAST.length, 4);
    assert.equal(new Set(MIND_CAST).size, 4);
    for (const strings of [ENGLISH, SPANISH, FRENCH]) assert.equal(strings.mind.class.length, MIND_CAST.length);
    for (const id of MIND_CAST) assert.ok(STUDENTS.some((s) => s.id === id), id);
    assert.equal(STUDENTS.find((s) => s.id === MIND_CAST[1])?.pronoun, 'she');
    assert.equal(STUDENTS.find((s) => s.id === MIND_CAST[0])?.pronoun, 'he', 'and she says "that’s what HE said"');
  });

  test('he says the same twenty lines in every language, and what the hour is has three of them', () => {
    for (const strings of [ENGLISH, SPANISH, FRENCH]) assert.equal(strings.mind.act.length, 20);
    assert.match(ENGLISH.mind.act[14], /late/);
    assert.match(ENGLISH.mind.act[15], /early/);
    assert.match(ENGLISH.mind.act[16], /middle of the day/);
  });
});

describe('the folder marked staff only', () => {
  test('the code he chalks up opens it, and nothing else does', () => {
    assert.match(STAFF_CODE, /^\d{4,8}$/);
    assert.equal(checkStaffCode(STAFF_CODE), true);
    assert.equal(checkStaffCode(' ' + STAFF_CODE.slice(0, 2) + ' ' + STAFF_CODE.slice(2) + ' '), true);
    assert.equal(checkStaffCode(STAFF_CODE.slice(0, 2) + '-' + STAFF_CODE.slice(2)), true);
    for (const wrong of ['', '0000', STAFF_CODE + '1', STAFF_CODE.slice(1), 'Password123', String(THE_NUMBER)]) assert.equal(checkStaffCode(wrong), false, wrong);
    // (a code that is changed is the code)
    assert.equal(checkStaffCode('8086', '8086'), true);
    assert.equal(checkStaffCode(STAFF_CODE, '8086'), false);
    assert.equal(checkStaffCode('', ''), false, 'no code lets nobody in');
  });

  test('once it has been opened it stays open, on this device', () => {
    /** @type {Record<string, string>} */
    const kept = {};
    const storage = { getItem: (/** @type {string} */ k) => kept[k] ?? null, setItem: (/** @type {string} */ k, /** @type {string} */ v) => { kept[k] = v; }, removeItem: (/** @type {string} */ k) => { delete kept[k]; } };
    assert.equal(staffOpened(storage), false);
    rememberStaff(true, storage);
    assert.equal(staffOpened(storage), true);
    rememberStaff(false, storage);
    assert.equal(staffOpened(storage), false);
    assert.equal(staffOpened(null), false);
    assert.doesNotThrow(() => rememberStaff(true, null));
  });

  test('there are three notes in it, in every language, and none of them gives the code away', () => {
    for (const strings of [ENGLISH, SPANISH, FRENCH]) {
      const files = strings.computer.staff.files;
      assert.equal(files.length, 3);
      for (const file of files) {
        assert.match(file.name, /\.txt$/);
        assert.ok(file.text.length > 80);
        assert.ok(!file.text.includes(STAFF_CODE));
      }
    }
  });
});

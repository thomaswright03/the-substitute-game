// Makes src/rude.js: the hashes of the words that are masked in what the microphone heard
// (src/mask.js). Run by hand, when the list changes:
//
//   node scripts/rude-hashes.mjs <the list>
//
// The list itself is deliberately NOT in this repository (the source is served to every player,
// and the point is that these words appear nowhere a screenshot could catch them). It is a
// plain text file kept by whoever maintains the game (on the owner's machine:
// ~/.substitute-mask/rude-words.txt), one entry to a line:
//
//   # a comment
//   word                    just that word
//   word|s,ed,ing           the word, and the word with each ending added (words, worded, wording)
//
// Each entry is tidied and hashed with wordKey() from src/mask.js, exactly as a heard word is,
// so accents, capitals and punctuation in the list don't matter. Only the hashes are written
// out, sorted, so the file says nothing about the order or the grouping of the list.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) {
  console.error('usage: node scripts/rude-hashes.mjs <the list>');
  process.exit(1);
}
// (the game's own module makes the keys; it reads the list that is there now, which is fine)
const { wordKey } = await import('../src/mask.js');
const words = new Set();
for (const raw of (await readFile(source, 'utf8')).split('\n')) {
  const line = raw.replace(/#.*/, '').trim();
  if (!line) continue;
  const [base, endings = ''] = line.split('|');
  words.add(base.trim());
  for (const ending of endings.split(',').map((e) => e.trim()).filter(Boolean)) words.add(base.trim() + ending);
}
const keys = [...new Set([...words].map((word) => wordKey(word)))].sort();
const lines = [];
for (let i = 0; i < keys.length; i += 9) lines.push("  '" + keys.slice(i, i + 9).join(' ') + (i + 9 < keys.length ? " '" : "'"));
const out = `// Made by scripts/rude-hashes.mjs: do not edit by hand. The hashes of the words src/mask.js
// masks in what the microphone heard (${keys.length} of them). The words themselves are not in the
// repository: see that script.
export const RUDE = [
${lines.join(',\n')},
].join('');
`;
await writeFile(fileURLToPath(new URL('../src/rude.js', import.meta.url)), out);
console.log(`${words.size} words, ${keys.length} hashes written to src/rude.js`);

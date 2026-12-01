// Fetches the speech models the desktop application listens with (src/listen-local.js) into
// desktop/speech/, where desktop/main.mjs serves them to the page from. They are too big for the
// repository (about 40 MB a language), so this is run once after cloning:
//
//   npm run desktop:model            every language listed below
//   npm run desktop:model -- en      just those named
//
// Each is a Vosk "small" model from https://alphacephei.com/vosk/models (Apache-2.0), checked
// against the SHA-256 written here and repacked the way the recogniser reads it: a gzipped tar
// of one folder called `model`. A model already fetched is left alone.
//
// Another language: add its model's name and checksum here, and its everyday words to
// src/vocabulary.js (the file is named vosk-model-small-<language>-..., which is how the
// application knows whose it is).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../desktop/speech/', import.meta.url));
const SOURCE = 'https://alphacephei.com/vosk/models/';
/** @type {Record<string, {name: string, sha256: string}>} */
const MODELS = {
  en: { name: 'vosk-model-small-en-us-0.15', sha256: '30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498' },
};

/** @param {string} language */
async function fetchModel(language) {
  const model = MODELS[language];
  if (!model) throw new Error(`No speech model is listed for "${language}" (there are: ${Object.keys(MODELS).join(', ')})`);
  const packed = join(OUT, model.name + '.tar.gz');
  if (existsSync(packed)) {
    console.log(`${model.name}: already in desktop/speech/`);
    return;
  }
  console.log(`${model.name}: fetching from ${SOURCE}`);
  const response = await fetch(SOURCE + model.name + '.zip');
  if (!response.ok) throw new Error(`${model.name}: ${response.status} ${response.statusText}`);
  const zip = Buffer.from(await response.arrayBuffer());
  const sum = createHash('sha256').update(zip).digest('hex');
  if (sum !== model.sha256) throw new Error(`${model.name}: the download is not the file expected (SHA-256 ${sum})`);
  const work = await mkdtemp(join(tmpdir(), 'substitute-model-'));
  try {
    const zipPath = join(work, 'model.zip');
    await writeFile(zipPath, zip);
    // (unzip where there is one; the tar that comes with macOS and Windows reads zip files too)
    try {
      execFileSync('unzip', ['-q', zipPath, '-d', work], { stdio: 'ignore' });
    } catch {
      execFileSync('tar', ['-xf', zipPath, '-C', work]);
    }
    await rm(zipPath);
    const [folder] = await readdir(work);
    if (!folder || !existsSync(join(work, folder, 'am', 'final.mdl'))) throw new Error(`${model.name}: not a Vosk model inside`);
    await rename(join(work, folder), join(work, 'model'));
    await mkdir(OUT, { recursive: true });
    execFileSync('tar', ['-czf', packed, '-C', work, 'model']);
    console.log(`${model.name}: ${((await readFile(packed)).length / 1048576).toFixed(1)} MB in desktop/speech/`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

const wanted = process.argv.slice(2);
for (const language of wanted.length ? wanted : Object.keys(MODELS)) await fetchModel(language);

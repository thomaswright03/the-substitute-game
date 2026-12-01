// Packages the game as a desktop application: the built site, the Electron shell around it
// (desktop/), the recogniser that hears the teacher and its speech models, and the Steam binding.
//
//   npm run desktop:build                               for this machine
//   npm run desktop:build -- --platform win32 --arch x64   for Windows (from any machine)
//   npm run desktop:build -- --steam-app-id 480         ...with Steam switched on, for that app
//
// The result is a folder under _desktop/ ("The Substitute-win32-x64", "The Substitute-darwin-arm64")
// that runs as it is and is what gets uploaded to Steam as a depot. Nothing is signed: see the
// README for what a release needs on each system.
//
// Packaging for a system other than this one fetches that system's Electron (about 115 MB, from
// Electron's releases on GitHub) the first time.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = join(ROOT, '_desktop');
const STAGE = join(OUT, 'app');

function parseArgs(argv) {
  const opts = { platform: process.platform, arch: process.arch, steamAppId: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--platform') opts.platform = argv[++i];
    else if (argv[i] === '--arch') opts.arch = argv[++i];
    else if (argv[i] === '--steam-app-id') opts.steamAppId = Number(argv[++i]);
    else throw new Error('Unknown option: ' + argv[i]);
  }
  if (!['win32', 'darwin', 'linux'].includes(opts.platform)) throw new Error('--platform: win32, darwin or linux');
  if (!['x64', 'arm64'].includes(opts.arch)) throw new Error('--arch: x64 or arm64');
  if (opts.steamAppId !== null && !(Number.isInteger(opts.steamAppId) && opts.steamAppId > 0)) throw new Error('--steam-app-id: a number');
  return opts;
}
const { platform, arch, steamAppId } = parseArgs(process.argv.slice(2));
const node = (...args) => execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));

// the speech models: fetched if they are not there yet
node('scripts/desktop-model.mjs');
const models = (await readdir(join(ROOT, 'desktop/speech'))).filter((file) => file.endsWith('.tar.gz'));
if (!models.length) throw new Error('No speech model in desktop/speech/');

await rm(STAGE, { recursive: true, force: true });
await mkdir(STAGE, { recursive: true });

// the game: the same site the web is given
node('scripts/build-site.mjs', join(STAGE, 'site'));

// the shell
for (const file of ['main.mjs', 'preload.cjs', 'steam.mjs']) await cp(join(ROOT, 'desktop', file), join(STAGE, file));
const config = await json(join(ROOT, 'desktop/config.json'));
if (steamAppId !== null) config.steamAppId = steamAppId;
await writeFile(join(STAGE, 'config.json'), JSON.stringify(config, null, 2) + '\n');

// the recogniser and its models
await mkdir(join(STAGE, 'speech'));
await cp(join(ROOT, 'node_modules/vosk-browser/dist/vosk.js'), join(STAGE, 'speech/vosk.js'));
for (const model of models) await cp(join(ROOT, 'desktop/speech', model), join(STAGE, 'speech', model));

// the Steam binding, with the libraries of the system being packaged for and no other
const steamworks = join(STAGE, 'node_modules/steamworks.js');
await cp(join(ROOT, 'node_modules/steamworks.js'), steamworks, { recursive: true });
const keep = { win32: 'win64', darwin: 'osx', linux: 'linux64' }[platform];
for (const dir of await readdir(join(steamworks, 'dist'))) {
  if (dir !== keep) await rm(join(steamworks, 'dist', dir), { recursive: true });
}

// the licences of what is shipped inside it
const notices = [];
for (const [name, dir] of [['vosk-browser', 'node_modules/vosk-browser'], ['steamworks.js', 'node_modules/steamworks.js']]) {
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].map((n) => join(ROOT, dir, n)).find((f) => existsSync(f));
  notices.push(`==== ${name} (${(await json(join(ROOT, dir, 'package.json'))).license}) ====\n\n${file ? await readFile(file, 'utf8') : 'See the package.'}\n`);
}
await writeFile(join(STAGE, 'THIRD_PARTY_NOTICES.txt'), `${await readFile(join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8')}\n\n${notices.join('\n')}`);

const pkg = await json(join(ROOT, 'package.json'));
await writeFile(join(STAGE, 'package.json'), JSON.stringify({
  name: 'the-substitute', productName: 'The Substitute', version: pkg.version, private: true, type: 'module', main: 'main.mjs',
}, null, 2) + '\n');

const [built] = await packager({
  dir: STAGE,
  out: OUT,
  name: 'The Substitute',
  executableName: platform === 'linux' ? 'the-substitute' : undefined,
  platform,
  arch,
  electronVersion: (await json(join(ROOT, 'node_modules/electron/package.json'))).version,
  appVersion: pkg.version,
  overwrite: true,
  // (plain files, not an archive: Steam sends only the files that changed between builds)
  asar: false,
  prune: false,
  icon: join(ROOT, 'desktop/icons', { darwin: 'icon.icns', win32: 'icon.ico', linux: 'icon.png' }[platform]),
  appBundleId: 'com.thesubstitute.game',
  appCategoryType: 'public.app-category.simulation-games',
  appCopyright: 'The Substitute',
  extendInfo: {
    // what macOS shows when it asks the player for the microphone
    NSMicrophoneUsageDescription: 'The class hears what you say: you take attendance and talk to the students with your voice. Nothing you say leaves this computer.',
  },
  win32metadata: { CompanyName: 'The Substitute', FileDescription: 'The Substitute', ProductName: 'The Substitute' },
});
// macOS on Apple silicon runs nothing unsigned: an ad-hoc signature (no certificate, this
// machine only) so that the build can be tried here. A release is signed and notarised properly.
if (platform === 'darwin' && process.platform === 'darwin') {
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', join(built, 'The Substitute.app')], { stdio: 'inherit' });
}
console.log(`Packaged ${built.replace(ROOT + '/', '')}${config.steamAppId ? ` (Steam app ${config.steamAppId})` : ' (Steam off)'}`);

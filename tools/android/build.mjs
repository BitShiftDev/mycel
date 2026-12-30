// Baut das Android-Paket nach release/. Braucht den Build der Oberfläche (`npm run build:renderer`).
//
// Aufruf: node tools/android/build.mjs [--debug] [--abi arm64-v8a,x86_64] [--out <Datei>]
//
// Unterschrieben wird mit dem Schlüssel aus MYCEL_ANDROID_KEYSTORE, MYCEL_ANDROID_KEY_ALIAS und
// MYCEL_ANDROID_KEYSTORE_PASSWORD, sonst mit einem Testschlüssel. Android installiert ein Update nur
// über eine App mit demselben Schlüssel.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGit } from './build-git.mjs';
import { bundleHost } from './bundle-host.mjs';
import { sdk } from './sdk.mjs';
import { versionCodeOf } from './version-code.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const app = join(root, 'apps/android');
const work = join(root, 'dist/android');

/** Setzt den Unterbau vor die Oberfläche; `Site.java` ersetzt den Platzhalter beim Ausliefern. */
export async function buildSite(target) {
  const renderer = join(root, 'dist/desktop-renderer/browser');
  if (!existsSync(join(renderer, 'index.html'))) {
    throw new Error('dist/desktop-renderer fehlt. Vorher `npm run build:renderer` ausführen.');
  }
  rmSync(target, { recursive: true, force: true });
  cpSync(renderer, target, { recursive: true });
  await bundleHost(join(target, 'host.js'));
  const page = join(target, 'index.html');
  const html = readFileSync(page, 'utf8');
  const script = '<script src="host.js" data-token="%MYCEL_TOKEN%"></script>';
  const changed = html.replace(/<base [^>]*>/, (base) => `${base}\n    ${script}`);
  if (changed === html) throw new Error('index.html hat kein <base> mehr.');
  writeFileSync(page, changed);
}

/** @returns {{ file: string, alias: string, password: string }} */
function signingKey() {
  const file = process.env['MYCEL_ANDROID_KEYSTORE'];
  if (file) {
    const alias = process.env['MYCEL_ANDROID_KEY_ALIAS'] ?? 'mycel';
    const password = process.env['MYCEL_ANDROID_KEYSTORE_PASSWORD'];
    if (!password) throw new Error('MYCEL_ANDROID_KEYSTORE_PASSWORD fehlt.');
    return { file, alias, password };
  }
  const test = {
    file: join(homedir(), '.android/mycel-test.jks'),
    alias: 'test',
    password: 'mycel-test',
  };
  if (!existsSync(test.file)) {
    mkdirSync(dirname(test.file), { recursive: true });
    execFileSync(
      'keytool',
      ['-genkeypair', '-keystore', test.file, '-storepass', test.password, '-alias', test.alias]
        .concat(['-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000'])
        .concat(['-dname', 'CN=Mycel Test']),
      { stdio: 'pipe' },
    );
  }
  console.log('Unterschrieben mit dem Testschlüssel, nicht zum Veröffentlichen.');
  return test;
}

/** @param {{ isDebug: boolean, abis: string[], out: string }} options */
async function buildPackage({ isDebug, abis, out }) {
  const { platform, tool } = sdk();
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  /** @param {string} command @param {string[]} args @param {object} [options] */
  const run = (command, args, options = {}) =>
    execFileSync(command, args, { stdio: ['ignore', 'pipe', 'inherit'], ...options });

  rmSync(work, { recursive: true, force: true });
  mkdirSync(join(work, 'classes'), { recursive: true });
  await buildSite(join(work, 'assets/www'));

  const linked = join(work, 'linked.apk');
  run(tool('aapt2'), ['compile', '--dir', join(app, 'res'), '-o', join(work, 'res.zip')]);
  run(tool('aapt2'), [
    ...['link', '-I', platform, '--manifest', join(app, 'AndroidManifest.xml')],
    ...['--version-name', version, '--version-code', String(versionCodeOf(version))],
    ...['--java', join(work, 'java'), '-A', join(work, 'assets'), '-o', linked],
    ...(isDebug ? ['--debug-mode'] : []),
    join(work, 'res.zip'),
  ]);

  const sources = [join(app, 'java'), join(work, 'java')].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.java'))
      .map((name) => join(folder, name)),
  );
  run('javac', ['--release', '17', '-cp', platform, '-d', join(work, 'classes'), ...sources]);
  const classes = readdirSync(join(work, 'classes'), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.class'))
    .map((name) => join(work, 'classes', name));
  run(tool('d8'), [
    ...['--release', '--lib', platform, '--min-api', '30', '--output', work],
    ...classes,
  ]);
  run('zip', ['-q', linked, 'classes.dex'], { cwd: work });

  for (const abi of abis) {
    const built = buildGit(abi);
    mkdirSync(join(work, 'lib', abi), { recursive: true });
    for (const name of ['libgit.so', 'libgit-remote-http.so']) {
      copyFileSync(join(built, name), join(work, 'lib', abi, name));
    }
    cpSync(join(built, 'licenses'), join(work, 'assets/licenses'), { recursive: true });
  }
  run('zip', ['-q', '-r', linked, 'lib', 'assets/licenses'], { cwd: work });

  const aligned = join(work, 'aligned.apk');
  run(tool('zipalign'), ['-f', '-P', '16', '4', linked, aligned]);
  const key = signingKey();
  mkdirSync(dirname(out), { recursive: true });
  run(
    tool('apksigner'),
    [
      ...['sign', '--ks', key.file, '--ks-key-alias', key.alias],
      ...['--ks-pass', 'env:MYCEL_KEY_PASSWORD', '--out', out, aligned],
    ],
    { env: { ...process.env, MYCEL_KEY_PASSWORD: key.password } },
  );
  rmSync(`${out}.idsig`, { force: true });
  console.log(`${out} (Version ${version}, Nummer ${versionCodeOf(version)})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  await buildPackage({
    isDebug: args.includes('--debug'),
    // Alle Handys mit Android 11 und genug Leistung für Mycel haben 64-Bit-ARM.
    abis: (valueOf('--abi') ?? 'arm64-v8a').split(','),
    out: resolve(valueOf('--out') ?? join(root, `release/Mycel-${version}-android.apk`)),
  });
}

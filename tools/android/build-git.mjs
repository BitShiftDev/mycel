// Übersetzt Git für Android, mit curl und Mbed TLS für HTTPS. Android bringt kein Git mit, und die
// App braucht dasselbe wie der Desktop: `libs/host/src/sync` ruft es als Programm auf.
//
// Alle Quellen sind mit Prüfsumme festgelegt. Git steht unter der GPL 2: Jedes Release muss die
// Quellen mitliefern (`--sources`), siehe docs/android.md.
//
// Aufruf: node tools/android/build-git.mjs [--abi arm64-v8a|x86_64] [--sources <Ordner>]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ndk } from './sdk.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const cache = join(root, '.cache/android');
const API = 30;

/** Rechner-Namen der Architekturen; `x86_64` ist nur für Emulatoren. */
export const ABIS = { 'arm64-v8a': 'aarch64-linux-android', x86_64: 'x86_64-linux-android' };

const SOURCES = [
  {
    name: 'git-2.56.1',
    url: 'https://mirrors.edge.kernel.org/pub/software/scm/git/git-2.56.1.tar.xz',
    sha256: 'f0b0bf89264b9bd2e1c640363e7529643989da76281600473c50745cd34a607f',
    license: 'COPYING',
  },
  {
    name: 'curl-8.24.0',
    url: 'https://curl.se/download/curl-8.24.0.tar.xz',
    sha256: 'fc2186817a3966cc99567da5d7284bcd5ed0538d654a634f666ebeeeebe4b174',
    license: 'COPYING',
  },
  {
    name: 'mbedtls-3.6.7',
    url: 'https://deb.debian.org/debian/pool/main/m/mbedtls/mbedtls_3.6.7.orig.tar.bz2',
    sha256: 'a7e8bcbec0e6f761b4af24f25677626b35f762f68eef79c08677a363212d11f6',
    license: 'LICENSE',
  },
];

/** @param {typeof SOURCES[number]} source */
const archiveOf = ({ url }) => join(cache, 'sources', url.slice(url.lastIndexOf('/') + 1));

/** @param {typeof SOURCES[number]} source */
function download(source) {
  const archive = archiveOf(source);
  mkdirSync(join(cache, 'sources'), { recursive: true });
  if (!existsSync(archive)) {
    // curl statt `fetch`: Es beachtet Proxy und Zertifikate des Rechners.
    const partial = `${archive}.part`;
    execFileSync('curl', ['-fsSL', '--retry', '3', '-o', partial, source.url]);
    renameSync(partial, archive);
  }
  const actual = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (actual !== source.sha256) {
    rmSync(archive);
    throw new Error(`Prüfsumme von ${source.url} stimmt nicht: ${actual}`);
  }
  return archive;
}

/** Wechselt, sobald sich etwas an Quellen oder Anleitung ändert; dann gilt der alte Bau nicht mehr. */
function fingerprint() {
  const hash = createHash('sha256');
  for (const file of ['build-git.mjs', 'android-compat.h']) {
    hash.update(readFileSync(join(root, 'tools/android', file)));
  }
  return hash.digest('hex').slice(0, 16);
}

/**
 * Baut Git für eine Architektur, wenn es noch nicht im Cache liegt.
 *
 * @param {keyof typeof ABIS} abi
 * @returns {string} Ordner mit `libgit.so` und `libgit-remote-http.so`. Den Namen verlangt Android:
 * Nur so benannte Dateien packt es aus, und nur ausgepackte lassen sich starten.
 */
export function buildGit(abi) {
  const target = join(cache, `git-${fingerprint()}`, abi);
  if (existsSync(join(target, 'libgit-remote-http.so'))) return target;

  const work = join(cache, 'work', abi);
  const log = join(cache, `build-${abi}.log`);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  writeFileSync(log, '');
  for (const source of SOURCES) execFileSync('tar', ['xf', download(source), '-C', work]);

  const triple = ABIS[abi];
  const tools = join(ndk(), 'toolchains/llvm/prebuilt/linux-x86_64/bin');
  const prefix = join(work, 'prefix');
  const jobs = `-j${availableParallelism()}`;
  // 16-KB-Seiten verlangen neue Geräte mit Android 15.
  const LDFLAGS = '-Wl,--gc-sections -Wl,-z,max-page-size=16384 -pie';
  const CFLAGS = '-Os -ffunction-sections -fdata-sections -fPIE';
  const compiler = {
    CC: join(tools, `${triple}${API}-clang`),
    AR: join(tools, 'llvm-ar'),
    RANLIB: join(tools, 'llvm-ranlib'),
  };
  /** @param {string} folder @param {string} command @param {string[]} args @param {object} [env] */
  const run = (folder, command, args, env = {}) => {
    try {
      const output = execFileSync(command, args, {
        cwd: join(work, folder),
        env: { ...process.env, ...env },
        maxBuffer: 256 * 1024 * 1024,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      writeFileSync(log, output, { flag: 'a' });
    } catch (error) {
      const { stdout = '', stderr = '' } = /** @type {any} */ (error);
      writeFileSync(log, `${stdout}\n${stderr}`, { flag: 'a' });
      throw new Error(`${command} in ${folder} gescheitert, siehe ${log}\n${stderr.slice(-2000)}`);
    }
  };

  run('mbedtls-3.6.7', 'cmake', [
    '-S.',
    '-Bandroid',
    `-DCMAKE_TOOLCHAIN_FILE=${join(ndk(), 'build/cmake/android.toolchain.cmake')}`,
    `-DANDROID_ABI=${abi}`,
    `-DANDROID_PLATFORM=android-${API}`,
    '-DENABLE_TESTING=OFF',
    '-DENABLE_PROGRAMS=OFF',
    '-DCMAKE_BUILD_TYPE=MinSizeRel',
    `-DCMAKE_INSTALL_PREFIX=${prefix}`,
  ]);
  run('mbedtls-3.6.7', 'cmake', ['--build', 'android', '--target', 'install', jobs]);

  const disabled =
    'ldap ldaps rtsp dict telnet tftp pop3 imap smtp gopher mqtt ftp file manual docs websockets unix-sockets';
  const without = 'libpsl brotli zstd nghttp2 libidn2 libssh2 ca-bundle';
  run(
    'curl-8.24.0',
    './configure',
    [
      `--host=${triple}`,
      `--prefix=${prefix}`,
      `--with-mbedtls=${prefix}`,
      '--with-zlib',
      '--disable-shared',
      ...disabled.split(' ').map((name) => `--disable-${name}`),
      ...without.split(' ').map((name) => `--without-${name}`),
      '--with-ca-path=/system/etc/security/cacerts',
    ],
    { ...compiler, CFLAGS, LDFLAGS },
  );
  for (const folder of ['lib', 'include']) {
    run('curl-8.24.0', 'make', [jobs, '-C', folder, 'install']);
  }
  mkdirSync(join(prefix, 'bin'), { recursive: true });
  copyFileSync(join(work, 'curl-8.24.0/curl-config'), join(prefix, 'bin/curl-config'));

  // Hooks und Anmeldehilfen startet Git über die Shell; die von Android liegt woanders. `SHELL_PATH`
  // als Schalter gälte auch für den Bau auf diesem Rechner.
  const makefile = join(work, 'git-2.56.1/Makefile');
  const original = readFileSync(makefile, 'utf8');
  const patched = original.replace(
    "-DSHELL_PATH='$(SHELL_PATH_CQ_SQ)'",
    `-DSHELL_PATH='"/system/bin/sh"'`,
  );
  if (patched === original) throw new Error('SHELL_PATH steht im Makefile von Git jetzt anders.');
  writeFileSync(makefile, patched);
  const missing =
    'RUST GETTEXT PERL PYTHON TCLTK EXPAT OPENSSL ICONV GECOS_IN_PWENT INSTALL_HARDLINKS';
  run('git-2.56.1', 'make', [
    jobs,
    'uname_S=Linux',
    `uname_M=${triple}`,
    'uname_O=Android',
    'uname_R=5',
    ...missing.split(' ').map((name) => `NO_${name}=1`),
    'NO_REGEX=NeedsStartEnd',
    // Harte Links verbietet Android den Apps.
    'OBJECT_CREATION_USES_RENAMES=1',
    'CSPRNG_METHOD=arc4random',
    'HAVE_SYNC_FILE_RANGE=',
    'PTHREAD_LIBS=',
    `CC=${compiler.CC}`,
    `AR=${compiler.AR}`,
    `CFLAGS=${CFLAGS} -include ${join(root, 'tools/android/android-compat.h')}`,
    `LDFLAGS=${LDFLAGS}`,
    `CURL_CONFIG=${join(prefix, 'bin/curl-config')}`,
    `CURL_CFLAGS=-I${prefix}/include -DCURL_STATICLIB`,
    `CURL_LDFLAGS=-L${prefix}/lib -lcurl -lmbedtls -lmbedx509 -lmbedcrypto -lz`,
    'git',
    'git-remote-http',
  ]);

  const done = `${target}.part`;
  rmSync(done, { recursive: true, force: true });
  mkdirSync(join(done, 'licenses'), { recursive: true });
  for (const name of ['git', 'git-remote-http']) {
    execFileSync(join(tools, 'llvm-strip'), [
      '-o',
      join(done, `lib${name}.so`),
      join(work, 'git-2.56.1', name),
    ]);
  }
  for (const { name, license } of SOURCES) {
    copyFileSync(join(work, name, license), join(done, 'licenses', `${name}.txt`));
  }
  rmSync(target, { recursive: true, force: true });
  renameSync(done, target);
  rmSync(work, { recursive: true, force: true });
  return target;
}

/** Legt die Quellen und die Anleitung zum Bauen in einen Ordner, für das Release. */
export function copySources(folder) {
  mkdirSync(folder, { recursive: true });
  for (const source of SOURCES)
    cpSync(download(source), join(folder, archiveOf(source).split('/').at(-1)));
  for (const file of ['build-git.mjs', 'sdk.mjs', 'android-compat.h']) {
    copyFileSync(join(root, 'tools/android', file), join(folder, file));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const sources = valueOf('--sources');
  if (sources) copySources(sources);
  else {
    const chosen = valueOf('--abi');
    for (const abi of chosen ? [chosen] : Object.keys(ABIS)) console.log(buildGit(abi));
  }
}

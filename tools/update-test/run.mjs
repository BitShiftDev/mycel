// Prüft das Update mit zwei echten Paketen, unter Linux AppImages, unter Windows Installer: baut die
// aktuelle und eine neuere Version mit einem Wegwerf-Schlüssel, signiert die neuere wie
// `npm run release:sign` und startet Playwright. Die Tests stehen in apps/desktop-e2e/src/
// (appimage-update.e2e.ts und windows-update.e2e.ts).
// Aufruf: npm run test:update [-- <Argumente für Playwright>]   (vorher `npm run build:renderer`)
import { spawn } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { buildMain } from '../build-main.mjs';
import { MANIFEST_NAME, SIGNATURE_NAME, signManifest, updatePackages } from '../release/sign.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const workDir = join(root, '.cache/update-test');
/** Höher als jede echte Version; stabil, weil eine stabile Version keine Vorabversion annimmt. */
const NEXT_VERSION = '99.0.0';

/** @param {string} command @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', env });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve(undefined) : reject(new Error(`${args[0]} endete mit Code ${code}.`)),
    );
  });
}

/** Aufbau wie in electron-builder.yml, nur mit dem Main-Prozess, der den Testschlüssel kennt. */
async function buildPackage(version) {
  const config = parse(readFileSync(join(root, 'electron-builder.yml'), 'utf8'));
  const output = join(workDir, version);
  const configPath = join(workDir, `electron-builder-${version}.json`);
  writeFileSync(
    configPath,
    JSON.stringify({
      ...config,
      directories: { ...config.directories, output },
      extraMetadata: { version },
      files: [
        ...config.files.filter((entry) => !String(entry).startsWith('dist/desktop-main/')),
        {
          from: '.cache/update-test/main',
          to: 'dist/desktop-main',
          filter: ['main.cjs', 'icon.png'],
        },
      ],
    }),
  );
  const builder = createRequire(import.meta.url).resolve('electron-builder/cli.js');
  await run(process.execPath, [builder, '--config', configPath, '--publish', 'never']);
  const { name } = updatePackages(version).find(
    (entry) => entry.platform === process.platform && entry.arch === process.arch,
  );
  return join(output, name);
}

async function main() {
  const tests = { linux: 'appimage-update', win32: 'windows-update' }[process.platform];
  if (!tests) throw new Error('Selbst aktualisiert sich Mycel nur unter Linux und Windows.');
  if (process.platform === 'win32' && !process.env['CI']) {
    throw new Error(
      'Unter Windows installiert der Test Mycel wirklich und ersetzt eine vorhandene Installation ' +
        'samt Profil. Er läuft deshalb nur in der CI (Umgebungsvariable CI).',
    );
  }
  if (!existsSync(join(root, 'dist/desktop-renderer/browser/index.html'))) {
    throw new Error('Der Renderer fehlt. Vorher `npm run build:renderer` ausführen.');
  }
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });

  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const updateKeysFile = join(workDir, 'update-keys.json');
  const encoded = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  writeFileSync(updateKeysFile, JSON.stringify([{ name: 'test', publicKey: encoded }]));
  await buildMain({ outDir: join(workDir, 'main'), updateKeysFile });

  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  // Nacheinander: Beide laden sonst dieselben Hilfsprogramme in denselben Cache und stören sich.
  const current = await buildPackage(version);
  const next = await buildPackage(NEXT_VERSION);

  const content = readFileSync(next);
  const [entry] = updatePackages(NEXT_VERSION).filter(({ name }) => name === basename(next));
  const { bytes, signature } = signManifest(
    {
      schema: 1,
      app: 'app.mycel.desktop',
      version: NEXT_VERSION,
      channel: 'stable',
      files: [
        {
          ...entry,
          size: content.length,
          sha512: createHash('sha512').update(content).digest('hex'),
        },
      ],
    },
    privateKey,
  );
  const release = join(workDir, NEXT_VERSION);
  writeFileSync(join(release, MANIFEST_NAME), bytes);
  writeFileSync(join(release, SIGNATURE_NAME), signature);

  await run(process.execPath, [join(root, 'tools/e2e.mjs'), tests, ...process.argv.slice(2)], {
    ...process.env,
    MYCEL_UPDATE_TEST: JSON.stringify({ current, next, release, version: NEXT_VERSION }),
  });
}

await main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

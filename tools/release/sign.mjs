// Prüft einen Release-Entwurf und signiert seine Update-Datei mit dem Schlüssel auf diesem Rechner.
// Aufruf: npm run release:sign -- v0.2.0 [--key <Datei>]
//         npm run release:sign -- v0.2.0 --check   (nur prüfen, auch bei veröffentlichten Releases)
//
// Braucht die GitHub CLI (`gh`), angemeldet mit Schreibrecht. Signiert wird nur, was nachweislich
// aus package.yml und einem Commit auf main stammt.
import { spawnSync } from 'node:child_process';
import { createHash, sign, verify } from 'node:crypto';
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  ACTIVE_KEY_FILE,
  askPassphrase,
  KEY_DIR,
  openKeyFile,
  PUBLIC_KEYS_PATH,
} from './key-file.mjs';

export const REPOSITORY = 'BitShiftDev/mycel';
export const MANIFEST_NAME = 'mycel-update.json';
export const SIGNATURE_NAME = `${MANIFEST_NAME}.sig`;

/**
 * Die Pakete, die sich selbst aktualisieren können, benannt wie in electron-builder.yml. macOS fehlt
 * mit Absicht: Ohne Apple-Zertifikat installiert man dort von Hand.
 *
 * @param {string} version
 */
export function updatePackages(version) {
  return [
    { platform: 'linux', arch: 'x64', name: `Mycel-${version}-x86_64.AppImage` },
    { platform: 'linux', arch: 'arm64', name: `Mycel-${version}-arm64.AppImage` },
    { platform: 'win32', arch: 'x64', name: `Mycel-Setup-${version}-x64.exe` },
  ];
}

/** @typedef {(args: string[], stdoutPath?: string) => string} Gh */

/** @type {Gh} */
function gh(args, stdoutPath) {
  const output = stdoutPath === undefined ? 'pipe' : openSync(stdoutPath, 'w');
  try {
    const result = spawnSync('gh', args, {
      stdio: ['ignore', output, 'pipe'],
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (result.error) throw new Error(`gh lässt sich nicht starten: ${result.error.message}`);
    if (result.status !== 0) {
      throw new Error(`gh ${args.slice(0, 2).join(' ')} ist gescheitert:\n${result.stderr.trim()}`);
    }
    return result.stdout ?? '';
  } finally {
    if (typeof output === 'number') closeSync(output);
  }
}

/** @param {string} path @param {'sha256' | 'sha512'} algorithm */
async function hashFile(path, algorithm) {
  const hash = createHash(algorithm);
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/**
 * Prüft ein Release und liefert die Update-Datei dazu. Wirft bei jeder Abweichung, dann wird nichts
 * signiert.
 *
 * @param {{ tag: string, dir: string, requireDraft: boolean, gh: Gh, log?: (line: string) => void }} options
 */
export async function inspectRelease({ tag, dir, requireDraft, gh, log = () => undefined }) {
  if (!/^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(tag)) {
    throw new Error(`„${tag}“ ist kein Tag einer Version, erwartet wird etwa v0.2.0.`);
  }
  const version = tag.slice(1);

  // Entwürfe liefert die API nur in der Liste, nicht unter ihrem Tag.
  const releases = JSON.parse(gh(['api', `repos/${REPOSITORY}/releases?per_page=100`]));
  const matches = releases.filter((release) => release.tag_name === tag);
  if (matches.length !== 1) {
    throw new Error(
      matches.length === 0
        ? `Zu ${tag} gibt es kein Release. Läuft der Workflow „Paket“ noch?`
        : `Zu ${tag} gibt es ${matches.length} Releases. Lösche die überzähligen Entwürfe.`,
    );
  }
  const [release] = matches;
  if (requireDraft && !release.draft) {
    throw new Error(`${tag} ist schon veröffentlicht, daran lässt sich nichts mehr ergänzen.`);
  }

  const commit = JSON.parse(gh(['api', `repos/${REPOSITORY}/commits/${tag}`])).sha;
  const { status } = JSON.parse(gh(['api', `repos/${REPOSITORY}/compare/main...${commit}`]));
  if (status !== 'behind' && status !== 'identical') {
    throw new Error(`Der Commit ${commit} hinter ${tag} liegt nicht auf main.`);
  }
  log(`Commit ${commit} liegt auf main.`);

  /** @param {string} name */
  const download = (name) => {
    const asset = release.assets.find((candidate) => candidate.name === name);
    if (!asset) throw new Error(`Am Release fehlt ${name}.`);
    const path = join(dir, name);
    const url = `repos/${REPOSITORY}/releases/assets/${asset.id}`;
    gh(['api', url, '-H', 'Accept: application/octet-stream'], path);
    return path;
  };

  const checksums = new Map(
    readFileSync(download('SHA256SUMS.txt'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => [line.slice(66), line.slice(0, 64)]),
  );
  const files = [];
  for (const entry of updatePackages(version)) {
    log(`Lade und prüfe ${entry.name} …`);
    const path = download(entry.name);
    if ((await hashFile(path, 'sha256')) !== checksums.get(entry.name)) {
      throw new Error(`${entry.name} passt nicht zu SHA256SUMS.txt.`);
    }
    gh([
      'attestation',
      'verify',
      path,
      '--repo',
      REPOSITORY,
      '--signer-workflow',
      `${REPOSITORY}/.github/workflows/package.yml`,
      '--source-ref',
      `refs/tags/${tag}`,
      '--source-digest',
      commit,
      '--deny-self-hosted-runners',
    ]);
    files.push({
      ...entry,
      size: statSync(path).size,
      sha512: await hashFile(path, 'sha512'),
    });
  }
  return {
    schema: 1,
    app: 'app.mycel.desktop',
    version,
    channel: version.includes('-') ? 'beta' : 'stable',
    files,
  };
}

/**
 * @param {object} manifest
 * @param {import('node:crypto').KeyObject} privateKey
 */
export function signManifest(manifest, privateKey) {
  const bytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  return { bytes, signature: `${sign(null, bytes, privateKey).toString('base64')}\n` };
}

/**
 * Drei Versuche, damit ein Tippfehler nicht alles noch einmal lädt.
 *
 * @param {Parameters<typeof openKeyFile>[0]} keyFile
 * @param {string} question
 */
async function unlockKey(keyFile, question) {
  for (let attempt = 1; ; attempt++) {
    const passphrase = await askPassphrase(question);
    try {
      return openKeyFile(keyFile, passphrase);
    } catch (error) {
      if (attempt === 3) throw error;
      console.log(error.message);
    }
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { key: { type: 'string' }, check: { type: 'boolean', default: false } },
  });
  if (positionals.length !== 1) {
    throw new Error('Aufruf: npm run release:sign -- <Tag> [--check] [--key <Datei>]');
  }
  const [tag] = positionals;

  // Vor dem Download, damit ein falscher Schlüssel nicht erst nach 400 MB auffällt.
  let keyFile = null;
  if (!values.check) {
    const path = values.key ?? join(KEY_DIR, ACTIVE_KEY_FILE);
    if (!existsSync(path)) {
      throw new Error(`Den Schlüssel ${path} gibt es nicht (npm run release:keys).`);
    }
    keyFile = JSON.parse(readFileSync(path, 'utf8'));
    const known = JSON.parse(readFileSync(PUBLIC_KEYS_PATH, 'utf8'));
    if (!known.some(({ publicKey }) => publicKey === keyFile.publicKey)) {
      throw new Error(`Die App kennt den Schlüssel in ${path} nicht (update-keys.json).`);
    }
  }

  const dir = mkdtempSync(join(tmpdir(), 'mycel-release-'));
  try {
    const manifest = await inspectRelease({
      tag,
      dir,
      requireDraft: !values.check,
      gh,
      log: console.log,
    });
    console.log('Herkunftsnachweis und Prüfsummen stimmen.');
    if (!keyFile) return;

    const privateKey = await unlockKey(keyFile, `Passphrase zum Signieren von ${tag}: `);
    const { bytes, signature } = signManifest(manifest, privateKey);
    const publicKey = {
      key: Buffer.from(keyFile.publicKey, 'base64'),
      format: /** @type {const} */ ('der'),
      type: /** @type {const} */ ('spki'),
    };
    if (!verify(null, bytes, publicKey, Buffer.from(signature, 'base64'))) {
      throw new Error('Die eben erzeugte Signatur ist ungültig, es wurde nichts hochgeladen.');
    }
    const paths = [join(dir, MANIFEST_NAME), join(dir, SIGNATURE_NAME)];
    writeFileSync(paths[0], bytes);
    writeFileSync(paths[1], signature);
    gh(['release', 'upload', tag, ...paths, '--repo', REPOSITORY, '--clobber']);
    console.log(`${tag} ist signiert. Du kannst den Entwurf jetzt veröffentlichen.`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

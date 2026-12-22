// Erzeugt einmalig die zwei Schlüssel für signierte Updates und trägt ihre öffentlichen Teile in
// die App ein. Aufruf: npm run release:keys [-- --out <Ordner>]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  ACTIVE_KEY_FILE,
  askPassphrase,
  createKeyFile,
  KEY_DIR,
  MIN_PASSPHRASE_LENGTH,
  PUBLIC_KEYS_PATH,
  RESERVE_KEY_FILE,
} from './key-file.mjs';

/**
 * Schreibt beide Schlüsseldateien und die Liste der öffentlichen Schlüssel. Überschreibt nichts: Ein
 * ersetzter Schlüssel schnitte jede installierte Version von Updates ab.
 *
 * @param {{ dir: string, publicKeysPath: string, passphrases: { active: string, reserve: string } }} options
 */
export function writeKeys({ dir, publicKeysPath, passphrases }) {
  const targets = [
    { path: join(dir, ACTIVE_KEY_FILE), key: createKeyFile('aktiv', passphrases.active) },
    { path: join(dir, RESERVE_KEY_FILE), key: createKeyFile('reserve', passphrases.reserve) },
  ];
  assertNoKeys({ dir, publicKeysPath });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const { path, key } of targets) {
    writeFileSync(path, `${JSON.stringify(key, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  }
  const publicKeys = targets.map(({ key }) => ({ name: key.name, publicKey: key.publicKey }));
  writeFileSync(publicKeysPath, `${JSON.stringify(publicKeys, null, 2)}\n`);
  return { active: targets[0].path, reserve: targets[1].path, publicKeys };
}

/** @param {{ dir: string, publicKeysPath: string }} options */
export function assertNoKeys({ dir, publicKeysPath }) {
  if (JSON.parse(readFileSync(publicKeysPath, 'utf8')).length > 0) {
    throw new Error(`In ${publicKeysPath} stehen schon Schlüssel. Es ist nichts zu tun.`);
  }
  for (const name of [ACTIVE_KEY_FILE, RESERVE_KEY_FILE]) {
    const path = join(dir, name);
    if (existsSync(path)) throw new Error(`${path} gibt es schon und wird nicht überschrieben.`);
  }
}

/** @param {string} label */
async function choosePassphrase(label) {
  for (;;) {
    const passphrase = await askPassphrase(`Passphrase für den ${label}: `);
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      console.log(`Bitte mindestens ${MIN_PASSPHRASE_LENGTH} Zeichen.`);
    } else if ((await askPassphrase('Noch einmal: ')) !== passphrase) {
      console.log('Die Eingaben unterscheiden sich.');
    } else {
      return passphrase;
    }
  }
}

async function main() {
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  const target = { dir: resolve(values.out ?? KEY_DIR), publicKeysPath: PUBLIC_KEYS_PATH };
  assertNoKeys(target);
  console.log('Lege zwei Passphrasen fest und bewahre sie in deinem Passwortmanager auf.\n');
  const passphrases = {
    active: await choosePassphrase('aktiven Schlüssel'),
    reserve: await choosePassphrase('Reserveschlüssel'),
  };
  const { active, reserve, publicKeys } = writeKeys({ ...target, passphrases });
  console.log(`
Aktiver Schlüssel: ${active}
Reserveschlüssel:  ${reserve}

Öffentliche Schlüssel, eingetragen in update-keys.json:
${publicKeys.map(({ name, publicKey }) => `  ${name.padEnd(8)} ${publicKey}`).join('\n')}

So geht es weiter:
  1. Verschiebe den Reserveschlüssel auf einen USB-Stick oder ein anderes Medium, das nicht am
     Rechner bleibt.
  2. Sichere den aktiven Schlüssel ein zweites Mal. Gehen beide verloren, erreicht kein Update mehr
     die installierten Versionen.
  3. Committe update-keys.json. Die Schlüsseldateien selbst gehören nie ins Repository.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

// Schlüsseldatei für die Signatur der Updates: Ed25519-Schlüssel, der private Teil mit einer
// Passphrase verschlüsselt. Er bleibt auf dem Rechner des Herausgebers und gehört weder ins
// Repository noch zu GitHub.
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  scryptSync,
} from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

export const KEY_DIR = join(homedir(), '.config', 'mycel-release');
export const ACTIVE_KEY_FILE = 'update-key.json';
export const RESERVE_KEY_FILE = 'update-key-reserve.json';

/** Die öffentlichen Schlüssel, die in die App eingebaut werden (`update-signature.ts`). */
export const PUBLIC_KEYS_PATH = fileURLToPath(
  new URL('../../apps/desktop-main/src/app-update/update-keys.json', import.meta.url),
);

export const MIN_PASSPHRASE_LENGTH = 12;

// Rund eine halbe Sekunde und 128 MB je Versuch: Das bremst das Raten an einer gestohlenen Datei.
const SCRYPT = { N: 2 ** 17, r: 8, p: 1 };

/** @param {string} passphrase @param {Buffer} salt @param {{ N: number, r: number, p: number }} cost */
function deriveKey(passphrase, salt, { N, r, p }) {
  return scryptSync(passphrase.normalize('NFC'), salt, 32, { N, r, p, maxmem: 256 * N * r });
}

/**
 * Erzeugt ein Schlüsselpaar als Inhalt der Schlüsseldatei.
 *
 * @param {string} name
 * @param {string} passphrase
 */
export function createKeyFile(name, passphrase) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(passphrase, salt, SCRYPT), iv);
  const encrypted = Buffer.concat([
    cipher.update(privateKey.export({ format: 'der', type: 'pkcs8' })),
    cipher.final(),
  ]);
  return {
    name,
    publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    encryption: {
      kdf: 'scrypt',
      ...SCRYPT,
      salt: salt.toString('base64'),
      cipher: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
    },
    privateKey: encrypted.toString('base64'),
  };
}

/**
 * Öffnet den privaten Schlüssel.
 *
 * @param {ReturnType<typeof createKeyFile>} file
 * @param {string} passphrase
 */
export function openKeyFile(file, passphrase) {
  const { encryption } = file;
  const key = deriveKey(passphrase, Buffer.from(encryption.salt, 'base64'), encryption);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(encryption.iv, 'base64'), {
    authTagLength: 16,
  });
  decipher.setAuthTag(Buffer.from(encryption.tag, 'base64'));
  let der;
  try {
    der = Buffer.concat([
      decipher.update(Buffer.from(file.privateKey, 'base64')),
      decipher.final(),
    ]);
  } catch {
    throw new Error('Die Passphrase ist falsch oder die Schlüsseldatei beschädigt.');
  }
  const privateKey = createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  const publicKey = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
  if (publicKey.toString('base64') !== file.publicKey) {
    throw new Error('Öffentlicher und privater Teil der Schlüsseldatei passen nicht zusammen.');
  }
  return privateKey;
}

/**
 * Fragt im Terminal nach einer Passphrase, ohne sie anzuzeigen.
 *
 * @param {string} question
 */
export async function askPassphrase(question) {
  if (!process.stdin.isTTY) {
    throw new Error('Die Passphrase lässt sich nur in einem Terminal eingeben.');
  }
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const prompt = createInterface({ input: process.stdin, output: silent, terminal: true });
  prompt.on('SIGINT', () => {
    process.stdout.write('\n');
    process.exit(130);
  });
  // Erst jetzt fragen: `createInterface` hat das Echo des Terminals schon abgeschaltet.
  process.stdout.write(question);
  try {
    return await prompt.question('');
  } finally {
    prompt.close();
    process.stdout.write('\n');
  }
}

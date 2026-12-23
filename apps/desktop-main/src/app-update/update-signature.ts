import { t } from '@mycel/i18n';
import { parseUpdateManifest, UpdateRejected, type UpdateManifest } from '@mycel/core';
import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import updateKeys from './update-keys.json';

/** Ein öffentlicher Schlüssel in `update-keys.json`, geschrieben von `npm run release:keys`. */
export interface UpdateKey {
  readonly name: string;
  /** SPKI im DER-Format, als Base64. */
  readonly publicKey: string;
}

/**
 * Die Schlüssel, denen diese Version von Mycel vertraut: der aktive und der Reserveschlüssel. Sie
 * sind fest eingebaut und lassen sich im fertigen Paket weder per Umgebungsvariable noch per Datei
 * im Profil austauschen. Ist die Liste leer, gilt keine Signatur.
 */
export const UPDATE_KEYS: readonly UpdateKey[] = updateKeys;

/** Base64 von genau 64 Bytes, der Länge einer Ed25519-Signatur. */
const SIGNATURE_PATTERN = /^[0-9A-Za-z+/]{86}==\n?$/;

function publicKeyOf(key: UpdateKey): KeyObject {
  const object = createPublicKey({
    key: Buffer.from(key.publicKey, 'base64'),
    format: 'der',
    type: 'spki',
  });
  // `verify` nähme sonst auch andere Verfahren an, etwa RSA.
  if (object.asymmetricKeyType !== 'ed25519') {
    throw new Error(t('updates.wrongKey', { name: key.name }));
  }
  return object;
}

/**
 * Liest eine Update-Datei, wenn einer der Schlüssel genau diese Bytes signiert hat. Der Inhalt
 * bleibt bis dahin ungelesen, damit kein fremder Text den Parser erreicht.
 * @throws UpdateRejected
 */
export function readSignedManifest(
  bytes: Uint8Array,
  signature: Uint8Array,
  keys: readonly UpdateKey[],
): UpdateManifest {
  const encoded = Buffer.from(signature).toString('latin1');
  if (!SIGNATURE_PATTERN.test(encoded)) throw new UpdateRejected('signature');
  const raw = Buffer.from(encoded, 'base64');
  if (!keys.some((key) => verify(null, bytes, publicKeyOf(key), raw))) {
    throw new UpdateRejected('signature');
  }
  return parseUpdateManifest(Buffer.from(bytes).toString('utf8'));
}

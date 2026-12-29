import { Buffer } from 'buffer';
import nacl from 'tweetnacl';

export const randomUUID = (): string => crypto.randomUUID();

/** Kopf eines Ed25519-Schlüssels im Format SPKI; dahinter stehen die 32 Bytes des Schlüssels. */
const ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

interface PublicKey {
  readonly asymmetricKeyType: 'ed25519' | undefined;
  readonly bytes: Uint8Array;
}

export function createPublicKey({ key }: { readonly key: Buffer }): PublicKey {
  const isEd25519 =
    key.length === ED25519_PREFIX.length + 32 &&
    key.subarray(0, ED25519_PREFIX.length).equals(ED25519_PREFIX);
  return {
    asymmetricKeyType: isEd25519 ? 'ed25519' : undefined,
    bytes: new Uint8Array(key.subarray(ED25519_PREFIX.length)),
  };
}

export function verify(
  _algorithm: null,
  data: Uint8Array,
  key: PublicKey,
  signature: Uint8Array,
): boolean {
  return nacl.sign.detached.verify(new Uint8Array(data), new Uint8Array(signature), key.bytes);
}

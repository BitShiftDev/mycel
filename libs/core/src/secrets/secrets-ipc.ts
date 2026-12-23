import { t } from '@mycel/i18n';

/**
 * Brücke zum Geheimnisspeicher im Main-Prozess (Bauplan 5, P5; Bauplan 6.2: `app.secretStorage`).
 * API-Schlüssel von Plugins gehören nicht als Klartext in den Vault, wo sie mit synchronisiert und
 * geteilt würden: Der Main-Prozess verschlüsselt sie mit dem Schlüsselbund des Systems und legt
 * sie je Vault im Profil ab.
 */
export const SECRET_CHANNELS = {
  load: 'mycel:secrets:load',
  set: 'mycel:secrets:set',
} as const;

/** Die Geheimnisse eines Vaults, entschlüsselt. */
export interface SecretSnapshot {
  /** `false`, wenn das System keinen Schlüsselbund hat; dann wird nichts gespeichert. */
  readonly persistent: boolean;
  readonly secrets: Readonly<Record<string, string>>;
}

export interface SecretWrite {
  /**
   * Absoluter Pfad des Vault-Ordners. Eigene Funktionen stellen ein Kürzel voran
   * (`kalender:/pfad`), damit ihre Geheimnisse nicht in `app.secretStorage` der Plugins stehen.
   */
  readonly vault: string;
  readonly id: string;
  /** `null` löscht das Geheimnis. */
  readonly value: string | null;
}

const SECRET_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_ID_LENGTH = 64;

/** Kleinbuchstaben, Ziffern und einzelne Bindestriche, wie `obsidian.d.ts` IDs beschreibt. */
export function isSecretId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= MAX_ID_LENGTH && SECRET_ID.test(id);
}

export function parseSecretVault(value: unknown): string {
  if (typeof value !== 'string' || value === '')
    throw new Error(t('internalErrors.vaultPathMissing'));
  return value;
}

/** Prüft die Argumente von {@link SECRET_CHANNELS.set}. */
export function parseSecretWrite(value: unknown): SecretWrite {
  const input = (value ?? {}) as Partial<Record<keyof SecretWrite, unknown>>;
  const vault = parseSecretVault(input.vault);
  if (!isSecretId(input.id)) throw new Error(t('internalErrors.invalidSecretId'));
  if (input.value !== null && typeof input.value !== 'string') {
    throw new Error(t('internalErrors.secretNotText'));
  }
  return { vault, id: input.id, value: input.value };
}

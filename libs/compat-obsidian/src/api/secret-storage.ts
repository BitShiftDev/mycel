import { isSecretId } from '@mycel/api-v2';
import { Events } from './events';

/** Wo die Geheimnisse des Vaults liegen; in der App der Schlüsselbund über den Main-Prozess. */
export interface SecretBackend {
  get(id: string): string | null;
  /** `null` löscht. Die Änderung gilt sofort, auch wenn das Speichern noch läuft. */
  set(id: string, value: string | null): void;
  ids(): string[];
}

/** Speicher nur im Arbeitsspeicher, etwa in Tests. */
export function createMemorySecretBackend(): SecretBackend {
  const secrets = new Map<string, string>();
  return {
    get: (id) => secrets.get(id) ?? null,
    set: (id, value) => {
      if (value === null) secrets.delete(id);
      else secrets.set(id, value);
    },
    ids: () => [...secrets.keys()],
  };
}

/**
 * `app.secretStorage` (Bauplan 6.2): API-Schlüssel und Passwörter von Plugins, außerhalb des
 * Vaults. Meldet `change` mit der ID.
 */
export class SecretStorage extends Events {
  readonly #backend: SecretBackend;

  constructor(backend: SecretBackend) {
    super();
    this.#backend = backend;
  }

  /** @throws wenn die ID nicht aus Kleinbuchstaben, Ziffern und Bindestrichen besteht. */
  setSecret(id: string, secret: string): void {
    if (!isSecretId(id)) {
      throw new Error(
        `Ungültige ID "${id}" für ein Geheimnis: erlaubt sind a–z, 0–9 und einzelne Bindestriche.`,
      );
    }
    this.#backend.set(id, secret);
    this.trigger('change', id);
  }

  getSecret(id: string): string | null {
    return this.#backend.get(id);
  }

  listSecrets(): string[] {
    return this.#backend.ids().sort();
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3). */
  deleteSecret(id: string): void {
    if (this.#backend.get(id) === null) return;
    this.#backend.set(id, null);
    this.trigger('change', id);
  }
}

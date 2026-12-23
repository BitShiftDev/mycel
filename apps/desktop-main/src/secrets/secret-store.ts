import { t } from '@mycel/i18n';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { SecretSnapshot, SecretWrite } from '@mycel/core';

/** Verschlüsselung mit dem Schlüsselbund des Systems, in Electron `safeStorage`. */
export interface SecretCipher {
  isAvailable(): Promise<boolean>;
  encrypt(text: string): Promise<Buffer>;
  decrypt(data: Buffer): Promise<string>;
}

/** Inhalt der Datei: je Vault-Ordner die verschlüsselten Werte in Base64. */
interface SecretFile {
  vaults: Record<string, Record<string, string>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Geheimnisse je Vault in einer Datei im Profil, nur verschlüsselt (Bauplan 6.4). Ohne
 * Schlüsselbund wird nichts geschrieben: lieber nach dem Neustart noch einmal eintragen als
 * API-Schlüssel im Klartext auf der Platte.
 */
export class SecretStore {
  /** Schreibvorgänge nacheinander, damit keiner einen neueren überschreibt. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly cipher: SecretCipher,
  ) {}

  async load(vault: string): Promise<SecretSnapshot> {
    if (!(await this.cipher.isAvailable())) return { persistent: false, secrets: {} };
    await this.queue.catch(() => {});
    const entries = Object.entries((await this.read()).vaults[vault] ?? {});
    const secrets: Record<string, string> = {};
    for (const [id, data] of entries) {
      try {
        secrets[id] = await this.cipher.decrypt(Buffer.from(data, 'base64'));
      } catch (error) {
        // Etwa nach einem Wechsel des Schlüsselbunds; der Eintrag bleibt für später erhalten.
        console.error(`Geheimnis "${id}" lässt sich nicht entschlüsseln:`, error);
      }
    }
    return { persistent: true, secrets };
  }

  set({ vault, id, value }: SecretWrite): Promise<void> {
    const write = this.queue
      .catch(() => {})
      .then(async () => {
        if (!(await this.cipher.isAvailable())) return;
        const file = await this.read();
        const entries = { ...file.vaults[vault] };
        if (value === null) delete entries[id];
        else entries[id] = (await this.cipher.encrypt(value)).toString('base64');
        file.vaults[vault] = entries;
        await this.write(file);
      });
    this.queue = write;
    return write;
  }

  private async read(): Promise<SecretFile> {
    let text: string;
    try {
      text = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { vaults: {} };
      throw error;
    }
    // Eine kaputte Datei soll auffallen, statt beim nächsten Schreiben alles zu verlieren.
    const json = JSON.parse(text) as unknown;
    if (!isRecord(json) || !isRecord(json['vaults'])) {
      throw new Error(t('files.unknownFormat', { path: this.filePath }));
    }
    return { vaults: json['vaults'] as SecretFile['vaults'] };
  }

  private async write(file: SecretFile): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await writeFile(temporary, JSON.stringify(file, null, 2), { mode: 0o600 });
    await rename(temporary, this.filePath);
  }
}

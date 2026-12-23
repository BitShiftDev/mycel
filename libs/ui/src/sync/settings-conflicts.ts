import { textComparer } from '@mycel/i18n';
import {
  parseConflictPath,
  VaultFile,
  VaultFolder,
  type OpenConflict,
  type VaultAdapter,
} from '@mycel/core';
import type { Undoable } from '../workspace/offer-undo';

/** Ordner mit Einstellungen. Das Vault-Modell übergeht sie, der Sync überträgt sie trotzdem. */
const SETTINGS_FOLDERS = ['.mycel', '.obsidian'];

export function isSettingsPath(path: string): boolean {
  return SETTINGS_FOLDERS.some((folder) => path.startsWith(`${folder}/`));
}

/** Eine Datei außerhalb des Vault-Modells; lesen lässt sie sich über den Vault trotzdem. */
async function detachedFile(adapter: VaultAdapter, path: string): Promise<VaultFile | null> {
  const stat = await adapter.stat(path).catch(() => null);
  if (stat?.type !== 'file') return null;
  const folder = new VaultFolder(path.slice(0, path.lastIndexOf('/')), null);
  return new VaultFile(path, folder, stat);
}

/** Offene Konflikte bei Einstellungen, nach denselben Regeln wie `openConflicts` für Notizen. */
export async function settingsConflicts(adapter: VaultAdapter): Promise<OpenConflict[]> {
  const conflicts: OpenConflict[] = [];
  const visit = async (folder: string): Promise<void> => {
    // Fehlt der Ordner oder lässt er sich nicht lesen, gibt es dort nichts zu entscheiden.
    const listing = await adapter.list(folder).catch(() => ({ files: [], folders: [] }));
    for (const path of listing.files) {
      const name = parseConflictPath(path);
      const copy = name && (await detachedFile(adapter, path));
      if (!copy) continue;
      const { original, device, day } = name;
      conflicts.push({ copy, original: await detachedFile(adapter, original), device, day });
    }
    await Promise.all(
      listing.folders.filter((path) => !path.endsWith('/node_modules')).map((path) => visit(path)),
    );
  };
  await Promise.all(SETTINGS_FOLDERS.map(visit));
  const compare = textComparer();
  return conflicts.sort((a, b) => compare(a.copy.path, b.copy.path));
}

function isSame(a: ArrayBuffer, b: ArrayBuffer): boolean {
  const [left, right] = [new Uint8Array(a), new Uint8Array(b)];
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

/** Wie `VaultChanges`, für Dateien außerhalb des Vault-Modells. */
export class SettingsChanges implements Undoable {
  private readonly undos: (() => Promise<string | null>)[] = [];

  constructor(private readonly adapter: VaultAdapter) {}

  get isEmpty(): boolean {
    return this.undos.length === 0;
  }

  async replace({ path }: VaultFile, data: ArrayBuffer): Promise<void> {
    const { adapter } = this;
    const before = await adapter.readBinary(path);
    this.undos.push(async () => {
      const current = await adapter.readBinary(path).catch(() => null);
      if (!current || !isSame(current, data)) return path;
      await adapter.writeBinary(path, before);
      return null;
    });
    await adapter.writeBinary(path, data);
  }

  async trash({ path }: VaultFile): Promise<void> {
    const { adapter } = this;
    const before = await adapter.readBinary(path);
    await adapter.trash(path);
    this.undos.push(async () => {
      if (await adapter.stat(path)) return path;
      await adapter.writeBinary(path, before);
      return null;
    });
  }

  async undo(): Promise<string[]> {
    const skipped: string[] = [];
    for (let undo = this.undos.pop(); undo; undo = this.undos.pop()) {
      const path = await undo();
      if (path !== null) skipped.push(path);
    }
    return skipped;
  }
}

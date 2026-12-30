import type { RecentVault } from '@mycel/core';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Wie viele Vaults die Liste höchstens merkt; ältere fallen heraus. */
const MAX_RECENT = 10;

interface RecentFile {
  readonly version: 1;
  readonly vaults: readonly RecentVault[];
}

export function isRecentVault(value: unknown): value is RecentVault {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry['path'] === 'string' &&
    entry['path'] !== '' &&
    typeof entry['name'] === 'string' &&
    typeof entry['openedAt'] === 'number'
  );
}

/**
 * Die zuletzt geöffneten Vaults, gespeichert als `vaults.json` im Profil der App und nicht im
 * Vault: Ein fremder Vault soll nicht bestimmen können, was beim nächsten Start aufgeht
 * (Bauplan 9.1, Punkt 8; Bauplan 7). Eine unlesbare Datei zählt als leere Liste und wird beim
 * nächsten Öffnen eines Vaults neu geschrieben.
 */
export class RecentVaults {
  private cache: RecentVault[] | null = null;
  private loading: Promise<RecentVault[]> | null = null;
  /** Schreibaufträge laufen nacheinander, damit zwei Öffnen kurz hintereinander nichts verlieren. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly now: () => number = Date.now,
  ) {}

  async list(): Promise<readonly RecentVault[]> {
    return [...(await this.load())];
  }

  /** Setzt den Vault an den Anfang der Liste. */
  async add(vaultPath: string, name: string): Promise<void> {
    await this.load();
    // Danach ohne weiteres `await` ändern: Zwei Aufrufe dürfen sich nicht gegenseitig überschreiben.
    const entry: RecentVault = { path: vaultPath, name, openedAt: this.now() };
    const others = (this.cache ?? []).filter((other) => other.path !== vaultPath);
    this.cache = [entry, ...others].slice(0, MAX_RECENT);
    await this.persist();
  }

  /**
   * Setzt einen entfernten Eintrag wieder ein, mit seinem alten Zeitpunkt: Die Reihenfolge bleibt,
   * wie sie war, und der Vault, der beim Start aufgeht, bleibt derselbe. Ein Eintrag, der schon
   * wieder da ist (der Vault wurde inzwischen geöffnet), wird nicht verdoppelt, sondern behält
   * den jüngeren Zeitpunkt.
   */
  async restore(entry: RecentVault): Promise<void> {
    await this.load();
    const current = this.cache ?? [];
    const existing = current.find((other) => other.path === entry.path);
    if (existing && existing.openedAt >= entry.openedAt) return;
    const others = current.filter((other) => other.path !== entry.path);
    this.cache = [...others, entry].sort((a, b) => b.openedAt - a.openedAt).slice(0, MAX_RECENT);
    await this.persist();
  }

  async forget(vaultPath: string): Promise<void> {
    await this.load();
    this.cache = (this.cache ?? []).filter((entry) => entry.path !== vaultPath);
    await this.persist();
  }

  /** Liest die Datei genau einmal, auch wenn mehrere Aufrufe gleichzeitig warten. */
  private load(): Promise<RecentVault[]> {
    this.loading ??= (async () => {
      try {
        const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as Partial<RecentFile>;
        this.cache ??= Array.isArray(parsed.vaults) ? parsed.vaults.filter(isRecentVault) : [];
      } catch {
        this.cache ??= [];
      }
      return this.cache;
    })();
    return this.loading.then(() => this.cache ?? []);
  }

  /** Schreibt über eine Hilfsdatei, damit ein Absturz die Liste nicht halb zurücklässt. */
  private persist(): Promise<void> {
    const file: RecentFile = { version: 1, vaults: this.cache ?? [] };
    const write = async (): Promise<void> => {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      const temporary = `${this.filePath}.tmp`;
      await writeFile(temporary, JSON.stringify(file, null, 2), 'utf8');
      await rename(temporary, this.filePath);
    };
    const next = this.queue.then(write, write);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

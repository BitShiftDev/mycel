import type { Vault, VaultEvent } from '@mycel/core';
import type { FoldInfo, FoldRange } from '@mycel/markdown';
import { toDisposable, type Disposable } from '../lifecycle/disposable';

/** Was der Speicher vom `localStorage` braucht; in Tests ein Objekt im Speicher. */
export interface FoldStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Höchstens so viele Notizen behalten ihre Faltung; die am längsten nicht geänderten fallen weg. */
export const FOLD_STORE_LIMIT = 1000;

export interface FoldStoreOptions {
  /** Folgt Umbenennen und Löschen; ohne Vault bleiben die Pfade, wie sie sind. */
  readonly vault?: Vault;
  /** Ohne Speicher gilt die Faltung nur bis zum Neustart. */
  readonly storage?: FoldStorage | null;
  /** Schlüssel im Speicher, je Vault einer. */
  readonly key?: string;
}

/**
 * Welche Abschnitte jeder Notiz zugeklappt sind (Bauplan 6.2, Stufe 3: `app.foldManager`).
 *
 * Die Faltung ist ein Zustand des Geräts wie die Größe der Seitenleisten, kein Inhalt: Sie steht
 * nicht im Vault, sondern im `localStorage` des Profils, ein Eintrag je Vault. So ändert Auf- und
 * Zuklappen keine Datei, die eine Synchronisation weitertragen müsste. Gelesen wird synchron, weil
 * Plugins `foldManager.load` ohne `await` rufen (die Bibliothek der täglichen Notizen).
 */
export class FoldStore implements Disposable {
  readonly #folds = new Map<string, FoldInfo>();
  readonly #storage: FoldStorage | null;
  readonly #key: string;
  readonly #subscription: Disposable | null;

  constructor(options: FoldStoreOptions = {}) {
    this.#storage = options.storage ?? null;
    this.#key = options.key ?? 'mycel.folds';
    for (const [path, info] of readStored(this.#storage, this.#key)) this.#folds.set(path, info);
    const vault = options.vault;
    this.#subscription = vault ? toDisposable(vault.on((event) => this.#follow(event))) : null;
  }

  /** Die gespeicherte Faltung einer Notiz oder `null`. */
  load(path: string): FoldInfo | null {
    return this.#folds.get(path) ?? null;
  }

  /** Merkt sich die Faltung; ohne zugeklappte Bereiche fällt der Eintrag weg. */
  save(path: string, info: FoldInfo | null): void {
    const clean = info ? normalize(info) : null;
    const had = this.#folds.delete(path);
    if (!clean || clean.folds.length === 0) {
      if (had) this.#write();
      return;
    }
    // Neu einfügen, damit die Reihenfolge der Map die zuletzt geänderten hinten führt.
    this.#folds.set(path, clean);
    for (const oldest of this.#folds.keys()) {
      if (this.#folds.size <= FOLD_STORE_LIMIT) break;
      this.#folds.delete(oldest);
    }
    this.#write();
  }

  dispose(): void {
    this.#subscription?.dispose();
  }

  #follow(event: VaultEvent): void {
    if (event.type === 'delete') {
      const removed = this.#removeUnder(event.entry.path);
      if (removed.length > 0) this.#write();
      return;
    }
    if (event.type !== 'rename') return;
    const moved = this.#removeUnder(event.oldPath);
    if (moved.length === 0) return;
    for (const [path, info] of moved) {
      this.#folds.set(event.entry.path + path.slice(event.oldPath.length), info);
    }
    this.#write();
  }

  /** Nimmt den Eintrag des Pfads und, bei einem Ordner, alle darunter heraus. */
  #removeUnder(path: string): [string, FoldInfo][] {
    const removed: [string, FoldInfo][] = [];
    for (const [key, info] of this.#folds) {
      if (key === path || key.startsWith(`${path}/`)) removed.push([key, info]);
    }
    for (const [key] of removed) this.#folds.delete(key);
    return removed;
  }

  #write(): void {
    const storage = this.#storage;
    if (!storage) return;
    try {
      if (this.#folds.size === 0) storage.removeItem(this.#key);
      else storage.setItem(this.#key, JSON.stringify(Object.fromEntries(this.#folds)));
    } catch (error) {
      // Voller oder gesperrter Speicher: Die Faltung gilt dann nur bis zum Neustart.
      console.error('Faltung ließ sich nicht speichern:', error);
    }
  }
}

function readStored(storage: FoldStorage | null, key: string): [string, FoldInfo][] {
  let raw: string | null = null;
  try {
    raw = storage?.getItem(key) ?? null;
  } catch {
    return [];
  }
  if (raw === null) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return [];
  const result: [string, FoldInfo][] = [];
  for (const [path, value] of Object.entries(data)) {
    const info = normalize(value);
    if (info && info.folds.length > 0) result.push([path, info]);
  }
  return result;
}

/**
 * Prüft die Form, die auch Plugins übergeben: ganze Zahlen, `from` vor `to`. Ungültiges fällt
 * einzeln weg; `null`, wenn es gar keine Fold-Info ist.
 */
function normalize(value: unknown): FoldInfo | null {
  if (typeof value !== 'object' || value === null) return null;
  const { folds, lines } = value as { folds?: unknown; lines?: unknown };
  if (!Array.isArray(folds) || typeof lines !== 'number' || !Number.isInteger(lines)) return null;
  const ranges: FoldRange[] = [];
  for (const fold of folds) {
    if (typeof fold !== 'object' || fold === null) continue;
    const { from, to } = fold as { from?: unknown; to?: unknown };
    if (!Number.isInteger(from) || !Number.isInteger(to)) continue;
    if ((from as number) < 0 || (to as number) <= (from as number)) continue;
    ranges.push({ from: from as number, to: to as number });
  }
  return { folds: ranges, lines };
}

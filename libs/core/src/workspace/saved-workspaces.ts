import { DEFAULT_OWN_CONFIG_DIR } from '../config/vault-config';
import { Emitter, type Unsubscribe } from '../events/emitter';
import { normalizePath } from '../vault/normalize-path';
import type { Vault } from '../vault/vault';
import type { VaultAdapter } from '../vault/vault-adapter';

export const WORKSPACES_FILE = 'workspaces.json';

/** Ein benannter Arbeitsbereich: ein Layout im Format von `.mycel/workspace.json`. */
export interface SavedWorkspace {
  readonly name: string;
  /** Zeitpunkt des Speicherns in Millisekunden. */
  readonly savedAt: number;
  /** Erst beim Laden geprüft (`WorkspaceLayout.replace`). */
  readonly layout: unknown;
}

export interface SavedWorkspacesOptions {
  /** Eigener Ordner, in den Mycel schreibt; Standard `.mycel`. */
  readonly ownDir?: string;
  /** Vault-Modell, damit gespeicherte Tabs Umbenennungen folgen. */
  readonly vault?: Vault;
  readonly now?: () => number;
  /** Fehler beim Speichern; Standard ist `console.error`. */
  readonly onError?: (error: unknown) => void;
}

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Schlüssel im Zustand eines Tabs, die einen Pfad im Vault enthalten. */
const PATH_KEYS = ['file', 'path'];

/** Kopie eines gespeicherten Layouts mit nachgezogenem Pfad; `null`, wenn nichts betroffen ist. */
export function renameLayoutPaths(layout: unknown, from: string, to: string): unknown {
  let touched = false;
  const visit = (value: unknown, inState: boolean): unknown => {
    if (Array.isArray(value)) return value.map((item) => visit(item, inState));
    if (!isRecord(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        if (inState && PATH_KEYS.includes(key) && typeof item === 'string') {
          if (item === from || item.startsWith(`${from}/`)) {
            touched = true;
            return [key, to + item.slice(from.length)];
          }
        }
        return [key, visit(item, inState || key === 'state')];
      }),
    );
  };
  const result = visit(layout, false);
  return touched ? result : null;
}

/**
 * Gespeicherte Arbeitsbereiche eines Vaults (Bauplan 5, P4: workspaces) in
 * `.mycel/workspaces.json`. Obsidians `workspaces.json` bleibt unberührt, weil Mycels
 * Layout-Format ein eigenes ist (Bauplan 7).
 *
 * Eine unlesbare Datei wird nie überschrieben: Lieber schlägt das Speichern fehl, als dass alle
 * Arbeitsbereiche verschwinden.
 */
export class SavedWorkspaces {
  private readonly entries = new Map<string, SavedWorkspace>();
  private current: string | null = null;
  private unreadable = false;
  private readonly events = new Emitter<void>();
  private readonly now: () => number;
  private readonly onError: (error: unknown) => void;
  private readonly unsubscribeVault: Unsubscribe | null;
  private writeQueue: Promise<void> = Promise.resolve();
  /** Pfad der Datei. */
  readonly path: string;

  constructor(
    private readonly adapter: VaultAdapter,
    options: SavedWorkspacesOptions = {},
  ) {
    this.path = `${normalizePath(options.ownDir ?? DEFAULT_OWN_CONFIG_DIR)}/${WORKSPACES_FILE}`;
    this.now = options.now ?? Date.now;
    this.onError =
      options.onError ??
      ((error) => console.error('Arbeitsbereiche ließen sich nicht speichern:', error));
    this.unsubscribeVault =
      options.vault?.on((event) => {
        if (event.type === 'rename') this.followRename(event.oldPath, event.entry.path);
      }) ?? null;
  }

  async load(): Promise<void> {
    try {
      if ((await this.adapter.stat(this.path))?.type !== 'file') return;
      const json: unknown = JSON.parse(await this.adapter.read(this.path));
      if (!isRecord(json) || !isRecord(json['workspaces'])) {
        throw new Error('unerwarteter Aufbau');
      }
      for (const [name, entry] of Object.entries(json['workspaces'])) {
        if (!isRecord(entry) || !isRecord(entry['layout'])) continue;
        const savedAt = entry['savedAt'];
        this.entries.set(name, {
          name,
          savedAt: typeof savedAt === 'number' ? savedAt : 0,
          layout: entry['layout'],
        });
      }
      const active = json['active'];
      this.current = typeof active === 'string' && this.entries.has(active) ? active : null;
      this.events.emit();
    } catch (error) {
      this.unreadable = true;
      console.warn(`${this.path} ist unlesbar und bleibt unverändert:`, error);
    }
  }

  on(listener: () => void): Unsubscribe {
    return this.events.on(listener);
  }

  /** Alle Arbeitsbereiche, nach Namen. */
  list(): SavedWorkspace[] {
    return [...this.entries.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  get(name: string): SavedWorkspace | null {
    return this.entries.get(name) ?? null;
  }

  /** Der zuletzt gespeicherte oder geladene Arbeitsbereich. */
  get activeName(): string | null {
    return this.current;
  }

  setActive(name: string | null): void {
    const next = name !== null && this.entries.has(name) ? name : null;
    if (next === this.current) return;
    this.current = next;
    this.changed();
  }

  /** Speichert ein Layout unter einem Namen und macht es aktiv; liefert den ersetzten Eintrag. */
  save(name: string, layout: unknown): SavedWorkspace | null {
    this.checkWritable();
    const trimmed = name.trim();
    if (trimmed === '') throw new Error('Der Arbeitsbereich braucht einen Namen.');
    const previous = this.get(trimmed);
    // Kopie, damit spätere Änderungen am laufenden Layout nichts am Gespeicherten ändern.
    const copy: unknown = JSON.parse(JSON.stringify(layout));
    this.entries.set(trimmed, { name: trimmed, savedAt: this.now(), layout: copy });
    this.current = trimmed;
    this.changed();
    return previous;
  }

  /** Legt einen Eintrag unverändert zurück, etwa für Rückgängig. */
  put(entry: SavedWorkspace, active = false): void {
    this.checkWritable();
    this.entries.set(entry.name, entry);
    if (active) this.current = entry.name;
    this.changed();
  }

  /** Entfernt einen Arbeitsbereich; liefert ihn zum Zurücklegen. */
  delete(name: string): SavedWorkspace | null {
    this.checkWritable();
    const entry = this.get(name);
    if (!entry) return null;
    this.entries.delete(name);
    if (this.current === name) this.current = null;
    this.changed();
    return entry;
  }

  /** Benennt um; `false`, wenn der neue Name leer oder schon vergeben ist. */
  rename(name: string, next: string): boolean {
    this.checkWritable();
    const entry = this.get(name);
    const trimmed = next.trim();
    if (!entry || trimmed === '') return false;
    if (trimmed === name) return true;
    if (this.entries.has(trimmed)) return false;
    this.entries.delete(name);
    this.entries.set(trimmed, { ...entry, name: trimmed });
    if (this.current === name) this.current = trimmed;
    this.changed();
    return true;
  }

  /** Wartet, bis alle angefangenen Schreibvorgänge fertig sind. */
  whenSaved(): Promise<void> {
    return this.writeQueue;
  }

  dispose(): void {
    this.unsubscribeVault?.();
  }

  private followRename(from: string, to: string): void {
    let touched = false;
    for (const entry of this.entries.values()) {
      const layout = renameLayoutPaths(entry.layout, from, to);
      if (layout === null) continue;
      this.entries.set(entry.name, { ...entry, layout });
      touched = true;
    }
    if (touched) this.changed();
  }

  private checkWritable(): void {
    if (this.unreadable) {
      throw new Error(`${this.path} ist unlesbar. Bitte die Datei reparieren oder entfernen.`);
    }
  }

  private changed(): void {
    this.events.emit();
    if (this.unreadable) return;
    const workspaces = Object.fromEntries(
      this.list().map(({ name, savedAt, layout }) => [name, { savedAt, layout }]),
    );
    const json = `${JSON.stringify({ active: this.current, workspaces }, null, 2)}\n`;
    this.writeQueue = this.writeQueue
      .then(() => this.adapter.write(this.path, json))
      .catch((error: unknown) => this.onError(error));
  }
}

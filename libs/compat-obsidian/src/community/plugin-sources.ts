import type { VaultAdapter } from '@mycel/api-v2';

/** Woher ein Plugin stammt, das Mycel installiert hat (Bauplan 9.2, Zeile 4). */
export interface PluginSource {
  /** `owner/repo` auf GitHub. */
  readonly repo: string;
  /** Version laut Manifest beim Installieren. */
  readonly version: string;
  /** Tag des Release. */
  readonly tag: string;
  /** ISO-Zeitpunkt der Installation oder des letzten Updates. */
  readonly installedAt: string;
}

/** Ablage der Herkunft im Vault, außerhalb von `.obsidian/` (Bauplan 7). */
export const PLUGIN_SOURCES_FILE = '.mycel/plugin-sources.json';

function isSource(value: unknown): value is PluginSource {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record['repo'] === 'string' &&
    typeof record['version'] === 'string' &&
    typeof record['tag'] === 'string' &&
    typeof record['installedAt'] === 'string'
  );
}

/**
 * Herkunft je Plugin-ID in `.mycel/plugin-sources.json`. Ohne Eintrag ist ein Plugin von Hand oder
 * von Obsidian installiert; nach Updates sucht Mycel dann nicht. Einträge, die Mycel nicht
 * versteht, bleiben beim Schreiben erhalten.
 */
export class PluginSources {
  private raw: Record<string, unknown> = {};
  private loaded: Promise<void> | null = null;
  private unreadable = false;

  constructor(private readonly adapter: VaultAdapter) {}

  /** Liest die Datei; eine fehlende oder unlesbare gilt als leer und wird nie überschrieben. */
  load(): Promise<void> {
    this.loaded ??= this.read();
    return this.loaded;
  }

  get(id: string): PluginSource | null {
    const value = this.raw[id];
    return isSource(value) ? value : null;
  }

  async set(id: string, source: PluginSource): Promise<void> {
    await this.load();
    this.raw = { ...this.raw, [id]: source };
    await this.write();
  }

  async delete(id: string): Promise<void> {
    await this.load();
    if (!(id in this.raw)) return;
    const { [id]: _removed, ...rest } = this.raw;
    this.raw = rest;
    await this.write();
  }

  private async read(): Promise<void> {
    if (!(await this.adapter.stat(PLUGIN_SOURCES_FILE))) return;
    try {
      const value: unknown = JSON.parse(await this.adapter.read(PLUGIN_SOURCES_FILE));
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        this.raw = value as Record<string, unknown>;
        return;
      }
    } catch {
      // Unten gemeldet.
    }
    this.unreadable = true;
    console.error(`${PLUGIN_SOURCES_FILE} ist unlesbar; Mycel ändert sie nicht.`);
  }

  private async write(): Promise<void> {
    if (this.unreadable) return;
    await this.adapter.write(PLUGIN_SOURCES_FILE, `${JSON.stringify(this.raw, null, 2)}\n`);
  }
}

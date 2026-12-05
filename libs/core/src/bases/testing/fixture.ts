/** Kleiner Vault für Tests der Bases: Der Inhalt jeder Notiz ist ihr Metadaten-Eintrag als JSON. */
import type { CachedMetadata } from '../../metadata/cached-metadata';
import { MetadataCache } from '../../metadata/metadata-cache';
import { MemoryVaultAdapter } from '../../vault/memory-vault-adapter';
import { Vault } from '../../vault/vault';
import { parseBaseDefinition } from '../base-file';
import { runBaseQuery, type BaseResult } from '../query';
import { valueToText, type BasesEnvironment, type BasesValue } from '../values';

/** Fester Zeitpunkt der Tests: 5. Dezember 2026, 12:00 Uhr Ortszeit. */
export const NOW = new Date(2026, 11, 5, 12, 0, 0);

const POSITION = { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } };

export function note(
  frontmatter: Record<string, unknown>,
  extra: { links?: string[]; tags?: string[] } = {},
): string {
  const metadata: CachedMetadata = {
    frontmatter,
    links: (extra.links ?? []).map((link) => ({
      link,
      original: `[[${link}]]`,
      position: POSITION,
    })),
    tags: (extra.tags ?? []).map((tag) => ({ tag, position: POSITION })),
  };
  return JSON.stringify(metadata);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export async function setupBases(files: Record<string, string>) {
  const vault = new Vault(new MemoryVaultAdapter(files, () => NOW.getTime()));
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => JSON.parse(text) as CachedMetadata },
  });
  await metadataCache.initialize();
  const env: BasesEnvironment = {
    vault,
    metadataCache,
    now: () => NOW,
    random: () => 0.5,
    // Genug für die Tests; die App formatiert mit Moment.
    formatDate: (date, format) =>
      format
        .replace('YYYY', String(date.getFullYear()))
        .replace('MM', pad(date.getMonth() + 1))
        .replace('DD', pad(date.getDate()))
        .replace('HH', pad(date.getHours()))
        .replace('mm', pad(date.getMinutes()))
        .replace('ss', pad(date.getSeconds())),
  };

  /** Führt die erste Ansicht (oder `view`) über den ganzen Vault aus. */
  const run = (data: unknown, view = 0, thisPath: string | null = null): BaseResult => {
    const base = parseBaseDefinition(data);
    return runBaseQuery({
      base,
      view: base.views[view]!,
      env,
      thisFile: thisPath ? vault.getFile(thisPath) : null,
      files: vault.files(),
    });
  };

  /** Wert eines Ausdrucks für eine Datei, als Formel gerechnet. */
  const formula = (source: string, path: string, thisPath: string | null = null): BasesValue => {
    const result = run(
      { formulas: { x: source }, filters: `file.path == ${JSON.stringify(path)}` },
      0,
      thisPath,
    );
    return result.rows[0]!.value('formula.x');
  };

  const text = (source: string, path: string, thisPath: string | null = null): string =>
    valueToText(formula(source, path, thisPath), env);

  const names = (result: BaseResult): string[] => result.rows.map((row) => row.file.basename);

  return { vault, metadataCache, env, run, formula, text, names };
}

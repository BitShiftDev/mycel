import { t } from '@mycel/i18n';
import type { PluginManifest } from '../api/plugin';

export class PluginManifestError extends Error {
  constructor(
    readonly source: string,
    reason: string,
  ) {
    super(`${source}: ${reason}`);
    this.name = 'PluginManifestError';
  }
}

/**
 * Plugin-IDs werden zu Ordnernamen unter `.obsidian/plugins/`. Ohne diese Prüfung könnte ein
 * Eintrag wie `../../x` aus dem Plugin-Ordner herausführen.
 */
export function isSafePluginId(id: string): boolean {
  return id.length > 0 && id !== '.' && id !== '..' && !/[\\/\0]/.test(id);
}

function requireString(record: Record<string, unknown>, key: string, source: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new PluginManifestError(source, t('pluginLoading.fieldMissing', { field: key }));
  }
  return value;
}

function optionalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

/** Mindestversion, wenn ein Manifest keine nennt: läuft mit jeder Version. */
const ANY_APP_VERSION = '0.0.0';

/**
 * Prüft ein `manifest.json` (Bauplan 6.1, Schritt 1). Pflicht sind `id`, `name` und `version`.
 * `minAppVersion` fehlt in älteren Manifesten (etwa Better Word Count) und gilt dann als
 * `0.0.0`; `author` und `description` werden leer.
 */
export function parseManifest(json: string, source: string): PluginManifest {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    throw new PluginManifestError(
      source,
      t('pluginLoading.invalidJson', { reason: String(error) }),
    );
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PluginManifestError(source, t('pluginLoading.expectsObject'));
  }
  const record = value as Record<string, unknown>;

  const id = requireString(record, 'id', source);
  if (!isSafePluginId(id))
    throw new PluginManifestError(source, t('pluginLoading.invalidId', { id }));

  // Unbekannte Felder bleiben: Das Plugin bekommt sein ganzes Manifest, und manche führen dort
  // eigene Angaben (Media Extended: `versions`).
  const manifest: PluginManifest = {
    ...record,
    id,
    name: requireString(record, 'name', source),
    version: requireString(record, 'version', source),
    minAppVersion: optionalString(record, 'minAppVersion')?.trim() || ANY_APP_VERSION,
    author: optionalString(record, 'author') ?? '',
    description: optionalString(record, 'description') ?? '',
  };
  if (typeof record['authorUrl'] !== 'string') delete manifest.authorUrl;
  if (typeof record['isDesktopOnly'] !== 'boolean') delete manifest.isDesktopOnly;
  return manifest;
}

/** Liest `community-plugins.json`: die IDs der aktivierten Plugins in Ladereihenfolge. */
export function parseEnabledPlugins(json: string, source: string): string[] {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    throw new PluginManifestError(
      source,
      t('pluginLoading.invalidJson', { reason: String(error) }),
    );
  }
  if (!Array.isArray(value) || !value.every((id) => typeof id === 'string')) {
    throw new PluginManifestError(source, t('pluginLoading.expectsIds'));
  }
  return [...new Set(value)];
}

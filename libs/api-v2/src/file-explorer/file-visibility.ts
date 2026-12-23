import type { Unsubscribe, Vault, VaultConfig, VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import { isMediaExtension } from '../markdown/media-types';
import type { ViewRegistry } from '../views/view-registry';

/** Einstellungsdatei des Dateibaums: `.mycel/file-explorer.json` (Bauplan 5, P4). */
export const FILE_EXPLORER_CONFIG_ID = 'file-explorer';

/** Welche Dateien der Dateibaum außer den unterstützten zeigt. */
export interface FileVisibilitySettings {
  /** Jede Datei zeigen, auch ohne Ansicht oder Einbettung in Mycel. */
  readonly showAllFiles: boolean;
  /** Weitere Endungen, klein und ohne Punkt; leer steht für Dateien ohne Endung. */
  readonly shownExtensions: readonly string[];
}

export const DEFAULT_FILE_VISIBILITY: FileVisibilitySettings = {
  showAllFiles: false,
  shownExtensions: [],
};

/** Liest die Einstellungen aus `file-explorer.json`; Unlesbares fällt auf die Voreinstellung. */
export function fileVisibilityFromJson(
  json: Readonly<Record<string, unknown>>,
): FileVisibilitySettings {
  const { showAllFiles, shownExtensions } = json;
  return {
    showAllFiles: showAllFiles === true,
    shownExtensions: Array.isArray(shownExtensions)
      ? [
          ...new Set(
            shownExtensions
              .filter((value): value is string => typeof value === 'string')
              .map(normalizeExtension),
          ),
        ].sort()
      : DEFAULT_FILE_VISIBILITY.shownExtensions,
  };
}

/** Endung in der Form der Einstellungen: klein, ohne führenden Punkt, ohne Leerraum. */
export function normalizeExtension(extension: string): string {
  return extension.trim().replace(/^\.+/, '').toLowerCase();
}

/** `.docx`, für Dateien ohne Endung ein Klartext; für Einstellungen und Hinweise. */
export function extensionLabel(extension: string): string {
  return extension === '' ? t('fileActions.noExtension') : `.${extension}`;
}

/** Eine Endung, die im Vault vorkommt, mit der Zahl ihrer Dateien. */
export interface VaultExtension {
  /** Klein, ohne Punkt; leer für Dateien ohne Endung. */
  readonly extension: string;
  readonly count: number;
  /** Mycel oder ein geladenes Plugin öffnet oder bettet sie ein. */
  readonly supported: boolean;
  /** Sie steht im Dateibaum, unterstützt oder per Einstellung. */
  readonly shown: boolean;
}

export interface FileVisibilityOptions {
  readonly views: ViewRegistry;
  readonly config: VaultConfig;
}

/**
 * Entscheidet, welche Dateien der Dateibaum zeigt. Standard sind nur Dateien, mit denen Mycel
 * etwas anfangen kann: Endungen mit eigener Ansicht (eingebaut oder von einem geladenen Plugin
 * über `registerExtensions`) und Medien, die die Leseansicht einbettet. Alles andere bleibt
 * verborgen, bis man es in den Einstellungen je Endung oder ganz zulässt.
 *
 * Weicht vom Vorbild ab, mit Absicht: Dort gibt es nur „alle Endungen erkennen“ an oder aus. Hier
 * lassen sich einzelne Formate zulassen, und die Einstellungen zeigen, welche im Vault liegen und
 * wie viele Dateien verborgen sind. Gespeichert wird nur in `.mycel/file-explorer.json`; das
 * `showUnsupportedFiles` aus `app.json` gilt nicht, weil es dort alles oder nichts bedeutet.
 */
export class FileVisibility {
  constructor(private readonly options: FileVisibilityOptions) {}

  get settings(): FileVisibilitySettings {
    return fileVisibilityFromJson(this.options.config.pluginOptions(FILE_EXPLORER_CONFIG_ID));
  }

  /** Ob Mycel oder ein geladenes Plugin Dateien mit der Endung öffnet oder einbettet. */
  isSupported(extension: string): boolean {
    const key = normalizeExtension(extension);
    return (
      key !== '' && (this.options.views.typeForExtension(key) !== null || isMediaExtension(key))
    );
  }

  /** Ob der Dateibaum die Datei zeigt. */
  isShown(file: VaultFile): boolean {
    return this.isExtensionShown(file.extension, this.settings);
  }

  /**
   * Prüft viele Dateien auf einmal, ohne die Einstellungen je Datei neu zu lesen; für das
   * Zeichnen des Baums.
   */
  filter(): (file: VaultFile) => boolean {
    const settings = this.settings;
    return (file) => this.isExtensionShown(file.extension, settings);
  }

  /** Alle Endungen im Vault, die häufigsten zuerst, bei Gleichstand nach Namen. */
  extensionsIn(vault: Vault): VaultExtension[] {
    const counts = new Map<string, number>();
    for (const file of vault.files()) {
      const key = normalizeExtension(file.extension);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const settings = this.settings;
    return [...counts]
      .map(([extension, count]) => ({
        extension,
        count,
        supported: this.isSupported(extension),
        shown: this.isExtensionShown(extension, settings),
      }))
      .sort((a, b) => b.count - a.count || a.extension.localeCompare(b.extension));
  }

  /** Zeigt oder verbirgt alle Dateien, die Mycel nicht unterstützt. */
  setShowAllFiles(on: boolean): Promise<void> {
    return this.options.config.updatePluginOptions(FILE_EXPLORER_CONFIG_ID, { showAllFiles: on });
  }

  /** Lässt eine Endung zu, die Mycel nicht unterstützt, oder nimmt sie zurück. */
  setExtensionShown(extension: string, on: boolean): Promise<void> {
    const key = normalizeExtension(extension);
    const current = new Set(this.settings.shownExtensions);
    if (on) current.add(key);
    else current.delete(key);
    return this.options.config.updatePluginOptions(FILE_EXPLORER_CONFIG_ID, {
      shownExtensions: [...current].sort(),
    });
  }

  /** Meldet, wenn sich ändern kann, was sichtbar ist: Einstellungen oder angemeldete Endungen. */
  onChange(listener: () => void): Unsubscribe {
    const stopViews = this.options.views.onExtensionsChange(listener);
    const stopConfig = this.options.config.onPluginOptions((id) => {
      if (id === FILE_EXPLORER_CONFIG_ID) listener();
    });
    return () => {
      stopViews();
      stopConfig();
    };
  }

  private isExtensionShown(extension: string, settings: FileVisibilitySettings): boolean {
    if (settings.showAllFiles || this.isSupported(extension)) return true;
    return settings.shownExtensions.includes(normalizeExtension(extension));
  }
}

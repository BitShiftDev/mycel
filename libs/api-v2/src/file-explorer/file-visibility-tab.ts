import type { Unsubscribe, Vault } from '@mycel/core';
import { addToggle, createSettingRow } from '../settings/setting-row';
import type { SettingTabContribution } from '../workbench/workbench';
import type { FileVisibility, VaultExtension } from './file-visibility';
import type { HeadingRenameSettings } from './heading-rename';

export const FILE_VISIBILITY_TAB_ID = 'file-explorer';

function report(action: Promise<void>): void {
  action.catch((error: unknown) =>
    console.error('Einstellungen des Dateibaums konnten nicht gespeichert werden:', error),
  );
}

/** `.docx`, für Dateien ohne Endung ein Klartext. */
function extensionLabel(extension: string): string {
  return extension === '' ? 'Ohne Endung' : `.${extension}`;
}

function fileCount(count: number): string {
  return count === 1 ? 'Eine Datei' : `${count} Dateien`;
}

/**
 * Tab „Dateibaum“ im Einstellungsdialog: welche Dateiformate der Baum außer den unterstützten
 * zeigt. Die Liste entsteht aus dem, was im Vault liegt, mit der Zahl der Dateien je Format, damit
 * man sieht, was verborgen ist, statt Endungen raten und tippen zu müssen. Wirkt sofort; zeichnet
 * sich neu, solange er sichtbar ist und sich Einstellungen, Plugins oder Dateien ändern.
 */
export class FileVisibilitySettingTab implements SettingTabContribution {
  readonly id = FILE_VISIBILITY_TAB_ID;
  readonly name = 'Dateibaum';
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private subscriptions: Unsubscribe[] = [];

  constructor(
    document: Document,
    private readonly visibility: FileVisibility,
    private readonly vault: Vault,
    private readonly headings?: HeadingRenameSettings,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-file-explorer-settings';
  }

  display(): void {
    if (this.subscriptions.length === 0) {
      this.subscriptions = [
        this.visibility.onChange(() => this.render()),
        this.vault.on((event) => {
          if (event.type !== 'modify') this.render();
        }),
      ];
    }
    this.render();
  }

  hide(): void {
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions = [];
    this.containerEl.replaceChildren();
  }

  private render(): void {
    const { containerEl, visibility } = this;
    const settings = visibility.settings;
    // Neuzeichnen ersetzt die Elemente; der Fokus springt danach zurück aufs gleiche Bedienelement.
    const focusedKey = containerEl.ownerDocument.activeElement?.getAttribute('data-setting');
    containerEl.replaceChildren();

    const extensions = visibility.extensionsIn(this.vault);
    const supported = extensions.filter((item) => item.supported);
    const others = extensions.filter((item) => !item.supported);
    // Zugelassene Formate ohne Dateien bleiben stehen, damit man sie wieder abschalten kann.
    const present = new Set(extensions.map((item) => item.extension));
    for (const extension of settings.shownExtensions) {
      if (present.has(extension) || visibility.isSupported(extension)) continue;
      others.push({ extension, count: 0, supported: false, shown: true });
    }

    const { headings } = this;
    if (headings) {
      const rename = createSettingRow(containerEl, {
        name: 'Dateiname folgt der ersten Überschrift',
        desc:
          'Ändert man die erste Zeile einer Notiz (`# Titel`), heißt die Datei nach kurzer Ruhe ' +
          'genauso, und Links in anderen Notizen ziehen mit. Umgekehrt ändert das Umbenennen im ' +
          'Dateibaum die erste Überschrift, wenn sie dem alten Namen entsprach. Öffnen und Laden ' +
          'benennen nie um; ist der Name vergeben, bleibt er, und ein Hinweis sagt warum.',
      });
      addToggle(rename.controlEl, {
        value: headings.enabled,
        label: 'Dateiname folgt der ersten Überschrift',
        onChange: (on) => report(headings.setEnabled(on)),
      }).setAttribute('data-setting', 'rename-from-heading');
    }

    createSettingRow(containerEl, {
      name: 'Unterstützte Formate',
      desc:
        supported.length === 0
          ? 'Im Vault liegen noch keine Dateien, die Mycel öffnen kann.'
          : `Immer sichtbar, weil Mycel oder ein Plugin sie öffnet: ${supported
              .map((item) => `${extensionLabel(item.extension)} (${item.count})`)
              .join(', ')}.`,
    });

    const all = createSettingRow(containerEl, {
      name: 'Alle Dateien anzeigen',
      desc:
        'Zeigt jede Datei im Vault, auch Formate ohne Ansicht in Mycel oder einem geladenen Plugin. ' +
        'Ein Klick öffnet sie mit dem Standardprogramm des Systems; Programme und Skripte startet ' +
        'Mycel nie.',
    });
    addToggle(all.controlEl, {
      value: settings.showAllFiles,
      label: 'Alle Dateien anzeigen',
      onChange: (on) => report(visibility.setShowAllFiles(on)),
    }).setAttribute('data-setting', 'show-all');

    const hiddenCount = others
      .filter((item) => !item.shown)
      .reduce((sum, item) => sum + item.count, 0);
    createSettingRow(containerEl, {
      name: 'Weitere Dateiformate',
      desc: this.othersDescription(others, hiddenCount, settings.showAllFiles),
      heading: true,
    });
    for (const item of others) {
      const row = createSettingRow(containerEl, {
        name: extensionLabel(item.extension),
        desc: this.extensionDescription(item),
      });
      row.settingEl.classList.add('mycel-file-extension-setting');
      const shownByOwnSetting = settings.shownExtensions.includes(item.extension);
      addToggle(row.controlEl, {
        value: shownByOwnSetting,
        label: `${extensionLabel(item.extension)} im Dateibaum anzeigen`,
        onChange: (on) => report(visibility.setExtensionShown(item.extension, on)),
      }).setAttribute('data-setting', `extension:${item.extension}`);
    }

    if (focusedKey) {
      const controls = containerEl.querySelectorAll<HTMLElement>('[data-setting]');
      [...controls].find((el) => el.getAttribute('data-setting') === focusedKey)?.focus();
    }
  }

  private othersDescription(
    others: readonly VaultExtension[],
    hiddenCount: number,
    showAllFiles: boolean,
  ): string {
    if (others.length === 0) return 'Im Vault liegen nur Dateien, die Mycel öffnen kann.';
    if (showAllFiles) {
      return 'Formate im Vault ohne Ansicht in Mycel; ein Klick öffnet sie mit dem Standardprogramm. Solange „Alle Dateien anzeigen“ an ist, stehen sie alle im Dateibaum.';
    }
    const hidden =
      hiddenCount === 0
        ? 'Keine Datei ist ausgeblendet.'
        : `${fileCount(hiddenCount)} ausgeblendet.`;
    return `Formate im Vault ohne Ansicht in Mycel; ein Klick öffnet sie mit dem Standardprogramm. Eingeschaltete stehen im Dateibaum. ${hidden}`;
  }

  private extensionDescription(item: VaultExtension): string {
    if (item.count === 0) return 'Keine Dateien im Vault.';
    return `${fileCount(item.count)}, ${item.shown ? 'sichtbar' : 'ausgeblendet'}.`;
  }
}

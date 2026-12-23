import type { SettingTabContribution } from '@mycel/api-v2';
import type { VaultConfig } from '@mycel/core';

/** Eine Einstellung eines Kern-Plugins, gespeichert unter `key` in seiner `<id>.json`. */
export type CorePluginOptionField =
  | {
      readonly kind: 'text';
      readonly key: string;
      readonly name: string;
      readonly desc: string;
      readonly placeholder: string;
      /** Zeigt unter der Beschreibung, was der Wert ergibt, etwa das heutige Datum im Format. */
      readonly preview?: (value: string) => string;
    }
  | {
      /** Löst etwas aus, statt einen Wert zu speichern. */
      readonly kind: 'button';
      readonly name: string;
      readonly desc: string;
      readonly label: string;
      readonly run: () => void | Promise<void>;
    }
  | { readonly kind: 'toggle'; readonly key: string; readonly name: string; readonly desc: string }
  | {
      readonly kind: 'dropdown';
      readonly key: string;
      readonly name: string;
      readonly desc: string;
      readonly entries: readonly (readonly [value: string, label: string])[];
      /** Angezeigt, solange nichts gespeichert ist. */
      readonly fallback: string;
    };

/**
 * Einstellungs-Tab eines Kern-Plugins mit Textfeldern, Schaltern und Auswahllisten (Bauplan 5,
 * P4), reines DOM mit den Strukturklassen der Einstellungen. Werte gehen über {@link VaultConfig} nach
 * `.mycel/<id>.json`; ein geleertes Feld wird als leerer Text gespeichert, damit die
 * Voreinstellung gilt und nicht ein älterer Wert aus `.obsidian/`. Der Inhalt lädt erst beim Öffnen,
 * weil das Startbundle keinen Platz dafür hat.
 */
export class CorePluginSettingTab implements SettingTabContribution {
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private shown = 0;

  constructor(
    document: Document,
    private readonly config: VaultConfig,
    readonly id: string,
    readonly name: string,
    private readonly fields: readonly CorePluginOptionField[],
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = `vertical-tab-content mycel-${id}-settings`;
  }

  async display(): Promise<void> {
    const shown = ++this.shown;
    const { showOptionFields } = await import('./core-plugin-setting-view');
    if (shown === this.shown) showOptionFields(this.containerEl, this.config, this, this.fields);
  }

  hide(): void {
    this.shown++;
    this.containerEl.replaceChildren();
  }
}

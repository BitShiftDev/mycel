import {
  addDropdown,
  addTextInput,
  addToggle,
  createSettingRow,
  type SettingTabContribution,
} from '@mycel/api-v2';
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
 * Voreinstellung gilt und nicht ein älterer Wert aus `.obsidian/`.
 */
export class CorePluginSettingTab implements SettingTabContribution {
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;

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

  display(): void {
    const options = this.config.pluginOptions(this.id);
    this.containerEl.replaceChildren();
    for (const field of this.fields) {
      const row = createSettingRow(this.containerEl, { name: field.name, desc: field.desc });
      const value = options[field.key];
      if (field.kind === 'dropdown') {
        const stored = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
        const selected = stored || field.fallback;
        // Ein von Hand gesetzter Wert bleibt wählbar, statt die Liste leer zu lassen.
        const entries = field.entries.some(([entry]) => entry === selected)
          ? field.entries
          : [...field.entries, [selected, selected] as const];
        addDropdown(row.controlEl, {
          entries,
          value: selected,
          label: field.name,
          onChange: (next) => this.save(field.key, next),
        });
        continue;
      }
      if (field.kind === 'toggle') {
        addToggle(row.controlEl, {
          value: value === true,
          label: field.name,
          onChange: (next) => this.save(field.key, next),
        });
        continue;
      }
      const inputEl = addTextInput(row.controlEl, {
        value: typeof value === 'string' ? value : '',
        placeholder: field.placeholder,
        label: field.name,
        onChange: (next) => this.save(field.key, next.trim()),
      });
      const { preview } = field;
      if (!preview) continue;
      const previewEl = row.descEl.ownerDocument.createElement('div');
      previewEl.className = 'mycel-setting-preview';
      row.descEl.append(previewEl);
      const update = () => (previewEl.textContent = `Ergibt: ${preview(inputEl.value.trim())}`);
      inputEl.addEventListener('input', update);
      update();
    }
  }

  hide(): void {
    this.containerEl.replaceChildren();
  }

  private save(key: string, value: string | boolean): void {
    this.config
      .updatePluginOptions(this.id, { [key]: value })
      .catch((error: unknown) =>
        console.error(`Einstellungen „${this.name}“ konnten nicht gespeichert werden:`, error),
      );
  }
}

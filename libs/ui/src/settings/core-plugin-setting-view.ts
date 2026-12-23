import { t } from '@mycel/i18n';
import { addButton, addDropdown, addTextInput, addToggle, createSettingRow } from '@mycel/api-v2';
import type { VaultConfig } from '@mycel/core';
import type { CorePluginOptionField } from './core-plugin-setting-tab';

/** Zeichnet die Felder eines Einstellungs-Tabs und speichert jede Änderung. */
export function showOptionFields(
  containerEl: HTMLElement,
  config: VaultConfig,
  { id, name }: { readonly id: string; readonly name: string },
  fields: readonly CorePluginOptionField[],
): void {
  const save = (key: string, value: string | boolean): void => {
    config
      .updatePluginOptions(id, { [key]: value })
      .catch((error: unknown) =>
        console.error(`Einstellungen „${name}“ konnten nicht gespeichert werden:`, error),
      );
  };
  const options = config.pluginOptions(id);
  containerEl.replaceChildren();
  for (const field of fields) {
    const row = createSettingRow(containerEl, { name: field.name, desc: field.desc });
    if (field.kind === 'button') {
      addButton(row.controlEl, { text: field.label, onClick: () => void field.run() });
      continue;
    }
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
        onChange: (next) => save(field.key, next),
      });
      continue;
    }
    if (field.kind === 'toggle') {
      addToggle(row.controlEl, {
        value: value === true,
        label: field.name,
        onChange: (next) => save(field.key, next),
      });
      continue;
    }
    const inputEl = addTextInput(row.controlEl, {
      value: typeof value === 'string' ? value : '',
      placeholder: field.placeholder,
      label: field.name,
      onChange: (next) => save(field.key, next.trim()),
    });
    const { preview } = field;
    if (!preview) continue;
    const previewEl = row.descEl.ownerDocument.createElement('div');
    previewEl.className = 'mycel-setting-preview';
    row.descEl.append(previewEl);
    const update = () =>
      (previewEl.textContent = t('settings.result', { value: preview(inputEl.value.trim()) }));
    inputEl.addEventListener('input', update);
    update();
  }
}

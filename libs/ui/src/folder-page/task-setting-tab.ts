import { t } from '@mycel/i18n';
import {
  addButton,
  addTextInput,
  createSettingRow,
  type SettingTabContribution,
} from '@mycel/api-v2';
import type { Unsubscribe, VaultConfig } from '@mycel/core';
import { excludedTasks, TASKS_CONFIG_ID } from './open-tasks';

/** Tab „Aufgaben“ in den Einstellungen: Ordner und Notizen, deren Aufgaben nirgends auftauchen. */
export class TaskSettingTab implements SettingTabContribution {
  readonly id = TASKS_CONFIG_ID;
  readonly name = t('taskSettings.title');
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private unsubscribe: Unsubscribe | null = null;

  constructor(
    document: Document,
    private readonly config: VaultConfig,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-tasks-settings';
  }

  display(): void {
    this.unsubscribe ??= this.config.onPluginOptions((id) => {
      if (id === TASKS_CONFIG_ID) this.render();
    });
    this.render();
  }

  hide(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.containerEl.replaceChildren();
  }

  private render(): void {
    const { containerEl } = this;
    const excluded = excludedTasks(this.config);
    const hadFocus = containerEl.contains(containerEl.ownerDocument.activeElement);
    containerEl.replaceChildren();
    const add = createSettingRow(containerEl, {
      name: t('taskSettings.hide'),
      desc: t('taskSettings.hideHint'),
    });
    const inputEl = addTextInput(add.controlEl, {
      value: '',
      placeholder: t('taskSettings.placeholder'),
      label: t('taskSettings.hideEntry'),
      onChange: (value) => {
        const entry = value.trim();
        if (entry !== '' && !excluded.includes(entry)) this.save([...excluded, entry]);
      },
    });
    for (const entry of excluded) {
      const row = createSettingRow(containerEl, { name: entry });
      addButton(row.controlEl, {
        text: t('common.remove'),
        label: t('taskSettings.showAgain', { name: entry }),
        onClick: () => this.save(excluded.filter((each) => each !== entry)),
      });
    }
    if (hadFocus) inputEl.focus();
  }

  private save(excluded: readonly string[]): void {
    this.config
      .updatePluginOptions(TASKS_CONFIG_ID, { excluded })
      .catch((error: unknown) =>
        console.error('Einstellungen der Aufgaben konnten nicht gespeichert werden:', error),
      );
  }
}

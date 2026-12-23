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
  readonly name = 'Aufgaben';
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
      name: 'Aufgaben ausblenden',
      desc:
        'Offene Aufgaben aus diesen Ordnern und Notizen fehlen in „Heute“ und auf den ' +
        'Ordnerseiten. Ein Name wie „Probeklausur“ trifft alles, was so beginnt; mit „/“ ist es ' +
        'ein Pfad, etwa „1. Semester/Mathe“.',
    });
    const inputEl = addTextInput(add.controlEl, {
      value: '',
      placeholder: 'Name oder Pfad',
      label: 'Ordner oder Notiz ausblenden',
      onChange: (value) => {
        const entry = value.trim();
        if (entry !== '' && !excluded.includes(entry)) this.save([...excluded, entry]);
      },
    });
    for (const entry of excluded) {
      const row = createSettingRow(containerEl, { name: entry });
      addButton(row.controlEl, {
        text: 'Entfernen',
        label: `„${entry}“ wieder anzeigen`,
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

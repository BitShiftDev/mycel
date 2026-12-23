import type { LanguageChoice, LanguageState } from '@mycel/core';
import { currentLanguage, LANGUAGE_NAMES, LANGUAGES, t } from '@mycel/i18n';
import { addButton, addDropdown, createSettingRow } from '../settings/setting-row';

/** Zugang zur Sprachwahl im Main-Prozess. */
export interface LanguageControl {
  status(): Promise<LanguageState>;
  choose(choice: LanguageChoice): Promise<LanguageState>;
  /** Beendet Mycel, sichert dabei wie immer, und startet es neu. */
  restart(): Promise<void>;
}

const report = (error: unknown): void => console.error('Sprachwahl fehlgeschlagen:', error);

/**
 * Zeile „Sprache“ im Tab „Darstellung“. Die Zeile steht sofort da, damit auch die Suche in den
 * Einstellungen sie findet; der Stand kommt aus dem Main-Prozess nach.
 */
export class LanguageRow {
  private state: LanguageState | null = null;

  constructor(private readonly control: LanguageControl) {}

  render(containerEl: HTMLElement): void {
    const { settingEl, descEl, controlEl } = createSettingRow(containerEl, {
      name: t('appearance.language'),
      desc: t('appearance.languageHint'),
    });
    settingEl.classList.add('mycel-language-setting');
    const restartEl = addButton(controlEl, {
      text: t('appearance.restart'),
      onClick: () => void this.control.restart().catch(report),
    });
    restartEl.classList.add('mod-cta');
    const selectEl = addDropdown(controlEl, {
      entries: [
        ['system', t('appearance.modeSystem')],
        ...LANGUAGES.map((language) => [language, LANGUAGE_NAMES[language]] as const),
      ],
      value: 'system',
      label: t('appearance.language'),
      onChange: (value) =>
        void this.control
          .choose(value as LanguageChoice)
          .catch((error: unknown) => {
            report(error);
            return this.state;
          })
          .then(show),
    });
    selectEl.setAttribute('data-setting', 'language');

    const show = (state: LanguageState | null) => {
      this.state = state;
      selectEl.disabled = state === null;
      if (state) selectEl.value = state.choice;
      const needsRestart = state !== null && state.next !== currentLanguage();
      restartEl.hidden = !needsRestart;
      descEl.textContent = needsRestart
        ? t('appearance.languageAfterRestart', { language: LANGUAGE_NAMES[state.next] })
        : t('appearance.languageHint');
    };
    show(this.state);
    if (!this.state) void this.control.status().then(show, report);
  }
}

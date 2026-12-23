import { t } from '@mycel/i18n';
import { isLanguageCode, SPELLCHECK_CHANNELS } from '@mycel/core';
import type { SpellcheckSettings } from './spellcheck-settings';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface SpellcheckIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** Mehr Sprachen gibt es in Chromium nicht; die Grenze hält Unsinn aus dem Renderer fern. */
const MAX_LANGUAGES = 100;

function languagesArgument(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_LANGUAGES || !value.every(isLanguageCode)) {
    throw new Error(t('spellcheck.noLanguageList'));
  }
  return value;
}

/**
 * Beantwortet {@link SPELLCHECK_CHANNELS} (Bauplan 9.1). Der Renderer wählt nur aus, was Chromium
 * kennt; woher ein Wörterbuch kommt, entscheidet Chromium.
 */
export function registerSpellcheckIpc(options: {
  ipcMain: SpellcheckIpcMain;
  settings: SpellcheckSettings;
}): void {
  const { ipcMain, settings } = options;
  ipcMain.handle(SPELLCHECK_CHANNELS.status, () => settings.state());
  ipcMain.handle(SPELLCHECK_CHANNELS.setEnabled, (_event, value) => {
    if (typeof value !== 'boolean') throw new Error(t('spellcheck.enabledMissing'));
    return settings.setEnabled(value);
  });
  ipcMain.handle(SPELLCHECK_CHANNELS.setLanguages, (_event, value) =>
    settings.setLanguages(languagesArgument(value)),
  );
  ipcMain.handle(SPELLCHECK_CHANNELS.addWord, (_event, value) => settings.addWord(value));
  ipcMain.handle(SPELLCHECK_CHANNELS.removeWord, (_event, value) => settings.removeWord(value));
}

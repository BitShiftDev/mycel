import {
  isLanguageChoice,
  languageOfSystem,
  type LanguageChoice,
  type LanguageState,
} from '@mycel/core';
import type { Language } from '@mycel/i18n';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface LanguageSettingOptions {
  /** `language.json` im Profil der App. */
  readonly filePath: string;
  /** `vaults.json` im Profil: Gibt es sie, wurde Mycel schon benutzt. */
  readonly recentVaultsPath: string;
  /** Bevorzugte Sprachen des Systems, die liebste zuerst. */
  readonly systemLanguages: () => readonly string[];
  /** Geht der Wahl vor, für Tests und Entwicklung (`MYCEL_LANGUAGE`). */
  readonly override: Language | null;
}

/**
 * Die gewählte Sprache, gespeichert als `language.json` im Profil der App.
 *
 * Fehlt die Datei, ist es der erste Start mit Sprachwahl: Wer Mycel schon nutzt, bleibt bei Deutsch,
 * neue Installationen folgen dem System. Das wird sofort festgehalten, denn beim nächsten Start gibt
 * es `vaults.json` auch bei neuen Installationen.
 */
export class LanguageSetting {
  private choice: LanguageChoice = 'system';
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: LanguageSettingOptions) {}

  /** Beim Start einmal rufen, bevor ein Vault aufgeht. */
  async load(): Promise<LanguageState> {
    let text: string | null = null;
    try {
      text = await readFile(this.options.filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error('Sprachwahl nicht gelesen:', error);
        return this.state();
      }
    }
    if (text === null) {
      // check:texts Daten: die Sprache, die Mycel vor der Sprachwahl immer hatte.
      this.choice = (await this.wasUsedBefore()) ? 'de' : 'system';
      await this.persist().catch((error: unknown) =>
        console.error('Sprachwahl nicht gespeichert:', error),
      );
    } else {
      this.choice = parseChoice(text);
    }
    return this.state();
  }

  state(): LanguageState {
    const { override, systemLanguages } = this.options;
    const chosen = this.choice === 'system' ? languageOfSystem(systemLanguages()) : this.choice;
    return { choice: this.choice, next: override ?? chosen };
  }

  /** Gilt ab dem nächsten Start: Viele Texte und die meisten Plugins lesen die Sprache nur beim Laden. */
  async choose(choice: LanguageChoice): Promise<LanguageState> {
    const before = this.choice;
    this.choice = choice;
    try {
      await this.persist();
    } catch (error) {
      if (this.choice === choice) this.choice = before;
      throw error;
    }
    return this.state();
  }

  private wasUsedBefore(): Promise<boolean> {
    return access(this.options.recentVaultsPath).then(
      () => true,
      () => false,
    );
  }

  /** Schreibt über eine Hilfsdatei, damit ein Absturz keine halbe Datei zurücklässt. */
  private persist(): Promise<void> {
    const content = JSON.stringify({ version: 1, language: this.choice }, null, 2);
    const write = async (): Promise<void> => {
      const file = this.options.filePath;
      await mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.tmp`;
      await writeFile(temporary, content, 'utf8');
      await rename(temporary, file);
    };
    const next = this.queue.then(write, write);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

/** Eine beschädigte Datei oder eine unbekannte Sprache zählt als „Wie das System“. */
function parseChoice(text: string): LanguageChoice {
  try {
    const value = (JSON.parse(text) as { language?: unknown } | null)?.language;
    return isLanguageChoice(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

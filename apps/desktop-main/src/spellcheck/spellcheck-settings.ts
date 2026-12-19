import {
  normalizeSpellWord,
  parseSpellcheckSettings,
  usableLanguages,
  type DictionaryStatus,
  type SpellcheckSettingsJson,
  type SpellcheckState,
} from '@mycel/core';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Ereignisse, mit denen Chromium den Weg eines Wörterbuchs meldet. */
export type DictionaryEvent =
  'initialized' | 'download-begin' | 'download-success' | 'download-failure';

/**
 * Der Teil von Electrons `Session`, den die Rechtschreibprüfung braucht. Die Ereignisse stehen
 * hinter einer eigenen Methode (`electron-session.ts`), weil `Session.on` je Ereignis überladen ist.
 */
export interface SpellcheckSession {
  isSpellCheckerEnabled(): boolean;
  setSpellCheckerEnabled(enable: boolean): void;
  getSpellCheckerLanguages(): string[];
  setSpellCheckerLanguages(languages: string[]): void;
  readonly availableSpellCheckerLanguages: readonly string[];
  addWordToSpellCheckerDictionary(word: string): boolean;
  removeWordFromSpellCheckerDictionary(word: string): boolean;
  listWordsInSpellCheckerDictionary(): Promise<string[]>;
  onDictionaryEvent(listener: (event: DictionaryEvent, language: string) => void): void;
}

export interface SpellcheckSettingsOptions {
  /** `spellcheck.json` im Profil der App. */
  readonly filePath: string;
  readonly session: SpellcheckSession;
  /** `process.platform`; unter `darwin` prüft das System und erkennt die Sprache selbst. */
  readonly platform: NodeJS.Platform;
  /** Wird mit dem neuen Stand gerufen, wenn er sich ohne Aufruf des Renderers ändert. */
  readonly onChange?: (state: SpellcheckState) => void;
}

/**
 * Schalter, Sprachen und eigene Wörter der Rechtschreibprüfung (Bauplan 9.1). Chromium prüft
 * selbst; diese Klasse legt fest, was es tut, und merkt sich die Wahl des Nutzers im Profil, nicht
 * im Vault: Wörterbücher gehören zum Gerät, und Obsidian im selben Vault soll nichts davon sehen.
 *
 * Solange der Nutzer nichts gewählt hat, bleibt alles bei Chromiums Voreinstellung (an, Sprache
 * des Systems); erst eine Änderung schreibt `spellcheck.json`. Eigene Wörter legt Chromium selbst
 * im Profil ab.
 */
export class SpellcheckSettings {
  private stored: SpellcheckSettingsJson = {};
  private loading: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** Zustand je Sprache; was fehlt, gilt als `loading`. */
  private readonly statuses = new Map<string, DictionaryStatus>();

  constructor(private readonly options: SpellcheckSettingsOptions) {
    // Vor `apply()` anmelden: Chromium meldet ein vorhandenes Wörterbuch, sobald es geladen ist.
    options.session.onDictionaryEvent((event, language) => this.onDictionaryEvent(event, language));
  }

  /** Liest die Datei und stellt Chromium darauf ein. Beim Start einmal rufen, vor dem ersten Fenster. */
  async apply(): Promise<void> {
    await this.load();
    const { session } = this.options;
    if (this.stored.enabled !== undefined) session.setSpellCheckerEnabled(this.stored.enabled);
    if (!this.isSystem() && this.stored.languages) {
      const languages = usableLanguages(
        this.stored.languages,
        session.availableSpellCheckerLanguages,
      );
      if (languages.length > 0) this.applyLanguages(languages);
    }
  }

  /** Ob Chromium gerade prüft; ohne Warten, für das Kontextmenü. */
  isEnabled(): boolean {
    return this.options.session.isSpellCheckerEnabled();
  }

  async state(): Promise<SpellcheckState> {
    await this.load();
    return this.snapshot(await this.options.session.listWordsInSpellCheckerDictionary());
  }

  async setEnabled(enabled: boolean): Promise<SpellcheckState> {
    await this.load();
    this.options.session.setSpellCheckerEnabled(enabled);
    this.stored = { ...this.stored, enabled };
    await this.persist();
    return this.state();
  }

  /**
   * Setzt die Sprachen. Eine Liste, die Chromium nicht kennt oder die leer bleibt, wird abgelehnt,
   * statt still auf Englisch zu fallen. Unter macOS gilt die Wahl des Systems; der Aufruf ändert
   * nichts.
   */
  async setLanguages(requested: readonly string[]): Promise<SpellcheckState> {
    await this.load();
    if (this.isSystem()) return this.state();
    const { session } = this.options;
    const languages = usableLanguages(requested, session.availableSpellCheckerLanguages);
    if (languages.length === 0) {
      throw new Error('Mindestens eine Sprache muss aktiv bleiben.');
    }
    if (languages.length < new Set(requested).size) {
      throw new Error('Für eine der gewählten Sprachen gibt es kein Wörterbuch.');
    }
    // Ein gescheiterter Download soll sich mit derselben Liste wiederholen lassen.
    for (const language of languages) {
      if (this.statuses.get(language) === 'failed') this.statuses.delete(language);
    }
    this.applyLanguages(languages);
    this.stored = { ...this.stored, languages };
    await this.persist();
    return this.state();
  }

  async addWord(value: unknown): Promise<SpellcheckState> {
    const word = normalizeSpellWord(value);
    if (word === null) throw new Error('Das ist kein Wort für das eigene Wörterbuch.');
    if (!this.options.session.addWordToSpellCheckerDictionary(word)) {
      throw new Error('Das Wort ließ sich nicht im Wörterbuch speichern.');
    }
    return this.state();
  }

  async removeWord(value: unknown): Promise<SpellcheckState> {
    const word = normalizeSpellWord(value);
    if (word === null) throw new Error('Das ist kein Wort aus dem eigenen Wörterbuch.');
    this.options.session.removeWordFromSpellCheckerDictionary(word);
    return this.state();
  }

  private isSystem(): boolean {
    return this.options.platform === 'darwin';
  }

  private applyLanguages(languages: string[]): void {
    this.options.session.setSpellCheckerLanguages(languages);
  }

  private snapshot(words: readonly string[]): SpellcheckState {
    const { session } = this.options;
    if (this.isSystem()) {
      return {
        mode: 'system',
        enabled: session.isSpellCheckerEnabled(),
        languages: [],
        available: [],
        dictionaries: {},
        words: sortedWords(words),
      };
    }
    const languages = session.getSpellCheckerLanguages();
    return {
      mode: 'chromium',
      enabled: session.isSpellCheckerEnabled(),
      languages,
      available: [...session.availableSpellCheckerLanguages],
      dictionaries: Object.fromEntries(
        languages.map((language) => [language, this.statuses.get(language) ?? 'loading']),
      ),
      words: sortedWords(words),
    };
  }

  private onDictionaryEvent(event: DictionaryEvent, language: string): void {
    if (event === 'initialized') this.statuses.set(language, 'ready');
    else if (event === 'download-failure') this.statuses.set(language, 'failed');
    else if (event === 'download-begin') this.statuses.set(language, 'loading');
    else return; // `download-success`: bereit ist es erst mit `initialized`.
    void this.state().then(
      (state) => this.options.onChange?.(state),
      (error: unknown) => console.error('Stand der Rechtschreibprüfung nicht gelesen:', error),
    );
  }

  /** Liest die Datei einmal; eine unlesbare zählt als leer und wird beim nächsten Schreiben ersetzt. */
  private load(): Promise<void> {
    this.loading ??= readFile(this.options.filePath, 'utf8').then(
      (text) => {
        try {
          this.stored = parseSpellcheckSettings(JSON.parse(text));
        } catch {
          this.stored = {};
        }
      },
      () => {
        this.stored = {};
      },
    );
    return this.loading;
  }

  /** Schreibt über eine Hilfsdatei, damit ein Absturz keine halbe Datei zurücklässt. */
  private persist(): Promise<void> {
    const write = async (): Promise<void> => {
      const file = this.options.filePath;
      await mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.tmp`;
      await writeFile(temporary, JSON.stringify({ version: 1, ...this.stored }, null, 2), 'utf8');
      await rename(temporary, file);
    };
    const next = this.queue.then(write, write);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

function sortedWords(words: readonly string[]): string[] {
  return [...words].sort((a, b) => a.localeCompare(b, 'de'));
}

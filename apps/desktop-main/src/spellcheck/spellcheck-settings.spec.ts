import { SPELLCHECK_CHANNELS, type SpellcheckState } from '@mycel/core';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerSpellcheckIpc } from './spellcheck-ipc';
import {
  SpellcheckSettings,
  type DictionaryEvent,
  type SpellcheckSession,
} from './spellcheck-settings';

/** Nachbau der Session: merkt sich Aufrufe und lässt Tests Chromiums Ereignisse auslösen. */
class FakeSession implements SpellcheckSession {
  enabled = true;
  languages = ['en-US'];
  readonly availableSpellCheckerLanguages = ['de', 'de-DE', 'en-US', 'fr-FR'];
  readonly words = new Set<string>();
  readonly languageCalls: string[][] = [];
  private listeners: ((event: DictionaryEvent, language: string) => void)[] = [];

  isSpellCheckerEnabled = () => this.enabled;
  setSpellCheckerEnabled = (enable: boolean) => {
    this.enabled = enable;
  };
  getSpellCheckerLanguages = () => [...this.languages];
  setSpellCheckerLanguages = (languages: string[]) => {
    this.languageCalls.push(languages);
    this.languages = languages;
  };
  addWordToSpellCheckerDictionary = (word: string) => {
    this.words.add(word);
    return true;
  };
  removeWordFromSpellCheckerDictionary = (word: string) => this.words.delete(word);
  listWordsInSpellCheckerDictionary = async () => [...this.words];
  onDictionaryEvent = (listener: (event: DictionaryEvent, language: string) => void) => {
    this.listeners.push(listener);
  };
  emit(event: DictionaryEvent, language: string): void {
    for (const listener of this.listeners) listener(event, language);
  }
}

let dir: string;
let file: string;
let session: FakeSession;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mycel-spellcheck-'));
  file = path.join(dir, 'spellcheck.json');
  session = new FakeSession();
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function settings(
  options: { platform?: NodeJS.Platform; onChange?: (state: SpellcheckState) => void } = {},
) {
  return new SpellcheckSettings({
    filePath: file,
    session,
    platform: options.platform ?? 'linux',
    ...(options.onChange ? { onChange: options.onChange } : {}),
  });
}

describe('SpellcheckSettings', () => {
  it('lässt Chromiums Voreinstellung stehen, solange nichts gewählt wurde', async () => {
    const sut = settings();
    await sut.apply();

    expect(session.languageCalls).toEqual([]);
    const state = await sut.state();
    expect(state).toMatchObject({ mode: 'chromium', enabled: true, languages: ['en-US'] });
    expect(state.available).toContain('de-DE');
    await expect(readFile(file, 'utf8')).rejects.toThrow();
  });

  it('wendet gespeicherte Einstellungen beim Start an', async () => {
    await writeFile(
      file,
      JSON.stringify({ version: 1, enabled: false, languages: ['de-DE', 'fr-FR'] }),
    );
    await settings().apply();

    expect(session.enabled).toBe(false);
    expect(session.languages).toEqual(['de-DE', 'fr-FR']);
  });

  it('überspringt gespeicherte Sprachen, die Chromium nicht mehr kennt', async () => {
    await writeFile(file, JSON.stringify({ languages: ['xx-XX'] }));
    await settings().apply();

    expect(session.languageCalls).toEqual([]);
    expect(session.languages).toEqual(['en-US']);
  });

  it('nimmt eine beschädigte Datei als leer und schaltet nichts ab', async () => {
    await writeFile(file, '{ kaputt');
    const sut = settings();
    await sut.apply();

    expect(session.enabled).toBe(true);
    expect(session.languageCalls).toEqual([]);
  });

  it('schaltet ein und aus und merkt es sich im Profil', async () => {
    const sut = settings();
    const state = await sut.setEnabled(false);

    expect(state.enabled).toBe(false);
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ version: 1, enabled: false });
  });

  it('setzt Sprachen und behält die übrigen Einstellungen in der Datei', async () => {
    const sut = settings();
    await sut.setEnabled(false);
    const state = await sut.setLanguages(['de-DE', 'en-US']);

    expect(state.languages).toEqual(['de-DE', 'en-US']);
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
      version: 1,
      enabled: false,
      languages: ['de-DE', 'en-US'],
    });
  });

  it('lehnt eine leere Liste ab, statt auf Englisch zu fallen', async () => {
    await expect(settings().setLanguages([])).rejects.toThrow('Mindestens eine Sprache');
    expect(session.languageCalls).toEqual([]);
  });

  it('lehnt Sprachen ohne Wörterbuch ab und ändert nichts', async () => {
    await expect(settings().setLanguages(['de-DE', 'xx-XX'])).rejects.toThrow('kein Wörterbuch');
    expect(session.languageCalls).toEqual([]);
    await expect(readFile(file, 'utf8')).rejects.toThrow();
  });

  describe('Wörterbuch je Sprache', () => {
    it('zeigt „lädt“, bis Chromium das Wörterbuch meldet', async () => {
      const sut = settings();
      await sut.setLanguages(['de-DE']);
      expect((await sut.state()).dictionaries).toEqual({ 'de-DE': 'loading' });

      session.emit('initialized', 'de-DE');
      expect((await sut.state()).dictionaries).toEqual({ 'de-DE': 'ready' });
    });

    it('meldet gescheiterte Downloads und lässt sie mit derselben Liste wiederholen', async () => {
      const sut = settings();
      await sut.setLanguages(['de-DE']);
      session.emit('download-failure', 'de-DE');
      expect((await sut.state()).dictionaries).toEqual({ 'de-DE': 'failed' });

      const retried = await sut.setLanguages(['de-DE']);
      expect(retried.dictionaries).toEqual({ 'de-DE': 'loading' });
      expect(session.languageCalls).toEqual([['de-DE'], ['de-DE']]);
    });

    it('gibt jede Änderung an den Renderer weiter', async () => {
      const onChange = vi.fn();
      const sut = settings({ onChange });
      await sut.setLanguages(['de-DE']);

      const dictionaries = () =>
        onChange.mock.calls.map(([state]) => (state as SpellcheckState).dictionaries);
      session.emit('download-begin', 'de-DE');
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      session.emit('download-success', 'de-DE'); // bereit ist es erst mit „initialized“
      session.emit('initialized', 'de-DE');
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));

      expect(dictionaries()).toEqual([{ 'de-DE': 'loading' }, { 'de-DE': 'ready' }]);
    });

    it('behält „bereit“, wenn man eine Sprache hinzunimmt', async () => {
      const sut = settings();
      await sut.setLanguages(['de-DE']);
      session.emit('initialized', 'de-DE');
      const state = await sut.setLanguages(['de-DE', 'en-US']);

      expect(state.dictionaries).toEqual({ 'de-DE': 'ready', 'en-US': 'loading' });
    });
  });

  describe('eigene Wörter', () => {
    it('legt Wörter ab, sortiert sie und nimmt sie wieder heraus', async () => {
      const sut = settings();
      await sut.addWord(' Pilzmyzel ');
      await sut.addWord('Austernseitling');

      expect((await sut.state()).words).toEqual(['Austernseitling', 'Pilzmyzel']);
      expect((await sut.removeWord('Pilzmyzel')).words).toEqual(['Austernseitling']);
    });

    it('lehnt Unbrauchbares ab', async () => {
      const sut = settings();
      await expect(sut.addWord('zwei Wörter')).rejects.toThrow('kein Wort');
      await expect(sut.addWord('')).rejects.toThrow('kein Wort');
      await expect(sut.removeWord(null)).rejects.toThrow('kein Wort');
      expect(session.words.size).toBe(0);
    });

    it('meldet, wenn Chromium das Wort nicht speichert', async () => {
      session.addWordToSpellCheckerDictionary = () => false;
      await expect(settings().addWord('Pilz')).rejects.toThrow('nicht im Wörterbuch');
    });
  });

  describe('unter macOS', () => {
    it('lässt die Sprache dem System und ändert keine Sprachen', async () => {
      await writeFile(file, JSON.stringify({ languages: ['de-DE'] }));
      const sut = settings({ platform: 'darwin' });
      await sut.apply();
      const state = await sut.setLanguages(['fr-FR']);

      expect(session.languageCalls).toEqual([]);
      expect(state).toMatchObject({
        mode: 'system',
        languages: [],
        available: [],
        dictionaries: {},
      });
    });

    it('schaltet trotzdem ein und aus und verwaltet eigene Wörter', async () => {
      const sut = settings({ platform: 'darwin' });
      expect((await sut.setEnabled(false)).enabled).toBe(false);
      expect((await sut.addWord('Pilz')).words).toEqual(['Pilz']);
    });
  });
});

describe('registerSpellcheckIpc', () => {
  type Handler = (event: unknown, ...args: unknown[]) => unknown;
  const handlers = new Map<string, Handler>();

  beforeEach(() => {
    handlers.clear();
    registerSpellcheckIpc({
      ipcMain: { handle: (channel, listener) => void handlers.set(channel, listener) },
      settings: settings(),
    });
  });

  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);

  it('beantwortet alle Kanäle', () => {
    for (const channel of Object.values(SPELLCHECK_CHANNELS)) {
      // `changed` und `contextMenu` gehen nur vom Main-Prozess zum Renderer.
      const toRenderer =
        channel === SPELLCHECK_CHANNELS.changed || channel === SPELLCHECK_CHANNELS.contextMenu;
      expect(handlers.has(channel), channel).toBe(!toRenderer);
    }
  });

  it('liefert den Zustand', async () => {
    expect(await call(SPELLCHECK_CHANNELS.status)).toMatchObject({
      mode: 'chromium',
      enabled: true,
    });
  });

  it('schaltet nur mit einem boolean', async () => {
    expect(await call(SPELLCHECK_CHANNELS.setEnabled, false)).toMatchObject({ enabled: false });
    await expect(async () => call(SPELLCHECK_CHANNELS.setEnabled, 'nein')).rejects.toThrow(
      'Angabe zum Einschalten',
    );
  });

  it('nimmt nur Listen von Sprachcodes', async () => {
    expect(await call(SPELLCHECK_CHANNELS.setLanguages, ['de-DE'])).toMatchObject({
      languages: ['de-DE'],
    });
    for (const value of ['de-DE', [1], ['../x'], ['a'.repeat(30)], Array(101).fill('de-DE')]) {
      await expect(async () => call(SPELLCHECK_CHANNELS.setLanguages, value)).rejects.toThrow(
        'Keine Liste von Sprachcodes',
      );
    }
  });

  it('legt Wörter über den Kanal ab und entfernt sie', async () => {
    expect(await call(SPELLCHECK_CHANNELS.addWord, 'Pilz')).toMatchObject({ words: ['Pilz'] });
    expect(await call(SPELLCHECK_CHANNELS.removeWord, 'Pilz')).toMatchObject({ words: [] });
  });
});

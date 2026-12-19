import { SPELLCHECK_CHANNELS, type SpellcheckState } from '@mycel/core';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, launchMycel, test } from './fixtures';

/** Ruft einen Kanal der Rechtschreibprüfung so auf, wie es der Renderer tut. */
function invoke(window: Page, channel: string, ...args: unknown[]): Promise<SpellcheckState> {
  return window.evaluate(
    ([name, rest]) =>
      (window as unknown as { require(id: string): typeof import('electron') })
        .require('electron')
        .ipcRenderer.invoke(name as string, ...(rest as unknown[])),
    [channel, args] as const,
  );
}

/**
 * Bauplan 9.1, Rechtschreibprüfung: Der Main-Prozess hält Schalter, Sprachen und eigene Wörter. Der
 * Test prüft die Verdrahtung in der echten App: Zustand abfragen, ausschalten, neu starten.
 * Sprachen setzt er nicht, weil Chromium dafür ein Wörterbuch aus dem Netz laden würde.
 */
test('Rechtschreibung: Zustand, Schalter im Profil, eigene Wörter, ungültige Eingaben', async () => {
  test.setTimeout(60_000);
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spellcheck-profile-'));
  const settingsFile = path.join(profile, 'spellcheck.json');
  let app = await launchMycel(profile);
  try {
    let window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    const initial = await invoke(window, SPELLCHECK_CHANNELS.status);
    expect(initial.mode).toBe(process.platform === 'darwin' ? 'system' : 'chromium');
    expect(initial.enabled).toBe(true);
    // Solange niemand etwas wählt, schreibt Mycel nichts ins Profil.
    await expect(readFile(settingsFile, 'utf8')).rejects.toThrow();

    expect((await invoke(window, SPELLCHECK_CHANNELS.setEnabled, false)).enabled).toBe(false);
    expect(JSON.parse(await readFile(settingsFile, 'utf8'))).toEqual({
      version: 1,
      enabled: false,
    });

    const withWord = await invoke(window, SPELLCHECK_CHANNELS.addWord, 'Pilzmyzel');
    expect(withWord.words).toContain('Pilzmyzel');
    expect((await invoke(window, SPELLCHECK_CHANNELS.removeWord, 'Pilzmyzel')).words).not.toContain(
      'Pilzmyzel',
    );

    // Ungültiges lehnt der Main-Prozess ab, statt Chromium damit zu füttern.
    await expect(invoke(window, SPELLCHECK_CHANNELS.setEnabled, 'ja')).rejects.toThrow(
      'Angabe zum Einschalten',
    );
    await expect(invoke(window, SPELLCHECK_CHANNELS.addWord, 'zwei Wörter')).rejects.toThrow(
      'kein Wort',
    );
    await expect(invoke(window, SPELLCHECK_CHANNELS.setLanguages, ['../x'])).rejects.toThrow(
      'Keine Liste von Sprachcodes',
    );

    // Nach dem Neustart gilt der Schalter, noch bevor das erste Fenster Text sieht.
    await app.close();
    app = await launchMycel(profile);
    window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    expect((await invoke(window, SPELLCHECK_CHANNELS.status)).enabled).toBe(false);
    expect(
      await app.evaluate(({ session }) => session.defaultSession.isSpellCheckerEnabled()),
    ).toBe(false);
  } finally {
    await app.close().catch(() => undefined);
    await rm(profile, { recursive: true, force: true });
  }
});

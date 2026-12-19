import { SPELLCHECK_CHANNELS, type SpellcheckState } from '@mycel/core';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const NOTE = 'Ein Tesstwort im Satz.\n';
const SUGGESTIONS = ['Testwort', 'Tastwort', 'Tesswort', 'Testwerk', 'Testart', 'Tesstwert'];

async function openNote(app: ElectronApplication, window: Page, root: string): Promise<Locator> {
  await writeFile(path.join(root, 'Notiz.md'), NOTE);
  await app.evaluate(({ dialog }, vaultRoot) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [vaultRoot],
    })) as unknown as typeof dialog.showOpenDialog;
  }, root);
  await window.getByRole('button', { name: 'Vault öffnen …' }).click();
  await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
  const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
  await expect(editor).toContainText('Tesstwort');
  return editor;
}

/** Mitte des Worts im Editor, in Fensterkoordinaten. */
function wordPoint(editor: Locator, word: string): Promise<{ x: number; y: number }> {
  return editor.evaluate((content, needle) => {
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = node.textContent?.indexOf(needle) ?? -1;
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, index + 2);
      range.setEnd(node, index + 4);
      const box = range.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    throw new Error(`Wort „${needle}“ nicht gefunden`);
  }, word);
}

/**
 * Löst das `contextmenu` im DOM aus, ohne dass Chromium davon erfährt: Ein künstliches Ereignis
 * erreicht den Main-Prozess nie, also kommt dort nur das gefälschte `context-menu` an (das
 * Playwright nicht von echten Wörterbuch-Treffern abhängig macht, die Chromium nur zeitweise setzt).
 */
async function domContextMenu(editor: Locator, point: { x: number; y: number }): Promise<void> {
  await editor.evaluate((content, { x, y }) => {
    content.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  }, point);
}

/** Das `context-menu` des Fensters, dessen Titel `titlePart` enthält (leer: das Hauptfenster). */
function emitContextMenu(
  app: ElectronApplication,
  titlePart: string,
  params: { misspelledWord: string; dictionarySuggestions: string[]; isEditable: boolean },
): Promise<void> {
  return app.evaluate(
    ({ BrowserWindow }, { titlePart: part, params: fake }) => {
      const windows = BrowserWindow.getAllWindows();
      const target = part
        ? windows.find((candidate) => candidate.getTitle().includes(part))
        : windows.find((candidate) => candidate.webContents.getURL().startsWith('file:'));
      if (!target) throw new Error('Fenster nicht gefunden');
      target.webContents.emit('context-menu', {}, fake);
    },
    { titlePart, params },
  );
}

function menuTitles(page: Page): Promise<(string | null)[]> {
  return page
    .locator('.menu .menu-item')
    .evaluateAll((items) => items.map((item) => item.textContent?.trim() ?? null));
}

function spellcheckState(window: Page): Promise<SpellcheckState> {
  return window.evaluate(
    (channel) =>
      (window as unknown as { require(id: string): typeof import('electron') })
        .require('electron')
        .ipcRenderer.invoke(channel),
    SPELLCHECK_CHANNELS.status,
  );
}

test.describe('Rechtschreibung im Editor-Menü (Schritt 3)', () => {
  test('Vorschlag ersetzt das Wort, Strg+Z nimmt es zurück, Wörterbuch mit Rückgängig', async ({
    app,
    window,
    consoleErrors,
  }) => {
    const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-menu-'));
    try {
      const editor = await openNote(app, window, root);
      const params = {
        misspelledWord: 'Tesstwort',
        dictionarySuggestions: SUGGESTIONS,
        isEditable: true,
      };

      await domContextMenu(editor, await wordPoint(editor, 'Tesstwort'));
      await emitContextMenu(app, '', params);
      await expect(window.locator('.menu')).toBeVisible();
      // Höchstens fünf Vorschläge, dann Wörterbuch und Zwischenablage (Ausführen später).
      expect(await menuTitles(window)).toEqual([
        ...SUGGESTIONS.slice(0, 5),
        'Zum Wörterbuch hinzufügen',
        'Ausschneiden',
        'Kopieren',
        'Einsetzen',
        'Alles auswählen',
      ]);

      await window.locator('.menu .menu-item', { hasText: /^Testwort$/ }).click();
      await expect(window.locator('.menu')).toHaveCount(0);
      await expect(editor).toHaveText('Ein Testwort im Satz.');
      // Der Fokus ist zurück im Text: Strg+Z nimmt den Austausch zurück.
      await window.keyboard.press('Control+z');
      await expect(editor).toHaveText('Ein Tesstwort im Satz.');

      // Wörterbuch: sofort aufgenommen, ein Hinweis bietet Rückgängig an.
      await domContextMenu(editor, await wordPoint(editor, 'Tesstwort'));
      await emitContextMenu(app, '', params);
      await window.locator('.menu .menu-item', { hasText: 'Zum Wörterbuch hinzufügen' }).click();
      const notice = window.locator('.notice', { hasText: 'steht jetzt im Wörterbuch' });
      await expect(notice).toBeVisible();
      expect((await spellcheckState(window)).words).toContain('Tesstwort');
      await notice.getByRole('button', { name: 'Rückgängig' }).click();
      await expect(
        window.locator('.notice', { hasText: 'wieder aus dem Wörterbuch' }),
      ).toBeVisible();
      expect((await spellcheckState(window)).words).not.toContain('Tesstwort');
      expect(consoleErrors).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test('ohne Fehler und bei ausgeschalteter Prüfung bleibt es bei der Zwischenablage', async ({
    app,
    window,
  }) => {
    const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-menu-'));
    try {
      const editor = await openNote(app, window, root);
      await domContextMenu(editor, await wordPoint(editor, 'Satz'));
      await emitContextMenu(app, '', {
        misspelledWord: '',
        dictionarySuggestions: [],
        isEditable: true,
      });
      await expect(window.locator('.menu')).toBeVisible();
      expect(await menuTitles(window)).toEqual([
        'Ausschneiden',
        'Kopieren',
        'Einsetzen',
        'Alles auswählen',
      ]);
      await window.keyboard.press('Escape');

      // Schalter aus: Das Menü sagt es, statt still weniger zu zeigen.
      await window.evaluate(
        (channel) =>
          (window as unknown as { require(id: string): typeof import('electron') })
            .require('electron')
            .ipcRenderer.invoke(channel, false),
        SPELLCHECK_CHANNELS.setEnabled,
      );
      await domContextMenu(editor, await wordPoint(editor, 'Satz'));
      await emitContextMenu(app, '', {
        misspelledWord: '',
        dictionarySuggestions: [],
        isEditable: true,
      });
      await expect(window.locator('.menu')).toBeVisible();
      expect((await menuTitles(window))[0]).toBe('Rechtschreibprüfung ist ausgeschaltet');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test('echter Rechtsklick, Menütaste und Umschalt+F10 öffnen das Menü, alles per Tastatur', async ({
    app,
    window,
  }) => {
    const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-menu-'));
    try {
      const editor = await openNote(app, window, root);
      const menu = window.locator('.menu');
      const point = await wordPoint(editor, 'Satz');

      // Echter Rechtsklick: Chromium meldet den Main-Prozess, der den Renderer weiter.
      await window.mouse.click(point.x, point.y, { button: 'right' });
      await expect(menu).toBeVisible();
      expect(await menuTitles(window)).toContain('Einsetzen');
      await window.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(editor).toBeFocused();

      // Menütaste und Umschalt+F10 am Cursor.
      for (const key of ['ContextMenu', 'Shift+F10']) {
        await editor.click();
        await window.keyboard.press('Control+End');
        await window.keyboard.press(key);
        await expect(menu, key).toBeVisible();
        const menuBox = (await menu.boundingBox())!;
        const editorBox = (await editor.boundingBox())!;
        // Nahe am Text, nicht in der Fensterecke.
        expect(menuBox.x).toBeGreaterThan(editorBox.x - 1);
        expect(menuBox.y).toBeGreaterThan(editorBox.y - 1);
        await window.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
      }

      // Pfeiltasten und Eingabe: „Alles auswählen“ ist der letzte Eintrag (Ende springt dorthin).
      await editor.click();
      await window.keyboard.press('Shift+F10');
      await expect(menu).toBeVisible();
      await window.keyboard.press('End');
      await expect(menu.locator('.menu-item:focus')).toHaveText('Alles auswählen');
      await window.keyboard.press('Enter');
      await expect(menu).toHaveCount(0);
      await expect(editor).toBeFocused();
      expect(await window.evaluate(() => String(document.getSelection()))).toContain(
        'Ein Tesstwort im Satz.',
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test('im Popout-Fenster erscheint das Menü im Popout und ersetzt dort', async ({
    app,
    window,
  }) => {
    const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-menu-'));
    try {
      await openNote(app, window, root);
      const popoutPromise = app.waitForEvent('window');
      await window
        .locator('.mod-root .workspace-tab-header', { hasText: 'Notiz' })
        .click({ button: 'right' });
      await window.locator('.menu .menu-item', { hasText: 'In neues Fenster verschieben' }).click();
      const popout = await popoutPromise;
      const popoutEditor = popout.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
      await expect(popoutEditor).toContainText('Tesstwort');

      await domContextMenu(popoutEditor, await wordPoint(popoutEditor, 'Tesstwort'));
      await emitContextMenu(app, 'Notiz', {
        misspelledWord: 'Tesstwort',
        dictionarySuggestions: ['Testwort'],
        isEditable: true,
      });
      await expect(popout.locator('.menu')).toBeVisible();
      await expect(window.locator('.menu')).toHaveCount(0);
      await popout.locator('.menu .menu-item', { hasText: /^Testwort$/ }).click();
      await expect(popoutEditor).toHaveText('Ein Testwort im Satz.');

      // Auch der echte Rechtsklick im Popout erreicht die App im Hauptfenster.
      const point = await wordPoint(popoutEditor, 'Satz');
      await popout.mouse.click(point.x, point.y, { button: 'right' });
      await expect(popout.locator('.menu')).toBeVisible();
      await expect(window.locator('.menu')).toHaveCount(0);
      await popout.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

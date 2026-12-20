import { SPELLCHECK_CHANNELS, type SpellcheckState } from '@mycel/core';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

const NOTE = 'Ein Satz zum Prüfen.\n';
const TABLE_NOTE = 'Text davor\n\n| Name | Ort |\n| ---- | --- |\n| Ada  | Wien |\n\nText danach\n';

async function openVault(app: ElectronApplication, window: Page, root: string): Promise<void> {
  await app.evaluate(({ dialog }, vaultRoot) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [vaultRoot],
    })) as unknown as typeof dialog.showOpenDialog;
  }, root);
  await window.getByRole('button', { name: 'Vault öffnen …' }).click();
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

/** Das `contextmenu` im DOM, ohne dass Chromium davon erfährt (siehe `spellcheck-menu.e2e.ts`). */
async function domContextMenu(editor: Locator): Promise<void> {
  await editor.evaluate((content) => {
    const box = content.getBoundingClientRect();
    content.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: box.x + 20,
        clientY: box.y + 10,
      }),
    );
  });
}

/**
 * Rechtschreibung Schritt 4: Einstellungs-Tab, Befehl und „Einschalten“ im Menü legen die Prüfung
 * in allen offenen Editoren um. Sprachen setzt der Test nicht, weil Chromium dafür ein
 * Wörterbuch aus dem Netz lädt; geprüft wird, was die Oberfläche zeigt.
 */
test('Der Tab „Rechtschreibung“ schaltet die Prüfung in offenen Editoren um', async ({
  app,
  window,
  consoleErrors,
}) => {
  test.setTimeout(60_000);
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-settings-'));
  try {
    await writeFile(path.join(root, 'Notiz.md'), NOTE);
    await writeFile(path.join(root, 'Tabelle.md'), TABLE_NOTE);
    await openVault(app, window, root);
    await window.locator('.mod-left-split [data-path="Tabelle.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await expect(editor).toHaveAttribute('spellcheck', 'true');
    const cell = window.locator('.cm-table-widget textarea.table-cell-input').first();
    await expect(cell).toHaveCount(1);
    expect(await cell.evaluate((el: HTMLTextAreaElement) => el.spellcheck)).toBe(true);

    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Rechtschreibung' }).click();
    const toggle = settings.getByRole('switch', { name: 'Rechtschreibung prüfen' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');

    // Ausschalten wirkt sofort im offenen Editor, auch in den Zellen der Tabelle.
    await toggle.click();
    await expect(editor).toHaveAttribute('spellcheck', 'false');
    await expect.poll(() => cell.evaluate((el: HTMLTextAreaElement) => el.spellcheck)).toBe(false);
    await expect.poll(async () => (await spellcheckState(window)).enabled).toBe(false);
    await expect
      .poll(() => app.evaluate(({ session }) => session.defaultSession.isSpellCheckerEnabled()))
      .toBe(false);
    await toggle.click();
    await expect(editor).toHaveAttribute('spellcheck', 'true');
    await expect.poll(() => cell.evaluate((el: HTMLTextAreaElement) => el.spellcheck)).toBe(true);

    // Sprachen: Unter macOS erkennt das System sie, sonst steht der Hinweis zum Download da.
    if (process.platform === 'darwin') {
      await expect(settings).toContainText('Das System erkennt die Sprache selbst');
    } else {
      await expect(settings).toContainText('lädt Chromium das Wörterbuch einer Sprache einmalig');
      await expect(settings).toContainText('vom Server von Google');
      const rows = settings.locator('[data-language]');
      expect(await rows.count()).toBeGreaterThan(10);
      const search = settings.getByRole('textbox', { name: 'Sprache suchen' });
      await search.fill('deutsch');
      await expect(rows.filter({ visible: true }).first()).toContainText('Deutsch');
      expect(await rows.filter({ visible: true }).count()).toBeLessThan(10);
      // Die Suche wieder leeren: Auf einem System in anderer Sprache (in der CI `en-US`) blendet
      // „deutsch“ die aktive Sprache aus, und ihr Schalter wäre nicht zu erreichen.
      await search.fill('');
      // Die letzte aktive Sprache bleibt an.
      const active = (await spellcheckState(window)).languages;
      expect(active.length).toBeGreaterThan(0);
      if (active.length === 1) {
        await settings.locator(`[data-language="${active[0]}"] [role="switch"]`).click();
        await expect(settings).toContainText('Mindestens eine Sprache bleibt aktiv.');
        expect((await spellcheckState(window)).languages).toEqual(active);
      }
    }

    // Eigene Wörter: hinzufügen, ungültig ablehnen, entfernen mit Rückgängig.
    const wordField = settings.getByRole('textbox', { name: 'Neues Wort' });
    await wordField.fill('zwei Wörter');
    await settings.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(settings).toContainText('kein Leerzeichen');
    await wordField.fill('Pilzmyzel');
    await wordField.press('Enter');
    await expect(settings.locator('.mycel-spellcheck-words')).toContainText('Pilzmyzel');
    expect((await spellcheckState(window)).words).toContain('Pilzmyzel');
    await expect(wordField).toHaveValue('');

    await settings.getByRole('button', { name: '„Pilzmyzel“ entfernen' }).click();
    await expect(settings.locator('.mycel-spellcheck-words')).not.toContainText('Pilzmyzel');
    expect((await spellcheckState(window)).words).not.toContain('Pilzmyzel');
    await window
      .locator('.notice', { hasText: 'aus dem Wörterbuch entfernt' })
      .getByRole('button', { name: 'Rückgängig' })
      .click();
    await expect(settings.locator('.mycel-spellcheck-words')).toContainText('Pilzmyzel');
    await settings.getByRole('button', { name: '„Pilzmyzel“ entfernen' }).click();
    await expect(settings.locator('.mycel-spellcheck-words')).not.toContainText('Pilzmyzel');

    // Der Befehl in der Befehlspalette schaltet um, mit Hinweis.
    await window.keyboard.press('Escape');
    await expect(settings).toHaveCount(0);
    await editor.click();
    await window.keyboard.press('Control+p');
    await window.keyboard.type('Rechtschreibprüfung umschalten');
    await window.keyboard.press('Enter');
    await expect(
      window.locator('.notice', { hasText: 'Rechtschreibprüfung ist ausgeschaltet.' }),
    ).toBeVisible();
    await expect(editor).toHaveAttribute('spellcheck', 'false');

    // Das Kontextmenü sagt es und bietet „Einschalten“ an.
    await domContextMenu(editor);
    await app.evaluate(({ BrowserWindow }) => {
      const target = BrowserWindow.getAllWindows().find((candidate) =>
        candidate.webContents.getURL().startsWith('file:'),
      );
      target?.webContents.emit(
        'context-menu',
        {},
        { misspelledWord: '', dictionarySuggestions: [], isEditable: true },
      );
    });
    const menu = window.locator('.menu');
    await expect(menu).toContainText('Rechtschreibprüfung ist ausgeschaltet');
    await menu.locator('.menu-item', { hasText: /^Einschalten$/ }).click();
    await expect(editor).toHaveAttribute('spellcheck', 'true');
    await expect.poll(async () => (await spellcheckState(window)).enabled).toBe(true);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Der Schalter überlebt den Neustart und gilt für neu geöffnete Editoren', async () => {
  test.setTimeout(60_000);
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-settings-profile-'));
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-settings-vault-'));
  let app = await launchMycel(profile);
  try {
    await writeFile(path.join(root, 'Notiz.md'), NOTE);
    let window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    await openVault(app, window, root);
    await expect(window.locator('.mod-left-split .nav-files-container')).toBeVisible();
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Rechtschreibung' }).click();
    await settings.getByRole('switch', { name: 'Rechtschreibung prüfen' }).click();
    await expect
      .poll(async () => JSON.parse(await readFile(path.join(profile, 'spellcheck.json'), 'utf8')))
      .toMatchObject({ enabled: false });
    await app.close();

    app = await launchMycel(profile);
    window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    // Der zuletzt geöffnete Vault kommt von selbst wieder.
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await expect(editor).toHaveAttribute('spellcheck', 'false');
    await window.keyboard.press('Control+Comma');
    await window
      .locator('.modal.mod-settings .vertical-tab-nav-item', { hasText: 'Rechtschreibung' })
      .click();
    await expect(
      window.locator('.modal.mod-settings').getByRole('switch', { name: 'Rechtschreibung prüfen' }),
    ).toHaveAttribute('aria-checked', 'false');
  } finally {
    await app.close().catch(() => undefined);
    await rm(profile, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

test('Der Schalter gilt auch im Editor eines Popout-Fensters', async ({ app, window }) => {
  test.setTimeout(60_000);
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-spell-popout-'));
  try {
    await writeFile(path.join(root, 'Notiz.md'), NOTE);
    await openVault(app, window, root);
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    const popoutPromise = app.waitForEvent('window');
    await window
      .locator('.mod-root .workspace-tab-header', { hasText: 'Notiz' })
      .click({ button: 'right' });
    await window.locator('.menu .menu-item', { hasText: 'In neues Fenster verschieben' }).click();
    const popout = await popoutPromise;
    const popoutEditor = popout.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    await expect(popoutEditor).toHaveAttribute('spellcheck', 'true');

    // Umgelegt wird im Hauptfenster; der Editor im anderen Fenster folgt.
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Rechtschreibung' }).click();
    const toggle = settings.getByRole('switch', { name: 'Rechtschreibung prüfen' });
    await toggle.click();
    await expect(popoutEditor).toHaveAttribute('spellcheck', 'false');
    await toggle.click();
    await expect(popoutEditor).toHaveAttribute('spellcheck', 'true');
    await popout.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

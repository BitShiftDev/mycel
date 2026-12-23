import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';

const lines = Array.from({ length: 60 }, (_, index) => `Zeile ${index + 1} im Wald.\n`).join('\n');
const FILES = {
  '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
  'Hut.md': `Der Hut schützt die Lamellen.\n\n| Teil | Farbe |\n| --- | --- |\n| Ring | weiß |\n\n${lines}`,
};

/** Was erst in Electron zählt: Ziehen, die Lage der schwebenden Leiste und der Neustart. */
test('Formatierungsleiste einstellen', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-toolbar-settings-'));
  try {
    for (const [file, content] of Object.entries(FILES)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.mod-root .mycel-today')).toBeVisible();
    await window.keyboard.press('Control+o');
    await window.locator('.mycel-search-field .prompt-input').fill('Hut');
    await window.keyboard.press('Enter');
    const bar = window.getByRole('toolbar', { name: 'Formatierung' });
    const button = (name: string) => bar.getByRole('button', { name, exact: true });
    const modal = window.locator('.mod-settings');
    const names = modal.locator('.mycel-toolbar-list .setting-item-name');
    const openSettings = async () => {
      await window.keyboard.press('Control+,');
      await modal.getByRole('tab', { name: 'Formatierungsleiste' }).click();
      await expect(names.first()).toBeVisible();
    };
    const box = async (locator: Locator) => (await locator.boundingBox())!;
    await expect(bar).toBeVisible();

    // Ziehen am Griff, ausblenden, unten anheften.
    await openSettings();
    const from = await box(modal.getByRole('button', { name: '„Fett“ verschieben' }));
    const to = await box(modal.getByRole('button', { name: '„Durchstreichen“ verschieben' }));
    await window.mouse.move(from.x + 8, from.y + 8);
    await window.mouse.down();
    await window.mouse.move(to.x + 8, to.y + to.height - 2, { steps: 5 });
    await window.screenshot({ path: 'test-results/toolbar-settings-drag.png' });
    await window.mouse.up();
    await expect(names.nth(2)).toHaveText('Fett');
    await modal.getByRole('switch', { name: '„Kursiv“ anzeigen' }).click();
    await modal.getByRole('combobox', { name: 'Position' }).selectOption('bottom');
    await window.screenshot({ path: 'test-results/toolbar-settings.png' });
    await window.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(bar.getByRole('button').first()).toHaveAccessibleName('Durchstreichen');
    await expect(button('Kursiv')).toHaveCount(0);
    const editor = await box(window.locator('.cm-editor'));
    const bottom = await box(bar);
    expect(bottom.y + bottom.height).toBeGreaterThan(editor.y + editor.height - 4);
    await button('Überschrift').click();
    const menu = await box(window.locator('.menu'));
    expect(menu.y + menu.height).toBeLessThanOrEqual(bottom.y + 8);
    await window.screenshot({ path: 'test-results/toolbar-bottom.png' });
    await window.keyboard.press('Escape');

    // Schwebend: erst nach dem Markieren, direkt daran und nie außerhalb der Notiz.
    await openSettings();
    await modal.getByRole('combobox', { name: 'Position' }).selectOption('floating');
    await window.keyboard.press('Escape');
    await expect(bar).toBeHidden();
    const line = window.locator('.cm-line', { hasText: 'Zeile 4 im' });
    await line.getByText('Zeile 4 im').dblclick({ position: { x: 10, y: 8 } });
    await expect(bar).toBeVisible();
    const text = await box(line);
    await expect
      .poll(async () => {
        const { y, height } = await box(bar);
        return text.y - (y + height);
      })
      .toBeGreaterThanOrEqual(0);
    expect(text.y - (await box(bar)).y).toBeLessThan(70);
    await window.screenshot({ path: 'test-results/toolbar-floating.png' });
    await button('Fett').click();
    await expect(button('Fett')).toHaveAttribute('aria-pressed', 'true');
    await expect
      .poll(() => readFile(path.join(root, 'Hut.md'), 'utf8'))
      .toContain('**Zeile** 4 im Wald.');
    await window.keyboard.press('Escape');
    await expect(bar).toBeHidden();

    // Alles markiert, die Auswahl reicht weit über den Rand.
    await window.keyboard.press('Control+a');
    await expect(bar).toBeVisible();
    const scroller = await box(window.locator('.cm-scroller'));
    await expect.poll(async () => (await box(bar)).y).toBeGreaterThanOrEqual(scroller.y);
    await window.screenshot({ path: 'test-results/toolbar-floating-all.png' });
    await window.keyboard.press('ArrowLeft');
    await expect(bar).toBeHidden();

    // Schmal bleibt sie in der Notiz, der Rest steht unter „Mehr“.
    const resize = (width: number) =>
      app.evaluate(
        ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size, 800),
        width,
      );
    await resize(620);
    await line.getByText('4 im').dblclick();
    await expect(button('Mehr')).toBeVisible();
    await expect
      .poll(async () => {
        const [note, { x, width }] = [await box(window.locator('.cm-scroller')), await box(bar)];
        return x >= note.x && x + width <= note.x + note.width;
      })
      .toBe(true);
    await window.screenshot({ path: 'test-results/toolbar-floating-narrow.png' });
    await resize(1280);
    await expect(button('Mehr')).toBeHidden();

    // In der ersten Zeile und in einer Zelle.
    await window.getByText('Lamellen').dblclick();
    await expect(bar).toBeVisible();
    await window.screenshot({ path: 'test-results/toolbar-floating-first.png' });
    await window.locator('.table-cell', { hasText: 'weiß' }).click();
    await expect(bar).toBeHidden();
    await window.keyboard.press('Shift+Home');
    await expect(button('Fett')).toBeVisible();
    await expect(button('Aufzählung')).toHaveAttribute('aria-disabled', 'true');
    await window.emulateMedia({ colorScheme: 'dark' });
    await window.screenshot({ path: 'test-results/toolbar-floating-cell.png' });
    await button('Fett').click();
    await expect
      .poll(() => readFile(path.join(root, 'Hut.md'), 'utf8'))
      .toMatch(/\| \*\*weiß\*\* +\|/);

    // Die Wahl gilt für das Gerät, nicht für den Vault.
    const stored = await window.evaluate(() => localStorage.getItem('mycel.format-toolbar'));
    expect(JSON.parse(stored!)).toMatchObject({ position: 'floating' });
    await openSettings();
    await window.screenshot({ path: 'test-results/toolbar-settings-dark.png' });
    await modal.getByRole('switch', { name: 'Leiste anzeigen' }).click();
    await modal.getByRole('button', { name: 'Zurücksetzen' }).click();
    await window.keyboard.press('Escape');
    await expect(button('Kursiv')).toBeVisible();
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

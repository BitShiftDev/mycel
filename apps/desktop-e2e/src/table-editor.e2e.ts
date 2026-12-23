import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const TABLE = ['| Name | Ort |', '| ---- | --- |', '| Ada  | Wien |', '| Bob  | Graz |'].join('\n');
const NOTE = `# Tabellen\n\nText davor\n\n${TABLE}\n\nText danach\n`;

/**
 * Bauplan 5, P4: Tabellen im Editor. Geprüft wird in Electron, was jsdom nicht kann: Layout der
 * Griffe und Plus-Knöpfe, Fokus in den Zellen innerhalb des Editors und der Weg bis in die Datei.
 */
test('Tabellen bearbeiten: Zellen, Spalten und Zeilen markieren, löschen und ergänzen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-table-'));
  try {
    const file = path.join(root, 'Tabelle.md');
    await writeFile(file, NOTE);
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Tabelle.md"]').click();

    const widget = window.locator('.markdown-source-view .cm-table-widget');
    await expect(widget).toBeVisible();
    await expect(widget.locator('textarea.table-cell-input')).toHaveCount(6);
    const saved = () => readFile(file, 'utf8');

    // Die Griffe haben eine Fläche, die man treffen kann.
    const handleBox = await widget.locator('.table-col-handle').first().boundingBox();
    expect(handleBox?.height).toBeGreaterThanOrEqual(12);
    expect(handleBox?.width).toBeGreaterThanOrEqual(40);
    await window.screenshot({ path: 'test-results/table-rest.png' });
    // Eine Tabelle, die in die Breite passt, scrollt nicht.
    const overflow = () =>
      widget.locator('.table-wrapper').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);

    // Eine Zelle bearbeiten: Klick, tippen, die Datei bekommt den Text.
    await widget.locator('.table-cell-display', { hasText: 'Wien' }).click();
    await window.keyboard.type(' Mitte');
    await expect(widget.locator('textarea.table-cell-input:focus')).toHaveValue('Wien Mitte');
    await expect.poll(saved).toContain('| Wien Mitte |');

    // Tab geht weiter, in der letzten Zelle entsteht eine neue Zeile.
    await window.keyboard.press('Tab');
    await window.keyboard.press('Tab');
    await window.keyboard.press('Tab');
    await window.keyboard.press('Tab');
    await expect(widget.locator('tbody tr')).toHaveCount(3);
    await window.keyboard.type('Eva');
    await expect.poll(saved).toContain('| Eva ');

    // Spalte markieren, die Leiste erscheint, löschen mit der Entf-Taste.
    await widget.locator('.table-col-handle').nth(1).click();
    await expect(widget.locator('.table-toolbar')).toContainText('1 Spalte markiert');
    await expect(widget.locator('.table-cell.is-selected')).toHaveCount(4);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await window.screenshot({ path: 'test-results/table-selected.png' });
    await window.keyboard.press('Delete');
    await expect(widget.locator('thead th')).toHaveCount(1);
    await expect(widget.locator('.table-toolbar')).toContainText('1 Spalte gelöscht');
    await expect.poll(saved).not.toContain('Wien');

    // Rückgängig aus der Leiste bringt sie zurück.
    await widget.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(widget.locator('thead th')).toHaveCount(2);
    await expect.poll(saved).toContain('Wien Mitte');

    // Per Klick ergänzen: Spalte rechts außen und eine Zeile am Ende.
    await widget.locator('thead th').last().hover();
    await widget.locator('thead th .table-col-btn:not(.mod-before)').last().click();
    await expect(widget.locator('thead th')).toHaveCount(3);
    await widget.locator('tbody tr').last().locator('td').first().hover();
    await widget.locator('tbody tr .table-row-btn:not(.mod-before)').last().click();
    await expect(widget.locator('tbody tr')).toHaveCount(4);
    await window.screenshot({ path: 'test-results/table-added.png' });

    // Ganze Zeilen markieren und löschen.
    await widget.locator('.table-row-handle').nth(0).click();
    await widget
      .locator('.table-row-handle')
      .nth(1)
      .click({ modifiers: ['Shift'] });
    await expect(widget.locator('.table-toolbar')).toContainText('2 Zeilen markiert');
    await widget.getByRole('button', { name: 'Löschen' }).click();
    await expect(widget.locator('tbody tr')).toHaveCount(2);

    // Der Quelltext ist weiter erreichbar und bleibt gültiges Markdown.
    await widget.getByRole('button', { name: 'Quelltext der Tabelle bearbeiten' }).click();
    await expect(window.locator('.markdown-source-view .cm-table-widget')).toHaveCount(0);
    await expect(window.locator('.markdown-source-view .cm-content')).toContainText('| Name');
    await expect.poll(saved).toMatch(/^\| Name +\| Ort +\| +\|$/m);

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Tabelle in Ruhe: ganze Wörter, unsichtbare Griffe, ein Zustand zur Zeit', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-table-rest-'));
  try {
    const word = 'Entscheidungsunterstützungssystem';
    const address = `https://example.org/${'pfad/'.repeat(20)}`;
    const table = ['| System | Aufgabe |', '| --- | --- |', `| ${word} | Szenarien |`];
    const wide = ['| Lang | Kurz |', '| --- | --- |', `| ${address} | x |`];
    await writeFile(
      path.join(root, 'Ruhe.md'),
      `Text\n\n${table.join('\n')}\n\nText\n\n${wide.join('\n')}\n\nEnde\n`,
    );
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Ruhe.md"]').click();
    const widgets = window.locator('.markdown-source-view .cm-table-widget');
    await expect(widgets).toHaveCount(2);
    const widget = widgets.first();

    // Das lange Wort steht in einer Zeile, die Webadresse bricht um, und nichts scrollt.
    const lines = (text: string) =>
      widgets
        .locator('.table-cell-display', { hasText: text })
        .first()
        .evaluate((el) => {
          const range = el.ownerDocument.createRange();
          range.selectNodeContents(el);
          return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
        });
    expect(await lines(word)).toBe(1);
    expect(await lines('example.org')).toBeGreaterThan(1);
    for (const wrapper of await widgets.locator('.table-wrapper').all()) {
      expect(await wrapper.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(await wrapper.evaluate((el: HTMLElement) => el.offsetHeight - el.clientHeight)).toBe(
        0,
      );
    }

    // In Ruhe ist kein Werkzeug zu sehen, unter der Maus nur das an dieser Stelle.
    const visible = (selector: string) =>
      widget
        .locator(selector)
        .evaluateAll((els) => els.filter((el) => getComputedStyle(el).opacity === '1').length);
    const tools = '.table-grip, .table-col-btn, .table-row-btn, .table-source-btn';
    await window.mouse.move(1, 1);
    await expect.poll(() => visible(tools)).toBe(0);
    await widget.locator('.table-cell-display', { hasText: 'Szenarien' }).hover();
    await expect.poll(() => visible('.table-col-handle .table-grip')).toBe(1);
    expect(await visible('.table-row-handle .table-grip')).toBe(1);
    expect(await visible('.table-source-btn')).toBe(1);

    // „Quelltext“ liegt frei: nicht auf dem Plus der letzten Spalte.
    const source = await widget.locator('.table-source-btn').boundingBox();
    const plus = await widget.locator('th:last-child .table-col-btn').boundingBox();
    expect(source!.x + source!.width).toBeLessThanOrEqual(plus!.x);

    // Markiert heißt: Fläche in den Zellen, kein Fokusring dazu. Schreiben hebt es auf.
    const rings = () =>
      widget
        .locator('.table-cell')
        .evaluateAll(
          (els) => els.filter((el) => getComputedStyle(el).outlineStyle !== 'none').length,
        );
    await widget.locator('.table-row-handle').click();
    await expect(widget.locator('.table-cell.is-selected')).toHaveCount(2);
    expect(await rings()).toBe(0);
    await widget.locator('.table-cell-display', { hasText: 'Szenarien' }).click();
    await expect(widget.locator('.table-cell.is-selected')).toHaveCount(0);
    expect(await rings()).toBe(1);

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Tabelle einfügen über die Befehlspalette', async ({ app, window, consoleErrors }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-table-new-'));
  try {
    const file = path.join(root, 'Leer.md');
    await writeFile(file, 'Anfang\n');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Leer.md"]').click();
    await window.locator('.markdown-source-view .cm-content').click();
    await window.keyboard.press('Control+p');
    await window.keyboard.type('Tabelle einfügen');
    await window.keyboard.press('Enter');

    const widget = window.locator('.markdown-source-view .cm-table-widget');
    await expect(widget).toBeVisible();
    await expect(widget.locator('textarea.table-cell-input:focus')).toHaveCount(1);
    await window.keyboard.type('Titel');
    await window.keyboard.press('Tab');
    await window.keyboard.type('Wert');
    await expect.poll(() => readFile(file, 'utf8')).toMatch(/^\| Titel \| Wert +\| +\|$/m);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

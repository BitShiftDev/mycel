import type { Locator } from '@playwright/test';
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

    // Ein Klick auf den Griff markiert die Spalte und öffnet daneben ihr Menü.
    const menu = window.locator('.menu');
    const notice = window.locator('.notice');
    const columnHandle = widget.locator('.table-col-handle').nth(1);
    await columnHandle.click();
    await expect(menu).toContainText('A → Z sortieren');
    await expect(widget.locator('.table-cell.is-selected')).toHaveCount(4);
    const menuBox = await menu.boundingBox();
    const columnBox = await columnHandle.boundingBox();
    expect(menuBox!.y).toBeGreaterThanOrEqual(columnBox!.y + columnBox!.height);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await window.screenshot({ path: 'test-results/table-selected.png' });
    // Derselbe Griff schließt es wieder und hebt die Markierung auf.
    await columnHandle.click();
    await expect(menu).toHaveCount(0);
    await expect(widget.locator('.table-cell.is-selected')).toHaveCount(0);

    // Escape schließt nur das Menü; vom Griff aus löscht die Entf-Taste.
    await columnHandle.click();
    await window.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await window.keyboard.press('Delete');
    await expect(widget.locator('thead th')).toHaveCount(1);
    await expect(notice).toContainText('1 Spalte gelöscht');
    await expect.poll(saved).not.toContain('Wien');

    // Rückgängig aus dem Hinweis bringt sie zurück.
    await notice.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(widget.locator('thead th')).toHaveCount(2);
    await expect.poll(saved).toContain('Wien Mitte');

    // Sortieren aus dem Menü, dann eine Zeile mit Alt+Pfeil aus der Zelle zurück nach oben.
    const places = () =>
      widget
        .locator('tbody tr td:last-child .table-cell-input')
        .evaluateAll((els) => els.map((el) => (el as HTMLTextAreaElement).value));
    await columnHandle.click();
    await menu.getByRole('menuitem', { name: 'A → Z sortieren' }).click();
    await expect.poll(places).toEqual(['Eva', 'Graz', 'Wien Mitte']);
    await widget.locator('.table-cell-display', { hasText: 'Wien Mitte' }).click();
    await window.keyboard.press('Alt+ArrowUp');
    await window.keyboard.press('Alt+ArrowUp');
    await expect.poll(places).toEqual(['Wien Mitte', 'Eva', 'Graz']);
    await window.keyboard.type('!');
    await expect(widget.locator('textarea.table-cell-input:focus')).toHaveValue('Wien Mitte!');
    await expect.poll(saved).toMatch(/Wien Mitte!.*\n.*Eva.*\n.*Graz/);

    // Rechtsklick in einer Zelle: dieselben Menüs für Zeile und Spalte.
    await widget.locator('.table-cell-display', { hasText: 'Eva' }).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Zeile' }).click();
    await expect(widget.locator('td.is-selected')).toHaveCount(2);
    await window.screenshot({ path: 'test-results/table-cell-menu.png' });
    await menu.getByRole('menuitem', { name: 'Nach unten' }).click();
    await expect(menu).toHaveCount(0);
    await expect.poll(places).toEqual(['Wien Mitte!', 'Graz', 'Eva']);

    // Die Tastatur öffnet das Menü am Griff, auf den der Fokus nach dem Verschieben kam.
    await expect(widget.locator('.table-row-handle:focus')).toHaveCount(1);
    await window.keyboard.press('Shift+F10');
    await expect(menu).toContainText('Inhalt leeren');
    await window.keyboard.press('Escape');

    // Ein Klick in den Text daneben hebt die Markierung auf.
    await expect(widget.locator('td.is-selected')).toHaveCount(2);
    await window.locator('.cm-line', { hasText: 'Text davor' }).click();
    await expect(widget.locator('td.is-selected')).toHaveCount(0);

    // Per Klick ergänzen: Die Leisten am Rand hängen eine Spalte und eine Zeile an.
    await widget.getByRole('button', { name: 'Spalte anhängen' }).click();
    await expect(widget.locator('thead th')).toHaveCount(3);
    await widget.getByRole('button', { name: 'Zeile anhängen' }).click();
    await expect(widget.locator('tbody tr')).toHaveCount(4);
    await window.screenshot({ path: 'test-results/table-added.png' });

    // Ganze Zeilen markieren und löschen.
    await widget.locator('.table-row-handle').nth(0).click();
    await widget
      .locator('.table-row-handle')
      .nth(1)
      .click({ modifiers: ['Shift'] });
    await expect(menu).toContainText('2 Zeilen markiert');
    await menu.getByRole('menuitem', { name: '2 Zeilen löschen' }).click();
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

    // Auch bei krummen Breiten, die je nach Schrift entstehen, bleibt kein Pixel zum Scrollen.
    const scrolling = await widget.locator('.table-wrapper').evaluate((el: HTMLElement) => {
      const sizes = Array.from({ length: 60 }, (_, index) => 12 + index * 0.13);
      const found = sizes.filter((size) => {
        el.style.fontSize = `${size}px`;
        return el.scrollWidth > el.clientWidth;
      });
      el.style.fontSize = '';
      return found;
    });
    expect(scrolling).toEqual([]);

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

    // „Quelltext“ liegt frei: nicht auf der Leiste rechts.
    const source = await widget.locator('.table-source-btn').boundingBox();
    const bar = await widget.locator('.table-col-btn.mod-end').boundingBox();
    expect(source!.x + source!.width).toBeLessThanOrEqual(bar!.x + 1);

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

/**
 * Was jsdom nicht kann: ob der Browser beim Ziehen Text markiert, wo Kopieren und Einfügen ankommen
 * und ob Griff, Plus und Leiste sich nicht verdecken.
 */
test('Tabelle mit der Maus: ziehen, einfügen, Zellen markieren und übertragen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-table-mouse-'));
  try {
    const file = path.join(root, 'Maus.md');
    const rows = ['| Kopf | Ort | Zahl |', '| --- | --- | --- |', '| eins | [[Ziel]] | 1 |'];
    rows.push('| zwei | **Graz** | 2 |', '| drei | Linz | 3 |');
    await writeFile(file, `Text davor\n\n${rows.join('\n')}\n\nText danach\n`);
    await writeFile(path.join(root, 'Ziel.md'), 'Angekommen\n');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Maus.md"]').click();
    const widget = window.locator('.markdown-source-view .cm-table-widget');
    await expect(widget).toBeVisible();
    const { mouse, keyboard } = window;

    const texts = () =>
      widget
        .locator('tr')
        .evaluateAll((trs) =>
          trs.map((tr) => [...tr.querySelectorAll('textarea')].map(({ value }) => value).join(' ')),
        );
    const cell = (row: number, column: number) =>
      widget.locator(`.table-cell:has([data-row="${row}"][data-column="${column}"])`);
    const box = async (locator: Locator) => (await locator.boundingBox())!;
    const center = async (locator: Locator) => {
      const { x, y, width, height } = await box(locator);
      return [x + width / 2, y + height / 2] as const;
    };
    const drag = async (from: Locator, to: Locator, shot?: string) => {
      await mouse.move(...(await center(from)));
      await mouse.down();
      await mouse.move(...(await center(to)), { steps: 8 });
      if (shot) await window.screenshot({ path: `test-results/${shot}.png` });
      await mouse.up();
    };
    const line = widget.locator('.table-line');

    // Am Griff ziehen: Die Zeile landet, wo die Linie steht, und es geht kein Menü auf.
    const last = await box(cell(3, 0));
    await mouse.move(...(await center(widget.locator('.table-row-handle').first())));
    await mouse.down();
    await mouse.move(last.x, last.y + last.height - 4, { steps: 8 });
    await expect(line).toHaveClass(/is-shown/);
    const drop = await box(line);
    const target = await box(cell(3, 0));
    expect(Math.abs(drop.y + 1 - (target.y + target.height))).toBeLessThanOrEqual(1.5);
    // Kein Tooltip verdeckt die Stelle, auch wenn man dort wartet.
    await window.waitForTimeout(800);
    await expect(window.locator('.tooltip')).toHaveCount(0);
    await window.screenshot({ path: 'test-results/table-drag-row.png' });
    await mouse.up();
    await expect
      .poll(texts)
      .toEqual(['Kopf Ort Zahl', 'zwei **Graz** 2', 'drei Linz 3', 'eins [[Ziel]] 1']);
    await expect(window.locator('.menu')).toHaveCount(0);
    await expect(line).not.toHaveClass(/is-shown/);
    await drag(widget.locator('.table-col-handle').nth(2), cell(1, 0));
    await expect.poll(texts).toContain('2 zwei **Graz**');
    await keyboard.press('Control+z');
    await keyboard.press('Control+z');
    await expect.poll(texts).toContain('eins [[Ziel]] 1');

    // Einfügelinie: erscheint an der Kante, das Plus ist groß genug und liegt frei.
    const first = await box(cell(1, 0));
    await mouse.move(first.x + first.width / 2, first.y + first.height / 2);
    await expect(line).not.toHaveClass(/is-shown/);
    await mouse.move(first.x + first.width / 2, first.y + first.height - 2);
    await expect(line).toHaveCSS('opacity', '1');
    const plus = widget.locator('[data-edge].is-near');
    await mouse.move(first.x, first.y + first.height - 2, { steps: 4 });
    await expect(plus).toHaveCSS('opacity', '1');
    await window.screenshot({ path: 'test-results/table-insert-line.png' });
    const size = await plus.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const [x, y] = [rect.x + rect.width / 2, rect.y + rect.height / 2];
      const steps = Array.from({ length: 61 }, (_, index) => index - 30);
      return [
        steps.filter((offset) => document.elementFromPoint(x + offset, y) === el).length,
        steps.filter((offset) => document.elementFromPoint(x, y + offset) === el).length,
      ];
    });
    expect(Math.min(...size)).toBeGreaterThanOrEqual(24);
    await plus.click();
    await expect(widget.locator('tbody tr')).toHaveCount(4);
    await keyboard.type('neu');
    await expect.poll(texts).toContain('neu  ');

    // Über Zellen ziehen, auch aus einer, in der man schreibt: ein Rechteck, kein markierter Text.
    await cell(2, 0).click();
    await drag(cell(2, 0), cell(3, 1), 'table-range');
    await expect(widget.locator('.is-selected')).toHaveCount(4);
    await expect(widget.locator('.is-editing')).toHaveCount(0);
    await drag(cell(3, 1), cell(4, 2));
    await expect(widget.locator('.is-selected')).toHaveCount(4);
    expect(await window.evaluate(() => document.getSelection()?.toString() ?? '')).toBe('');
    await expect(widget).toBeVisible();

    // Kopieren legt Text mit Tabulatoren ab, Einfügen in eine Zelle nimmt das Markdown.
    await keyboard.press('Control+c');
    const clipboard = () => app.evaluate(({ clipboard }) => clipboard.readText());
    await expect.poll(clipboard).toBe('Graz\t2\nLinz\t3');
    await cell(4, 1).click();
    await keyboard.press('Control+v');
    await expect.poll(texts).toContain('drei **Graz** 2');
    await expect(widget.locator('tbody tr')).toHaveCount(5);
    await expect(widget.locator('.is-selected')).toHaveCount(4);
    await keyboard.press('Delete');
    await expect.poll(texts).toContain('drei  ');
    await keyboard.press('Control+z');
    await keyboard.press('Control+z');
    await expect(widget.locator('tbody tr')).toHaveCount(4);

    // Aus einer Tabellenkalkulation: HTML mit Umbruch in der Zelle.
    await app.evaluate(({ clipboard, ClipboardItem }) =>
      clipboard.write([
        new ClipboardItem({
          'text/plain': '"a\nb"\tc',
          'text/html': '<table><tr><td>a<br>b</td><td>c</td></tr></table>',
        }),
      ]),
    );
    await cell(2, 0).click();
    await keyboard.press('Control+v');
    await expect.poll(texts).toContain('a\nb c ');
    await expect.poll(() => readFile(file, 'utf8')).toContain('| a<br>b |');

    // Umschalt+Enter bricht um, die Zelle wächst mit.
    await cell(4, 0).click();
    const before = (await box(cell(4, 0))).height;
    await keyboard.press('Shift+Enter');
    await keyboard.type('unten');
    expect((await box(cell(4, 0))).height).toBeGreaterThan(before + 10);
    await expect.poll(() => readFile(file, 'utf8')).toContain('| drei<br>unten |');

    // Mit der Tastatur: Umschalt+Pfeil am Rand der Zelle, Escape führt zurück.
    await keyboard.press('Shift+ArrowRight');
    await keyboard.press('Shift+ArrowUp');
    await expect(widget.locator('.is-selected')).toHaveCount(4);
    await keyboard.press('Escape');
    await expect(cell(4, 0).locator('textarea')).toBeFocused();
    await window.screenshot({ path: 'test-results/table-mouse-end.png' });

    // Im Text daneben wird aus kopierten Zellen wieder eine Tabelle.
    await keyboard.press('Shift+ArrowUp');
    await drag(cell(3, 1), cell(4, 2));
    await keyboard.press('Control+c');
    await window.locator('.cm-line', { hasText: 'Text danach' }).click();
    await keyboard.press('Control+v');
    await expect(window.locator('.markdown-source-view .cm-table-widget')).toHaveCount(2);

    // Strg+Klick öffnet den Link in einer Zelle, ein einfacher Klick bearbeitet sie.
    await keyboard.press('Control+z');
    await expect(widget).toHaveCount(1);
    await cell(1, 1).locator('a').click();
    await expect(cell(1, 1).locator('textarea')).toBeFocused();
    await keyboard.press('Escape');
    await cell(1, 1)
      .locator('a')
      .click({ modifiers: ['Control'] });
    await expect(window.locator('.cm-content', { hasText: 'Angekommen' })).toBeVisible();
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** Was jsdom nicht kann: MathJax, geladene Bilder, Farben aus dem CSS und getippte Tasten. */
test('Tabelle zeigt Formeln, Bilder und Markierungen, und Escape lässt die Tastatur frei', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-table-content-'));
  try {
    const image =
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#888"/></svg>';
    await writeFile(path.join(root, 'Bild.svg'), image);
    const file = path.join(root, 'Inhalt.md');
    const rows = [
      '| Kennzahl | Formel |',
      '| --- | --- |',
      '| ==Marge== | $\\frac{a}{b}$ |',
      '| ![[Bild.svg]] | `code` | Rest |',
    ];
    await writeFile(
      file,
      `Text ==hell==\n\n${rows.join('\n')}\n\nMitte\n\n> [!note] Titel\n> Inhalt\n\nEnde\n`,
    );
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Inhalt.md"]').click();
    const editor = window.locator('.markdown-source-view');
    const widget = editor.locator('.cm-table-widget');

    await expect(widget.locator('.math mjx-container')).toBeVisible();
    const loaded = () =>
      widget.locator('img').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth);
    await expect.poll(loaded).toBe(80);
    const background = (selector: string) =>
      editor
        .locator(selector)
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await background('.table-cell-display mark')).toBe(await background('.cm-highlight'));

    // Ein Callout behält unter der Maus seine Fläche und bekommt keine zweite dahinter.
    const callout = editor.locator('.cm-callout');
    await callout.hover();
    expect(await background('.cm-callout')).toBe('rgba(0, 0, 0, 0)');

    // Nach Escape bleibt die Zelle markiert, und Tippen schreibt in ihr weiter.
    await widget.locator('.table-cell-display', { hasText: 'Marge' }).click();
    await window.keyboard.press('Escape');
    await expect(widget.locator('.table-cell.is-selected')).toHaveCount(1);
    await window.keyboard.type('!');
    await expect(widget.locator('.table-cell.is-editing textarea')).toHaveValue('==Marge==!');
    await window.keyboard.press('Escape');
    await window.keyboard.press('ArrowDown');
    await expect(widget.locator('.table-cell.is-editing textarea')).toHaveValue('![[Bild.svg]]');

    // Die Zelle ohne Überschrift übersteht das Tippen.
    await window.keyboard.press('Control+s');
    await expect
      .poll(() => readFile(file, 'utf8'))
      .toContain('| ![[Bild.svg]] | `code`        | Rest |');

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

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('In Zellen schreiben wie im Text und Tabellen aus Excel einfügen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-table-cells-'));
  try {
    const file = path.join(root, 'Tabelle.md');
    await writeFile(file, `${TABLE}\n\nEnde\n`);
    await writeFile(path.join(root, 'Pilzkunde.md'), '# Pilzkunde\n');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Tabelle.md"]').click();
    const saved = () => readFile(file, 'utf8');
    const editor = window.locator('.markdown-source-view');
    const widget = editor.locator('.cm-table-widget').first();

    // Die Notiz beginnt mit der Tabelle und zeigt sie trotzdem, nicht ihren Quelltext.
    await expect(widget).toBeVisible();
    await widget.locator('.table-cell-display', { hasText: 'Ada' }).dblclick();
    await window.keyboard.press('Control+a');
    await window.keyboard.press('Control+b');
    await expect(widget.locator('textarea:focus')).toHaveValue('**Ada**');

    // Vorschläge erscheinen unter der Zelle; Eingabe wählt, statt eine Zeile tiefer zu gehen.
    await window.keyboard.press('Tab');
    await window.keyboard.press('End');
    await window.keyboard.type(', [[Pilz');
    const suggestion = window.locator('.suggestion-container .suggestion-item');
    await expect(suggestion).toHaveText('Pilzkunde');
    const cellBox = await widget.locator('.table-cell.is-editing').boundingBox();
    expect((await suggestion.boundingBox())!.y).toBeGreaterThan(cellBox!.y + cellBox!.height - 4);
    await window.screenshot({ path: 'test-results/table-suggest.png' });
    await window.keyboard.press('Enter');
    await window.keyboard.type('!');
    await expect(widget.locator('textarea:focus')).toHaveValue('Wien, [[Pilzkunde]]!');
    await expect.poll(saved).toContain('| **Ada** | Wien, [[Pilzkunde]]! |');

    // Ein Bild aus der Zwischenablage kommt in die Zelle.
    await window.keyboard.press('Tab');
    await window.keyboard.press('Tab');
    await window.keyboard.press('End');
    await app.evaluate(async ({ clipboard, ClipboardItem }, data) => {
      const image = new Blob([Buffer.from(data, 'base64')], { type: 'image/png' });
      await clipboard.write([new ClipboardItem({ 'image/png': image })]);
    }, PNG);
    await window.keyboard.press('Control+v');
    await expect.poll(saved).toMatch(/\| Graz!\[\[Eingefügt [\d-]+ \d{6}\.png\]\] +\|/);

    await window.keyboard.press('Control+f');
    await expect(window.locator('.mod-root .cm-search')).toBeVisible();
    await window.keyboard.press('Escape');

    // Zellen aus einer Tabellenkalkulation werden im Text eine Tabelle, auf Wunsch wieder Text.
    await editor.locator('.cm-line', { hasText: 'Ende' }).click();
    await window.keyboard.press('Control+End');
    await app.evaluate(({ clipboard }) => clipboard.writeText('Fach\tNote\nMathe\t2'));
    await window.keyboard.press('Control+v');
    await expect(editor.locator('.cm-table-widget')).toHaveCount(2);
    await expect.poll(saved).toContain('| Fach  | Note |\n| ----- | ---- |\n| Mathe | 2    |');
    await window.locator('.notice').getByRole('button', { name: 'Als Text einfügen' }).click();
    await expect(editor.locator('.cm-table-widget')).toHaveCount(1);
    await expect.poll(saved).toContain('Fach\tNote\nMathe\t2');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Breite Tabellen reichen über die Textspalte hinaus, aber nicht aus der Notiz', async ({
  app,
  window,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-table-wide-'));
  try {
    const row = (text: string) => `| ${Array.from({ length: 20 }, () => text).join(' | ')} |`;
    await writeFile(
      path.join(root, 'Breit.md'),
      `# Breit\n\n${[row('Spalte'), row('---'), row('Zelleninhalt')].join('\n')}\n`,
    );
    await app.evaluate(({ dialog, BrowserWindow }, vaultRoot) => {
      BrowserWindow.getAllWindows()[0]!.setSize(1500, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Breit.md"]').click();
    const wrapper = window.locator('.markdown-source-view .table-wrapper');
    await expect(wrapper).toBeVisible();
    const right = async (selector: string) => {
      const box = await window.locator(selector).boundingBox();
      return box!.x + box!.width;
    };
    const table = await right('.markdown-source-view .table-frame');
    expect(table).toBeGreaterThan(await right('.markdown-source-view .cm-content'));
    expect(table).toBeLessThan(await right('.markdown-source-view .cm-scroller'));
    // Rechts geht es weiter, links noch nicht.
    const mask = () => wrapper.evaluate((el) => getComputedStyle(el).maskImage);
    expect(await mask()).toContain('to left');
    await wrapper.evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await expect.poll(mask).not.toContain('to left');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

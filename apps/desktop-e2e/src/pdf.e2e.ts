import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';
import { testPdf } from './test-pdf';

const NOTE = `# Lesen

![[Buch.pdf#page=3&height=360]]

Weiter bei [[Buch.pdf#page=4]].

\`\`\`pdfprobe
x
\`\`\`
`;

/** Plugin, das PDF.js über die öffentliche API nutzt (\`obsidian.d.ts\`). */
const PLUGIN = `
const obsidian = require('obsidian');
module.exports = class extends obsidian.Plugin {
  onload() {
    this.registerMarkdownCodeBlockProcessor('pdfprobe', async (source, el) => {
      const pdfjs = await obsidian.loadPdfJs();
      const data = await this.app.vault.readBinary(this.app.vault.getFileByPath('Buch.pdf'));
      const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
      const document = await task.promise;
      el.createDiv({
        cls: 'probe-result',
        text: [pdfjs === window.pdfjsLib, document.numPages].join(' '),
      });
      await task.destroy();
    });
  }
};
`;

const CANVAS = {
  nodes: [
    {
      id: 'buch',
      type: 'file',
      file: 'Buch.pdf',
      subpath: '#page=5',
      x: 0,
      y: 0,
      width: 420,
      height: 520,
    },
  ],
};

/**
 * Bauplan 5, P4: PDF. Geprüft wird in Electron, was jsdom nicht kann: PDF.js als Modul samt Worker
 * aus den Dateien der App, gezeichnete Seiten, auswählbarer Text, Rollen und Einbettungen.
 */
test('PDF lesen: blättern, zoomen, markieren, einbetten und per Plugin laden', async ({
  app,
  window,
  consoleErrors,
}) => {
  const messages: string[] = [];
  window.on('console', (message) => messages.push(message.text()));
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-pdf-'));
  try {
    const pdf = testPdf(12);
    await writeFile(path.join(root, 'Buch.pdf'), pdf);
    await writeFile(path.join(root, 'Notiz.md'), NOTE);
    await writeFile(path.join(root, 'Plan.canvas'), JSON.stringify(CANVAS));
    const plugin = path.join(root, '.obsidian/plugins/probe');
    await mkdir(plugin, { recursive: true });
    await writeFile(
      path.join(plugin, 'manifest.json'),
      JSON.stringify({ id: 'probe', name: 'Probe', version: '1.0.0', minAppVersion: '1.0.0' }),
    );
    await writeFile(path.join(plugin, 'main.js'), PLUGIN);
    await writeFile(path.join(root, '.obsidian/community-plugins.json'), '["probe"]');

    await window.evaluate((vaultRoot) => {
      localStorage.setItem('mycel.pluginTrust', JSON.stringify({ [vaultRoot]: true }));
    }, root);
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    await window.locator('.mod-left-split [data-path="Buch.pdf"]').click();
    const view = window.locator('.mod-root .workspace-leaf-content[data-type="pdf"]:visible');
    const pageInput = view.locator('.pdf-page-input');
    const page = (number: number) => view.locator(`.page[data-page-number="${number}"]`);
    await expect(view.locator('.pdf-page-count')).toHaveText('von 12');
    await expect(page(1).locator('.textLayer')).toContainText('Seite 1 im Testbuch');
    // Wirklich gezeichnet: Der Balken der Seite hat Farbe.
    const painted = () =>
      page(1)
        .locator('canvas')
        .evaluate((canvas: HTMLCanvasElement) => {
          const x = Math.round(canvas.width * (200 / 595));
          const y = Math.round(canvas.height * (132 / 842));
          const [red, , blue] = canvas.getContext('2d')!.getImageData(x, y, 1, 1).data;
          return blue! - red!;
        });
    await expect.poll(painted).toBeGreaterThan(80);
    // Der Worker läuft wirklich; ohne ihn rechnete PDF.js im Hauptthread.
    expect(messages.filter((text) => /fake worker/i.test(text))).toEqual([]);
    await window.screenshot({ path: 'test-results/pdf.png' });

    // Die unsichtbare Textebene liegt über dem Bild und lässt sich markieren.
    const line = page(1).locator('.textLayer span', { hasText: 'Testbuch' });
    const box = await line.boundingBox();
    if (!box) throw new Error('Text ohne Größe');
    await window.mouse.move(box.x + 1, box.y + box.height / 2);
    await window.mouse.down();
    await window.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 8 });
    await window.mouse.up();
    expect(await window.evaluate(() => getSelection()?.toString())).toContain('Seite 1 im Test');
    await window.screenshot({ path: 'test-results/pdf-selection.png' });

    // Blättern per Tastatur, Knopf, Seitenfeld und Rollen.
    await view.locator('.pdf-viewer-container').focus();
    await window.keyboard.press('End');
    await expect(pageInput).toHaveValue('12');
    await expect(page(12).locator('.textLayer')).toContainText('Seite 12');
    await expect(page(1).locator('canvas')).toHaveCount(0);
    await view.getByRole('button', { name: 'Vorherige Seite' }).click();
    await expect(pageInput).toHaveValue('11');
    await pageInput.fill('6');
    await pageInput.press('Enter');
    await expect(page(6)).toBeInViewport();
    await view.locator('.pdf-viewer-container').hover();
    await window.mouse.wheel(0, 4000);
    await expect.poll(async () => Number(await pageInput.inputValue())).toBeGreaterThan(6);

    // Zoom: „Seitenbreite“ füllt die Breite, Stufen und Auswahl ändern die Seitengröße.
    await view.getByLabel('Zoom').selectOption('page-width');
    const widthOf = async () => (await page(7).boundingBox())?.width ?? 0;
    const available = (await view.locator('.pdf-viewer-container').boundingBox())?.width ?? 0;
    await expect.poll(widthOf).toBeGreaterThan(available - 50);
    await view.getByLabel('Zoom').selectOption('0.5');
    await expect.poll(async () => Math.round(await widthOf())).toBe(396);
    await view.getByRole('button', { name: 'Vergrößern' }).click();
    await expect.poll(async () => Math.round(await widthOf())).toBeGreaterThan(500);

    // Einbettung in der Leseansicht und PDF.js für Plugins.
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    await expect(window.locator('.mod-root .cm-content:visible')).toContainText('Lesen');
    await window
      .locator('.mod-root .view-action[aria-label="Leseansicht (Strg+E)"]:visible')
      .click();
    const note = window.locator('.mod-root .markdown-reading-view:visible');
    const embed = note.locator('.internal-embed.pdf-embed');
    await expect(embed.locator('.pdf-page-input')).toHaveValue('3');
    await expect(embed.locator('.page[data-page-number="3"] .textLayer')).toContainText('Seite 3');
    await expect(embed.locator('.page[data-page-number="3"]')).toBeInViewport();
    expect((await embed.locator('.pdf-container').boundingBox())?.height).toBeCloseTo(360, 0);
    await expect(note.locator('.probe-result')).toHaveText('true 12');
    await window.screenshot({ path: 'test-results/pdf-embed.png' });

    // Ein Link auf eine Seite öffnet das Dokument dort.
    await note.locator('a.internal-link', { hasText: 'Buch.pdf' }).click();
    await expect(pageInput).toHaveValue('4');
    await expect(page(4)).toBeInViewport();

    // Dateikarte im Canvas, dazu das dunkle Farbschema.
    await window.locator('.mod-left-split [data-path="Plan.canvas"]').click();
    const card = window.locator('.canvas-node[data-node-id="buch"]');
    await expect(card.locator('.pdf-page-input')).toHaveValue('5');
    await expect(card.locator('.page[data-page-number="5"] canvas')).toBeVisible();
    await window.keyboard.press('Control+P');
    await window.keyboard.type('Dunkles Farbschema');
    await window.keyboard.press('Enter');
    await window.screenshot({ path: 'test-results/pdf-canvas.png' });

    expect(messages.filter((text) => /^Warning:/.test(text))).toEqual([]);
    expect(consoleErrors).toEqual([]);
    // Nur gelesen: Die Datei bleibt, wie sie war.
    expect(await readFile(path.join(root, 'Buch.pdf'))).toEqual(pdf);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

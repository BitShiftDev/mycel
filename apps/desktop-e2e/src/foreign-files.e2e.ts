import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/** Ein roter Punkt. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);
const FOLDER = 'Übungen'.normalize('NFD');
const OLD = 'Grüße aus Köln\r\nzweite Zeile\r\n';

/**
 * Dateien aus anderen Programmen und von anderen Rechnern, bedient nur mit der Tastatur: Nach dem
 * Öffnen lässt sich sofort tippen, und beim Speichern bleibt alles, was man nicht geändert hat.
 */
test('Notizen anderer Programme öffnen, bearbeiten und durchsuchen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-foreign-'));
  try {
    await mkdir(path.join(root, '.mycel'));
    await writeFile(
      path.join(root, '.mycel', 'appearance.json'),
      JSON.stringify({ theme: 'moonstone', mycelDesign: 'mycel' }),
    );
    await mkdir(path.join(root, FOLDER));
    await writeFile(path.join(root, FOLDER, 'Alt.md'), Buffer.from(OLD, 'latin1'));
    await writeFile(path.join(root, 'Marke.md'), '\uFEFF---\nfach: Pilze\n---\nText\n');
    await writeFile(path.join(root, 'Bild.png'), PNG);
    await writeFile(
      path.join(root, 'Anzeige.md'),
      'Anfang\n\n![Punkt](Bild.png)\n\n> [!note] Plan\n> eins\n> zwei\n> drei\n',
    );

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Übungen"]').waitFor();

    const main = window.locator('.workspace-split.mod-root');
    const input = window.locator('.modal-container .prompt-input');
    const open = async (name: string) => {
      await expect(async () => {
        await window.keyboard.press('Control+O');
        await expect(input).toBeFocused({ timeout: 500 });
      }).toPass();
      await window.keyboard.type(name);
      await expect(window.locator('.suggestion-item.is-selected')).toContainText(name);
      await window.keyboard.press('Enter');
      await expect(main.locator('.workspace-leaf.mod-active .cm-content')).toBeFocused();
    };

    await open('Alt');
    await window.keyboard.type('Viele ');
    await window.keyboard.press('Control+S');
    await expect
      .poll(() => readFile(path.join(root, FOLDER, 'Alt.md'), 'utf8'))
      .toBe(`Viele ${OLD}`);

    await open('Marke');
    const active = main.locator('.workspace-leaf.mod-active');
    await expect(active.locator('.markdown-source-view .metadata-property')).toHaveCount(1);

    await open('Anzeige');
    await expect(active.locator('.cm-preview-embed img')).toHaveJSProperty('naturalWidth', 1);
    const height = (selector: string) =>
      active.locator(selector).evaluate((el) => el.getBoundingClientRect().height);
    const editing = await height('.cm-callout .callout-content');
    await window.keyboard.press('Control+E');
    await expect(active.locator('.markdown-reading-view')).toBeVisible();
    expect(editing).toBeCloseTo(await height('.markdown-reading-view .callout-content'), 0);
    // Aus der Leseansicht zurück, ohne vorher in den Text zu klicken.
    await window.keyboard.press('Control+E');
    await expect(active.locator('.cm-content')).toBeFocused();

    // Suchtreffer in der dunkelgrünen Seitenleiste: helle Schrift, also kein helles Gelb dahinter.
    await window.keyboard.press('Control+Shift+F');
    await window.locator('.mod-left-split .search-input-container input').fill('zwei');
    const hit = window.locator('.mod-left-split .search-result-file-matched-text').first();
    await expect(hit).toBeVisible();
    expect(await hit.evaluate(contrast)).toBeGreaterThan(4.5);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** Kontrast zwischen Schrift und allem, was dahinter liegt; Chromium mischt die Farben selbst. */
function contrast(element: Element): number {
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  const luminance = (colors: readonly string[]) => {
    for (const color of colors) {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
    }
    const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
      const part = value / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const backgrounds: string[] = [];
  for (let el: Element | null = element; el; el = el.parentElement) {
    backgrounds.unshift(getComputedStyle(el).backgroundColor);
  }
  const back = luminance(['white', ...backgrounds]);
  const text = luminance([getComputedStyle(element).color]);
  return (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05);
}

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test } from './fixtures';

/** Ein gültiges, einfarbiges PNG der gewünschten Größe. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const frame = Buffer.alloc(8);
    frame.writeUInt32BE(data.length, 0);
    frame.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height, 0x80);
  for (let row = 0; row < height; row++) rows[row * (width * 3 + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const NOTE =
  '# Bilder\n\nEin Absatz davor.\n\n![[Übersicht.png]]\n\nDazwischen.\n\n![[Detail.png]]\n';

/**
 * Doppelklick vergrößert Bilder (Bauplan 1, Grundsatz 5). In der Live Preview deckt der erste
 * Klick den Quelltext auf und baut den Block neu; ob der Doppelklick dann noch ankommt, sieht nur
 * die laufende App.
 */
test('Doppelklick öffnet Bilder in Live Preview und Leseansicht vergrößert', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-image-viewer-'));
  try {
    await writeFile(path.join(root, 'Bilder.md'), NOTE);
    await writeFile(path.join(root, 'Übersicht.png'), png(4000, 2400));
    await writeFile(path.join(root, 'Detail.png'), png(120, 80));
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mod-left-split [data-path="Bilder.md"]').click();

    const editor = window.locator('.markdown-source-view');
    const overview = editor.locator('.cm-preview-embed img').first();
    await expect(overview).toBeVisible();
    await overview.dblclick();

    const viewer = window.locator('.mycel-image-viewer');
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole('toolbar')).toContainText('Übersicht.png');
    await expect(viewer.getByRole('toolbar')).toContainText('1 von 2');
    const scale = viewer.locator('.mycel-image-viewer-scale');
    // Eingepasst: ein 4000 px breites Bild steht weit unter 100 %.
    const fitted = Number.parseInt((await scale.textContent()) ?? '', 10);
    expect(fitted).toBeLessThan(60);
    const box = await viewer.locator('.mycel-image-viewer-image').boundingBox();
    // Electron kennt keine `viewportSize()` von Playwright.
    const size = await window.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    expect(box!.width).toBeLessThanOrEqual(size.width);
    expect(box!.x).toBeGreaterThanOrEqual(0);

    // Mausrad zoomt heran, Doppelklick ins Bild geht auf 100 % und zurück.
    const stage = viewer.locator('.mycel-image-viewer-stage');
    await stage.hover({ position: { x: size.width / 2, y: 200 } });
    await window.mouse.wheel(0, -300);
    await expect
      .poll(async () => Number.parseInt((await scale.textContent()) ?? '', 10))
      .toBeGreaterThan(fitted);
    await window.keyboard.press('0');
    await expect(scale).toHaveText(`${fitted} %`);
    await window.mouse.dblclick(size.width / 2, size.height / 2 - 40);
    await expect(scale).toHaveText('100 %');
    await window.screenshot({ path: 'test-results/image-viewer-zoomed.png' });

    // Blättern zum zweiten Bild der Notiz, Escape schließt.
    await window.keyboard.press('ArrowRight');
    await expect(viewer.getByRole('toolbar')).toContainText('Detail.png');
    await expect(scale).toHaveText('100 %');
    await window.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);

    // Leseansicht: Doppelklick öffnet, ein Klick neben das Bild schließt.
    await window.getByRole('button', { name: 'Leseansicht (Strg+E)' }).click();
    const reading = window.locator('.markdown-reading-view');
    await reading.locator('.image-embed img').nth(1).dblclick();
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole('toolbar')).toContainText('2 von 2');
    await window.mouse.click(20, 20);
    await expect(viewer).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

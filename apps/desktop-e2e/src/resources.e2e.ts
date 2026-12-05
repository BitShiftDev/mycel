import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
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

/** Stille als WAV (8 kHz, 8 Bit, mono). */
function wav(seconds: number): Buffer {
  const samples = 8000 * seconds;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(8000, 24);
  header.writeUInt32LE(8000, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples, 40);
  return Buffer.concat([header, Buffer.alloc(samples, 128)]);
}

/** Was die Prüfung im Renderer vom globalen `app` der Plugins braucht (`obsidian.d.ts`). */
interface PluginApp {
  vault: {
    adapter: {
      getResourcePath(path: string): string;
      writeBinary(path: string, data: ArrayBuffer): Promise<void>;
    };
    getFileByPath(path: string): object | null;
    getResourcePath(file: object): string;
  };
}

const IMAGE = 'Anhänge/Mein Bild #1 (100%).png';

/**
 * Bauplan 6.2, Stufe 1: `getResourcePath` liefert URLs im eigenen Protokoll des Main-Prozesses.
 * Geprüft wird in Electron, was Unit-Tests nicht können: dass Chromium sie vom `file://`-Stand aus
 * lädt, in `<img>`, `<audio>` mit Springen und `fetch`, und dass nichts außerhalb des Vaults
 * herauskommt.
 */
test('Dateien des Vaults laden über getResourcePath', async ({ app, window, consoleErrors }) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-resource-'));
  const root = path.join(folder, 'vault');
  try {
    await mkdir(path.join(root, 'Anhänge'), { recursive: true });
    await mkdir(path.join(root, '.obsidian/plugins/bilder'), { recursive: true });
    await writeFile(path.join(root, IMAGE), png(40, 30));
    await writeFile(path.join(root, '.obsidian/plugins/bilder/logo.png'), png(7, 5));
    await writeFile(path.join(root, 'Anhänge/Foto 2.png'), png(16, 12));
    await writeFile(path.join(root, 'Ton.wav'), wav(30));
    // Eingebettet ein zweites Bild: Ein `#` im Namen wäre im Wiki-Link ein Unterpfad.
    await writeFile(path.join(root, 'Notiz.md'), '# Medien\n\n![[Foto 2.png]]\n');
    await writeFile(path.join(folder, 'geheim.txt'), 'geheim');
    await symlink(path.join(folder, 'geheim.txt'), path.join(root, 'Ausbruch.txt'));
    await writeFile(path.join(folder, 'Draussen.png'), png(9, 9));
    await symlink(path.join(folder, 'Draussen.png'), path.join(root, 'Verlinkt.png'));
    await writeFile(path.join(root, 'Verweis.md'), '![[Verlinkt.png]]\n');

    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.waitForFunction(() => 'app' in globalThis);

    const loadImage = (url: string) =>
      window.evaluate(async (source) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, url);
    const resourcePath = (file: string) =>
      window.evaluate(
        (target) =>
          (globalThis as unknown as { app: PluginApp }).app.vault.adapter.getResourcePath(target),
        file,
      );

    // Ein Bild aus dem Vault, mit Zeichen, die in URLs stören, und eines aus `.obsidian/`.
    const url = await resourcePath(IMAGE);
    expect(url).toMatch(/^mycel-file:\/\/[0-9a-f-]{36}\/Anh%C3%A4nge\/.+\.png\?\d+$/);
    expect(
      await window.evaluate((target) => {
        const { vault } = (globalThis as unknown as { app: PluginApp }).app;
        return vault.getResourcePath(vault.getFileByPath(target)!);
      }, IMAGE),
    ).toBe(url);
    expect(await loadImage(url)).toEqual([40, 30]);
    expect(await loadImage(await resourcePath('.obsidian/plugins/bilder/logo.png'))).toEqual([
      7, 5,
    ]);

    // Überschrieben: neue URL, neues Bild.
    await window.evaluate(
      async ({ target, bytes }) => {
        const { adapter } = (globalThis as unknown as { app: PluginApp }).app.vault;
        await adapter.writeBinary(target, new Uint8Array(bytes).buffer);
      },
      { target: IMAGE, bytes: [...png(24, 18)] },
    );
    const changed = await resourcePath(IMAGE);
    expect(changed).not.toBe(url);
    expect(await loadImage(changed)).toEqual([24, 18]);

    // Die Leseansicht nutzt dasselbe Protokoll.
    await window.locator('.mod-left-split [data-path="Notiz.md"]').click();
    await window
      .locator('.mod-root .view-action[aria-label="Leseansicht (Strg+E)"]:visible')
      .click();
    const embedded = window.locator('.mod-root .markdown-reading-view .image-embed img:visible');
    await expect(embedded).toHaveAttribute('src', /^mycel-file:/);
    await expect
      .poll(() => embedded.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBe(16);

    // Audio springt: Dafür fragt Chromium Bereiche an.
    const audio = await window.evaluate(
      async (source) => {
        const player = new Audio();
        const next = (type: string) =>
          new Promise<void>((resolve, reject) => {
            player.addEventListener(type, () => resolve(), { once: true });
            player.addEventListener('error', () => reject(new Error(player.error?.message)), {
              once: true,
            });
          });
        player.preload = 'metadata';
        player.src = source;
        await next('loadedmetadata');
        const seeked = next('seeked');
        player.currentTime = 25;
        await seeked;
        return { duration: player.duration, time: player.currentTime };
      },
      await resourcePath('Ton.wav'),
    );
    expect(audio).toEqual({ duration: 30, time: 25 });

    // `fetch` liest ganz und in Bereichen, auch mit Vorabfrage (Bereich ohne Anfang).
    const fetched = await window.evaluate(
      async (source) => {
        const read = async (range?: string) => {
          const response = await fetch(source, range ? { headers: { Range: range } } : {});
          return {
            status: response.status,
            range: response.headers.get('Content-Range'),
            type: response.headers.get('Content-Type'),
            length: (await response.arrayBuffer()).byteLength,
          };
        };
        return [await read(), await read('bytes=100-199'), await read('bytes=-10')];
      },
      await resourcePath('Ton.wav'),
    );
    const size = 44 + 30 * 8000;
    expect(fetched).toEqual([
      { status: 200, range: null, type: 'audio/wav', length: size },
      { status: 206, range: `bytes 100-199/${size}`, type: 'audio/wav', length: 100 },
      {
        status: 206,
        range: `bytes ${size - 10}-${size - 1}/${size}`,
        type: 'audio/wav',
        length: 10,
      },
    ]);
    expect(consoleErrors).toEqual([]);

    // Nichts außerhalb: Link aus dem Vault, versteckter Trenner, fremde Kennung. (Die absichtlich
    // abgewiesenen Anfragen stehen als Fehler in der Konsole, deshalb nach deren Prüfung.)
    const base = await resourcePath('');
    const status = (target: string) =>
      window.evaluate(async (source) => (await fetch(source)).status, target);
    expect(await status(await resourcePath('Ausbruch.txt'))).toBe(403);
    expect(await status(`${base}..%2Fgeheim.txt`)).toBe(400);
    expect(await status(`${base}../geheim.txt`)).toBe(404);
    expect(await status('mycel-file://00000000-0000-0000-0000-000000000000/Notiz.md')).toBe(404);

    // Die Leseansicht zeigt ein verlinktes Bild weiterhin, selbst gelesen statt über die URL. Der
    // Tab steht noch in der Leseansicht.
    await window.locator('.mod-left-split [data-path="Verweis.md"]').click();
    await expect(embedded).toHaveAttribute('src', /^blob:/);
    await expect
      .poll(() => embedded.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBe(9);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

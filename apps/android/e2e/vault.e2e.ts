import { existsSync } from 'node:fs';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, Phone, test } from './phone';

/** Zwei Pixel breit, einen hoch. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8DwHwQBEPgD/U6VwW8AAAAASUVORK5CYII=',
  'base64',
);

test.describe('Dateien', () => {
  test.use({
    files: {
      'Alt.md': 'Inhalt',
      'Ref.md': 'Siehe [[Alt]].',
      'Fach Übung/Größe.md': '# Größe\n\n![[Bild 1.png]]\n',
      'Bilder/Bild 1.png': PNG,
    },
  });

  test('anlegen, schreiben, umbenennen, löschen und zurückholen', async ({ phone, vault }) => {
    const at = (name: string) => path.join(vault, name);
    const read = (name: string) => readFile(at(name), 'utf8').catch(() => null);
    const undo = () => phone.page.locator('.notice-action', { hasText: 'Rückgängig' }).last().tap();

    await phone.fileMenu('Fach Übung', 'Neue Notiz');
    await phone.page.locator('.cm-content').click();
    await phone.page.keyboard.type('Vom Handy');
    await expect.poll(() => read('Fach Übung/Unbenannt.md')).toContain('Vom Handy');

    await phone.fileMenu('Alt.md', 'Umbenennen');
    const input = phone.page.locator('.nav-rename-input');
    await input.fill('Neu');
    await input.press('Enter');
    await expect.poll(() => read('Ref.md')).toBe('Siehe [[Neu]].');
    expect(await read('Neu.md')).toBe('Inhalt');
    expect(existsSync(at('Alt.md'))).toBe(false);

    await phone.fileMenu('Neu.md', 'In den Papierkorb');
    await expect.poll(() => read('.trash/Neu.md')).toBe('Inhalt');
    expect(existsSync(at('Neu.md'))).toBe(false);
    await undo();
    await expect.poll(() => read('Neu.md')).toBe('Inhalt');
    expect(phone.errors).toEqual([]);
  });

  test('zeigt Bilder aus dem Vault', async ({ phone }) => {
    await phone.openDrawer('left');
    await phone.row('Fach Übung').tap();
    await phone.openNote('Fach Übung/Größe.md');
    const image = phone.page.locator('.workspace-leaf:not([hidden]) img[src*="Bild"]').first();
    await expect.poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(2);
    expect(phone.errors).toEqual([]);
  });
});

test('übernimmt Änderungen anderer Apps', async ({ phone, vault }) => {
  await phone.openNote('Start.md');
  const text = phone.page.locator('.cm-content');
  await expect(text).toContainText('Hallo vom Handy');
  await appendFile(path.join(vault, 'Start.md'), '\nVon außen.\n');
  await writeFile(path.join(vault, 'Fremd.md'), 'neu');
  phone.host.tell('changed', [vault]);
  await expect(text).toContainText('Von außen.');
  await phone.openDrawer('left');
  await expect(phone.row('Fremd.md')).toBeVisible();
});

test('öffnet nach einem Neustart den letzten Vault', async ({ context, phone, profile }) => {
  await phone.openDrawer('left');
  await expect(phone.row('Start.md')).toBeVisible();
  await phone.kill();
  const again = await Phone.start(context, profile);
  await again.openDrawer('left');
  await expect(again.row('Start.md')).toBeVisible();
  again.host.stop();
});

test('beim Start steht alles in der Mitte, auch mit langem Pfad', async ({
  context,
  phone,
  profile,
}) => {
  await phone.openDrawer('left');
  await expect(phone.row('Start.md')).toBeVisible();
  await phone.kill();
  // Die Startseite steht nur kurz da; gemessen wird deshalb bei jedem Bild.
  await context.addInitScript(() => {
    const seen: number[] = [];
    Object.assign(globalThis, { seen });
    const measure = () => {
      const page = document.querySelector('.mycel-welcome');
      const image = document.querySelector('.mycel-welcome-mascot');
      if (page && image && image.clientWidth > 0) {
        const { left, right } = image.getBoundingClientRect();
        seen.push(Math.abs((left + right) / 2 - innerWidth / 2));
        seen.push(page.scrollWidth - page.clientWidth);
      }
      requestAnimationFrame(measure);
    };
    measure();
  });
  const again = await Phone.start(context, profile);
  await again.openDrawer('left');
  await expect(again.row('Start.md')).toBeVisible();
  const seen = await again.page.evaluate(() => (globalThis as unknown as { seen: number[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(Math.max(...seen)).toBeLessThanOrEqual(1);
  again.host.stop();
});

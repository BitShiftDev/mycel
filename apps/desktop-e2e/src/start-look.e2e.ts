import type { Page } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

type Recorded = typeof globalThis & { lookFrames: string[] };

/** Lädt die Oberfläche neu und nennt jedes Aussehen, das bis zum offenen Vault zu sehen war. */
async function looksWhileStarting(window: Page): Promise<string[]> {
  await window.addInitScript(() => {
    const frames: string[] = ((globalThis as Recorded).lookFrames = []);
    const record = () => {
      if (document.body) {
        const style = getComputedStyle(document.body);
        const look = ['--background-secondary', '--mycel-nav-background']
          .map((name) => style.getPropertyValue(name))
          .join(' ');
        if (frames.at(-1) !== look) frames.push(look);
      }
      requestAnimationFrame(record);
    };
    record();
  });
  await window.reload();
  await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();
  return window.evaluate(() => (globalThis as Recorded).lookFrames);
}

/** Das Standard-Theme darf beim Start nicht aufblitzen, bevor der Vault mit seinem Theme offen ist. */
test('Mycel startet gleich im Theme des letzten Vaults', async () => {
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-look-vault-'));
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-look-profile-'));
  try {
    await mkdir(path.join(vault, '.mycel'));
    await writeFile(
      path.join(vault, '.mycel', 'appearance.json'),
      JSON.stringify({
        mycelDesign: 'mycel',
        theme: 'obsidian',
        mycelColorTheme: 'mycel:heide',
      }),
    );
    await writeFile(path.join(vault, 'Start.md'), '# Start');
    await writeFile(
      path.join(profile, 'vaults.json'),
      JSON.stringify({ version: 1, vaults: [{ path: vault, name: 'Heide', openedAt: 1 }] }),
    );
    const colors = async () =>
      JSON.parse(await readFile(path.join(profile, 'window-colors.json'), 'utf8')) as unknown;

    let app = await launchMycel(profile);
    let window = await app.firstWindow();
    await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();
    await expect.poll(colors).toMatchObject({ color: '#190f16' });
    await app.close();

    app = await launchMycel(profile);
    window = await app.firstWindow();
    // Auch das Fenster selbst, bevor die Seite ihr erstes Bild hat.
    expect(
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]!.getBackgroundColor().toLowerCase(),
      ),
    ).toBe('#190f16');
    expect(await looksWhileStarting(window)).toEqual(['#190f16 #1a0d15']);
    await app.close();

    // Gibt es den Vault nicht mehr, steht die Startseite im Standard-Theme.
    await rm(vault, { recursive: true });
    app = await launchMycel(profile);
    window = await app.firstWindow();
    await expect(window.getByRole('button', { name: 'Vault öffnen …' })).toBeVisible();
    await expect(window.locator('body')).toHaveCSS('--mycel-nav-background', '#1d3a2c');
    await expect(window.locator('style[data-mycel-look]')).toHaveCount(0);
    await expect.poll(colors).not.toMatchObject({ color: '#190f16' });
    await app.close();
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
});

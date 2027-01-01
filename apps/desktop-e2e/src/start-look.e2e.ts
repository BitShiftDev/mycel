import type { Page } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

type Recorded = typeof globalThis & { lookFrames: string[] };

/** Hält ab jetzt jedes Aussehen fest, das in einem Bild zu sehen ist. */
function recordLooks(): void {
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
}

const recordedLooks = (window: Page) => window.evaluate(() => (globalThis as Recorded).lookFrames);

/** Lädt die Oberfläche neu und nennt jedes Aussehen, das bis zum offenen Vault zu sehen war. */
async function looksWhileStarting(window: Page): Promise<string[]> {
  await window.addInitScript(recordLooks);
  await window.reload();
  await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();
  return recordedLooks(window);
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

/** Ein Profil, dessen Liste diese Vaults nennt; der erste geht beim Start auf. */
async function writeRecent(profile: string, vaults: readonly string[]): Promise<void> {
  await writeFile(
    path.join(profile, 'vaults.json'),
    JSON.stringify({
      version: 1,
      vaults: vaults.map((vault, at) => ({
        path: vault,
        name: path.basename(vault),
        openedAt: vaults.length - at,
      })),
    }),
  );
}

test('beim Wechsel zwischen zwei Vaults blitzt das Standard-Theme nicht auf', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-look-switch-'));
  const profile = path.join(folder, 'profil');
  const vaults = ['heide', 'meer'].map((name) => path.join(folder, name));
  try {
    await mkdir(profile);
    for (const vault of vaults) {
      await mkdir(path.join(vault, '.mycel'), { recursive: true });
      await writeFile(
        path.join(vault, '.mycel', 'appearance.json'),
        JSON.stringify({
          mycelDesign: 'mycel',
          theme: 'obsidian',
          mycelColorTheme: `mycel:${path.basename(vault)}`,
        }),
      );
      await writeFile(path.join(vault, 'Start.md'), '# Start');
    }
    await writeRecent(profile, vaults);

    const app = await launchMycel(profile);
    const window = await app.firstWindow();
    const switcher = window.locator('.workspace-drawer-vault-switcher');
    await expect(switcher).toContainText('heide');
    await window.evaluate(recordLooks);
    await switcher.click();
    await window.locator('.menu .menu-item', { hasText: 'meer' }).click();
    await expect(switcher).toContainText('meer');
    expect(await recordedLooks(window)).toEqual(['#190f16 #1a0d15', '#0a121b #0a1520']);
    await app.close();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

/** So große Themes passen nicht in den Speicher; gemerkt sind dann nur ihre Variablen. */
test('Mycel startet auch in einem sehr großen Theme ohne die eingebauten Farben', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-look-large-'));
  const [profile, vault] = [path.join(folder, 'profil'), path.join(folder, 'vault')];
  try {
    const theme = path.join(vault, '.obsidian', 'themes', 'Riesig');
    await mkdir(profile);
    await mkdir(theme, { recursive: true });
    await writeFile(path.join(theme, 'manifest.json'), JSON.stringify({ name: 'Riesig' }));
    await writeFile(
      path.join(theme, 'theme.css'),
      `:root { --riesig: 64, 20, 90; }
      .theme-dark { --background-secondary: rgb(var(--riesig)); }
      @font-face { font-family: Riesig; src: url(data:font/woff2;base64,${'A'.repeat(1_200_000)}); }`,
    );
    await writeFile(
      path.join(vault, '.obsidian', 'appearance.json'),
      JSON.stringify({ theme: 'obsidian', cssTheme: 'Riesig' }),
    );
    await writeFile(path.join(vault, 'Start.md'), '# Start');
    await writeRecent(profile, [vault]);

    const app = await launchMycel(profile);
    const window = await app.firstWindow();
    await expect(window.locator('.mod-left-split [data-path="Start.md"]')).toBeVisible();
    expect(await looksWhileStarting(window)).toEqual(['rgb(64, 20, 90) ']);
    await app.close();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

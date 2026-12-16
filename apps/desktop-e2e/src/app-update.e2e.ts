import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

const RELEASES = 'https://github.com/BitShiftDev/mycel/releases/tag';
const API = 'https://api.github.com/repos/BitShiftDev/mycel/releases?per_page=30';

/**
 * Bauplan 9.2, Zeile 6: Ein gemerkter Fund erscheint beim Start als Hinweis mit Link, ohne dass
 * Mycel GitHub erneut fragt (die letzte Abfrage ist keinen Tag her). „Jetzt suchen“ im Tab „Über
 * Mycel“ fragt die Release-Liste, der Schalter landet im Profil. `net.fetch` und
 * `shell.openExternal` sind ersetzt; der Test berührt GitHub nicht.
 */
test('Neue Version: Hinweis beim Start, Suche und Schalter in „Über Mycel“', async () => {
  test.setTimeout(60_000);
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-update-profile-'));
  const vault = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-update-vault-'));
  const stateFile = path.join(profile, 'update-check.json');
  await writeFile(
    stateFile,
    JSON.stringify({
      version: 1,
      lastCheck: Date.now(),
      available: { version: '0.1.0', tag: 'v0.1.0', url: `${RELEASES}/v0.1.0`, prerelease: false },
      notified: null,
      error: null,
    }),
  );
  const app = await launchMycel(profile, { MYCEL_UPDATE_CHECK: 'on' });
  try {
    await app.evaluate(
      ({ dialog, net, shell }, { vaultRoot, api, releases }) => {
        dialog.showOpenDialog = (async () => ({
          canceled: false,
          filePaths: [vaultRoot],
        })) as unknown as typeof dialog.showOpenDialog;
        const state = globalThis as { opened?: string[]; requested?: string[] };
        state.opened = [];
        state.requested = [];
        shell.openExternal = (async (url: string) => {
          state.opened!.push(url);
        }) as typeof shell.openExternal;
        net.fetch = (async (url: string) => {
          state.requested!.push(url);
          if (url !== api) throw new TypeError(`net::ERR_NAME_NOT_RESOLVED ${url}`);
          return new Response(
            JSON.stringify([
              { tag_name: 'v0.2.0', html_url: `${releases}/v0.2.0`, prerelease: false },
              { tag_name: 'v0.1.0', html_url: `${releases}/v0.1.0`, prerelease: false },
            ]),
          );
        }) as typeof net.fetch;
      },
      { vaultRoot: vault, api: API, releases: RELEASES },
    );
    const window = await app.firstWindow();

    const notice = window.locator('.notice', { hasText: 'Mycel 0.1.0 ist erschienen.' });
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: 'Release ansehen' }).click();
    await expect
      .poll(() => app.evaluate(() => (globalThis as { opened?: string[] }).opened))
      .toEqual([`${RELEASES}/v0.1.0`]);
    expect(JSON.parse(await readFile(stateFile, 'utf8')).notified).toBe('0.1.0');
    expect(await app.evaluate(() => (globalThis as { requested?: string[] }).requested)).toEqual(
      [],
    );

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.mod-left-split .nav-files-container')).toBeVisible();
    await window.keyboard.press('Control+Comma');
    const settings = window.locator('.modal.mod-settings');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Über Mycel' }).click();
    await expect(settings).toContainText('Version 0.1.0 ist erschienen');

    await settings.getByRole('button', { name: 'Jetzt suchen' }).click();
    await expect(settings).toContainText('Version 0.2.0 ist erschienen');
    expect(await app.evaluate(() => (globalThis as { requested?: string[] }).requested)).toEqual([
      API,
    ]);
    await expect(
      window.locator('.notice', { hasText: 'Mycel 0.2.0 ist erschienen.' }),
    ).toBeVisible();

    const toggle = settings.getByRole('switch', { name: 'Beim Start nach neuen Versionen suchen' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect
      .poll(async () => JSON.parse(await readFile(stateFile, 'utf8')).enabled)
      .toBe(false);
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
    await rm(vault, { recursive: true, force: true });
  }
});

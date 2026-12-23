import type { ElectronApplication, Page } from '@playwright/test';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

let root: string;

test.beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-vault-'));
});

test.afterEach(() => rm(root, { recursive: true, force: true }));

const read = (file: string) => readFile(path.join(root, file), 'utf8').catch(() => '');

async function clickAndChoose(app: ElectronApplication, window: Page, name: string): Promise<void> {
  await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [vaultRoot] })) as never;
  }, root);
  await window.getByRole('button', { name }).click();
}

test('„Arbeit“ auf der Startseite gilt für den neuen Vault', async ({
  app,
  window,
  consoleErrors,
}) => {
  await expect(window.getByRole('radio', { name: 'Studium' })).toBeChecked();
  await window.getByRole('radio', { name: 'Arbeit' }).check();
  await clickAndChoose(app, window, 'Neuen Vault anlegen …');
  await expect(window.locator('.mycel-nav-row.mod-today')).toBeVisible();
  await expect.poll(() => read('.mycel/profile.json')).toContain('"work"');
  await expect(window.getByLabel('Karteikarten öffnen')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('ein bestehender Vault bleibt „Studium“ und wechselt in den Einstellungen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const files = {
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    'Projekte/Website/Termine.md': [
      '| Termin | Datum | Thema |',
      '| --- | --- | --- |',
      `| 1 | ${day(-7)} | Start |`,
      `| 2 | ${day(0)} | Entwurf |`,
    ].join('\n'),
    'Projekte/Website/Lernplan.md': `- [ ] **${day(0)} · 45 min** — Einarbeitung\n`,
  };
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  await clickAndChoose(app, window, 'Vault öffnen …');
  const today = window.locator('.mod-root .mycel-today');
  await expect(today.getByRole('button', { name: 'Mitschrift beginnen' })).toBeVisible();
  await expect(today.locator('.mycel-study')).toBeVisible();
  const flashcards = window.locator('.side-dock-ribbon [aria-label="Karteikarten öffnen"]');
  await expect(flashcards).toHaveCount(1);
  expect(await read('.mycel/profile.json')).toBe('');

  const settings = window.locator('.modal.mod-settings');
  const choose = async (label: string) => {
    await window.keyboard.press('Control+Comma');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    await settings.getByRole('combobox', { name: 'Profil' }).selectOption({ label });
    await expect(settings).toHaveCount(0);
  };
  await choose('Arbeit');
  await expect(today.getByRole('button', { name: 'Protokoll beginnen' })).toBeVisible();
  await expect(today.locator('.mycel-study')).toHaveCount(0);
  await expect(today.locator('.mycel-today-task')).toContainText('Einarbeitung');
  await expect(flashcards).toHaveCount(0);

  await today.getByRole('button', { name: 'Protokoll beginnen' }).click();
  await expect(window.locator('.workspace-split.mod-root')).toContainText('Protokoll 2 Entwurf');
  await expect
    .poll(() => readdir(path.join(root, 'Projekte/Website')))
    .toContain('Protokoll 2 Entwurf.md');

  await choose('Studium');
  await expect(flashcards).toHaveCount(1);
  // Was in „Arbeit“ entstand, erkennt „Studium“ als Mitschrift.
  await window.locator('.mycel-nav-row.mod-today').click();
  await expect(today.getByRole('button', { name: 'Mitschrift öffnen' })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

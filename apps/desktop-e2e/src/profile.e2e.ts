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

test('ein von Hand eingetragenes Profil ist wählbar und zeigt seine Begriffe', async ({
  app,
  window,
  consoleErrors,
}) => {
  const profiles = {
    baustellen: {
      name: 'Baustellen',
      template: 'work',
      terms: {
        area: ['Baustelle', 'Baustellen'],
        meeting: ['Begehung', 'Begehungen'],
        deadline: ['Abnahme', 'Abnahmen'],
        notes: 'Bericht',
      },
    },
    kaputt: { name: 'Verein', template: 'blank', terms: { notes: 'Notiz/Bild' } },
  };
  const files = {
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    '.mycel/profile.json': JSON.stringify({ profile: 'study', profiles }),
    'Baustellen/Rathaus/Termine.md': [
      '| Termin | Datum | Thema |',
      '| --- | --- | --- |',
      `| 1 | ${day(0)} | Keller |`,
    ].join('\n'),
  };
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  await clickAndChoose(app, window, 'Vault öffnen …');
  const today = window.locator('.mod-root .mycel-today');
  await expect(today.getByRole('button', { name: 'Mitschrift beginnen' })).toBeVisible();

  const settings = window.locator('.modal.mod-settings');
  const openSettings = async () => {
    await window.keyboard.press('Control+Comma');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Darstellung' }).click();
    return settings.getByRole('combobox', { name: 'Profil' });
  };
  const select = await openSettings();
  await expect(select.locator('option')).toHaveText(['Studium', 'Arbeit', 'Leer', 'Baustellen']);
  await expect(settings.locator('.mycel-profile-rejected')).toContainText('„Verein“');
  await select.selectOption({ label: 'Baustellen' });
  await expect(settings).toHaveCount(0);
  await expect(today.getByRole('button', { name: 'Bericht beginnen' })).toBeVisible();
  // Ältere Versionen lesen nur `profile` und zeigen die Vorlage.
  const stored = JSON.parse(await read('.mycel/profile.json')) as object;
  expect(stored).toEqual({ profile: 'work', active: 'baustellen', profiles });

  await today.getByRole('button', { name: 'Bericht beginnen' }).click();
  await expect
    .poll(() => readdir(path.join(root, 'Baustellen/Rathaus')))
    .toContain('Bericht 1 Keller.md');

  await expect(await openSettings()).toHaveValue('baustellen');
  await settings.getByRole('combobox', { name: 'Profil' }).selectOption({ label: 'Leer' });
  await expect(settings).toHaveCount(0);
  await window.locator('.mycel-nav-row.mod-today').click();
  // Was mit den Begriffen der Baustellen entstand, erkennt auch „Leer“.
  await expect(today.getByRole('button', { name: 'Notizen öffnen' })).toBeVisible();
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

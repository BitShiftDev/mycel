import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Vorlagen, Zuständige und Aufgaben je Projekt in der echten App. */
test('im Profil „Arbeit“ helfen Vorlagen, Projekte und Zuständige', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-work-'));
  const read = (file: string) => readFile(path.join(root, file), 'utf8').catch(() => '');
  try {
    const files = {
      '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
      '.mycel/profile.json': JSON.stringify({ profile: 'work' }),
      'Projekte/Website/Termine.md': [
        '| Termin | Datum | Thema |',
        '| --- | --- | --- |',
        `| 1 | ${day(0)} | Auftakt |`,
      ].join('\n'),
      'Projekte/Umzug/Plan.md': `- [ ] ${day(-1)} Server bestellen @Anna\n- [ ] Kabel zählen\n`,
      'Kalender/Team.ics': [
        'BEGIN:VCALENDAR',
        'BEGIN:VEVENT',
        'UID:1',
        `DTSTART:${day(0).replaceAll('-', '')}T090000`,
        'SUMMARY:Teamrunde',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    };
    for (const [file, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    const today = window.locator('.mod-root .mycel-today');
    const task = (text: string) => today.locator('.mycel-today-task', { hasText: text });
    await expect(today.getByRole('button', { name: 'Umzug', exact: true })).toBeVisible();
    await expect(today.locator('[aria-labelledby="mycel-today-events"]')).toContainText(
      'Teamrunde',
    );

    // Zuständige: über das Menü eintragen, danach nur die eigenen Aufgaben zeigen.
    await task('Kabel zählen').click({ button: 'right' });
    await window.locator('.menu .menu-item', { hasText: 'Zuständig' }).click();
    await window.locator('.menu .menu-item', { hasText: 'Andere Person' }).click();
    await window.getByLabel('Wer ist zuständig?').fill('Ben');
    await window.keyboard.press('Enter');
    await expect.poll(() => read('Projekte/Umzug/Plan.md')).toContain('Kabel zählen @Ben');
    await today.getByLabel('Aufgaben zeigen von').selectOption('@Ben');
    await expect(task('Server bestellen')).toHaveCount(0);
    await expect(task('Kabel zählen')).toBeVisible();
    await today.getByLabel('Aufgaben zeigen von').selectOption('');

    // Das Protokoll zur Besprechung beginnt mit der Vorlage.
    await today.getByRole('button', { name: 'Protokoll beginnen' }).click();
    await expect
      .poll(() => read('Projekte/Website/Protokoll 1 Auftakt.md'))
      .toContain('## Entscheidungen');

    // Ein neues Projekt aus der Vorlage bekommt Ordner und Termine.
    await window.getByLabel('Neue Notiz aus Vorlage …').click();
    await window.locator('.prompt .suggestion-item', { hasText: 'Projekt' }).first().click();
    await window.getByLabel('Wie heißt das Projekt?').fill('Neues Lager');
    await window.keyboard.press('Enter');
    await expect.poll(() => read('Projekte/Neues Lager/Neues Lager.md')).toContain('# Neues Lager');
    expect(await read('Projekte/Neues Lager/Termine.md')).toContain('frist:');

    // Zum Anpassen liegen die Vorlagen auf Wunsch im Vault.
    const settings = window.locator('.modal.mod-settings');
    await window.keyboard.press('Control+Comma');
    await settings.locator('.vertical-tab-nav-item', { hasText: 'Vorlagen' }).click();
    await settings.getByRole('button', { name: 'In den Vault kopieren' }).click();
    await expect.poll(() => read('Vorlagen/Protokoll.md')).toContain('# {{title}}');
    await expect(settings.getByLabel('Ordner der Vorlagen')).toHaveValue('Vorlagen');

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

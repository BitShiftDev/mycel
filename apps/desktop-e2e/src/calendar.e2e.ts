import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/** Kalender in der echten App: Import über den Dateidialog, Liste und Ausblenden. */
test('Der Kalender importiert eine .ics-Datei und zeigt ihre Termine', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-calendar-'));
  try {
    const vaultRoot = path.join(root, 'Vault');
    const source = path.join(root, 'basic.ics');
    await mkdir(path.join(vaultRoot, '.mycel'), { recursive: true });
    await writeFile(
      path.join(vaultRoot, '.mycel/appearance.json'),
      JSON.stringify({ mycelDesign: 'mycel' }),
    );
    await writeFile(path.join(vaultRoot, 'Notiz.md'), '# Notiz\n');
    await writeFile(
      source,
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'X-WR-CALNAME:Studium',
        'BEGIN:VEVENT',
        'UID:pilzkunde',
        `DTSTART;TZID=Europe/Berlin:${day(0)}T180000`,
        `DTEND;TZID=Europe/Berlin:${day(0)}T211500`,
        'RRULE:FREQ=WEEKLY;COUNT=3',
        'SUMMARY:Pilzkunde',
        'LOCATION:Raum 3',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    );
    await app.evaluate(({ BrowserWindow, dialog }, folder) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [folder],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vaultRoot);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();

    const row = window.locator('.mycel-nav-row.mod-calendar');
    await row.click();
    await expect(row).toHaveClass(/is-active/);
    const calendar = window.locator('.mod-root .mycel-calendar');
    await expect(calendar).toContainText('Noch kein Kalender');
    await calendar.locator('input[type=file]').setInputFiles(source);

    const entries = calendar.locator('.mycel-calendar-entry');
    await expect(entries).toHaveCount(3);
    await expect(calendar.locator('.mycel-calendar-day').first()).toContainText('Heute');
    await expect
      .poll(() => readFile(path.join(vaultRoot, 'Kalender/Studium.ics'), 'utf8').catch(() => ''))
      .toContain('SUMMARY:Pilzkunde');
    await entries.first().click();
    await expect(calendar.locator('.mycel-calendar-details')).toContainText('wiederholt sich');

    await calendar.getByRole('button', { name: 'Studium', exact: true }).click();
    await expect(entries).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

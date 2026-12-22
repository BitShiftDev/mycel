import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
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

/** Abo in der echten App: Abruf über den Main-Prozess, ohne Netz, und kein Link im Vault. */
test('Der Kalender abonniert einen Link und bleibt ohne Netz benutzbar', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-calendar-'));
  let title = 'Pilzkunde';
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/calendar' });
    response.end(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'X-WR-CALNAME:Studium',
        'BEGIN:VEVENT',
        'UID:a',
        `DTSTART:${day(1)}T180000`,
        `DTEND:${day(1)}T211500`,
        `SUMMARY:${title}`,
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    );
  });
  try {
    const vaultRoot = path.join(root, 'Vault');
    await mkdir(path.join(vaultRoot, '.mycel'), { recursive: true });
    await writeFile(
      path.join(vaultRoot, '.mycel/appearance.json'),
      JSON.stringify({ mycelDesign: 'mycel' }),
    );
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const link = `http://127.0.0.1:${(server.address() as AddressInfo).port}/ical?token=geheim`;
    await app.evaluate(({ BrowserWindow, dialog }, folder) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [folder],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vaultRoot);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mycel-nav-row.mod-calendar').click();

    const calendar = window.locator('.mod-root .mycel-calendar');
    await calendar.getByRole('button', { name: 'Kalender abonnieren' }).click();
    const field = calendar.getByLabel('Link des Kalenders');
    await expect(field).toBeFocused();
    await field.fill(link);
    await field.press('Enter');
    const titles = calendar.locator('.mycel-calendar-title');
    await expect(titles).toHaveText(['Pilzkunde']);

    title = 'Bodenkunde';
    const refresh = calendar.getByRole('button', { name: 'Jetzt aktualisieren' });
    await refresh.click();
    await expect(titles).toHaveText(['Bodenkunde']);

    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await refresh.click();
    await expect(calendar.locator('.mycel-calendar-problem')).toContainText('Keine Verbindung');
    await expect(titles).toHaveText(['Bodenkunde']);

    const files = (await readdir(vaultRoot, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name));
    expect(files).toContain(path.join(vaultRoot, 'Kalender/Studium.ics'));
    for (const file of files) expect(await readFile(file, 'utf8')).not.toContain('geheim');
    expect(consoleErrors).toEqual([]);
  } finally {
    server.close();
    await rm(root, { recursive: true, force: true });
  }
});

/** Eigene Termine in der echten App: eintragen, als Serie anlegen und einen Tag daraus löschen. */
test('Eigene Termine lassen sich eintragen, ändern und löschen', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-calendar-'));
  try {
    const vaultRoot = path.join(root, 'Vault');
    await mkdir(path.join(vaultRoot, '.mycel'), { recursive: true });
    await writeFile(
      path.join(vaultRoot, '.mycel/appearance.json'),
      JSON.stringify({ mycelDesign: 'mycel' }),
    );
    await app.evaluate(({ BrowserWindow, dialog }, folder) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [folder],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vaultRoot);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mycel-nav-row.mod-calendar').click();

    const calendar = window.locator('.mod-root .mycel-calendar');
    await calendar.getByRole('button', { name: 'Neuer Termin' }).click();
    await expect(calendar.getByLabel('Titel')).toBeFocused();
    await calendar.getByLabel('Titel').fill('Lerngruppe');
    const isoDay = day(1).replace(/(....)(..)(..)/, '$1-$2-$3');
    await calendar.getByLabel('Tag des Beginns').fill(isoDay);
    await calendar.getByLabel('Uhrzeit des Beginns').fill('16:00');
    await expect(calendar.getByLabel('Tag des Endes')).toHaveValue(isoDay);
    await expect(calendar.getByLabel('Uhrzeit des Endes')).toHaveValue('17:00');
    await calendar.getByLabel('Wiederholen').selectOption('Wöchentlich');
    const until = day(15).replace(/(....)(..)(..)/, '$1-$2-$3');
    await calendar.getByLabel('Letzter Tag').fill(until);
    await calendar.getByLabel('Titel').press('Enter');

    const titles = calendar.locator('.mycel-calendar-title');
    await expect(titles).toHaveText(['Lerngruppe', 'Lerngruppe', 'Lerngruppe']);
    await calendar.locator('.mycel-calendar-entry').nth(1).click();
    await calendar.getByRole('button', { name: 'Löschen' }).click();
    await window.locator('.menu-item', { hasText: 'Nur diesen Termin' }).click();
    await expect(titles).toHaveCount(2);
    await calendar.locator('.mycel-calendar-entry').first().click();
    await calendar.getByRole('button', { name: 'Ändern' }).click();
    await window.locator('.menu-item', { hasText: 'Ganze Serie' }).click();
    await calendar.getByLabel('Ort').fill('Bibliothek');
    await calendar.getByLabel('Ort').press('Enter');
    await expect(calendar.getByText('Bibliothek')).toHaveCount(2);

    const text = await readFile(path.join(vaultRoot, 'Kalender/Eigene Termine.ics'), 'utf8');
    expect(text).toContain('LOCATION:Bibliothek');
    expect(text).toContain(`EXDATE:${day(8)}T160000`);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** Woche und Monat in der echten App: Klick auf eine Stunde, Karte neben dem Termin, Notizen. */
test('Woche und Monat zeigen Termine und Notizen und legen Termine an', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-calendar-'));
  try {
    const vaultRoot = path.join(root, 'Vault');
    const module = path.join(vaultRoot, 'Hydrologie');
    await mkdir(path.join(vaultRoot, '.mycel'), { recursive: true });
    await mkdir(module);
    await writeFile(
      path.join(vaultRoot, '.mycel/appearance.json'),
      JSON.stringify({ mycelDesign: 'mycel' }),
    );
    const isoToday = day(0).replace(/(....)(..)(..)/, '$1-$2-$3');
    await writeFile(path.join(vaultRoot, `${isoToday}.md`), 'Heute war Regen.\n');
    const germanToday = isoToday.split('-').reverse().join('.');
    await writeFile(
      path.join(module, 'Termine.md'),
      `---\nklausur: ${germanToday}\n---\n\n| Termin | Datum | Thema |\n| --- | --- | --- |\n| 1 | | Moore |\n`,
    );
    await app.evaluate(({ BrowserWindow, dialog }, folder) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [folder],
      })) as unknown as typeof dialog.showOpenDialog;
    }, vaultRoot);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await window.locator('.mycel-nav-row.mod-calendar').click();

    const calendar = window.locator('.mod-root .mycel-calendar');
    const chips = calendar.locator('.mycel-calendar-chip');
    await calendar.getByRole('button', { name: 'Woche', exact: true }).click();
    await expect(chips).toHaveText(['KlausurHydrologie']);

    // 46 Pixel je Stunde, die Woche beginnt um 8 Uhr.
    await calendar
      .locator('.mycel-calendar-hours-day.is-today')
      .click({ position: { x: 30, y: 46 * 2 + 30 } });
    await expect(calendar.getByLabel('Titel')).toBeFocused();
    await expect(calendar.getByLabel('Tag des Beginns')).toHaveValue(isoToday);
    await expect(calendar.getByLabel('Uhrzeit des Beginns')).toHaveValue('10:30');
    await calendar.getByLabel('Titel').fill('Lerngruppe');
    await calendar.getByLabel('Wiederholen').selectOption('Täglich');
    await calendar.getByLabel('Letzter Tag').fill(isoToday);
    await calendar.getByLabel('Titel').press('Enter');

    const group = chips.filter({ hasText: 'Lerngruppe' });
    await expect(group).toHaveCount(1);
    const card = calendar.locator('.mycel-calendar-card');
    await group.click();
    await expect(card).toBeVisible();
    await expect(card).toContainText('10:30–11:30');
    const [chipBox, cardBox] = [await group.boundingBox(), await card.boundingBox()];
    const gap = Math.max(
      cardBox!.x - (chipBox!.x + chipBox!.width),
      chipBox!.x - (cardBox!.x + cardBox!.width),
    );
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(20);
    await window.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(group).toHaveAttribute('aria-expanded', 'false');

    await calendar.getByRole('button', { name: 'Monat', exact: true }).click();
    await group.click();
    await card.getByRole('button', { name: 'Löschen' }).click();
    await window.locator('.menu-item', { hasText: 'Ganze Serie' }).click();
    await expect(group).toHaveCount(0);

    await chips.filter({ hasText: 'Klausur' }).click();
    await card.getByRole('button', { name: 'Fach öffnen' }).click();
    await expect(window.locator('.mycel-folder-main')).toContainText('Moore');

    await window.locator('.mycel-nav-row.mod-calendar').click();
    await expect(calendar.locator('.mycel-calendar-week').first()).toBeVisible();
    await calendar.getByRole('button', { name: /^Tagesnotiz vom/ }).click();
    await expect(window.locator('.workspace-split.mod-root')).toContainText('Heute war Regen.');
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** Vom Stundenplan zu „Heute“ in der echten App: Fach bestätigen, Ordnerseite, „Termine“. */
test('Der Kalender ordnet Termine einem Fach zu und zeigt sie auf „Heute“', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-calendar-'));
  const event = (offset: number, title: string) => [
    'BEGIN:VEVENT',
    `UID:${title}-${offset}`,
    `DTSTART:${day(offset)}T180000`,
    `DTEND:${day(offset)}T211500`,
    `SUMMARY:${title}`,
    'LOCATION:Haus A\\, Waldweg 3\\, 12345 Moosbach\\, A/1.02',
    'END:VEVENT',
  ];
  try {
    const module = '1. Semester/Pilzkunde und Moose';
    const files = {
      '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
      [`${module}/Skripte/01_Hut.pdf`]: '',
      [`${module}/Skripte/02_Stiel.pdf`]: '',
      'Kalender/Studium.ics': [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        ...event(-90, 'Einführungswoche'),
        ...event(-7, 'Pilzkunde & Moose'),
        ...event(0, 'Pilzkunde & Moose'),
        ...event(9, 'Pilzkunde & Moose Klausur'),
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    };
    for (const [file, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    await app.evaluate(({ BrowserWindow, dialog }, folder) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [folder],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    // „Heute“ öffnet sich beim Start von selbst und käme sonst über den Kalender.
    await expect(window.locator('.mod-root .mycel-today')).toBeVisible();
    await window.locator('.mycel-nav-row.mod-calendar').click();

    const form = window.locator('.mycel-subject-form');
    await expect(form.getByLabel('Pilzkunde & Moose')).toHaveValue(module);
    await form.getByRole('button', { name: 'Zuordnen' }).click();
    await expect(form.locator('form')).toHaveCount(0);

    await window.locator('.mycel-nav-row.mod-today').click();
    const lesson = window.locator('.mod-root .mycel-today-lesson');
    await expect(lesson).toContainText('Heute, 18:00–21:15, A/1.02, Termin 2');
    await lesson.getByRole('button', { name: 'Ordner öffnen' }).click();

    const page = window.locator('.mod-root .mycel-folder-page');
    await expect(page.locator('.mycel-folder-summary')).toContainText('noch 9 Tage');
    await page.getByRole('button', { name: 'In Termine übernehmen' }).click();
    const note = path.join(root, module, 'Termine.md');
    const today = day(0).replace(/(\d{4})(\d{2})(\d{2})/, '$3.$2.$1');
    await expect.poll(() => readFile(note, 'utf8').catch(() => '')).toContain(`| 2 | ${today} |`);
    await expect(page.getByRole('button', { name: 'In Termine übernehmen' })).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** Ein Kalender mit Kursnummern statt Fächern: nach dem Import eine eigene Regel, dann „Heute“. */
test('Eigene Regeln ordnen auch Kalender mit anderem Aufbau zu', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-calendar-'));
  const event = (offset: number, title: string) => [
    'BEGIN:VEVENT',
    `UID:${title}`,
    `DTSTART:${day(offset)}T180000`,
    // Bis kurz vor Mitternacht: Die Zuordnung zeigt nur Fächer mit Terminen, die nicht vorbei sind.
    `DTEND:${day(offset)}T235900`,
    `SUMMARY:${title}`,
    'END:VEVENT',
  ];
  try {
    const vaultRoot = path.join(root, 'Vault');
    const source = path.join(root, 'campus.ics');
    const module = 'Studium/Pilze';
    await mkdir(path.join(vaultRoot, module, 'Skripte'), { recursive: true });
    await mkdir(path.join(vaultRoot, '.mycel'));
    await writeFile(path.join(vaultRoot, module, 'Skripte/01_Hut.pdf'), '');
    await writeFile(
      path.join(vaultRoot, '.mycel/appearance.json'),
      JSON.stringify({ mycelDesign: 'mycel' }),
    );
    await writeFile(
      source,
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'X-WR-CALNAME:Campus',
        ...event(0, 'BIO-204: Week 2 Spores'),
        ...event(7, 'BIO-204: Week 3 Caps'),
        ...event(9, 'BIO-204 Quiz'),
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
    await expect(window.locator('.mod-root .mycel-today')).toBeVisible();
    await window.locator('.mycel-nav-row.mod-calendar').click();
    await window.locator('.mod-root .mycel-calendar input[type=file]').setInputFiles(source);

    const form = window.locator('.mycel-subject-form');
    await expect(form.locator('li')).toHaveCount(3);
    await form.getByLabel('Art von „BIO-204 Quiz“').selectOption('Klausur');
    await form.getByRole('button', { name: 'Regel hinzufügen' }).click();
    await expect(form.getByLabel('Gesuchter Text')).toBeFocused();
    await window.keyboard.type('bio-204');
    await expect(form.locator('fieldset')).toContainText('Passt auf 3 Termine');
    await form.getByLabel('Ordner', { exact: true }).selectOption(module);
    await form.getByRole('button', { name: 'Speichern' }).click();
    await expect(form.locator('form')).toHaveCount(0);

    await window.locator('.mycel-nav-row.mod-today').click();
    const today = window.locator('.mod-root .mycel-today');
    await expect(today.locator('.mycel-today-lesson')).toContainText('Heute, 18:00–23:59');
    await expect(today).toContainText('in 9 Tagen');

    await window.locator('.mycel-nav-row.mod-calendar').click();
    await window.getByRole('button', { name: 'Fächer zuordnen' }).click();
    await expect(form.getByLabel('Gesuchter Text')).toHaveValue('bio-204');
    await expect(form.locator('li').first().locator('select').first()).toContainText(
      'Laut Regel: Pilze',
    );
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

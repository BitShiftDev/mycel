import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Was die Tests aus `.mycel/profile.json` lesen. */
interface Stored {
  readonly profile?: string;
  readonly active?: string;
  readonly profiles?: Readonly<Record<string, unknown>>;
}

let root: string;

test.beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-vault-'));
});

test.afterEach(() => rm(root, { recursive: true, force: true }));

const read = (file: string) => readFile(path.join(root, file), 'utf8').catch(() => '');

/** Öffnet die Einstellungen beim Tab „Profil“. */
async function openProfiles(window: Page): Promise<Locator> {
  await window.keyboard.press('Control+Comma');
  const settings = window.locator('.modal.mod-settings');
  await settings.getByRole('tab', { name: 'Profil', exact: true }).click();
  return settings;
}

async function writeFiles(files: Readonly<Record<string, string>>): Promise<void> {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
}

/** Beantwortet den nächsten Dialog mit dem Ordner in `root`. */
async function chooseInDialog(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [vaultRoot] })) as never;
  }, root);
}

async function clickAndChoose(app: ElectronApplication, window: Page, name: string): Promise<void> {
  await chooseInDialog(app);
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
  await writeFiles(files);
  await clickAndChoose(app, window, 'Vault öffnen …');
  const today = window.locator('.mod-root .mycel-today');
  await expect(today.getByRole('button', { name: 'Mitschrift beginnen' })).toBeVisible();

  const settings = await openProfiles(window);
  const broken = settings.locator('.setting-item', { hasText: 'Verein' });
  await expect(broken.locator('.mycel-profile-rejected')).toContainText('„/“ ist in Begriffen');
  await expect(broken.getByRole('button', { name: 'Profil Verein verwenden' })).toHaveCount(0);
  await settings.getByRole('button', { name: 'Profil Baustellen verwenden' }).click();
  await expect(settings).toHaveCount(0);
  await expect(today.getByRole('button', { name: 'Bericht beginnen' })).toBeVisible();
  // Ältere Versionen lesen nur `profile` und zeigen die Vorlage.
  const stored = JSON.parse(await read('.mycel/profile.json')) as object;
  expect(stored).toEqual({ profile: 'work', active: 'baustellen', profiles });

  await today.getByRole('button', { name: 'Bericht beginnen' }).click();
  await expect
    .poll(() => readdir(path.join(root, 'Baustellen/Rathaus')))
    .toContain('Bericht 1 Keller.md');

  await openProfiles(window);
  await expect(settings.locator('.setting-item', { hasText: 'Baustellen' })).toContainText(
    'Wird gerade verwendet',
  );
  await settings.getByRole('button', { name: 'Profil Leer verwenden' }).click();
  await expect(settings).toHaveCount(0);
  await window.locator('.mycel-nav-row.mod-today').click();
  // Was mit den Begriffen der Baustellen entstand, erkennt auch „Leer“.
  await expect(today.getByRole('button', { name: 'Notizen öffnen' })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('eine eigene Spalte in „Termine“ wird gelesen, geschrieben und mit dem Profil kopiert', async ({
  app,
  window,
  consoleErrors,
}) => {
  const buero = {
    name: 'Büro',
    template: 'work',
    columns: { c1: 'Rechnung' },
    // Steht für etwas, das erst eine neuere Version kennt.
    views: ['x'],
  };
  const note = 'Projekte/Rathaus/Termine.md';
  await writeFiles({
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    '.mycel/profile.json': JSON.stringify({
      profile: 'work',
      active: 'buero',
      profiles: { buero },
    }),
    [note]: [
      '| Termin | Rechnung | Datum | Ort |',
      '| --- | --- | --- | --- |',
      '| 1 | [[Scan 7.pdf]] | 04.09.2026 | Saal |',
      '| 2 | offen |  | Hof |',
      '',
    ].join('\n'),
    'Projekte/Rathaus/Scan 7.pdf': '',
    'Projekte/Rathaus/Beleg.pdf': '',
  });
  await clickAndChoose(app, window, 'Vault öffnen …');
  await window.locator('.mod-left-split [data-path="Projekte"]').click();
  const page = window.locator('.mod-root .mycel-folder-page:visible');
  await page.locator('.mycel-folder-card', { hasText: 'Rathaus' }).click();
  await expect(page.locator('.mycel-lessons thead th').last()).toHaveText('Rechnung');
  const invoice = page.getByRole('button', { name: 'Rechnung zu Termin 1: PDF' });
  await invoice.click({ button: 'right' });
  await window.getByRole('menuitem', { name: 'Termin zuordnen' }).click();
  await window.locator('.menu-item', { hasText: /^Termin 2$/ }).click();
  await expect(page.getByRole('button', { name: 'Rechnung zu Termin 2: PDF' })).toBeVisible();
  expect(await read(note)).toBe(
    [
      '| Termin | Rechnung | Datum | Ort |',
      '| --- | --- | --- | --- |',
      '| 1 |  | 04.09.2026 | Saal |',
      '| 2 | offen, [[Scan 7.pdf]] |  | Hof |',
      '',
    ].join('\n'),
  );

  const settings = await openProfiles(window);
  await settings.getByRole('button', { name: 'Profil Büro duplizieren' }).click();
  await settings.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(settings).toHaveCount(0);
  const { active, profiles } = JSON.parse(await read('.mycel/profile.json')) as Stored;
  expect(active).not.toBe('buero');
  expect(profiles).toEqual({ buero, [active!]: { ...buero, name: 'Büro (Kopie)' } });
  expect(consoleErrors).toEqual([]);
});

test('ein Profil entsteht in den Einstellungen, heißt später anders und lässt sich löschen', async ({
  app,
  window,
  consoleErrors,
}) => {
  await writeFiles({
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    'Baustellen/Rathaus/Termine.md': [
      '| Termin | Datum | Thema |',
      '| --- | --- | --- |',
      `| 1 | ${day(0)} | Keller |`,
    ].join('\n'),
  });
  await clickAndChoose(app, window, 'Vault öffnen …');
  const today = window.locator('.mod-root .mycel-today');
  await expect(today.getByRole('button', { name: 'Mitschrift beginnen' })).toBeVisible();
  const stored = async () => JSON.parse(await read('.mycel/profile.json')) as Stored;
  const button = (name: string) => settings.getByRole('button', { name, exact: true });
  const field = (name: string) => settings.getByRole('textbox', { name, exact: true });

  // Anlegen: Ein Fehler hält das Übernehmen auf, danach lädt der Vault mit den neuen Begriffen.
  const settings = await openProfiles(window);
  await button('Neues Profil').click();
  await button('Vorlage Arbeit auswählen').click();
  await field('Name des Profils').fill('Baustellen');
  await field('Bereich, Einzahl').fill('Baustelle');
  await field('Notizen').fill('Bericht');
  await button('Übernehmen').click();
  await expect(settings).toContainText('Der Begriff braucht Einzahl und Mehrzahl.');
  await expect(field('Bereich, Mehrzahl')).toBeFocused();
  await field('Bereich, Mehrzahl').fill('Baustellen');
  await settings.getByRole('switch', { name: 'Zuständige' }).click();
  await button('Übernehmen').click();
  await expect(settings).toHaveCount(0);
  await today.getByRole('button', { name: 'Bericht beginnen' }).click();
  const notes = () => readdir(path.join(root, 'Baustellen/Rathaus'));
  await expect.poll(notes).toContain('Bericht 1 Keller.md');
  const { active, profile, profiles } = await stored();
  const id = active!;
  expect(profile).toBe('work');
  expect(profiles).toEqual({
    [id]: {
      name: 'Baustellen',
      template: 'work',
      terms: { area: ['Baustelle', 'Baustellen'], notes: 'Bericht' },
      features: { assignees: false },
    },
  });

  // Umbenennen: Was mit dem alten Begriff entstand, bleibt bekannt.
  await openProfiles(window);
  await button('Profil Baustellen bearbeiten').click();
  await field('Name des Profils').fill('Bau');
  await field('Notizen').fill('Vermerk');
  await button('Übernehmen').click();
  await expect(settings).toHaveCount(0);
  await window.locator('.mycel-nav-row.mod-today').click();
  await expect(today.getByRole('button', { name: 'Vermerk öffnen' })).toBeVisible();
  expect(await notes()).toContain('Bericht 1 Keller.md');

  // Ein verworfener Entwurf lässt sich zurückholen, auch nachdem der Dialog zu ist.
  await openProfiles(window);
  await button('Profil Bau bearbeiten').click();
  await field('Notizen').fill('Notiz');
  await field('Notizen').press('Escape');
  await expect(settings).toHaveCount(0);
  await window.getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(field('Notizen')).toHaveValue('Notiz');
  await field('Notizen').fill('Vermerk');
  await button('Zurück zu den Profilen').click();

  // Löschen: Danach gilt die Vorlage; „Rückgängig“ holt Profil und Auswahl zurück.
  await button('Profil Bau löschen').click();
  await expect(settings).toHaveCount(0);
  await window.locator('.mycel-nav-row.mod-today').click();
  await expect(today.getByRole('button', { name: 'Protokoll öffnen' })).toBeVisible();
  expect(await stored()).not.toHaveProperty('active');
  const deleted = window.locator('.notice', { hasText: 'Profil „Bau“ gelöscht.' });
  await deleted.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(today.getByRole('button', { name: 'Vermerk öffnen' })).toBeVisible();
  expect(await stored()).toMatchObject({ profile: 'work', active: id });
  expect(consoleErrors).toEqual([]);
});

test('eine eigene Spalte entsteht im Editor, wird gefüllt und wieder ausgeblendet', async ({
  app,
  window,
  consoleErrors,
}) => {
  const note = 'Projekte/Rathaus/Termine.md';
  await writeFiles({
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    '.mycel/profile.json': JSON.stringify({
      profile: 'work',
      active: 'buero',
      profiles: { buero: { name: 'Büro', template: 'work' } },
    }),
    [note]: ['| Termin | Datum |', '| --- | --- |', '| 1 | 04.09.2026 |', ''].join('\n'),
    'Projekte/Rathaus/Belege/Scan 7.pdf': '',
    'Projekte/Rathaus/Beleg.pdf': '',
  });
  await clickAndChoose(app, window, 'Vault öffnen …');
  const page = window.locator('.mod-root .mycel-folder-page:visible');
  const openFolder = async () => {
    await window.locator('.mod-left-split [data-path="Projekte"]').click();
    await page.locator('.mycel-folder-card', { hasText: 'Rathaus' }).click();
    await expect(page.locator('.mycel-lessons')).toBeVisible();
  };
  const headers = page.locator('.mycel-lessons thead th');
  const profile = async () =>
    (JSON.parse(await read('.mycel/profile.json')) as Stored).profiles!['buero'] as {
      readonly columns?: Readonly<Record<string, string>>;
      readonly hidden?: Readonly<Record<string, true>>;
    };

  await expect(window.locator('.mycel-nav-row.mod-today')).toBeVisible();

  // Anlegen: Ein vergebener Name hält das Übernehmen auf und steht an der Zeile.
  const settings = await openProfiles(window);
  const button = (name: string) => settings.getByRole('button', { name, exact: true });
  const column = settings.getByRole('textbox', { name: 'Eigene Spalte 1' });
  await button('Profil Büro bearbeiten').click();
  await button('Spalte hinzufügen').click();
  await expect(column).toBeFocused();
  await column.fill('Protokolle');
  await button('Übernehmen').click();
  await expect(settings.locator('.setting-item', { hasText: 'Eigene Spalte 1' })).toContainText(
    '„Protokolle“ passt in „Termine“ schon zu einer anderen Spalte.',
  );
  await column.fill('Rechnung');
  await settings.getByRole('switch', { name: 'Spalte anzeigen: Zusammenfassung' }).click();
  await button('Übernehmen').click();
  await expect(settings).toHaveCount(0);
  const { columns } = await profile();
  expect(Object.values(columns!)).toEqual(['Rechnung']);

  // Füllen
  await openFolder();
  await expect(headers).toHaveText(['Termin', 'Präsentation', 'Protokoll', 'Aufgabe', 'Rechnung']);
  await page.locator('[data-path="Projekte/Rathaus/Beleg.pdf"]').click({ button: 'right' });
  await window.getByRole('menuitem', { name: 'Termin zuordnen' }).click();
  await window.getByRole('menuitem', { name: 'Als Rechnung' }).click();
  await window.locator('.menu-item', { hasText: /^Termin 1$/ }).click();
  await expect(page.getByRole('button', { name: 'Rechnung zu Termin 1: PDF' })).toBeVisible();
  const filled = ['| Termin | Datum | Rechnung |', '| 1 | 04.09.2026 | [[Beleg.pdf]] |'];
  for (const line of filled) expect(await read(note)).toContain(line);
  const written = await read(note);

  // Ausblenden: Die Notiz bleibt, und die Datei steht wieder in der Liste.
  await openProfiles(window);
  await button('Profil Büro bearbeiten').click();
  await settings.getByRole('switch', { name: 'Spalte anzeigen: Eigene Spalte 1' }).click();
  await button('Übernehmen').click();
  await expect(settings).toHaveCount(0);
  await openFolder();
  await expect(headers).toHaveText(['Termin', 'Präsentation', 'Protokoll', 'Aufgabe']);
  await expect(page.locator('[data-path="Projekte/Rathaus/Beleg.pdf"]')).toBeVisible();
  expect(await read(note)).toBe(written);
  const [key] = Object.keys(columns!);
  expect(await profile()).toEqual({
    name: 'Büro',
    template: 'work',
    columns,
    hidden: { [`own:${key}`]: true, summary: true },
  });
  expect(consoleErrors).toEqual([]);
});

test('ein neuer Vault beginnt mit einer Vorlage, die auf dem Gerät gesichert ist', async () => {
  const sites = {
    name: 'Baustellen',
    template: 'work',
    terms: { area: ['Baustelle', 'Baustellen'], notes: 'Bericht' },
  };
  await writeFiles({
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    '.mycel/profile.json': JSON.stringify({
      profile: 'work',
      active: 'p1',
      profiles: { p1: sites },
    }),
  });
  const userDataDir = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-'));
  /** Frühere Vaults; löschen lassen sie sich erst, wenn die App zu ist. */
  const vaults: string[] = [];
  /** Beendet die App und löscht alle Vaults, damit sie danach die Startseite zeigt. */
  const closeAndClear = async (app: ElectronApplication): Promise<void> => {
    await app.close();
    for (const each of [...vaults, root]) await rm(each, { recursive: true, force: true });
  };
  /** Legt über `button` einen Vault in einem leeren Ordner an und prüft, womit er beginnt. */
  const createWith = async (app: ElectronApplication, button: Locator): Promise<void> => {
    vaults.push(root);
    root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-vault-'));
    await chooseInDialog(app);
    await button.click();
    await expect
      .poll(async () => JSON.parse((await read('.mycel/profile.json')) || '{}') as Stored)
      .toEqual({ profile: 'work', active: 'p1', profiles: { p1: sites } });
  };

  let app = await launchMycel(userDataDir);
  try {
    let window = await app.firstWindow();
    await clickAndChoose(app, window, 'Vault öffnen …');
    await expect(window.locator('.mycel-nav-row.mod-today')).toBeVisible();
    const settings = await openProfiles(window);
    await settings.getByRole('button', { name: 'Profil Baustellen als Vorlage sichern' }).click();
    await expect(window.locator('.notice', { hasText: 'Vorlage für neue Vaults' })).toBeVisible();
    await settings.getByRole('button', { name: 'Neues Profil' }).click();
    await expect(settings.getByRole('button', { name: /^Vorlage Baustellen/ })).toHaveCount(2);
    await window.keyboard.press('Escape');

    // Aus dem offenen Vault, über das Menü zum Wechseln.
    await window.getByRole('button', { name: 'Vault wechseln' }).click();
    await createWith(app, window.locator('.menu-item', { hasText: 'mit „Baustellen“' }));
    await expect(window.locator('.mycel-nav-row.mod-today')).toBeVisible();

    // Auf der Startseite neben der Liste; der letzte Vault geht nicht auf, weil sein Ordner fehlt.
    await closeAndClear(app);
    app = await launchMycel(userDataDir);
    window = await app.firstWindow();
    await createWith(app, window.getByRole('button', { name: 'Neuer Vault mit „Baustellen“ …' }));
    await expect(window.locator('.mycel-nav-row.mod-today')).toBeVisible();

    // Ohne Vaults in der Liste steht die Vorlage bei der Frage, wofür man Mycel nutzt.
    await closeAndClear(app);
    await rm(path.join(userDataDir, 'vaults.json'));
    app = await launchMycel(userDataDir);
    window = await app.firstWindow();
    await expect(window.getByRole('radio')).toHaveCount(4);
    await expect(window.getByRole('radio', { name: 'Studium' })).toBeChecked();
    await window.getByRole('radio', { name: 'Baustellen' }).check();
    await createWith(app, window.getByRole('button', { name: 'Neuen Vault anlegen …' }));
  } finally {
    await closeAndClear(app);
    await rm(userDataDir, { recursive: true, force: true });
  }
});

test('ein exportiertes Profil sieht in einem zweiten Vault gleich aus', async ({
  app,
  window,
  consoleErrors,
}) => {
  const sites = {
    name: 'Bau: Nord',
    template: 'work',
    terms: { area: ['Baustelle', 'Baustellen'], notes: 'Bericht' },
    features: { assignees: false },
    // Schreibt vielleicht einmal eine neuere Version.
    later: ['x'],
  };
  const files = {
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    'Baustellen/Rathaus/Termine.md': [
      '| Termin | Datum | Thema |',
      '| --- | --- | --- |',
      `| 1 | ${day(0)} | Keller |`,
    ].join('\n'),
  };
  await writeFiles({
    ...files,
    '.mycel/profile.json': JSON.stringify({
      profile: 'work',
      active: 'p1',
      profiles: { p1: sites },
    }),
  });
  const today = window.locator('.mod-root .mycel-today');
  await clickAndChoose(app, window, 'Vault öffnen …');
  await expect(today.getByRole('button', { name: 'Bericht beginnen' })).toBeVisible();
  const look = await today.innerText();

  const first = root;
  const shared = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-file-'));
  try {
    const file = path.join(shared, 'profil.json');
    // Statt des Dialogs zum Speichern.
    await app.evaluate(({ session }, target) => {
      session.defaultSession.once('will-download', (_event, item) => {
        (globalThis as { fileName?: string }).fileName = item.getFilename();
        item.setSavePath(target);
      });
    }, file);
    const settings = await openProfiles(window);
    await settings.getByRole('button', { name: 'Profil Bau: Nord als Datei exportieren' }).click();
    const exported = () => readFile(file, 'utf8').catch(() => '');
    await expect.poll(exported).not.toBe('');
    expect(JSON.parse(await exported())).toEqual(sites);
    expect(await app.evaluate(() => (globalThis as { fileName?: string }).fileName)).toBe(
      'Mycel-Profil Bau_ Nord.json',
    );
    await window.keyboard.press('Escape');

    root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-profile-vault-'));
    await writeFiles(files);
    await chooseInDialog(app);
    await window.getByRole('button', { name: 'Vault wechseln' }).click();
    await window.locator('.menu-item', { hasText: 'Anderen Ordner öffnen' }).click();
    await expect(today.getByRole('button', { name: 'Mitschrift beginnen' })).toBeVisible();

    await openProfiles(window);
    const choose = async (name: string) => {
      const chooser = window.waitForEvent('filechooser');
      await settings.getByRole('button', { name: 'Profil aus Datei importieren' }).click();
      await (await chooser).setFiles(name);
    };
    await choose(path.join(root, '.mycel/appearance.json'));
    await expect(
      window.locator('.notice', { hasText: 'In „appearance.json“ steht kein Profil' }),
    ).toBeVisible();
    await choose(file);
    await expect(settings.getByRole('textbox', { name: 'Name des Profils' })).toHaveValue(
      'Bau: Nord',
    );
    await settings.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(settings).toHaveCount(0);
    await expect(today.getByRole('button', { name: 'Bericht beginnen' })).toBeVisible();
    expect(await today.innerText()).toBe(look);
    const { profile, active, profiles } = JSON.parse(await read('.mycel/profile.json')) as Stored;
    expect(active).not.toBe('p1');
    expect({ profile, profiles }).toEqual({ profile: 'work', profiles: { [active!]: sites } });
    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(shared, { recursive: true, force: true });
    await rm(first, { recursive: true, force: true });
  }
});

test('„Leer“ auf der Startseite bleibt nach einem Wechsel lesbar', async ({
  app,
  window,
  consoleErrors,
}) => {
  await writeFiles({
    '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
    'Bereiche/Garten/Termine.md': [
      '| Termin | Datum | Thema | Notizen |',
      '| --- | --- | --- | --- |',
      `| 1 | ${day(0)} | Beete | [[Pflanzplan]] |`,
    ].join('\n'),
    'Bereiche/Garten/Pflanzplan.md': 'Tomaten',
  });
  await window.getByRole('radio', { name: 'Leer' }).check();
  await clickAndChoose(app, window, 'Vault öffnen …');
  const today = window.locator('.mod-root .mycel-today');
  await expect(today.getByRole('button', { name: 'Notizen öffnen' })).toBeVisible();

  const settings = await openProfiles(window);
  await settings.getByRole('button', { name: 'Profil Studium verwenden' }).click();
  await expect(settings).toHaveCount(0);
  await expect(today.getByRole('button', { name: 'Mitschrift öffnen' })).toBeVisible();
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
  await writeFiles(files);
  await clickAndChoose(app, window, 'Vault öffnen …');
  const today = window.locator('.mod-root .mycel-today');
  await expect(today.getByRole('button', { name: 'Mitschrift beginnen' })).toBeVisible();
  await expect(today.locator('.mycel-study')).toBeVisible();
  const flashcards = window.locator('.side-dock-ribbon [aria-label="Karteikarten öffnen"]');
  await expect(flashcards).toHaveCount(1);
  expect(await read('.mycel/profile.json')).toBe('');

  const choose = async (label: string) => {
    const settings = await openProfiles(window);
    await settings.getByRole('button', { name: `Profil ${label} verwenden` }).click();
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

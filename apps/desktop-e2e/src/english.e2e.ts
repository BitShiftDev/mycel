import { t } from '@mycel/i18n';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';
import { testPdf } from './test-pdf';

/** Umlaute, deutsche Anführungszeichen und Wörter, die im Englischen nicht vorkommen. */
const GERMAN =
  /[äöüßÄÖÜ„]|\b(?:der|das|und|oder|nicht|wird|mit|von|Neue[rns]?|Notiz(?:en)?|Datei(?:en)?|Ordner|Suche|Befehl|Karten?|Vorlagen?|Ansicht|Seiten?|Gruppe|Knoten|Verbindung(?:en)?|Weblink|Farben?|Rollen?|Bearbeiten|Zitieren|Tabelle|Quelltext|Leseansicht|Entfernen|Umbenennen|Duplizieren|Anheften|Einstellungen|Strg|Umschalt|Heute|Morgen|Woche|Monat|Kalender|Eingang|Termine?|Vorlesung(?:en)?|Klausur(?:en)?|Abgabe|Mitschrift|Skript|Zusammenfassung|Fach|Unterlagen?|Aufgaben?|Karteikarten|Tage?n?|Uhr|KW|bis|noch|kein[e]?|ist|sind|Synchronisier\w*|Fassung(?:en)?|Installier\w*|Aktivier\w*|Hoher|Bericht|Fehler|Umgebung|Herkunft|Zuletzt|jetzt)\b/;

/**
 * Was deutsch sein darf: die Vorgabe der ausgeblendeten Aufgaben, denn das sind Namen im Vault, und
 * der Text im Test-PDF.
 */
const ALLOWED = /Feynman-Aufträge|Seite \d+ im Testbuch/;

/** Sichtbarer Text, Tooltips, Platzhalter und Beschriftungen für Screenreader, zeilenweise. */
async function said(area: Locator): Promise<string[]> {
  return area.evaluate((el) => {
    const root = el as unknown as {
      innerText: string;
      querySelectorAll(selector: string): Iterable<{ getAttribute(name: string): string | null }>;
    };
    const names = ['aria-label', 'title', 'placeholder'];
    const attributes = [...root.querySelectorAll(names.map((name) => `[${name}]`).join())].flatMap(
      (node) => names.map((name) => node.getAttribute(name) ?? ''),
    );
    return [...root.innerText.split('\n'), ...attributes].filter((text) => text.trim() !== '');
  });
}

/** `names` sind Namen aus dem Vault; sie dürfen deutsch sein, allein oder in Anführungszeichen. */
async function expectEnglish(area: Locator, names: readonly string[] = []): Promise<void> {
  const texts = (await said(area)).map((text) =>
    names.reduce((rest, name) => rest.replaceAll(`“${name}”`, '“”'), text),
  );
  expect(texts.length).toBeGreaterThan(0);
  expect(
    texts.filter(
      (text) => GERMAN.test(text) && !ALLOWED.test(text) && !names.includes(text.trim()),
    ),
  ).toEqual([]);
}

/** Öffnet den Vault und beantwortet die Frage nach der neuen Oberfläche. */
async function openVault(
  app: ElectronApplication,
  window: Page,
  root: string,
  answer: 'Take a look' | 'Not now',
): Promise<void> {
  await app.evaluate(({ dialog }, vaultRoot) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [vaultRoot],
    })) as never;
  }, root);
  await window.getByRole('button', { name: 'Open vault …' }).click();
  await window
    .locator('.notice', { hasText: 'Mycel has a new interface' })
    .getByRole('button', { name: answer })
    .click();
}

/** Der Rahmen der App auf Englisch: Navigation, Menüs, Befehle, Einstellungen und Systemdialoge. */
test('Navigation, Menüs, Befehle, Einstellungen und Dialoge sind auf Englisch', async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-english-profile-'));
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-english-'));
  await mkdir(path.join(root, 'Projects'));
  await writeFile(path.join(root, 'Start.md'), '# Start\n\nWelcome');
  await writeFile(path.join(root, 'Projects', 'Plan.md'), '# Plan');

  const app = await launchMycel(profile, { MYCEL_LANGUAGE: 'en' });
  try {
    const window: Page = await app.firstWindow();
    await app.evaluate(({ dialog }, vaultRoot) => {
      const state = globalThis as unknown as { dialogs: unknown[] };
      state.dialogs = [];
      dialog.showOpenDialog = (async (...args: unknown[]) => {
        state.dialogs.push(args.at(-1));
        return { canceled: false, filePaths: [vaultRoot] };
      }) as never;
    }, root);
    await window.getByRole('button', { name: 'Open vault …' }).click();
    const dialogs = await app.evaluate(
      () => (globalThis as unknown as { dialogs: { title: string }[] }).dialogs,
    );
    expect(dialogs[0]?.title).toBe('Open vault');

    const offer = window.locator('.notice', { hasText: 'Mycel has a new interface' });
    await offer.getByRole('button', { name: 'Take a look' }).click();
    await expect(window.locator('body')).toHaveClass(/mycel-design/);

    await test.step('Navigation', async () => {
      await expectEnglish(window.locator('.mycel-navigation'));
      await expect(window.locator('.mycel-nav-row-title').first()).toHaveText('Today');
    });

    await test.step('Menüs von Datei und Tab', async () => {
      const file = window.locator('.mod-left-split [data-path="Start.md"]');
      await file.click();
      await file.click({ button: 'right' });
      const menu = window.locator('.menu');
      await expect(menu).toContainText('Move to trash');
      await expectEnglish(menu);
      await window.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);

      await window
        .locator('.mod-root .workspace-tab-header.is-active')
        .first()
        .click({ button: 'right' });
      await expect(menu).toContainText('Split right');
      await expectEnglish(menu);
      await window.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    });

    await test.step('Befehlspalette', async () => {
      const prompt = window.locator('.modal-container > .prompt');
      await window.keyboard.press('Control+P');
      await expect(prompt.locator('.suggestion-item').first()).toBeVisible();
      await expectEnglish(prompt);
      await window.keyboard.press('Escape');
      await expect(prompt).toHaveCount(0);
    });

    await test.step('Einstellungen', async () => {
      await window.keyboard.press('Control+Comma');
      const settings = window.locator('.modal.mod-settings');
      const tabs = settings.locator('.vertical-tab-nav-item');
      await expect(tabs.first()).toBeVisible();
      await expectEnglish(settings.locator('.vertical-tab-header'));
      for (const name of await tabs.allInnerTexts()) {
        await tabs.getByText(name, { exact: true }).click();
        const content = settings.locator('.vertical-tab-content:visible');
        await expect(content.locator('.setting-item').first()).toBeVisible();
        await test.step(name, () => expectEnglish(content));
      }
    });
  } finally {
    await app.close();
    await Promise.all(
      [profile, root].map((folder) => rm(folder, { recursive: true, force: true })),
    );
  }
});

/** Notiz mit allem, was der Editor und die Ansichten daneben beschriften. */
const NOTE = [
  '---',
  'status: open',
  'topics: [one]',
  '---',
  '# Garden',
  '',
  'A sentence with a footnote[^1], a [[Missing note]] and a #plant.',
  '',
  '- [ ] Water the beans',
  '',
  '| Name | Place |',
  '| ---- | ----- |',
  '| Ada  | Bed 1 |',
  '| Bob  | Bed 2 |',
  '',
  '## Beans',
  '',
  'More about beans, and ![[Missing picture]].',
  '',
  '[^1]: The note.',
].join('\n');

/** Eine Notiz auf Englisch anlegen, bearbeiten und finden, samt den Ansichten daneben. */
test('Schreiben, Dateien und Suche sind auf Englisch', async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-writing-profile-'));
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-writing-'));
  await mkdir(path.join(root, 'Projects'));
  await writeFile(path.join(root, 'Garden.md'), NOTE);
  await writeFile(path.join(root, 'Other.md'), 'See [[Garden]] about beans.');

  const app = await launchMycel(profile, { MYCEL_LANGUAGE: 'en' });
  try {
    const window: Page = await app.firstWindow();
    await openVault(app, window, root, 'Not now');

    const left = window.locator('.workspace-split.mod-left-split');
    const editor = window.locator('.mod-root .workspace-leaf:not([hidden]) .cm-content');
    const runCommand = async (name: string) => {
      await window.keyboard.press('Control+P');
      await window.keyboard.type(name);
      await window.keyboard.press('Enter');
    };

    await test.step('Notiz anlegen und umbenennen', async () => {
      await expectEnglish(left);
      await left.getByRole('button', { name: 'New note' }).click();
      const created = left.locator('.nav-files-container [data-path="Projects/Untitled.md"]');
      await expect(created).toBeVisible();
      await created.click({ button: 'right' });
      await window.locator('.menu .menu-item', { hasText: 'Rename' }).click();
      await window.keyboard.type('a:b');
      await expect(left.locator('.nav-rename-error')).toHaveText('“:” is not allowed in names.');
      await window.keyboard.press('Escape');
      await runCommand('Duplicate active file');
      await expect(left.locator('[data-path="Projects/Untitled copy.md"]')).toBeVisible();
      await expect(window.locator('.notice').last()).toContainText('Duplicated “Untitled”.');
      await runCommand('Move active file to');
      const prompt = window.locator('.modal-container > .prompt');
      await expect(prompt).toContainText('Vault root');
      await expectEnglish(prompt);
      await window.keyboard.press('Escape');
    });

    await test.step('Editor, Eigenschaften und Tabelle', async () => {
      await left.locator('[data-path="Garden.md"]').click();
      const main = window.locator('.workspace-split.mod-root');
      await expect(main.locator('.metadata-container').first()).toBeVisible();
      await main.locator('.table-col-handle').first().click();
      const menu = window.locator('.menu');
      await expect(menu).toContainText('Sort A → Z');
      await expectEnglish(menu);
      await window.keyboard.press('Escape');
      await expectEnglish(main);
      await main.locator('.metadata-property-icon').first().click();
      await expect(menu).toContainText('Date and time');
      await expectEnglish(menu);
      await window.keyboard.press('Escape');
    });

    await test.step('Suchen in der Notiz', async () => {
      await editor.getByText('More about beans').click();
      await window.keyboard.press('Control+F');
      const find = window.locator('.mycel-find');
      await window.keyboard.type('beans');
      await expect(find).toContainText('3 matches');
      await expectEnglish(find);
      await window.keyboard.press('Escape');
    });

    for (const [command, view, expected] of [
      ['Show outline', '.outline', 'Beans'],
      ['Show footnotes', '.footnotes', 'The note.'],
      ['Show backlinks', '.backlink-pane', 'Other'],
      ['Show outgoing links', '.outgoing-link-pane', 'Not created yet'],
      ['Show note properties', '.file-properties-view', 'Add property'],
      ['Show all properties', '.all-properties-container', 'topics'],
      ['Show tags', '.tag-container', 'plant'],
      ['Show bookmarks', '.bookmarks', 'No bookmarks yet.'],
      ['Show earlier versions', '.mycel-recovery', 'Save a version now'],
    ] as const) {
      await test.step(command, async () => {
        await runCommand(command);
        const pane = window.locator(`${view}:visible`).first();
        await expect(pane).toContainText(expected);
        await expectEnglish(pane);
        if (view === '.mycel-recovery') await runCommand('Close tab');
      });
    }

    await test.step('Lesezeichen und Wortzähler', async () => {
      await left.locator('.workspace-tab-header', { hasText: 'Files' }).click();
      await left.locator('[data-path="Garden.md"]').click();
      await runCommand('Add or remove bookmark for the active file');
      await expect(window.locator('.notice').last()).toContainText(
        'Added “Garden” to the bookmarks.',
      );
      await expectEnglish(window.locator('.notice').last());
      await expect(window.locator('.status-bar .plugin-word-count')).toHaveText(
        /words · .*characters/,
      );
      await expectEnglish(window.locator('.status-bar'));
    });

    await test.step('Suche', async () => {
      await runCommand('Show search');
      const search = window.locator('.search-pane');
      const input = search.locator('input[type="search"]');
      await expectEnglish(search);
      await input.fill('beans');
      await expect(search.locator('.search-results-result-count')).toHaveText(
        /^\s*\d+ matches in 2 files\s*$/,
      );
      await expectEnglish(search);
      await input.fill('nowhere');
      await expect(search).toContainText('No matches.');
      await expectEnglish(search);
      // Der Fehler entsteht im Worker, der seine Sprache beim Start bekommt.
      await input.fill('/(/');
      await expect(search.getByRole('alert')).toContainText('Invalid regular expression');
    });
  } finally {
    await app.close();
    await Promise.all(
      [profile, root].map((folder) => rm(folder, { recursive: true, force: true })),
    );
  }
});

const VIEW_FILES: Readonly<Record<string, string | Buffer>> = {
  'Garden.md': '# Garden\n\nSee [[Beans]] and [[Missing]]. #plant\n',
  'Beans.md': '---\nheight: 2\nplanted: 2026-05-01\n---\n\n[[Garden]]\n',
  'Book.pdf': testPdf(3),
  'Beds.base': [
    'views:',
    '  - type: table',
    '    order: [file.name, file.mtime, height, file.size]',
    '    summaries:',
    '      height: Average',
  ].join('\n'),
  'Wrong.base': 'views: 1',
  'Plan.canvas': JSON.stringify({
    nodes: [
      { id: 'group', type: 'group', label: 'Beds', x: -40, y: -60, width: 660, height: 340 },
      { id: 'text', type: 'text', text: 'Water first', x: 0, y: 0, width: 260, height: 200 },
      { id: 'file', type: 'file', file: 'Beans.md', x: 320, y: 0, width: 260, height: 200 },
      { id: 'gone', type: 'file', file: 'Gone.md', x: 320, y: 320, width: 260, height: 160 },
      {
        id: 'link',
        type: 'link',
        url: 'https://example.org/',
        x: 0,
        y: 320,
        width: 260,
        height: 160,
      },
    ],
    edges: [{ id: 'edge', fromNode: 'text', toNode: 'file' }],
  }),
  'Flow.drawio':
    '<mxfile><diagram name="Water"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
    '<mxCell id="2" value="Start" style="rounded=1;" vertex="1" parent="1">' +
    '<mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>' +
    '</root></mxGraphModel></diagram></mxfile>',
};

/** Die Ansichten neben den Notizen auf Englisch, samt Menüs, Hinweisen und Fehlern. */
test('Canvas, Bases, Graph, Karte, PDF, Diagramme und Farbthemes sind auf Englisch', async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-views-profile-'));
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-views-'));
  for (const [file, content] of Object.entries(VIEW_FILES)) {
    await writeFile(path.join(root, file), content);
  }

  const app = await launchMycel(profile, { MYCEL_LANGUAGE: 'en' });
  try {
    const window: Page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900),
    );
    await openVault(app, window, root, 'Take a look');

    const left = window.locator('.workspace-split.mod-left-split');
    const main = window.locator('.workspace-split.mod-root');
    const menu = window.locator('.menu');
    const notice = window.locator('.notice').last();
    const view = (type: string) =>
      window.locator(`.workspace-leaf-content[data-type="${type}"]:visible`);
    const open = (file: string) => left.locator(`[data-path="${file}"]`).click();
    const runCommand = async (name: string) => {
      await window.keyboard.press('Control+P');
      await window.keyboard.type(name);
      await window.keyboard.press('Enter');
    };
    const expectEnglishMenu = async (expected: string) => {
      await expect(menu).toContainText(expected);
      await expectEnglish(menu);
      await window.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    };

    await test.step('Canvas', async () => {
      await open('Plan.canvas');
      const canvas = view('canvas');
      await expect(canvas.locator('.canvas-node')).toHaveCount(5);
      await expect(canvas.locator('[data-node-id="gone"]')).toContainText('Create note');
      const card = canvas.locator('[data-node-id="text"]');
      await card.click();
      await expect(canvas.locator('.canvas-menu')).toBeVisible();
      await expectEnglish(canvas);
      await window.screenshot({ path: 'test-results/english-canvas.png' });
      await card.click({ button: 'right' });
      await expectEnglishMenu('Bring to front');
      await canvas
        .locator('.canvas-wrapper')
        .click({ button: 'right', position: { x: 20, y: 20 } });
      await expectEnglishMenu('New card');
      await card.click();
      await window.keyboard.press('Delete');
      await expect(notice).toContainText('Undo');
      await expectEnglish(notice);
      await notice.getByRole('button', { name: 'Undo' }).click();
    });

    await test.step('Neues Canvas und neue Base', async () => {
      await runCommand('Create new canvas');
      await expect(left.locator('[data-path="Untitled.canvas"]')).toBeVisible();
      await expectEnglish(view('canvas'));
      await runCommand('Create new base');
      await expect(left.locator('[data-path="Untitled.base"]')).toBeVisible();
      await expect(view('bases')).toContainText('Table');
      await expectEnglish(view('bases'));
    });

    await test.step('Bases', async () => {
      await open('Beds.base');
      const base = view('bases');
      await expect(base.locator('.bases-result-count')).toHaveText(/^\d+ files$/);
      await expect(base).toContainText('Average');
      await expectEnglish(base);
      await window.screenshot({ path: 'test-results/english-base.png' });
      await base.locator('input[type="search"]').fill('nowhere');
      await expect(base).toContainText('No result matches');
      await expectEnglish(base);
      await open('Wrong.base');
      await expect(view('bases')).toContainText('must be a list');
      await expectEnglish(view('bases'));
    });

    await test.step('PDF', async () => {
      await open('Book.pdf');
      const pdf = view('pdf');
      await expect(pdf.locator('.pdf-page-count')).toHaveText('of 3');
      await expect(pdf).toContainText('Testbuch');
      await expectEnglish(pdf);
      await window.screenshot({ path: 'test-results/english-pdf.png' });
    });

    await test.step('Diagramm', async () => {
      await open('Flow.drawio');
      const diagram = view('mycel-drawio');
      await expect(diagram.locator('.drawio-svg')).toBeVisible();
      await expectEnglish(diagram);
    });

    await test.step('Graph', async () => {
      await open('Garden.md');
      await runCommand('Open graph');
      const graph = view('graph');
      await expect(graph.locator('.graph-status')).toContainText('nodes');
      await graph.getByRole('button', { name: 'Controls' }).click();
      for (const name of ['Color groups', 'Display', 'Forces']) {
        const section = graph.getByRole('button', { name, exact: true });
        if ((await section.getAttribute('aria-expanded')) === 'false') await section.click();
      }
      await graph.getByRole('button', { name: 'New color group' }).click();
      await expectEnglish(graph);
      await window.screenshot({ path: 'test-results/english-graph.png' });
      await open('Garden.md');
      await runCommand('Show local graph');
      const local = view('localgraph');
      await expect(local.locator('.graph-status')).toContainText('nodes');
      await local.getByRole('button', { name: 'Controls' }).click();
      await expect(local).toContainText('Depth');
      await expectEnglish(local);
    });

    await test.step('Karte', async () => {
      await open('Garden.md');
      await runCommand('Open map');
      const map = main.locator('.mycel-map');
      await expect(map.locator('h1')).toHaveText('Garden');
      await expect(map).toContainText('Connected to 1 file');
      await expectEnglish(map);
      await window.screenshot({ path: 'test-results/english-map.png' });
    });

    await test.step('Farbrollen', async () => {
      await runCommand('Show color roles');
      const roles = window.locator('.mycel-color-roles');
      await expect(roles.getByRole('heading', { name: 'Surfaces', exact: true })).toBeVisible();
      await expectEnglish(roles);
      await roles.getByRole('searchbox').fill('nowhere');
      await expect(roles).toContainText('“nowhere”');
      await expectEnglish(roles);
    });

    await test.step('Farbtheme bearbeiten', async () => {
      await window.keyboard.press('Control+Comma');
      const settings = window.locator('.modal.mod-settings');
      await settings.locator('.vertical-tab-nav-item', { hasText: 'Appearance' }).click();
      await settings.getByRole('button', { name: 'New color theme' }).click();
      const editor = settings.locator('.mycel-color-theme-editor');
      await expect(editor.locator('.setting-page-title')).toHaveText('Edit color theme');
      await expectEnglish(editor);
      await window.screenshot({ path: 'test-results/english-color-theme.png' });
    });
  } finally {
    await app.close();
    await Promise.all(
      [profile, root].map((folder) => rm(folder, { recursive: true, force: true })),
    );
  }
});

const COURSE = '1. Semester/Mycology';

/** Tag, `offset` Tage ab heute, als `2026-12-23`. */
function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const germanDay = (offset: number) => day(offset).split('-').reverse().join('.');

function calendarFile(name: string, titles: readonly string[]): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `X-WR-CALNAME:${name}`,
    ...titles.flatMap((title, index) => [
      'BEGIN:VEVENT',
      `UID:${title}`,
      `DTSTART:${day(0).replaceAll('-', '')}T${10 + 4 * index}0000`,
      `DTEND:${day(0).replaceAll('-', '')}T${12 + 4 * index}3000`,
      'RRULE:FREQ=WEEKLY;COUNT=3',
      `SUMMARY:${title}`,
      'LOCATION:Room 3',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/** Ein Vault, wie er mit deutscher Oberfläche entstanden ist. */
const GERMAN_VAULT: Readonly<Record<string, string | Buffer>> = {
  [`${COURSE}/Skripte/Mycology_01_Caps.pdf`]: testPdf(1),
  [`${COURSE}/Skripte/Mycology_02_Spores.pdf`]: testPdf(1),
  [`${COURSE}/Skripte/Guide.pdf`]: testPdf(1),
  [`${COURSE}/Vorlesungen/Mitschrift 1 Caps.md`]: '- [ ] Draw a cap',
  [`${COURSE}/Termine.md`]: [
    '---',
    `klausur: ${germanDay(9)}`,
    '---',
    '',
    '# Termine',
    '',
    '| Termin | Datum | Thema |',
    '| --- | --- | --- |',
    `| 1 | ${germanDay(-7)} | Caps |`,
    `| 2 | ${germanDay(0)} | Spores |`,
    '',
  ].join('\n'),
  [`${COURSE}/Klausur/Lernplan Mycology.md`]: `- [ ] **${day(0)} · 70 min** — [[Karteikarten Mycology 01|Cards 01]]\n`,
  [`${COURSE}/Klausur/Karteikarten Mycology 01.md`]:
    '> [!question] What is a cap?\n> > [!success]- Answer\n> > The top.\n',
  'Eingang/Mycology_03_Roots.pdf': testPdf(1),
  'Eingang/Photo.jpg': 'no picture',
  'Kalender/Eigene Termine.ics': calendarFile('Eigene Termine', ['Study group']),
  'Plan.md': `# Plan\n\n- [ ] Buy straw (due: ${day(2)})\n- [ ] Call Ada\n`,
};

/** Namen und Pfade daraus, wie die Oberfläche sie zeigt; sie bleiben deutsch. */
const VAULT_NAMES = [
  ...Object.keys(GERMAN_VAULT).flatMap((file) => {
    const folders = file.split('/').slice(0, -1);
    const name = file.split('/').at(-1)!;
    return [name, name.replace(/\.\w+$/, ''), ...folders, folders.join('/'), folders.join(' / ')];
  }),
  'Mitschrift 2 Spores',
];

/**
 * Ein deutscher Vault in englischer Oberfläche: Mycel erkennt Termine, Klausur, Eingang, Kalender,
 * Lernplan und Karteikarten wie auf Deutsch, schreibt in ihnen deutsch weiter und legt nichts
 * doppelt an.
 */
test('Heute, Ordner, Kalender, Eingang und Karteikarten sind auf Englisch', async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-study-profile-'));
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-study-'));
  const vault = path.join(root, 'Vault');
  const read = (file: string) => readFile(path.join(vault, file), 'utf8').catch(() => '');
  const files = async () =>
    (await readdir(vault, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile() && !entry.parentPath.includes('.mycel'))
      .map((entry) => path.relative(vault, path.join(entry.parentPath, entry.name)))
      .map((file) => file.replaceAll(path.sep, '/'));
  for (const [file, content] of Object.entries(GERMAN_VAULT)) {
    await mkdir(path.dirname(path.join(vault, file)), { recursive: true });
    await writeFile(path.join(vault, file), content);
  }
  const timetable = path.join(root, 'timetable.ics');
  await writeFile(timetable, calendarFile('Timetable', ['Botany', 'Exam Botany']));

  const app = await launchMycel(profile, { MYCEL_LANGUAGE: 'en' });
  try {
    const window: Page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900),
    );
    await openVault(app, window, vault, 'Take a look');
    const row = (name: string) => window.locator(`.mycel-nav-row.mod-${name}`);
    const notice = window.locator('.notice').last();
    const menu = window.locator('.menu');
    const screenshot = (name: string) =>
      window.screenshot({ path: `test-results/english-${name}.png` });

    await test.step('Heute', async () => {
      await row('today').click();
      const today = window.locator('.workspace-leaf.mod-active .mycel-today');
      await expect(today.locator('.mycel-today-lesson').first()).toContainText('Mycology');
      await expect(today).toContainText('in 9 days');
      await expect(today).toContainText('Upcoming');
      await expect(today.getByRole('button', { name: 'Start notes' })).toBeVisible();
      await expect(today.locator('.mycel-study-unit')).toContainText('70 min');
      await expectEnglish(today, VAULT_NAMES);
      await screenshot('today');
      await today.getByLabel('Check off “Call Ada”').click();
      await expect.poll(() => read('Plan.md')).toContain('- [x] Call Ada');
      await expectEnglish(notice);
    });

    await test.step('Karteikarten', async () => {
      const unit = window.locator('.workspace-leaf.mod-active .mycel-study-unit');
      await unit.getByRole('button', { name: /flashcards/i }).click();
      const pane = window.locator('.workspace-leaf.mod-active .mycel-flashcards');
      await expect(pane.locator('.mycel-flashcard')).toContainText('What is a cap?');
      await expectEnglish(pane);
      await window.keyboard.press('Space');
      await expect(pane).toContainText('The top.');
      await expectEnglish(pane);
      await window.keyboard.press('ArrowRight');
      await expect(pane).toContainText('Round');
      await expectEnglish(pane);
      await pane.getByRole('button', { name: 'Back to overview' }).click();
      await expect(pane.getByRole('heading', { level: 1 })).toHaveText('Flashcards');
      await expect(pane).toContainText('Mycology');
      await expectEnglish(pane);
      await screenshot('flashcards');
    });

    await test.step('Ordnerseite', async () => {
      await window.locator(`.mod-left-split [data-path="1. Semester"]`).click();
      const page = window.locator('.mod-root .mycel-folder-page:visible');
      await page.locator('.mycel-folder-card', { hasText: 'Mycology' }).click();
      await expect(page.locator('.mycel-lessons tbody tr')).toHaveCount(2);
      await expect(page).toContainText('Exam on');
      await expectEnglish(page, VAULT_NAMES);
      await screenshot('folder');
      await page.getByRole('button', { name: /“Guide”/ }).click();
      await expect(menu).toContainText('Session 2');
      await expectEnglish(menu);
      await menu.locator('.menu-item', { hasText: 'Session 2' }).click();
      await expect.poll(() => read(`${COURSE}/Termine.md`)).toContain('| Thema | Skript |');
      await expectEnglish(notice);
      await page.getByRole('button', { name: /notes.*session 2|session 2.*notes/i }).click();
      await expect.poll(files).toContain(`${COURSE}/Vorlesungen/Mitschrift 2 Spores.md`);
      expect(await read(`${COURSE}/Termine.md`)).toContain(`klausur: ${germanDay(9)}`);
    });

    await test.step('Eingang', async () => {
      await row('inbox').click();
      const inbox = window.locator('.mod-root .mycel-inbox:visible');
      await expect(inbox.getByRole('heading', { level: 1 })).toHaveText('Inbox');
      await expect(inbox.locator('.mycel-inbox-item')).toHaveCount(2);
      await expect(inbox).toContainText('Mycology, Session 3');
      await expectEnglish(inbox, VAULT_NAMES);
      await screenshot('inbox');
      await inbox.getByRole('button', { name: /^File “Mycology_03/ }).click();
      await expect(inbox.locator('.mycel-inbox-item')).toHaveCount(1);
      await expectEnglish(notice, ['Skripte']);
      expect(await files()).toContain(`${COURSE}/Skripte/Mycology_03_Roots.pdf`);
    });

    const calendar = window.locator('.mod-root .mycel-calendar:visible');
    await test.step('Kalender', async () => {
      await row('calendar').click();
      await expect(calendar.getByRole('heading', { level: 1 })).toHaveText('Calendar');
      await calendar.locator('input[type=file]').setInputFiles(timetable);
      await expect.poll(files).toContain('Kalender/Timetable.ics');
      await expect(calendar).toContainText('Which course');
      await expectEnglish(calendar, VAULT_NAMES);
      await calendar.getByRole('button', { name: 'Add rule' }).click();
      await expectEnglish(calendar, VAULT_NAMES);
      await screenshot('courses');
      await calendar.getByRole('button', { name: /^(?:Later|Cancel)$/ }).click();
      await calendar.locator('.mycel-calendar-entry', { hasText: 'Study group' }).first().click();
      await expect(calendar.locator('.mycel-calendar-details')).toContainText('repeats');
      await expectEnglish(calendar, VAULT_NAMES);
      for (const view of ['Week', 'Month', 'List']) {
        await calendar.locator('.mycel-calendar-views').getByText(view, { exact: true }).click();
        await expectEnglish(calendar, VAULT_NAMES);
        await screenshot(`calendar-${view.toLowerCase()}`);
      }
    });

    await test.step('Termin eintragen', async () => {
      await calendar.getByRole('button', { name: 'New event' }).click();
      await expectEnglish(calendar, VAULT_NAMES);
      await calendar.getByLabel('Title').fill('Excursion');
      await calendar.getByLabel('Title').press('Enter');
      await expect.poll(() => read('Kalender/Eigene Termine.ics')).toContain('SUMMARY:Excursion');
      await expectEnglish(notice);
      await calendar.getByRole('button', { name: 'Subscribe to' }).click();
      await expectEnglish(calendar, VAULT_NAMES);
    });

    // Nichts doppelt und nichts umbenannt.
    const after = await files();
    for (const file of Object.keys(GERMAN_VAULT)) {
      if (file !== 'Eingang/Mycology_03_Roots.pdf') expect(after).toContain(file);
    }
    expect(after.filter((file) => /Sessions|Inbox|Calendar|My events|Notes/.test(file))).toEqual(
      [],
    );
  } finally {
    await app.close();
    await Promise.all(
      [profile, root].map((folder) => rm(folder, { recursive: true, force: true })),
    );
  }
});

const RELEASES = 'https://github.com/BitShiftDev/mycel/releases/tag';
const PROBE = 'https://github.com/mycel/probe/releases/download/1.2.0';

/** Antworten von GitHub je Adresse; alles andere ist wie ohne Netz. */
const GITHUB: Readonly<Record<string, { status: number; body: string }>> = {
  'https://api.github.com/repos/BitShiftDev/mycel/releases?per_page=30': {
    status: 200,
    body: JSON.stringify([
      { tag_name: 'v99.2.0', html_url: `${RELEASES}/v99.2.0`, prerelease: false },
    ]),
  },
  'https://api.github.com/repos/mycel/probe/releases/latest': {
    status: 200,
    body: JSON.stringify({
      tag_name: '1.2.0',
      html_url: 'https://github.com/mycel/probe/releases/tag/1.2.0',
      assets: ['manifest.json', 'main.js'].map((name) => ({
        name,
        browser_download_url: `${PROBE}/${name}`,
        size: 100,
      })),
    }),
  },
  [`${PROBE}/manifest.json`]: {
    status: 200,
    body: JSON.stringify({
      id: 'probe',
      name: 'Probe',
      version: '1.2.0',
      minAppVersion: '1.0.0',
      author: 'Mycel',
      description: 'A plugin for this test.',
    }),
  },
  [`${PROBE}/main.js`]: {
    status: 200,
    body: "module.exports = class extends require('obsidian').Plugin { onload() { fetch; } };",
  },
  'https://api.github.com/repos/mycel/missing/releases/latest': { status: 404, body: '{}' },
  'https://api.github.com/repos/mycel/missing': { status: 404, body: '{}' },
};

/** Sync mit einem lokalen Repository, Plugins und Updates mit nachgebauten Antworten von GitHub. */
test('Sync, Community-Plugins, Updates und Fehlerbericht sind auf Englisch', async () => {
  test.setTimeout(90_000);
  const profile = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-sync-en-profile-'));
  const folder = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-sync-en-'));
  const vault = path.join(folder, 'Notes');
  const other = path.join(folder, 'other');
  const server = path.join(folder, 'server.git');
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-C', cwd, '-c', 'user.name=Phone', '-c', 'user.email=phone@example.org', ...args],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trimEnd();
  const pushFromOther = () => {
    git(other, 'add', '-A');
    git(other, 'commit', '-qm', 'From the phone');
    git(other, 'push', '-q', 'origin', 'HEAD:main');
  };
  git(folder, 'init', '-q', '--bare', '--initial-branch=main', 'server.git');
  git(folder, 'clone', '-q', 'server.git', 'other');
  await writeFile(path.join(other, 'Phone.md'), 'Phone');
  pushFromOther();
  await mkdir(vault);
  await writeFile(path.join(vault, 'Garden.md'), 'Beans');
  // Kürzlich gesucht: Beim Start fragt Mycel nicht nach, erst auf Klick.
  await writeFile(
    path.join(profile, 'update-check.json'),
    JSON.stringify({ version: 1, lastCheck: Date.now(), available: null, notified: null }),
  );

  const app = await launchMycel(profile, { MYCEL_LANGUAGE: 'en', MYCEL_UPDATE_CHECK: 'on' });
  try {
    await app.evaluate(({ net }, routes) => {
      net.fetch = (async (url: string) => {
        const route = routes[url];
        if (!route) throw new TypeError(`net::ERR_NAME_NOT_RESOLVED ${url}`);
        return new Response(route.body, { status: route.status });
      }) as typeof net.fetch;
    }, GITHUB);
    const window: Page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900),
    );
    await openVault(app, window, vault, 'Take a look');
    // Der Tab „Community plugins“ kommt mit der Kompatibilitätsschicht, die nachlädt.
    await window.waitForFunction(() => 'mycelDiagnostics' in window);

    const settings = window.locator('.modal.mod-settings');
    const content = settings.locator('.vertical-tab-content:visible');
    const status = window.locator('.status-bar .plugin-sync');
    const openSettings = async (tab: string) => {
      await window.keyboard.press('Control+Comma');
      await settings.locator('.vertical-tab-nav-item').getByText(tab, { exact: true }).click();
    };
    const screenshot = (name: string) =>
      window.screenshot({ path: `test-results/english-${name}.png` });

    await test.step('Sync einrichten', async () => {
      await openSettings('Sync');
      // Der Inhalt steht erst da, wenn Git den Ordner geprüft hat.
      const connect = settings.getByRole('button', { name: 'Connect …' });
      await expect(connect).toBeVisible();
      await expectEnglish(content);
      await connect.click();
      const setup = window.locator('.mycel-sync-setup');
      await expect(setup.getByRole('textbox')).toBeVisible();
      await expectEnglish(setup);
      await setup.getByRole('textbox').fill('http://example.org/notes.git');
      await window.keyboard.press('Enter');
      await expect(setup.getByRole('alert')).toContainText('https://');
      await expectEnglish(setup);
      await setup.getByRole('textbox').fill(server);
      await setup.getByRole('button', { name: 'Next' }).click();
      await expect(setup).toContainText('The repository already contains files.');
      await expectEnglish(setup);
      await screenshot('sync-setup');
      await setup.getByRole('button', { name: 'Connect and sync' }).click();
      await expect(status).toContainText('Synced at');
    });

    await test.step('Einstellungen des Syncs', async () => {
      await expect(content).toContainText('Last synced: today');
      await expect(content.locator('.mycel-facts').first()).toContainText('Synced files');
      await expect(content).toContainText('Phone');
      await expectEnglish(content);
      await screenshot('sync-settings');
      await window.keyboard.press('Escape');
      await expectEnglish(window.locator('.status-bar'));
      git(other, 'pull', '-q', '--ff-only', 'origin', 'main');
      expect(git(other, 'log', '--format=%s')).toContain('Sync from ');
    });

    await test.step('Konflikt', async () => {
      await writeFile(path.join(other, 'Garden.md'), 'Peas');
      pushFromOther();
      await window.locator('.mod-left-split [data-path="Garden.md"]').click();
      await window.locator('.mod-root .cm-content').click();
      await window.keyboard.press('End');
      await window.keyboard.type(' and corn');
      await status.click();
      const notice = window.locator('.notice', { hasText: 'was also changed on another device' });
      // Die Kopie heißt in jeder Sprache gleich.
      await expect(notice).toContainText('Garden (Konflikt, Phone, ');
      await expectEnglish(notice);
      await notice.getByRole('button', { name: 'Compare' }).click();
      const conflicts = window.locator('.mycel-conflicts');
      await expect(conflicts.locator('.mod-mine')).toHaveText('Beans and corn');
      await expectEnglish(conflicts);
      await expect(window.locator('.status-bar .plugin-conflicts')).toHaveText('1 conflict');
      await screenshot('conflict');
      await conflicts.getByRole('button', { name: 'Keep my version' }).click();
      await expect(conflicts).toContainText('No open conflicts');
      await expectEnglish(conflicts);
    });

    await test.step('Community-Plugins', async () => {
      await openSettings('Community plugins');
      const install = settings.locator('.mycel-plugin-install');
      const field = install.getByRole('textbox', { name: 'Repository on GitHub' });
      await field.fill('mycel/missing');
      await field.press('Enter');
      await expect(install).toContainText('does not exist on GitHub');
      await expectEnglish(content);
      await field.fill('mycel/probe');
      await field.press('Enter');
      const prompt = window.locator('.modal.mycel-install-prompt');
      await expect(prompt).toContainText('github.com/mycel/probe, release 1.2.0');
      await expectEnglish(prompt);
      await prompt.getByRole('button', { name: 'Install' }).click();
      const trust = window.locator('.modal.mycel-trust-prompt');
      await expect(trust).toContainText('Enable community plugins?');
      await expectEnglish(trust);
      await trust.getByRole('button', { name: 'Trust and enable' }).click();
      const row = settings.locator('.mycel-community-plugin[data-plugin-id="probe"]');
      await expect(row).toContainText('From github.com/mycel/probe');
      await expectEnglish(content);
      await screenshot('plugins');
      await row.getByRole('button', { name: 'Uninstall' }).click();
      const notice = window.locator('.notice', { hasText: '“Probe” is uninstalled.' });
      await expectEnglish(notice);
    });

    await test.step('Updates und Fehlerbericht', async () => {
      await settings.locator('.vertical-tab-nav-item', { hasText: 'About Mycel' }).click();
      await expect(content).toContainText('Last checked on');
      await expectEnglish(content);
      await settings.getByRole('button', { name: 'Check now' }).click();
      await expect(content).toContainText('Version 99.2.0 is available');
      await expectEnglish(content);
      await expectEnglish(window.locator('.notice', { hasText: 'Mycel 99.2.0 is available.' }));
      await screenshot('updates');
      await settings.getByRole('button', { name: 'Report a problem …' }).click();
      const dialog = window.locator('.modal.mycel-issue-report');
      const report = dialog.getByLabel('Report', { exact: true });
      await expect(report).toHaveValue(/- Vault with \d files?/);
      const text = await report.inputValue();
      expect(text.split('\n').filter((line) => GERMAN.test(line))).toEqual([]);
      await expectEnglish(dialog);
      await screenshot('issue-report');
    });
  } finally {
    await app.close();
    await Promise.all([profile, folder].map((dir) => rm(dir, { recursive: true, force: true })));
  }
});

import { t } from '@mycel/i18n';
import type { Locator, Page } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, launchMycel, test } from './fixtures';

/** Umlaute, deutsche Anführungszeichen und Wörter, die im Englischen nicht vorkommen. */
const GERMAN =
  /[äöüßÄÖÜ„]|\b(?:der|das|und|oder|nicht|wird|mit|von|Neue[rns]?|Notiz(?:en)?|Datei(?:en)?|Ordner|Suche|Befehl|Karte|Vorlagen?|Ansicht|Leseansicht|Entfernen|Umbenennen|Duplizieren|Anheften|Einstellungen|Strg|Umschalt)\b/;

/** Reiter der Einstellungen, deren Inhalt noch auf Deutsch ist. */
const UNTRANSLATED_TABS = ['Sync', 'Community plugins'];
/**
 * Was außerdem deutsch sein darf: der Stand der Updates in „Über Mycel“, der mit den Updates folgt,
 * und die Vorgabe der ausgeblendeten Aufgaben, denn das sind Namen im Vault.
 */
const ALLOWED = /Bisher nicht gesucht\.|Feynman-Aufträge/;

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

async function expectEnglish(area: Locator): Promise<void> {
  const texts = await said(area);
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.filter((text) => GERMAN.test(text) && !ALLOWED.test(text))).toEqual([]);
}

/**
 * Der Rahmen der App auf Englisch: Navigation, Menüs, Befehle, Einstellungen und Systemdialoge.
 * Was in den Ansichten selbst steht, folgt mit ihrer Übersetzung.
 */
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
        if (UNTRANSLATED_TABS.includes(name)) continue;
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
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as never;
    }, root);
    await window.getByRole('button', { name: 'Open vault …' }).click();
    await window
      .locator('.notice', { hasText: 'Mycel has a new interface' })
      .getByRole('button', { name: 'Not now' })
      .click();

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
      await expect(main.locator('.table-toolbar')).toContainText('1 column selected');
      await expectEnglish(main);
      await main.locator('.metadata-property-icon').first().click();
      const menu = window.locator('.menu');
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

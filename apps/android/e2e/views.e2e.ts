import type { Page } from '@playwright/test';
import { Report } from './audit';
import { expect, Phone, test } from './phone';
import { MODULE, SAMPLE_VAULT } from './sample-vault';

const NOTE = `${MODULE}/Vorlesungen/1. Vorlesung [01.10.2026].md`;

/** Geräte, an denen sich Layoutfehler zeigen: das kleinste mit großer Schrift, quer, hell und dunkel. */
const SCREENS = {
  'Handy, hell': { viewport: { width: 360, height: 740 }, colorScheme: 'light', fontScale: 1 },
  'großes Handy, dunkel': {
    viewport: { width: 412, height: 915 },
    colorScheme: 'dark',
    fontScale: 1,
  },
  'kleines Handy, große Schrift': {
    viewport: { width: 320, height: 640 },
    colorScheme: 'light',
    fontScale: 1.3,
  },
  'Handy quer, dunkel': {
    viewport: { width: 740, height: 360 },
    colorScheme: 'dark',
    fontScale: 1,
  },
} as const;
/** So viele Teile, damit die Befehle nebeneinander laufen. */
const PARTS = 3;

test.use({ files: SAMPLE_VAULT });

test('die Startseite ohne Vault besteht die Oberflächenprüfung', async ({ context, profile }) => {
  const phone = await Phone.start(context, profile);
  const report = new Report(phone.page);
  await phone.page.getByRole('button', { name: /^Vault öffnen/ }).waitFor();
  await report.check('Startseite');
  phone.host.stop();
  expect(report.lines).toEqual([]);
});

/** Diese Befehle führen aus dem Vault hinaus oder löschen, was die nächsten brauchen. */
const LEADS_OUT = [
  'app:switch-vault',
  'app:delete-file',
  'theme:toggle-light-dark',
  'theme:use-dark',
  'theme:use-light',
];
/** Ändert nur Text in der Notiz, keine Ansicht. */
const FORMATS = /^editor:(toggle|set|undo|redo|indent|unindent|insert-(math|hori))/;

const UNDO: Readonly<Record<string, string>> = {
  'workspace:split-vertical': 'workspace:close',
  'workspace:split-horizontal': 'workspace:close',
  'workspace:toggle-pin': 'workspace:toggle-pin',
};

/** Welche Datei offen sein muss, damit ein Befehl etwas tut. */
function fileFor(command: string): string {
  if (command.startsWith('canvas:')) return 'Tafel.canvas';
  if (command.startsWith('bases:')) return 'Leseliste.base';
  if (command.startsWith('pdf:')) return `${MODULE}/Skripte/Skript_01.pdf`;
  return NOTE;
}

for (const [name, screen] of Object.entries(SCREENS)) {
  test.describe(name, () => {
    test.use(screen);

    test('jede Ansicht besteht die Oberflächenprüfung', async ({ phone }) => {
      test.setTimeout(120_000);
      const { page } = phone;
      const { width } = page.viewportSize()!;
      const report = new Report(page);
      await page.locator('.mod-root .mycel-today').waitFor();
      await report.check('heute');
      const navigate = async (name: string) => {
        const drawer = await phone.openDrawer('left');
        await drawer.locator(`.mycel-nav-row.mod-${name}`).tap();
        await expect(page.locator('.mod-left-split')).toBeHidden();
      };
      await navigate('inbox');
      await report.check('eingang');
      await navigate('calendar');
      for (const mode of ['Liste', 'Woche', 'Monat']) {
        await page.getByRole('button', { name: mode, exact: true }).tap();
        await report.check(`kalender-${mode}`);
      }
      for (const [file, view] of Object.entries({
        'Tafel.canvas': '.canvas-wrapper',
        'Leseliste.base': '.mod-root table, .mod-root [role=grid]',
      })) {
        await phone.openNote(file);
        await page.locator(view).first().waitFor();
        await report.check(`${file}`);
      }
      await phone.openDrawer('left');
      for (const folder of ['3. Semester', MODULE, `${MODULE}/Vorlesungen`, `${MODULE}/Skripte`]) {
        await phone.row(folder).tap();
      }
      await report.check('baum');
      for (const folder of ['3. Semester', MODULE]) {
        await phone.openDrawer('left');
        await phone.row(folder).tap();
        await page.locator('.mycel-drawer-backdrop').tap({ position: { x: width - 10, y: 200 } });
        await expect(page.locator('.mycel-folder-page-content h1')).toHaveText(
          folder.split('/').at(-1)!,
        );
        await page.locator('.mycel-folder-card, .mycel-lessons').first().waitFor();
        await report.check(`${folder.split('/').at(-1)}`);
      }
      await phone.openNote(NOTE);
      await page.locator('.cm-content').waitFor();
      await report.check('notiz');
      const box = (await page.locator('.mod-root .workspace-leaf-content').first().boundingBox())!;
      expect(box.width).toBe(width);
      // In der Leseansicht scrollt eine breite Tabelle für sich, nicht die ganze Notiz.
      const mode = page.locator(
        '.mod-root .workspace-leaf:not([hidden]) .view-actions .clickable-icon',
      );
      await mode.first().tap();
      const preview = page.locator('.mod-root .markdown-preview-view:visible').first();
      await preview.locator('.mjx-container, mjx-container').first().waitFor();
      const scrolls = (el: Element) => el.scrollWidth - el.clientWidth;
      expect(await preview.locator('table').first().evaluate(scrolls)).toBeGreaterThan(20);
      expect(await preview.evaluate(scrolls)).toBe(0);
      // Quer passt die Formel auf eine Zeile.
      if (width < 500) await expect(preview.locator('.math-inline.mod-wide')).toHaveCount(1);
      await report.check('lesen');
      await mode.first().tap();
      await page.locator('.workspace-leaf:not([hidden]) .cm-editor img[src*="Bild"]').tap();
      await page.locator('.mycel-image-viewer-image').waitFor();
      await report.check('bild');
      phone.host.tell('back');
      await expect(page.locator('.mycel-image-viewer')).toHaveCount(0);
      await phone.openDrawer('right');
      await report.check('umfeld');
      await page.locator('.mycel-drawer-backdrop').tap({ position: { x: 5, y: 200 } });
      await navigate('map');
      await report.check('karte');
      await phone.openNote(`${MODULE}/Skripte/Skript_01.pdf`);
      await page.locator('.mod-root canvas').first().waitFor();
      await report.check('pdf');
      expect(report.lines).toEqual([]);
      expect(phone.errors).toEqual([]);
    });

    test('jede Seite der Einstellungen besteht die Oberflächenprüfung', async ({ phone }) => {
      test.setTimeout(120_000);
      const { page } = phone;
      const report = new Report(page);
      await phone.openDrawer('left');
      await page.getByRole('button', { name: 'Einstellungen' }).first().tap();
      const tabs = page.locator('.modal-container .vertical-tab-nav-item');
      await tabs.first().waitFor();
      await report.check('Einstellungen');
      const count = await tabs.count();
      for (let index = 0; index < count; index++) {
        const name = (await tabs.nth(index).textContent())!.trim();
        await tabs.nth(index).tap();
        await report.check(`Einstellungen ${name}`);
        phone.host.tell('back');
        await tabs.first().waitFor();
      }
      phone.host.tell('back');
      await expect(page.locator('.modal-container')).toHaveCount(0);
      expect(report.lines).toEqual([]);
      expect(phone.errors).toEqual([]);
    });

    test('Menüs, Formulare und offene Tastatur bestehen die Oberflächenprüfung', async ({
      phone,
    }) => {
      test.setTimeout(120_000);
      const { page } = phone;
      const { width, height } = page.viewportSize()!;
      const report = new Report(page);
      const execute = (id: string) =>
        page.evaluate(
          (command) =>
            (globalThis as unknown as { app: PluginApp }).app.commands.executeCommandById(command),
          id,
        );
      await page.locator('.mod-root .mycel-today').waitFor();

      for (const target of ['Notiz.md', '3. Semester']) {
        await phone.openDrawer('left');
        await phone.longPress(phone.row(target));
        await page.locator('.menu').waitFor();
        await report.check(`Menü von ${target}`);
        await closeAll(phone);
      }
      await phone.longPress(page.locator('.mycel-phone-bar-button.mod-new'));
      await page.locator('.menu').waitFor();
      await report.check('Menü „Neu“');
      await closeAll(phone);

      await execute('mycel-calendar:open');
      for (const name of ['Neuer Termin', 'Fächer zuordnen']) {
        await page.getByRole('button', { name, exact: true }).tap();
        await report.check(name);
        await closeAll(phone);
        await execute('mycel-today:open');
        await execute('mycel-calendar:open');
      }
      await execute('mycel-flashcards:open');
      await page.getByRole('button', { name: 'Alle Fächer abfragen' }).tap();
      await report.check('Karteikarte, Frage');
      await page.locator('.mycel-flashcards-actions .mod-cta').tap();
      await report.check('Karteikarte, Antwort');
      await execute('mycel-search:open');
      await page.keyboard.type('Vorlesung');
      await expect(page.locator('.suggestion-item').first()).toBeVisible();
      await report.check('Suche mit Treffern');
      await closeAll(phone);

      for (const file of ['Notiz.md', NOTE, 'Leseliste.base', 'Tafel.canvas']) {
        await page.evaluate(
          (link) =>
            (globalThis as unknown as { app: PluginApp }).app.workspace.openLinkText(
              link,
              '',
              true,
            ),
          file,
        );
      }
      await report.check('viele Tabs');

      await phone.openNote('Notiz.md');
      await page.locator('.workspace-leaf:not([hidden]) .cm-content').tap();
      // So viel Platz lässt die Tastatur.
      await page.setViewportSize({ width, height: Math.round(height * 0.55) });
      await report.check('Schreiben mit Tastatur');
      expect(report.lines).toEqual([]);
      expect(phone.errors).toEqual([]);
    });
  });
}

// Quer und dunkel ändern an Dialogen wenig. Das Tablet zeigt die Seitenleisten neben der Notiz.
for (const [name, screen] of Object.entries({
  'Handy, hell': SCREENS['Handy, hell'],
  'kleines Handy, große Schrift': SCREENS['kleines Handy, große Schrift'],
  Tablet: { viewport: { width: 1280, height: 800 }, screen: { width: 1280, height: 800 } },
})) {
  test.describe(name, () => {
    test.use(screen);

    for (let part = 0; part < PARTS; part++) {
      test(`Befehle führen zu Ansichten ohne Fehler, Teil ${part + 1}`, async ({ phone }) => {
        test.setTimeout(90_000);
        const { page } = phone;
        const report = new Report(page);
        const app = await page.waitForFunction(
          () => (globalThis as unknown as { app?: PluginApp }).app,
        );
        const commands = await app.evaluate((it) => it!.commands.listCommands());
        expect(commands.length).toBeGreaterThan(50);
        const seen = new Set<string>();
        for (const [index, { id, name }] of commands.entries()) {
          if (index % PARTS !== part || LEADS_OUT.includes(id) || FORMATS.test(id)) continue;
          await app.evaluate(
            (it, file) => it!.workspace.openLinkText(file, '', false),
            fileFor(id),
          );
          await app.evaluate((it, command) => it!.commands.executeCommandById(command), id);
          await page.waitForTimeout(250);
          const state = await stateOf(page);
          if (!seen.has(state)) {
            seen.add(state);
            await report.check(name);
          }
          await closeAll(phone);
          // Geteilt oder angeheftet sähe jede folgende Ansicht anders aus.
          const undo = UNDO[id];
          if (undo)
            await app.evaluate((it, command) => it!.commands.executeCommandById(command), undo);
        }
        expect(report.lines).toEqual([]);
        // Synchronisieren ohne Repository scheitert zu Recht.
        const errors = phone.errors.filter((text) => !text.includes('mit keinem Git-Repository'));
        expect(errors).toEqual([]);
      });
    }
  });
}

interface PluginApp {
  readonly commands: {
    listCommands(): { readonly id: string; readonly name: string }[];
    executeCommandById(id: string): boolean;
  };
  readonly workspace: {
    openLinkText(link: string, source: string, newLeaf: boolean): Promise<void>;
  };
}

/** Woran man erkennt, ob ein Befehl etwas Neues auf den Bildschirm gebracht hat. */
function stateOf(page: Page): Promise<string> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.modal, .menu, .suggestion-container, .notice, .workspace-leaf:not([hidden]) > .workspace-leaf-content, .workspace > .workspace-split:not(.is-sidedock-collapsed)',
      ),
    ]
      .filter((el) => el.checkVisibility())
      .map((el) =>
        el.matches('.modal, .notice, .menu')
          ? `${el.className} ${el.textContent?.slice(0, 40)}`
          : `${el.className} ${el.getAttribute('data-type')}`,
      )
      .join('\n'),
  );
}

/** Schließt mit der Zurück-Taste, was über der Notiz liegt. */
async function closeAll(phone: Phone): Promise<void> {
  const open = phone.page.locator(
    '.modal-container, .menu, .suggestion-container, .mycel-drawer-backdrop',
  );
  for (let tries = 0; tries < 6 && (await open.count()) > 0; tries++) {
    phone.host.tell('back');
    await phone.page.waitForTimeout(150);
  }
  expect(await open.count()).toBe(0);
}

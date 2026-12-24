// Die Handgriffe des Demo-Videos. Jede Szene startet die App neu mit ihrem eigenen Vault; so lässt
// sich eine einzelne neu aufnehmen (`--only`).
import path from 'node:path';
import { moduleFolder } from '../screenshots/studium.mjs';

const tree = (page, target) => page.locator(`.mod-left-split [data-path="${target}"]`).first();
const removeNotices = (page) =>
  page.evaluate(() => document.querySelectorAll('.notice').forEach((el) => el.remove()));

/** Öffnet den Vault, bevor die Aufnahme beginnt. */
async function openQuietly({ page, texts }) {
  await page.getByRole('button', { name: texts.openVault }).click();
  await page.locator('.mod-root .mycel-today-lesson').waitFor();
}

/** Öffnet eine Datei; der Cursor steht in einer leeren Zeile, damit alles formatiert erscheint. */
async function openFile(page, file) {
  await page.evaluate(async (target) => {
    const { vault, workspace } = window.app;
    await workspace.getLeaf(false).openFile(vault.getAbstractFileByPath(target));
    workspace.activeEditor.editor.setCursor({ line: 1, ch: 0 });
  }, file);
  await page.locator('.mod-root .cm-content').waitFor();
}

/** Setzt den Cursor ans Ende der ersten oder letzten Zeile, die mit `start` beginnt. */
const cursorTo = (page, start, last = false) =>
  page.evaluate(
    ([text, fromEnd]) => {
      const { editor } = window.app.workspace.activeEditor;
      const lines = editor.getValue().split('\n');
      const matches = (line) => line.startsWith(text);
      const line = fromEnd ? lines.findLastIndex(matches) : lines.findIndex(matches);
      editor.setCursor({ line, ch: lines[line].length });
    },
    [start, last],
  );

/** Legt eine Notiz nur mit dem an, was die Szene braucht, und öffnet sie. */
async function show(page, file, content) {
  await page.evaluate(
    async ([target, text]) => {
      const note = await window.app.vault.create(target, text);
      await window.app.workspace.getLeaf(false).openFile(note);
    },
    [file, content],
  );
  // Der Cursor ans Ende, sonst zeigt die Überschrift ihr Rautezeichen.
  await page.locator('.markdown-source-view .cm-line', { hasText: /\S/ }).last().click();
  await page.keyboard.press('Control+End');
}

/** Ein Vault, wie er aus Obsidian kommt: klassisch, mit einem Community-Plugin. */
async function openVault({ page, rec, texts, captions }) {
  const button = page.getByRole('button', { name: texts.openVault });
  await button.waitFor();
  await rec.begin(0);
  rec.say(captions.open);
  rec.hold(1300);
  const trust = page.locator('.mycel-trust-prompt');
  await rec.click(button, 1300, {
    wait: 1500,
    ready: async () => {
      await trust.waitFor();
      await tree(page, texts.base).waitFor();
    },
  });
  rec.say(captions.plugins);
  await rec.zoom(1.35, trust);
  rec.hold(2300);
  await rec.click(trust.getByRole('button', { name: texts.trust }), 500, {
    ready: () => page.locator('.status-bar-item', { hasText: texts.pluginStatus }).waitFor(),
  });
  await rec.zoom();
  rec.hold(900);
  rec.say(captions.design);
  const offer = page.locator('.notice').getByRole('button', { name: texts.tryDesign });
  await offer.waitFor();
  await rec.settle(900);
  await rec.click(offer, 1000, {
    wait: 1000,
    ready: () => page.locator('.mod-left-split').getByText(texts.today, { exact: true }).waitFor(),
  });
  await removeNotices(page);
  await rec.click(tree(page, path.posix.dirname(texts.project)), 200);
  await rec.click(tree(page, texts.project), 2600, {
    wait: 1000,
    ready: () => page.locator('.mycel-mini-map-node').first().waitFor(),
  });
}

/** Heute, Seite des Fachs, Mitschrift neben den Folien, Zitat. */
async function study({ page, rec, texts, captions, language }) {
  const module = moduleFolder(language);
  await openQuietly({ page, texts });
  await removeNotices(page);
  await rec.begin(0);
  rec.say(captions.today);
  rec.hold(3000);
  await rec.click(tree(page, texts.studyFolder), 250);
  const subject = page.locator('.mod-root .mycel-folder-page');
  await rec.click(tree(page, module), 300, {
    ready: () => subject.getByText(texts.currentTopic).first().waitFor(),
  });
  rec.say(captions.subject);
  rec.hold(2900);

  // Die Mitschrift öffnet sich aus der Zeile des Termins, das Skript über den Link darin.
  await openFile(page, `${module}/${texts.lecture}`);
  const link = page.locator('.mod-root .cm-hmd-internal-link', { hasText: texts.linkedSlides });
  await link.first().waitFor();
  await rec.settle(500, 900);
  rec.say(captions.sideBySide);
  const pdf = page.locator('.mod-root .workspace-leaf-content[data-type="pdf"]');
  await rec.click(link.first(), 1300, {
    wait: 1500,
    ready: () => pdf.locator('.textLayer span').first().waitFor(),
  });
  const line = pdf.locator('.textLayer span', { hasText: texts.quoteLine }).first();
  await line.scrollIntoViewIfNeeded();
  await rec.settle(900, 1200);
  rec.say(captions.quote);
  await rec.click(line, 500, { count: 3 });
  await rec.click(pdf.getByRole('button', { name: texts.quoteButton }), 700, {
    wait: 900,
    ready: async () => {
      await page.locator('.notice', { hasText: texts.quoted }).waitFor();
      // Heraus aus dem Zitat, sonst zeigt es seinen Quelltext.
      await page.evaluate(() => {
        const leaf = window.app.workspace.getLeavesOfType('markdown')[0];
        const { editor } = leaf.view;
        const line = editor
          .getValue()
          .split('\n')
          .findLastIndex((text) => text.startsWith('>'));
        editor.setCursor({ line: line - 3, ch: 0 });
      });
    },
  });
  await rec.zoom(1.4, page.locator('.mod-root .cm-content').first(), { dx: 0.95, dy: 0 });
  rec.hold(2700);
}

/** Heute in einer Firma und ein Protokoll mit einer Aufgabe. */
async function work({ page, rec, texts, captions }) {
  await openQuietly({ page, texts });
  await removeNotices(page);
  await rec.begin(0);
  rec.say(captions.work);
  rec.hold(3400);
  const editor = page.locator('.mod-root .markdown-source-view .cm-content');
  await rec.click(
    page.locator('.mod-root').getByRole('button', { name: texts.beginMinutes }),
    300,
    {
      wait: 1000,
      park: true,
      ready: async () => {
        await editor.waitFor();
        await cursorTo(page, '- ');
      },
    },
  );
  rec.say(captions.minutes);
  rec.hold(2600);
  rec.say(captions.people);
  await removeNotices(page);
  await cursorTo(page, '- [ ]', true);
  await rec.settle(300);
  await rec.zoom(1.5, editor, { dy: 1 });
  rec.hold(500);
  await rec.type(texts.minutesTask);
  await rec.settle(1100);
  await page.keyboard.press('Enter');
  await rec.settle(2200);
}

/** Tabelle: tippen, Zeile anhängen und verschieben. Danach die Formatierungsleiste. */
async function write({ page, rec, texts, captions }) {
  await openQuietly({ page, texts });
  await show(page, texts.tableNote, texts.tableContent);
  const table = page.locator('.mod-active .markdown-source-view .cm-table-widget');
  await table.waitFor();
  const cell = (row, column) =>
    table.locator(`.table-cell:has([data-row="${row}"][data-column="${column}"])`);
  await removeNotices(page);
  await rec.begin(0);
  rec.say(captions.table);
  await rec.zoom(1.6, table.locator('table').first(), { dx: 0.75, ms: 1 });
  rec.hold(1300);
  await rec.click(cell(2, 2), 250);
  await page.keyboard.press('Control+a');
  await rec.type('610 g');
  await rec.settle(400, 200);
  await rec.click(table.locator('.table-row-btn.mod-end'), 350);
  for (const [index, text] of texts.tableRow.entries()) {
    if (index > 0) await page.keyboard.press('Tab');
    await rec.type(text, 50);
  }
  await rec.settle(450, 200);
  await rec.moveTo(cell(4, 0));
  await rec.moveTo(table.locator('.table-row-handle').nth(3), { ms: 300 });
  await rec.drag(cell(1, 0), 1500, { dy: 0.1 });

  await show(page, texts.toolbarNote, texts.toolbarContent);
  const bar = page.getByRole('toolbar', { name: texts.toolbar });
  const button = (name) => bar.getByRole('button', { name, exact: true });
  const line = (text) =>
    page.locator('.mod-active .markdown-source-view .cm-line', { hasText: text });
  await bar.waitFor();
  rec.say(captions.toolbar);
  await rec.zoom(1.45, bar, { dx: 0.35, dy: 0, ms: 1 });
  await rec.settle(900, 700);
  const select = async (from, lines) => {
    await rec.click(line(from), 0, { dx: 0.004 });
    for (let index = 0; index < lines; index++) await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+End');
    await rec.settle(350, 200);
  };
  await select(texts.boldLine, 0);
  await rec.click(button(texts.bold), 600);
  await rec.click(line(texts.headingLine), 200, { dx: 0.1 });
  await rec.click(button(texts.heading), 450);
  await rec.click(page.locator('.menu').getByText(texts.heading2, { exact: true }), 500);
  await select(texts.tasks[0], 2);
  await rec.click(button(texts.taskList), 600);
  await page.keyboard.press('ArrowRight');
  await rec.click(line(texts.tasks[0]).locator('input').first(), 300, { park: true });
  // Weg vom Kästchen, sonst verdeckt der Tooltip die nächste Aufgabe.
  await rec.moveTo(line(texts.tasks[2]), { dy: 2.2 });
  await rec.settle(1700);
}

/** Suchfeld, Karte und zum Schluss das dunkle Farbschema. */
async function find({ page, rec, texts, captions, language }) {
  await openQuietly({ page, texts });
  await openFile(page, `${moduleFolder(language)}/${texts.lecture}`);
  await removeNotices(page);
  await rec.begin(0);
  rec.say(captions.search);
  rec.hold(600);
  const nav = page.locator('.mod-left-split');
  await rec.click(nav.locator('.mycel-nav-button.mod-search'), 300, {
    ready: () => page.locator('.prompt').waitFor(),
  });
  await rec.zoom(1.25, page.locator('.prompt'));
  await rec.type(texts.search, 90);
  await rec.settle(2600, 900);
  await rec.zoom();
  await page.keyboard.press('Escape');
  await page.locator('.prompt').waitFor({ state: 'detached' });
  await rec.settle(500);
  const map = page.locator('.mod-root .mycel-map');
  rec.say(captions.map);
  await rec.click(nav.getByText(texts.mapRow, { exact: true }), 1100, {
    wait: 1000,
    ready: () => map.waitFor(),
  });
  await rec.click(map.locator('.mycel-map-node', { hasText: texts.species }).first(), 1700, {
    wait: 1000,
    park: true,
  });
  rec.say(captions.dark);
  rec.dark = rec.now;
  await page.evaluate(() => window.app.commands.executeCommandById('theme:use-dark'));
  await page.waitForTimeout(1000);
  await rec.frame(2600, 500);
}

/** In der Reihenfolge des Films. */
export const SCENES = {
  oeffnen: { run: openVault, classic: true, plugin: true },
  studium: { run: study },
  arbeit: { run: work, company: true },
  schreiben: { run: write },
  finden: { run: find },
};

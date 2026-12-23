import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

const FOLDER = '1. Semester/Pilzkunde';
const FILES = {
  '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
  '.mycel/attachments.json': JSON.stringify({ folder: 'images/{1}/{2}' }),
  [`${FOLDER}/Hut.md`]: '# Hut\n\nDer Hut schützt die Lamellen. Ein Hut wächst schnell.\n\n',
  [`${FOLDER}/Stiel.md`]: '# Aufbau\n\n## Ring\n\n#klausur\n',
};
/** 1 × 1 Pixel. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Was erst in Electron zählt: echte Tasten, die Zwischenablage und das nachgeladene Werkzeug. */
test('Schreiben mit Vorschlägen, Kürzeln, Suche und eingefügtem Bild', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-editor-tools-'));
  try {
    for (const [file, content] of Object.entries(FILES)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await expect(window.locator('.mod-root .mycel-today')).toBeVisible();
    await window.keyboard.press('Control+o');
    await window.locator('.mycel-search-field .prompt-input').fill('Hut');
    await window.keyboard.press('Enter');
    const note = path.join(root, FOLDER, 'Hut.md');
    const saved = () => readFile(note, 'utf8');
    const content = window.locator('.mod-root .cm-content');
    await content.click();
    await window.keyboard.press('Control+End');

    // Vorschläge nach [[, mit Überschrift, und nach #.
    await window.keyboard.type('Siehe [[Sti');
    const list = window.locator('.suggestion-container');
    await expect(list).toContainText('Stiel');
    await window.screenshot({ path: 'test-results/link-suggest.png' });
    await window.keyboard.press('Enter');
    await window.keyboard.type(' und [[Stiel#Ri');
    await expect(list).toContainText('Ring');
    await window.keyboard.press('Enter');
    await window.keyboard.type(' #kl');
    await expect(list).toContainText('klausur');
    await window.keyboard.press('Enter');
    await expect.poll(saved).toContain('Siehe [[Stiel]] und [[Stiel#Ring]] #klausur ');

    // Fett und kursiv beim Tippen.
    await window.keyboard.press('Control+b');
    await window.keyboard.type('fett');
    await window.keyboard.press('Control+b');
    await window.keyboard.type(' ');
    await window.keyboard.press('Control+i');
    await window.keyboard.type('kursiv');
    await window.keyboard.press('Control+i');
    await window.keyboard.press('Enter');
    await expect.poll(saved).toContain('**fett** *kursiv*\n');

    // Ein Bild aus der Zwischenablage landet im Ordner von Semester und Fach.
    await app.evaluate(async ({ clipboard, ClipboardItem }, data) => {
      const image = new Blob([Buffer.from(data, 'base64')], { type: 'image/png' });
      await clipboard.write([new ClipboardItem({ 'image/png': image })]);
    }, PNG);
    await window.keyboard.press('Control+v');
    await expect.poll(saved).toMatch(/!\[\[Eingefügt [\d-]+ \d{6}\.png\]\]/);
    const images = await readdir(path.join(root, 'images', FOLDER));
    expect(images).toHaveLength(1);

    // Suchen und Ersetzen.
    await window.keyboard.press('Control+f');
    const find = window.locator('.mod-root .cm-search');
    await find.getByRole('textbox', { name: 'Suchen' }).fill('hut');
    await expect(find.getByRole('status')).toHaveText('3 Treffer');
    await window.keyboard.press('Enter');
    await expect(find.getByRole('status')).toHaveText(/^\d von 3$/);
    await find.getByRole('button', { name: 'Ersetzen einblenden' }).click();
    await window.screenshot({ path: 'test-results/find-panel.png' });
    await find.getByRole('textbox', { name: 'Ersetzen durch' }).fill('Schirm');
    await find.getByRole('button', { name: 'Alle ersetzen' }).click();
    await expect.poll(saved).toContain('Der Schirm schützt');
    await window.keyboard.press('Escape');
    await expect(find).toHaveCount(0);

    // Neue Notiz und Tab schließen; das Fenster bleibt offen.
    await window.keyboard.press('Control+n');
    await expect.poll(() => readdir(path.join(root, FOLDER))).toHaveLength(3);
    const tabs = window.locator('.mod-root .workspace-tab-header');
    const before = await tabs.count();
    await window.keyboard.press('Control+w');
    if (before > 1) await expect(tabs).toHaveCount(before - 1);
    expect(app.windows()).toHaveLength(1);

    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.focus());
    await window.keyboard.press('Control+,');
    await window.locator('.vertical-tab-nav-item', { hasText: 'Aufgaben' }).click();
    await expect(window.locator('.mycel-tasks-settings')).toContainText('Feynman-Aufträge');
    await window.screenshot({ path: 'test-results/tasks-settings.png' });
    await window.locator('.vertical-tab-nav-item', { hasText: 'Anhänge' }).click();
    await expect(window.locator('.mycel-attachments-settings')).toContainText('Ergibt:');
    await window.screenshot({ path: 'test-results/attachments-settings.png' });

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

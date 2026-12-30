import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, Phone, test } from './phone';

test.use({
  files: {
    'Start.md': '# Start\n\nText\n',
    'Zweite.md': 'Siehe [[Dritte]].\n',
    'Dritte.md': 'Ende.\n',
    'Ablage/Fach.md': '# Fach\n',
  },
});

const read = (vault: string, name: string) =>
  readFile(path.join(vault, name), 'utf8').catch(() => null);

test('Notiz mit Tabelle schreiben, verschieben und löschen, nur mit dem Finger', async ({
  phone,
  vault,
}) => {
  const { page } = phone;
  await page.locator('.mycel-phone-bar-button.mod-new').tap();
  const editor = page.locator('.workspace-leaf:not([hidden]) .cm-content');
  await expect(editor).toBeFocused();
  await page.keyboard.type('Vorher');
  await page.keyboard.press('Enter');

  // Beim Schreiben liegt die Formatierungsleiste dort, wo sonst die untere Leiste ist.
  const toolbar = page.locator('.mycel-format-toolbar.is-above-keyboard:visible');
  await expect(toolbar).toBeVisible();
  await expect(page.locator('.mycel-phone-bar')).toBeHidden();
  const bar = (await toolbar.boundingBox())!;
  expect(bar.y + bar.height).toBe(page.viewportSize()!.height);
  await toolbar.getByRole('button', { name: 'Fett' }).tap();
  await page.keyboard.type('wichtig');
  await toolbar.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(editor).not.toContainText('wichtig');
  await toolbar.getByRole('button', { name: 'Wiederholen' }).tap();
  await expect(editor).toContainText('wichtig');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');

  await toolbar.getByRole('button', { name: /Tabelle/ }).tap();
  const table = page.locator('.workspace-leaf:not([hidden]) .cm-table-widget');
  // Die neue Tabelle hat den Cursor schon in der ersten Zelle.
  await expect(table.locator('.table-cell-input').first()).toBeFocused();
  await page.keyboard.type('Fach');
  await table.locator('tbody .table-cell').first().tap();
  const rows = await table.locator('tr').count();
  await table.locator('.table-row-handle.is-near').tap();
  await page.locator('.menu-item', { hasText: 'darunter' }).tap();
  await expect(table.locator('tr')).toHaveCount(rows + 1);
  await expect.poll(() => read(vault, 'Unbenannt.md')).toMatch(/\*\*wichtig\*\*\n+\| *Fach/);

  await page.locator('.mycel-format-toolbar-done:visible').tap();
  await expect(page.locator('.mycel-phone-bar')).toBeVisible();
  await page.locator('.mycel-more-button:visible').tap();
  await page.locator('.menu-item', { hasText: 'verschieben' }).tap();
  await page.locator('.prompt .suggestion-item', { hasText: 'Ablage' }).tap();
  await expect.poll(() => read(vault, 'Ablage/Unbenannt.md')).toContain('Fach');
  await page.locator('.mycel-more-button:visible').tap();
  await page.locator('.menu-item', { hasText: 'löschen' }).tap();
  await expect.poll(() => read(vault, '.trash/Unbenannt.md')).toContain('Fach');
  expect(phone.errors).toEqual([]);
});

test('getippter Text übersteht den Wechsel der App und ihr Ende', async ({
  context,
  phone,
  profile,
  vault,
}) => {
  await phone.openNote('Start.md');
  const text = phone.page.locator('.workspace-leaf:not([hidden]) .cm-content');
  await text.getByText('Text').tap();
  await phone.page.keyboard.press('End');
  await phone.page.keyboard.type(' bis zuletzt');
  // Android meldet `pause` und gibt danach kaum noch Zeit. Von selbst speicherte Mycel erst nach 2 s.
  phone.host.tell('pause');
  await expect
    .poll(() => read(vault, 'Start.md'), { intervals: [50], timeout: 1_500 })
    .toContain('Text bis zuletzt');
  await phone.kill();

  const again = await Phone.start(context, profile);
  await expect(again.page.locator('.cm-content')).toContainText('Text bis zuletzt');
  again.host.stop();
});

test('Zurück schließt Offenes, geht zur vorigen Notiz und verlässt dann die App', async ({
  phone,
}) => {
  const { page } = phone;
  const title = page.locator('.mod-root .workspace-leaf:not([hidden]) .view-header-title');
  const back = () => phone.host.tell('back');
  const today = page.locator('.mod-root .mycel-today');
  await expect(today).toBeVisible();
  await phone.openNote('Zweite.md');
  await expect(title).toHaveText('Zweite');
  await page.locator('.cm-hmd-internal-link').tap();
  await expect(title).toHaveText('Dritte');

  await phone.openDrawer('left');
  await phone.longPress(phone.row('Start.md'));
  const menu = page.locator('body > .menu');
  await expect(menu).toBeVisible();
  back();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.mod-left-split')).toBeVisible();
  back();
  await expect(page.locator('.mod-left-split')).toBeHidden();
  await expect(title).toHaveText('Dritte');
  back();
  await expect(title).toHaveText('Zweite');
  back();
  await expect(today).toBeVisible();
  expect(phone.asked('leave')).toEqual([]);
  back();
  await expect.poll(() => phone.asked('leave').length).toBe(1);
  expect(phone.errors).toEqual([]);
});

test('im Querformat sind Dateibaum und Notiz erreichbar', async ({ phone }) => {
  const { page } = phone;
  await page.setViewportSize({ width: 740, height: 360 });
  await phone.openNote('Start.md');
  await expect(page.locator('.mod-root .cm-content')).toBeVisible();
  await expect(page.locator('.workspace > .mod-left-split')).toBeHidden();
});

test('Tastatur kommt nur zum Schreiben: bei neuen Notizen, nicht beim Öffnen', async ({
  phone,
}) => {
  const { page } = phone;
  const editor = page.locator('.workspace-leaf:not([hidden]) .cm-content');
  await page.locator('.mycel-phone-bar-button.mod-search').tap();
  await page.keyboard.type('Start');
  await page.locator('.suggestion-item', { hasText: 'Start' }).first().tap();
  await editor.waitFor();
  await expect(editor).not.toBeFocused();

  // Aus der Leseansicht heraus, sonst schriebe man ins Leere.
  await page.locator('.mod-root .view-actions .clickable-icon').first().tap();
  await page.locator('.mod-root .markdown-reading-view').first().waitFor();
  await page.locator('.mycel-phone-bar-button.mod-new').tap();
  await expect(page.locator('.mod-root .view-header-title')).toHaveText('Unbenannt');
  await expect(editor).toBeFocused();
  expect(phone.errors).toEqual([]);
});

test('Tippen auf den Titel benennt die Notiz um', async ({ phone, vault }) => {
  const { page } = phone;
  await phone.openNote('Start.md');
  const title = page.locator('.mod-root .view-header-title');
  await title.tap();
  const field = page.locator('.mycel-text-dialog input');
  await expect(field).toHaveValue('Start');
  await field.fill('Anfang');
  await page.locator('.mycel-text-dialog .mod-cta').tap();
  await expect(title).toHaveText('Anfang');
  await expect.poll(() => readdir(vault)).toContain('Anfang.md');
  expect(phone.errors).toEqual([]);
});

test('langes Drücken auf „Neu“ bietet mehr als eine Notiz an', async ({ phone }) => {
  const { page } = phone;
  await phone.longPress(page.locator('.mycel-phone-bar-button.mod-new'));
  await page.locator('.menu-item', { hasText: 'Neuer Ordner' }).tap();
  await page.locator('.mycel-text-dialog input').fill('Semester');
  await page.locator('.mycel-text-dialog .mod-cta').tap();
  await phone.openDrawer('left');
  await expect(phone.row('Semester')).toBeVisible();
  expect(phone.errors).toEqual([]);
});

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';
import { testPdf } from './test-pdf';

const MODULE = '1. Semester/Pilzkunde';

function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Startansicht und gemeinsames Suchfeld in der echten App, samt Text aus einem echten PDF. */
test('„Heute“ begrüßt nach dem Start, und ein Suchfeld findet alles, auch in PDFs', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-today-'));
  const read = (file: string) => readFile(path.join(root, file), 'utf8').catch(() => '');
  try {
    const files = {
      '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
      [`${MODULE}/Skripte/Pilzkunde_01_Hut.pdf`]: testPdf(1),
      [`${MODULE}/Skripte/Pilzkunde_02_Stiel.pdf`]: testPdf(4),
      [`${MODULE}/Termine.md`]: [
        '---',
        `klausur: ${day(9)}`,
        '---',
        '| Termin | Datum | Thema |',
        '| --- | --- | --- |',
        `| 1 | ${day(-7)} | Hut |`,
        `| 2 | ${day(0)} | Stiel |`,
      ].join('\n'),
      'Plan.md': '# Plan\n\n- [ ] Beutel anschneiden\n\nDer Zunderschwamm wächst an Buchen.\n',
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
    await expect(window.locator('.mycel-nav-row.mod-today')).toHaveClass(/is-active/);
    await expect(today.locator('.mycel-today-lesson')).toContainText('Pilzkunde');
    await expect(today.getByRole('button', { name: 'Mitschrift beginnen' })).toBeVisible();
    await expect(today).toContainText('in 9 Tagen');

    await today.getByLabel('Gedanke für die Tagesnotiz').fill('Stroh besorgen');
    await today.getByRole('button', { name: 'Festhalten' }).click();
    await expect.poll(() => read(`${day(0)}.md`)).toBe('- Stroh besorgen\n');
    await expect(today.locator('.mycel-today-line')).toHaveText('Stroh besorgen');

    await today.getByLabel('„Beutel anschneiden“ abhaken').click();
    await expect.poll(() => read('Plan.md')).toContain('- [x] Beutel anschneiden');
    await expect(today).toContainText('Alles erledigt.');

    // Der Knopf in der Navigation öffnet das Suchfeld; der Text der PDFs kommt aus PDF.js.
    await window.locator('.mycel-nav-button.mod-search').click();
    const field = window.locator('.mycel-search-field');
    const input = field.locator('.prompt-input');
    const heading = (name: string) => field.locator('.suggestion-heading', { hasText: name });
    await input.fill('zunderschwamm');
    await expect(heading('In Notizen')).toBeVisible();
    await expect(async () => {
      await input.fill('');
      await input.fill('seite 3 im testbuch');
      await expect(heading('In PDFs')).toBeVisible({ timeout: 1000 });
    }).toPass();
    await field.locator('.suggestion-item', { hasText: 'Pilzkunde_02_Stiel, Seite 3' }).click();
    await expect(field).toHaveCount(0);
    await expect(window.locator('.mod-root .pdf-toolbar input').first()).toHaveValue('3');

    // Strg+O und Strg+P stellen dasselbe Feld nur vor.
    const active = field.locator('.mycel-search-field-filters .is-active');
    await window.keyboard.press('ControlOrMeta+o');
    await expect(active).toHaveText('Dateien');
    await input.fill('plan');
    await window.keyboard.press('Enter');
    await expect(window.locator('.mod-root .workspace-leaf.mod-active')).toContainText('Plan');
    await window.keyboard.press('ControlOrMeta+p');
    await expect(active).toHaveText('Befehle');
    await input.fill('heute öffnen');
    await window.keyboard.press('Enter');
    await expect(today).toBeVisible();

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

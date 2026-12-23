import type { ElectronApplication, Page } from '@playwright/test';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';
import { testPdf } from './test-pdf';

function today(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const DRAWIO = `<mxfile><diagram name="Ablauf"><mxGraphModel><root>
<mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="a" value="Start&lt;img src=x onerror=&quot;window.hacked=1&quot;&gt;" style="ellipse;html=1;" vertex="1" parent="1"><mxGeometry width="80" height="40" as="geometry"/></mxCell>
<mxCell id="b" value="Ende" style="rounded=1;html=1;fillColor=#dae8fc;" vertex="1" parent="1"><mxGeometry x="200" width="80" height="40" as="geometry"/></mxCell>
<mxCell id="e" style="edgeStyle=orthogonalEdgeStyle;" edge="1" source="a" target="b" parent="1"><mxGeometry relative="1" as="geometry"/></mxCell>
</root></mxGraphModel></diagram>
<diagram name="Zweite"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="c" value="Nur hier" vertex="1" parent="1"><mxGeometry width="80" height="40" as="geometry"/></mxCell>
</root></mxGraphModel></diagram></mxfile>`;

/** Öffnet einen Vault mit diesen Dateien in der neuen Oberfläche und räumt danach auf. */
async function withVault(
  app: ElectronApplication,
  window: Page,
  files: Record<string, string | Buffer>,
  use: (root: string, read: (file: string) => Promise<string>) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-study-'));
  try {
    const all = {
      '.mycel/appearance.json': JSON.stringify({ mycelDesign: 'mycel' }),
      ...files,
    };
    for (const [file, content] of Object.entries(all)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    await app.evaluate(({ BrowserWindow, dialog }, vaultRoot) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1600, 900);
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);
    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    await use(root, (file) => readFile(path.join(root, file), 'utf8').catch(() => ''));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const file = (window: Page, name: string) =>
  window.locator(`.mod-left-split [data-path="${name}"]`);

async function runCommand(window: Page, name: string): Promise<void> {
  await window.keyboard.press('ControlOrMeta+p');
  await window.locator('.mycel-search-field .prompt-input').fill(name);
  await window.locator('.mycel-search-field .suggestion-item', { hasText: name }).first().click();
}

test('„Heute lernen“ führt vom Lernplan in die Karteikarten, und der Stand bleibt', async ({
  app,
  window,
  consoleErrors,
}) => {
  const plan = 'IT/Klausur/Lernplan IT.md';
  const files = {
    [plan]: `- [ ] **${today()} (Mi) · 70 min** — [[Karteikarten IT 01|Karten 01]] wiederholen\n`,
    'IT/Klausur/Karteikarten IT 01.md':
      '> [!question] Was ist $a^2$?\n> > [!success]- Antwort\n> > Ein **Quadrat**.\n',
  };
  await withVault(app, window, files, async (_root, read) => {
    // „Heute“ kann in zwei Tabs offen sein; gemeint ist der sichtbare.
    const active = window.locator('.workspace-leaf.mod-active');
    const unit = active.locator('.mycel-study-unit');
    await expect(unit).toContainText('70 min');
    await unit.getByRole('button', { name: 'Karteikarten dazu abfragen' }).click();
    const card = window.locator('.mycel-flashcard');
    await expect(card.locator('mjx-container')).toBeVisible();
    await window.keyboard.press('Space');
    await expect(card.locator('strong')).toHaveText('Quadrat');
    await window.keyboard.press('ArrowRight');
    await expect(card).toContainText('1 von 1 Karte gewusst.');
    await expect.poll(() => read('.mycel/flashcards.json')).toContain('"box": 2');

    await window.locator('.mycel-nav-row.mod-today').click();
    await expect(active.locator('.mycel-study-cards')).toContainText('wiederholt');
    await unit.getByRole('checkbox').click();
    await expect.poll(() => read(plan)).toContain('- [x] **');
    await expect(unit).toHaveClass(/is-done/);
    expect(consoleErrors).toEqual([]);
  });
});

test('Eine Notiz mit Diagramm wird zum PDF', async ({ app, window, consoleErrors }) => {
  const files = {
    'Zettel.md': '# Zettel\n\n> [!question]- Frage\n> Antwort\n\n![[Ablauf.drawio]]\n',
    'Ablauf.drawio': DRAWIO,
  };
  await withVault(app, window, files, async (root) => {
    const target = path.join(root, 'Ausgabe.pdf');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({
        canceled: false,
        filePath,
      })) as unknown as typeof dialog.showSaveDialog;
    }, target);
    await file(window, 'Zettel.md').click();
    await expect(window.locator('.workspace-leaf.mod-active')).toContainText('Zettel');
    await runCommand(window, 'Notiz als PDF speichern');
    await expect(window.locator('.notice', { hasText: 'gespeichert' })).toContainText(
      'Ausgabe.pdf',
    );
    expect((await stat(target)).size).toBeGreaterThan(5000);
    expect((await readFile(target)).subarray(0, 5).toString()).toBe('%PDF-');
    // Das unsichtbare Druckfenster ist wieder zu.
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
    expect(consoleErrors).toEqual([]);
  });
});

test('draw.io-Diagramme ansehen, ohne dass ihr Inhalt Skripte ausführt', async ({
  app,
  window,
  consoleErrors,
}) => {
  await withVault(app, window, { 'Ablauf.drawio': DRAWIO }, async (root) => {
    await file(window, 'Ablauf.drawio').click();
    const view = window.locator('.workspace-leaf-content[data-type="mycel-drawio"]');
    const svg = view.locator('.drawio-svg');
    await expect(svg).toContainText('Start');
    await expect(svg.locator('ellipse')).toHaveCount(1);
    expect(await window.evaluate(() => 'hacked' in globalThis)).toBe(false);

    const width = async () => (await svg.boundingBox())!.width;
    const before = await width();
    await view.getByRole('button', { name: 'Vergrößern' }).click();
    expect(await width()).toBeGreaterThan(before);
    await view.getByLabel('Seite', { exact: true }).selectOption('Zweite');
    await expect(svg).toContainText('Nur hier');

    // Draußen geändert: Der Tab zeigt den neuen Stand.
    await writeFile(path.join(root, 'Ablauf.drawio'), DRAWIO.replace('Nur hier', 'Geändert'));
    await expect(svg).toContainText('Geändert');
    // Auch das Bild aus der Beschriftung wird gar nicht erst geladen.
    expect(consoleErrors).toEqual([]);
  });
});

test('Aus dem Skript neben der Mitschrift zitieren und zur Stelle zurück', async ({
  app,
  window,
  consoleErrors,
}) => {
  const files = { 'Mitschrift.md': '# Termin 1\n\nSiehe [[Buch.pdf]].\n', 'Buch.pdf': testPdf(3) };
  await withVault(app, window, files, async (_root, read) => {
    await file(window, 'Mitschrift.md').click();
    const note = window.locator('.workspace-leaf-content[data-type="markdown"]');
    await note.locator('.cm-content').getByText('Buch.pdf').click();
    const pdf = window.locator('.workspace-leaf-content[data-type="pdf"]');
    await pdf.locator('.pdf-page-input').fill('2');
    await pdf.locator('.pdf-page-input').press('Enter');
    const line = pdf.locator('.page[data-page-number="2"] .textLayer span', {
      hasText: 'Seite 2 im Testbuch',
    });
    await line.click({ clickCount: 3 });
    await pdf.getByRole('button', { name: 'Zitieren' }).click();
    await expect(window.locator('.notice', { hasText: 'zitiert' })).toBeVisible();
    await expect
      .poll(() => read('Mitschrift.md'))
      .toMatch(
        /> Seite 2 im Testbuch.*\n> \[\[Buch\.pdf#page=2&selection=0,0,\d+,\d+\|Buch, S\. 2\]\]/,
      );

    await pdf.locator('.pdf-page-input').fill('1');
    await pdf.locator('.pdf-page-input').press('Enter');
    await note.locator('.cm-content').getByText('Buch, S. 2').click();
    await expect(
      pdf.locator('.page[data-page-number="2"] .pdf-quote-mark > div').first(),
    ).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

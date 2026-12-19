// Nimmt die Bilder für README und Doku auf: startet den letzten Build mit einem Wegwerf-Profil,
// öffnet eine Kopie des Beispiel-Vaults aus `tools/screenshots/vault/` und fotografiert die
// wichtigsten Ansichten in Hell und Dunkel nach `docs/images/`.
//
// Aufruf nach `npm run build`:  node tools/screenshots/run.mjs [--only name,name] [--headless]
//
// Das Fenster erscheint kurz auf dem Bildschirm. `--headless` zeichnet ohne Bildschirm
// (`--ozone-platform=headless`, wie der Smoke-Test); auf manchen Linux-Desktops stürzt Electron
// damit außerhalb eines Käfigs ab. Braucht `socket()`, läuft also nicht in der Sandbox.
import { _electron as electron } from '@playwright/test';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const root = path.resolve(import.meta.dirname, '../..');
const vaultSource = path.join(import.meta.dirname, 'vault');
const outDir = path.join(root, 'docs/images');
const WIDTH = 1440;
const HEIGHT = 900;

const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    headless: { type: 'boolean', default: false },
  },
});
const only = values.only ? new Set(values.only.split(',')) : null;

if (!existsSync(path.join(root, 'dist/desktop-main/main.cjs'))) {
  console.error('dist/desktop-main/main.cjs fehlt. Vorher `npm run build` ausführen.');
  process.exit(1);
}

const work = await mkdtemp(path.join(tmpdir(), 'mycel-screenshots-'));
const vault = path.join(work, 'Pilzgarten');
const profile = path.join(work, 'profil');
await cp(vaultSource, vault, { recursive: true });
await mkdir(outDir, { recursive: true });

// Der Tab „Rechtschreibung“ zeigt den Zustand des Wörterbuchs. Mit leerem Profil lädt Chromium es
// beim Start vom Server von Google; das Bild hinge dann vom Netz ab. Deshalb kommt ein vorhandenes
// Wörterbuch aus dem Profil des Nutzers (Linux: `~/.config/Mycel/Dictionaries`, anderswo
// `MYCEL_SCREENSHOT_DICTIONARIES`) in das Wegwerf-Profil; ohne eines zeigt das Bild, was Chromium
// gerade meldet.
const dictionarySource =
  process.env.MYCEL_SCREENSHOT_DICTIONARIES ?? path.join(homedir(), '.config/Mycel/Dictionaries');
if (existsSync(dictionarySource)) {
  await cp(dictionarySource, path.join(profile, 'Dictionaries'), { recursive: true });
} else {
  console.warn(
    'Kein Wörterbuch zum Vorbelegen gefunden; der Tab „Rechtschreibung“ zeigt den Netzstand.',
  );
}

const app = await electron.launch({
  args: [
    ...(values.headless
      ? ['--ozone-platform=headless', `--ozone-override-screen-size=${WIDTH},${HEIGHT}`]
      : []),
    root,
  ],
  cwd: root,
  env: {
    ...process.env,
    MYCEL_DEV_SERVER_URL: '',
    MYCEL_USER_DATA_DIR: profile,
    LANG: 'de_DE.UTF-8',
  },
});

try {
  const page = await app.firstWindow();
  page.on('pageerror', (error) => console.warn('Fehler im Renderer:', error.message));
  await page.waitForLoadState('domcontentloaded');
  await app.evaluate(
    ({ BrowserWindow }, [width, height]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.unmaximize();
      win.setContentSize(width, height);
    },
    [WIDTH, HEIGHT],
  );

  /** Kurze Ruhe, damit Übergänge, Fonts und nachgeladene Chunks fertig sind. */
  const settle = (ms = 600) => page.waitForTimeout(ms);
  const shot = async (name) => {
    if (only && !only.has(name)) return;
    await settle();
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    console.log(`docs/images/${name}.png`);
  };
  const run = (id) =>
    page.evaluate((commandId) => {
      if (!window.app.commands.executeCommandById(commandId)) {
        throw new Error(`Befehl ${commandId} lief nicht`);
      }
    }, id);
  const openFile = (file, newLeaf = false) =>
    page.evaluate(
      async ([target, inNewLeaf]) => {
        const tfile = window.app.vault.getAbstractFileByPath(target);
        await window.app.workspace.getLeaf(inNewLeaf ? 'tab' : false).openFile(tfile);
      },
      [file, newLeaf],
    );
  const theme = (mode) => run(mode === 'dunkel' ? 'theme:use-dark' : 'theme:use-light');

  // Startseite ohne Vault.
  await page.getByRole('button', { name: 'Vault öffnen …' }).waitFor();
  await shot('startseite');

  await app.evaluate(({ dialog }, vaultRoot) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [vaultRoot] });
  }, vault);
  await page.getByRole('button', { name: 'Vault öffnen …' }).click();
  await page.locator('.mod-left-split [data-path="Arten.base"]').waitFor();

  // Der Vault aktiviert das Beispiel-Plugin; beim ersten Öffnen fragt Mycel nach.
  const trust = page.locator('.mycel-trust-prompt');
  await trust.waitFor();
  await shot('plugins-vertrauen');
  await trust.getByRole('button', { name: 'Vertrauen und aktivieren' }).click();
  await page.waitForFunction(() => window.app?.workspace && window.app.commands);
  await page.locator('.status-bar-item', { hasText: 'Letzte Ernte' }).waitFor();

  // Ordner im Dateibaum aufklappen, die gezeigt werden.
  for (const folder of ['Projekte', 'Wissen']) {
    await page.locator(`.mod-left-split .nav-folder-title[data-path="${folder}"]`).click();
  }

  // Hauptbild: Notiz in Live Preview, rechts Gliederung.
  await openFile('Projekte/Pilzzucht auf dem Balkon.md');
  await run('app:toggle-right-sidebar');
  await run('outline:open');
  await page.locator('.cm-content').first().waitFor();
  await page.locator('.cm-table-widget').first().waitFor();
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await shot(`editor-${mode}`);
  }

  // Leseansicht mit Diagramm, rechts Backlinks.
  await openFile('Wissen/Lebenszyklus der Pilze.md');
  await run('markdown:toggle-preview');
  await page.locator('.markdown-preview-view svg').first().waitFor({ timeout: 15_000 });
  await run('backlink:open');
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await shot(`leseansicht-${mode}`);
  }

  // Graph.
  await run('app:toggle-right-sidebar');
  await run('graph:open');
  const graph = page.locator('.workspace-leaf-content[data-type="graph"]');
  await graph.locator('canvas.graph-canvas[data-drawn-nodes]').waitFor({ timeout: 15_000 });
  await page.waitForFunction(
    () => !document.querySelector('.graph-status')?.textContent?.includes('ordnet an'),
    undefined,
    { timeout: 20_000 },
  );
  await graph.getByRole('button', { name: 'Vergrößern (+)' }).click();
  await page.mouse.move(WIDTH / 2, HEIGHT - 8);
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await settle(1500);
    await shot(`graph-${mode}`);
  }

  // Canvas.
  await openFile('Pilzzucht.canvas');
  await page.locator('.workspace-leaf-content[data-type="canvas"] .canvas-node').first().waitFor();
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await settle(1200);
    await shot(`canvas-${mode}`);
  }

  // Bases.
  await openFile('Arten.base');
  await page.locator('.workspace-leaf-content[data-type="bases"] tbody tr').first().waitFor();
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await shot(`bases-${mode}`);
  }

  // Befehlspalette über der Notiz.
  await openFile('Projekte/Pilzzucht auf dem Balkon.md');
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await page.keyboard.press('Control+P');
    await page.locator('.prompt').waitFor();
    await page.keyboard.type('öffnen');
    await shot(`befehlspalette-${mode}`);
    await page.keyboard.press('Escape');
  }

  // Einstellungen: Darstellung, Community-Plugins und Rechtschreibung.
  for (const [tab, name] of [
    ['Darstellung', 'einstellungen'],
    ['Community-Plugins', 'plugins-einstellungen'],
    ['Rechtschreibung', 'rechtschreibung'],
  ]) {
    for (const mode of ['dunkel', 'hell']) {
      await theme(mode);
      await run('app:open-settings');
      await page.locator('.mod-settings').waitFor();
      await page.locator('.vertical-tab-nav-item', { hasText: tab }).click();
      if (tab === 'Rechtschreibung') {
        // Nicht ewig auf ein Wörterbuch warten, das nicht kommt.
        await page
          .locator('.mod-settings')
          .getByText('Bereit')
          .first()
          .waitFor({ timeout: 5000 })
          .catch(() => console.warn('Das Wörterbuch meldet nicht „Bereit“.'));
      }
      await shot(`${name}-${mode}`);
      await page.keyboard.press('Escape');
      await page.locator('.mod-settings').waitFor({ state: 'detached' });
    }
  }
} finally {
  await app.close();
  await rm(work, { recursive: true, force: true });
}

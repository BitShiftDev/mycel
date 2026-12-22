// Nimmt die Bilder für README und Doku auf: startet den letzten Build mit einem Wegwerf-Profil,
// öffnet eine Kopie des Beispiel-Vaults aus `tools/screenshots/vault/` und fotografiert die
// wichtigsten Ansichten in Hell und Dunkel nach `docs/images/`. Die Startseite (`startseite-…`)
// bekommt je Bild ein eigenes Wegwerf-Profil, damit Liste und Zustand genau stimmen.
//
// Aufruf nach `npm run build`:
//   node tools/screenshots/run.mjs [--only name,name] [--headless] [--scale 1.4]
//
// Gleiche Maße wie die eingecheckten Bilder (2016 × 1260) gibt es unter Linux verlässlich so:
//   env -u WAYLAND_DISPLAY XDG_SESSION_TYPE=x11 xvfb-run -a -s '-screen 0 2400x1500x24' \
//     node tools/screenshots/run.mjs --scale 1.4
//
// Das Fenster erscheint kurz auf dem Bildschirm. `--headless` zeichnet ohne Bildschirm
// (`--ozone-platform=headless`, wie der Smoke-Test); auf manchen Linux-Desktops stürzt Electron
// damit außerhalb eines Käfigs ab. Braucht `socket()`, läuft also nicht in der Sandbox.
import { _electron as electron } from '@playwright/test';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
    // Gerätepixel je CSS-Pixel. Die eingecheckten Bilder haben 1,4; ohne den Schalter gilt der
    // Faktor des Bildschirms (unter `xvfb-run` immer 1).
    scale: { type: 'string' },
  },
});
const only = values.only ? new Set(values.only.split(',')) : null;
const wanted = (name) => !only || only.has(name);

if (!existsSync(path.join(root, 'dist/desktop-main/main.cjs'))) {
  console.error('dist/desktop-main/main.cjs fehlt. Vorher `npm run build` ausführen.');
  process.exit(1);
}

const work = await mkdtemp(path.join(tmpdir(), 'mycel-screenshots-'));
const vault = path.join(work, 'Pilzgarten');
const profile = path.join(work, 'profil');
await cp(vaultSource, vault, { recursive: true });
// Die README zeigt vorerst die klassische Oberfläche; ohne Wahl läge die Frage nach der neuen im Bild.
await mkdir(path.join(vault, '.mycel'), { recursive: true });
await writeFile(path.join(vault, '.mycel', 'appearance.json'), '{ "mycelDesign": "classic" }\n');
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

/** Startet den letzten Build mit eigenem Profil; `env` ergänzt oder ersetzt Umgebungsvariablen. */
const launch = (profileDir, env = {}) =>
  electron.launch({
    args: [
      ...(values.headless
        ? ['--ozone-platform=headless', `--ozone-override-screen-size=${WIDTH},${HEIGHT}`]
        : []),
      ...(values.scale ? [`--force-device-scale-factor=${values.scale}`] : []),
      root,
    ],
    cwd: root,
    env: {
      ...process.env,
      MYCEL_DEV_SERVER_URL: '',
      MYCEL_USER_DATA_DIR: profileDir,
      // Auch Läufe gegen ein Paket sollen GitHub nicht fragen.
      MYCEL_UPDATE_CHECK: 'off',
      LANG: 'de_DE.UTF-8',
      ...env,
    },
  });

/** Setzt das Fenster auf die Größe der Bilder. */
const resizeWindow = (app) =>
  app.evaluate(
    ({ BrowserWindow }, [width, height]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.unmaximize();
      win.setContentSize(width, height);
    },
    [WIDTH, HEIGHT],
  );

/**
 * Nimmt die Bilder der Startseite auf (Bauplan 9.1, Punkt 8). Jede Aufnahme bekommt ein eigenes
 * Wegwerf-Profil, damit sich Zustände nicht mischen.
 *
 * - `erststart`: kein Vault in der Liste, zwei große Karten und die Leiste mit Argumenten.
 * - `vaults`: vier zuletzt geöffnete Vaults, einer davon mit fehlendem Ordner („Ordner nicht
 *   gefunden“).
 *
 * Stabil gehalten: Der Heimatordner des Prozesses ist ein leerer Wegwerfordner (`HOME`), damit die
 * Pfade als `~/Notizen/Pilzzucht` erscheinen statt mit echtem Nutzer- oder Temp-Namen. Die
 * Zeitangaben stammen aus `openedAt` relativ zur Uhr beim Start, plus sechs Stunden Luft, damit
 * „gestern“ und „vor 4 Tagen“ auch dann stimmen, wenn der Lauf einige Stunden dauert. Der
 * Zeitpunkt ist sonst nie fest: Die App rechnet immer gegen die echte Uhr.
 */
async function shootWelcome(state, modes) {
  const profileDir = await mkdtemp(path.join(work, `profil-${state}-`));
  const home = path.join(work, 'home');
  await mkdir(home, { recursive: true });

  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const now = Date.now();
  const opened = (days) => now - days * DAY - 6 * HOUR;
  // Ordner, die erst nach dem Start entstehen: so bleibt die Startseite stehen (`openLast` öffnet
  // sonst den jüngsten vorhandenen Vault), und die Karten zeigen trotzdem „vorhanden“.
  const present = [
    { path: path.join(home, 'Notizen', 'Pilzzucht'), name: 'Pilzzucht', openedAt: opened(1) },
    { path: path.join(home, 'Dokumente', 'Studium'), name: 'Studium', openedAt: opened(4) },
  ];
  // Der Ordner fehlt und wird nie angelegt, wie ein Laufwerk, das nicht eingehängt ist.
  const missing = { path: '/mnt/extern/Archiv', name: 'Archiv', openedAt: opened(21) };
  const later = {
    path: path.join(home, 'Notizen', 'Reisen'),
    name: 'Reisen',
    openedAt: opened(60),
  };
  const vaults = [present[0], present[1], missing, later];

  if (state === 'vaults') {
    await writeFile(
      path.join(profileDir, 'vaults.json'),
      JSON.stringify({ version: 1, vaults }),
      'utf8',
    );
  }

  const welcomeApp = await launch(profileDir, { HOME: home, USERPROFILE: home });
  try {
    const win = await welcomeApp.firstWindow();
    win.on('pageerror', (error) => console.warn('Fehler im Renderer:', error.message));
    await win.waitForLoadState('domcontentloaded');
    await resizeWindow(welcomeApp);

    if (state === 'erststart') {
      await win.locator('.mycel-welcome-card').first().waitFor();
    } else {
      await win
        .locator('.mycel-recent-item')
        .nth(vaults.length - 1)
        .waitFor();
      // Jetzt die Ordner anlegen und der Seite sagen, dass das Fenster den Fokus bekommen hat:
      // Sie liest die Liste neu (`refreshRecent`), und die Karten verlieren „fehlt“.
      for (const vault of [...present, later]) await mkdir(vault.path, { recursive: true });
      await win.evaluate(() => window.dispatchEvent(new Event('focus')));
      await win.locator('.mycel-recent-item.is-missing').nth(0).waitFor();
      await win.waitForFunction(
        () => document.querySelectorAll('.mycel-recent-item.is-missing').length === 1,
      );
    }
    // Keine Maus über einer Karte und kein Ring von der Tastatur, der nur vom Start stammt.
    await win.mouse.move(WIDTH - 2, HEIGHT - 2);
    // Myko bewegt sich; mit reduzierter Bewegung steht er auf dem ersten Bild seiner Schleife,
    // das Bild ist also bei jedem Lauf dasselbe.
    await win.emulateMedia({ reducedMotion: 'reduce' });

    for (const mode of modes) {
      // Ohne Vault gibt es nur das helle Schema; das dunkle setzt dieselbe Klasse wie die
      // Darstellung nach dem Öffnen eines Vaults (`Appearance`).
      await win.evaluate((dark) => {
        document.body.classList.toggle('theme-dark', dark);
        document.body.classList.toggle('theme-light', !dark);
      }, mode === 'dunkel');
      const name = `startseite-${state}-${mode}`;
      await win.waitForTimeout(900);
      await win.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`docs/images/${name}.png`);
    }
  } finally {
    await welcomeApp.close();
  }
}

for (const state of ['erststart', 'vaults']) {
  const modes = ['hell', 'dunkel'].filter((mode) => wanted(`startseite-${state}-${mode}`));
  if (modes.length > 0) await shootWelcome(state, modes);
}

// Die übrigen Bilder brauchen den Beispiel-Vault; wer nur Startseiten wollte, ist hier fertig.
if (only && [...only].every((name) => name.startsWith('startseite-'))) {
  await rm(work, { recursive: true, force: true });
  process.exit(0);
}

const app = await launch(profile);

try {
  const page = await app.firstWindow();
  page.on('pageerror', (error) => console.warn('Fehler im Renderer:', error.message));
  await page.waitForLoadState('domcontentloaded');
  await resizeWindow(app);
  // Myko im leeren Tab steht mit reduzierter Bewegung still, das Bild ist bei jedem Lauf gleich.
  await page.emulateMedia({ reducedMotion: 'reduce' });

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

  // Von der Startseite aus den Beispiel-Vault öffnen (die Bilder der Startseite entstehen oben).
  await page.getByRole('button', { name: 'Vault öffnen …' }).waitFor();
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

  // Volltextsuche mit Operator in der linken Seitenleiste, daneben die Notiz.
  await run('global-search:open');
  const searchInput = page.locator('.mod-left-split').getByPlaceholder('Suchen …');
  await searchInput.fill('Myzel path:Wissen');
  await page.locator('.mod-left-split .search-result-file-matched-text').first().waitFor();
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await shot(`suche-${mode}`);
  }
  // Zurück zum Dateibaum, den die Suche in der Seitenleiste verdeckt.
  await run('file-explorer:reveal-active-file');

  // Leerer Tab mit Myko und den Wegen weiter.
  await page.evaluate(() => {
    const leaf = window.app.workspace.getLeaf('tab');
    window.app.workspace.setActiveLeaf(leaf, { focus: true });
  });
  await page.locator('.mycel-new-tab:visible').first().waitFor();
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await shot(`neuer-tab-${mode}`);
  }
  await run('workspace:close');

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

  // Umbenennen im Dateibaum: Links in anderen Notizen ziehen mit, der Hinweis bietet „Rückgängig“
  // statt einer Rückfrage vorher. Zuletzt, weil es den Vault ändert; „Rückgängig“ stellt ihn für
  // das zweite Bild wieder her.
  await openFile('Projekte/Pilzzucht auf dem Balkon.md');
  const notices = page.locator('.notice-container .notice');
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await page.locator('.mod-left-split .nav-file-title[data-path="Wissen/Myzel.md"]').click({
      button: 'right',
    });
    await page.locator('.menu .menu-item', { hasText: 'Umbenennen' }).click();
    await page.keyboard.type('Pilzgeflecht');
    await page.keyboard.press('Enter');
    const notice = notices.filter({ hasText: 'umbenannt' });
    await notice.waitFor();
    await page.locator('.cm-content:visible', { hasText: 'Pilzgeflecht' }).first().waitFor();
    await page.mouse.move(WIDTH / 2, HEIGHT - 8);
    await shot(`umbenennen-${mode}`);
    await notice.getByRole('button', { name: 'Rückgängig' }).click();
    await page.locator('.mod-left-split .nav-file-title[data-path="Wissen/Myzel.md"]').waitFor();
    // Hinweise verschwinden erst nach Sekunden; für das nächste Bild weg damit.
    await page.evaluate(() => document.querySelectorAll('.notice').forEach((el) => el.remove()));
  }
} finally {
  await app.close();
  await rm(work, { recursive: true, force: true });
}

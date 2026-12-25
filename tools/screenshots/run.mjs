// Nimmt die Bilder für README und Doku auf: startet den letzten Build mit einem Wegwerf-Profil,
// öffnet eine Kopie des Beispiel-Vaults aus `tools/screenshots/vault/` und fotografiert die
// wichtigsten Ansichten in Hell und Dunkel nach `docs/images/`, mit `--language en` auf Englisch und
// mit englischem Vault (`vault-en/`) nach `docs/images/en/`. Die Startseite (`startseite-…`)
// bekommt je Bild ein eigenes Wegwerf-Profil, damit Liste und Zustand genau stimmen. Die Bilder zum
// Profil „Arbeit“ (`arbeit-…`) und zu eigenen Profilen (`profil-…`) zeigen den Vault einer Firma aus
// `firma.mjs`.
//
// Aufruf nach `npm run build`:
//   node tools/screenshots/run.mjs [--language en] [--only name,name] [--headless] [--scale 1.4]
//
// Gleiche Maße wie die eingecheckten Bilder (2016 × 1260) gibt es unter Linux verlässlich so:
//   env -u WAYLAND_DISPLAY XDG_SESSION_TYPE=x11 xvfb-run -a -s '-screen 0 2400x1500x24' \
//     node tools/screenshots/run.mjs --scale 1.4
//
// Das Fenster erscheint kurz auf dem Bildschirm. `--headless` zeichnet ohne Bildschirm
// (`--ozone-platform=headless`, wie der Smoke-Test); auf manchen Linux-Desktops stürzt Electron
// damit außerhalb eines Käfigs ab. Braucht `socket()`, läuft also nicht in der Sandbox.
import { _electron as electron } from '@playwright/test';
import { cp, mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { companyName, companyProject, writeCompany } from './firma.mjs';
import { moduleFolder, writeStudyModule } from './studium.mjs';
import { TEXTS } from './texts.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const WIDTH = 1440;
const HEIGHT = 900;

const { values } = parseArgs({
  options: {
    language: { type: 'string', default: 'de' },
    only: { type: 'string' },
    headless: { type: 'boolean', default: false },
    // Gerätepixel je CSS-Pixel. Die eingecheckten Bilder haben 1,4; ohne den Schalter gilt der
    // Faktor des Bildschirms (unter `xvfb-run` immer 1).
    scale: { type: 'string' },
  },
});
const only = values.only ? new Set(values.only.split(',')) : null;

const { language } = values;
if (language !== 'de' && language !== 'en') {
  console.error('--language kennt nur `de` und `en`.');
  process.exit(1);
}
const texts = TEXTS[language];
const MODULE = moduleFolder(language);
const vaultSource = path.join(import.meta.dirname, texts.vault);
const outDir = path.join(root, texts.outDir);
const wanted = (name) => !only || only.has(name);

if (!existsSync(path.join(root, 'dist/desktop-main/main.cjs'))) {
  console.error('dist/desktop-main/main.cjs fehlt. Vorher `npm run build` ausführen.');
  process.exit(1);
}

const work = await mkdtemp(path.join(tmpdir(), 'mycel-screenshots-'));
const vault = path.join(work, texts.vaultName);
const profile = path.join(work, 'profil');
await cp(vaultSource, vault, { recursive: true });
await writeStudyModule(vault, language);
// Ein Vault mit `.obsidian/` bliebe klassisch und bekäme die Frage nach der neuen Oberfläche ins Bild.
await mkdir(path.join(vault, '.mycel'), { recursive: true });
await writeFile(path.join(vault, '.mycel', 'appearance.json'), '{ "mycelDesign": "mycel" }\n');

// „Zuletzt bearbeitet“ soll aussehen wie nach ein paar Tagen Arbeit, nicht wie frisch kopiert.
const RECENT_HOURS = new Map([
  [texts.project, 1],
  [`${MODULE}/${texts.lecture}`, 26],
  [`${MODULE}/${texts.slides}`, 29],
  [texts.substrate, 50],
  [`${MODULE}/${texts.cheatSheet}`, 74],
  [texts.canvas, 99],
]);
for (const entry of await readdir(vault, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = path.join(entry.parentPath, entry.name);
  const hours = RECENT_HOURS.get(path.relative(vault, file).split(path.sep).join('/')) ?? 24 * 12;
  const time = new Date(Date.now() - hours * 60 * 60 * 1000);
  await utimes(file, time, time);
}
await mkdir(outDir, { recursive: true });

// Der Tab „Rechtschreibung“ zeigt den Zustand des Wörterbuchs. Mit leerem Profil lädt Chromium es
// beim Start vom Server von Google; das Bild hinge dann vom Netz ab. Deshalb kommt ein vorhandenes
// Wörterbuch aus dem Profil des Nutzers (Linux: `~/.config/Mycel/Dictionaries`, anderswo
// `MYCEL_SCREENSHOT_DICTIONARIES`) in das Wegwerf-Profil; ohne eines bleibt das
// vorhandene Bild stehen, statt eine Fehlermeldung zu zeigen.
const dictionarySource =
  process.env.MYCEL_SCREENSHOT_DICTIONARIES ?? path.join(homedir(), '.config/Mycel/Dictionaries');
const hasDictionary = existsSync(dictionarySource);
if (hasDictionary) {
  await cp(dictionarySource, path.join(profile, 'Dictionaries'), { recursive: true });
} else {
  console.warn('Kein Wörterbuch zum Vorbelegen gefunden; „rechtschreibung-…“ bleibt, wie es ist.');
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
      LANG: `${texts.locale}.UTF-8`,
      MYCEL_LANGUAGE: language,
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
  const [first, second, last] = texts.recent.map((folders, index) => ({
    path: path.join(home, ...folders),
    name: folders.at(-1),
    openedAt: opened([1, 4, 60][index]),
  }));
  // Der Ordner fehlt und wird nie angelegt, wie ein Laufwerk, das nicht eingehängt ist.
  const missing = {
    path: texts.missing,
    name: path.basename(texts.missing),
    openedAt: opened(21),
  };
  const vaults = [first, second, missing, last];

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
      for (const vault of [first, second, last]) await mkdir(vault.path, { recursive: true });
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
      // Ohne Vault folgt die Startseite dem Farbschema des Systems.
      await win.emulateMedia({
        reducedMotion: 'reduce',
        colorScheme: mode === 'dunkel' ? 'dark' : 'light',
      });
      const name = `startseite-${state}-${mode}`;
      await win.waitForTimeout(900);
      await win.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`${texts.outDir}/${name}.png`);
    }
  } finally {
    await welcomeApp.close();
  }
}

for (const state of ['erststart', 'vaults']) {
  const modes = ['hell', 'dunkel'].filter((mode) => wanted(`startseite-${state}-${mode}`));
  if (modes.length > 0) await shootWelcome(state, modes);
}

/** Nimmt „Heute“, die Vorlagen und die Seite eines Projekts im Profil „Arbeit“ auf. */
async function shootWork() {
  const companyVault = path.join(work, companyName(language));
  await writeCompany(companyVault, language);
  const companyApp = await launch(path.join(work, 'profil-arbeit'));
  try {
    const page = await companyApp.firstWindow();
    page.on('pageerror', (error) => console.warn('Fehler im Renderer:', error.message));
    await page.waitForLoadState('domcontentloaded');
    await resizeWindow(companyApp);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await companyApp.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [vaultRoot] });
    }, companyVault);
    await page.getByRole('button', { name: texts.openVault }).click();
    await page.locator('.mod-root .mycel-today-lesson').waitFor();
    const { projects, folder } = companyProject(language);
    const open = (target) =>
      page.locator(`.mod-left-split .nav-folder-title[data-path="${target}"]`).click();
    const shoot = async (name) => {
      await page.mouse.move(WIDTH / 2, HEIGHT - 8);
      for (const mode of ['dunkel', 'hell']) {
        await page.evaluate(
          (id) => window.app.commands.executeCommandById(id),
          mode === 'dunkel' ? 'theme:use-dark' : 'theme:use-light',
        );
        await page.waitForTimeout(1200);
        if (!wanted(`${name}-${mode}`)) continue;
        await page.screenshot({ path: path.join(outDir, `${name}-${mode}.png`) });
        console.log(`${texts.outDir}/${name}-${mode}.png`);
      }
    };
    await shoot('arbeit-heute');
    await page.evaluate(() => window.app.commands.executeCommandById('mycel-templates:new-note'));
    await page.locator('.prompt .suggestion-item').first().waitFor();
    await shoot('arbeit-vorlagen');
    await page.keyboard.press('Escape');
    await open(projects);
    await open(folder);
    await page.locator('.mod-root .mycel-folder-page').waitFor();
    await shoot('arbeit-projekt');
  } finally {
    await companyApp.close();
  }
}

if (!only || [...only].some((name) => name.startsWith('arbeit-'))) await shootWork();

/** Nimmt die Liste der Profile und den Editor auf, mit einem eigenen Profil im Vault der Firma. */
async function shootProfiles() {
  const { profileTab, ownProfile, editProfile } = texts;
  const profileVault = path.join(work, 'profile', companyName(language));
  await writeCompany(profileVault, language);
  await writeFile(
    path.join(profileVault, '.mycel', 'profile.json'),
    JSON.stringify({ profile: 'work', active: 'p1', profiles: { p1: ownProfile } }),
  );
  const profileApp = await launch(path.join(work, 'profil-eigene'));
  try {
    const page = await profileApp.firstWindow();
    page.on('pageerror', (error) => console.warn('Fehler im Renderer:', error.message));
    await page.waitForLoadState('domcontentloaded');
    await resizeWindow(profileApp);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await profileApp.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [vaultRoot] });
    }, profileVault);
    await page.getByRole('button', { name: texts.openVault }).click();
    await page.locator('.mod-root .mycel-today-lesson').waitFor();
    const settings = page.locator('.modal.mod-settings');
    for (const mode of ['dunkel', 'hell']) {
      await page.evaluate(
        (id) => window.app.commands.executeCommandById(id),
        mode === 'dunkel' ? 'theme:use-dark' : 'theme:use-light',
      );
      await page.evaluate(() => window.app.commands.executeCommandById('app:open-settings'));
      await settings.getByRole('tab', { name: profileTab, exact: true }).click();
      const edit = settings.getByRole('button', { name: editProfile });
      const shoot = async (name) => {
        await page.mouse.move(WIDTH / 2, HEIGHT - 8);
        await page.waitForTimeout(900);
        if (!wanted(`${name}-${mode}`)) return;
        await page.screenshot({ path: path.join(outDir, `${name}-${mode}.png`) });
        console.log(`${texts.outDir}/${name}-${mode}.png`);
      };
      await edit.waitFor();
      await shoot('profil-liste');
      await edit.click();
      await settings.locator('.mycel-profile-editor').waitFor();
      // Der Cursor im Namen blinkt.
      await page.evaluate(() => document.activeElement?.blur());
      await shoot('profil-editor');
      await page.keyboard.press('Escape');
      await settings.waitFor({ state: 'detached' });
    }
  } finally {
    await profileApp.close();
  }
}

if (!only || [...only].some((name) => name.startsWith('profil-'))) await shootProfiles();

// Die übrigen Bilder brauchen den Beispiel-Vault; wer nur die davor wollte, ist hier fertig.
if (only && [...only].every((name) => /^(?:startseite|arbeit|profil)-/.test(name))) {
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
    console.log(`${texts.outDir}/${name}.png`);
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
  await page.getByRole('button', { name: texts.openVault }).waitFor();
  await app.evaluate(({ dialog }, vaultRoot) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [vaultRoot] });
  }, vault);
  await page.getByRole('button', { name: texts.openVault }).click();
  await page.locator(`.mod-left-split [data-path="${texts.base}"]`).waitFor();

  // Der Vault aktiviert das Beispiel-Plugin; beim ersten Öffnen fragt Mycel nach.
  const trust = page.locator('.mycel-trust-prompt');
  await trust.waitFor();
  await shot('plugins-vertrauen');
  await trust.getByRole('button', { name: texts.trust }).click();
  await page.waitForFunction(() => window.app?.workspace && window.app.commands);
  await page.locator('.status-bar-item', { hasText: texts.pluginStatus }).waitFor();

  const bothModes = async (name, ms = 600) => {
    for (const mode of ['dunkel', 'hell']) {
      await theme(mode);
      await settle(ms);
      await shot(`${name}-${mode}`);
    }
  };
  /** Maus dorthin, wo sie nichts hervorhebt. */
  const parkMouse = () => page.mouse.move(WIDTH / 2, HEIGHT - 8);
  const folder = (target) =>
    page.locator(`.mod-left-split .nav-folder-title[data-path="${target}"]`).click();

  // Startansicht „Heute“ mit der Vorlesung des Tages.
  await page.locator('.mod-root .mycel-today-lesson').waitFor();
  await parkMouse();
  await bothModes('heute');

  // Seite eines Fachs: ein Termin je Zeile.
  await folder(texts.studyFolder);
  await folder(MODULE);
  await page
    .locator('.mod-root .mycel-folder-page')
    .getByText(texts.currentTopic)
    .first()
    .waitFor();
  await parkMouse();
  await bothModes('fach');

  // Mitschrift und Skript nebeneinander: Der Link öffnet das PDF als Spalte.
  await openFile(`${MODULE}/${texts.lecture}`);
  await page
    .locator('.mod-root .cm-hmd-internal-link', { hasText: texts.linkedSlides })
    .first()
    .click();
  await page.locator('.mod-root .pdf-toolbar').waitFor();
  await parkMouse();
  await settle(1500);
  await bothModes('nebeneinander');

  // Karte mit der Umgebung der Mitschrift.
  await openFile(`${MODULE}/${texts.lecture}`);
  await run('mycel-map:open');
  const map = page.locator('.mod-root .mycel-map');
  await map.getByRole('button', { name: texts.zoomOut }).click();
  await map.locator('.mycel-map-node.mod-far').first().waitFor();
  await parkMouse();
  await bothModes('karte');
  await folder(MODULE);
  await folder(texts.studyFolder);

  // Ordner im Dateibaum aufklappen, die gezeigt werden.
  for (const target of texts.folders) await folder(target);

  // Hauptbild: Notiz in Live Preview, rechts das Umfeld.
  await openFile(texts.project);
  await run('app:toggle-right-sidebar');
  await page.locator('.cm-content').first().waitFor();
  await page.locator('.cm-table-widget').first().waitFor();
  await page.locator('.mycel-mini-map-node').first().waitFor();
  await parkMouse();
  await bothModes('editor');

  // Leseansicht mit Diagramm.
  await openFile(texts.lifeCycle);
  await run('markdown:toggle-preview');
  await page.locator('.markdown-preview-view svg').first().waitFor({ timeout: 15_000 });
  await bothModes('leseansicht');

  // Graph.
  await run('app:toggle-right-sidebar');
  await run('graph:open');
  const graph = page.locator('.workspace-leaf-content[data-type="graph"]');
  await graph.locator('canvas.graph-canvas[data-drawn-nodes]').waitFor({ timeout: 15_000 });
  await page.waitForFunction(
    (busy) => !document.querySelector('.graph-status')?.textContent?.includes(busy),
    texts.graphBusy,
    { timeout: 20_000 },
  );
  await parkMouse();
  await bothModes('graph', 1500);

  // Canvas.
  await openFile(texts.canvas);
  await page.locator('.workspace-leaf-content[data-type="canvas"] .canvas-node').first().waitFor();
  await bothModes('canvas', 1200);

  // Bases.
  await openFile(texts.base);
  await page.locator('.workspace-leaf-content[data-type="bases"] tbody tr').first().waitFor();
  await bothModes('bases');

  // Suchfeld über der Notiz: erst über alles, dann nur Befehle.
  await openFile(texts.project);
  for (const [keys, query, name] of [
    ['Control+Shift+O', texts.search, 'suche'],
    ['Control+P', texts.commandSearch, 'befehlspalette'],
  ]) {
    for (const mode of ['dunkel', 'hell']) {
      await theme(mode);
      await page.keyboard.press(keys);
      await page.locator('.prompt').waitFor();
      await page.keyboard.type(query);
      await settle(900);
      await shot(`${name}-${mode}`);
      await page.keyboard.press('Escape');
      await page.locator('.prompt').waitFor({ state: 'detached' });
    }
  }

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

  // Suche über alle Einstellungen.
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await run('app:open-settings');
    await page.locator('.mycel-settings-search').fill(texts.settingsSearch);
    await page.locator('.mycel-settings-result').first().waitFor();
    await parkMouse();
    await shot(`einstellungen-${mode}`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.locator('.mod-settings').waitFor({ state: 'detached' });
  }

  // Einstellungen: Community-Plugins und Rechtschreibung.
  for (const [tab, name] of [
    [texts.communityPlugins, 'plugins-einstellungen'],
    ...(hasDictionary ? [[texts.spellcheck, 'rechtschreibung']] : []),
  ]) {
    for (const mode of ['dunkel', 'hell']) {
      await theme(mode);
      await run('app:open-settings');
      await page.locator('.mod-settings').waitFor();
      await page.locator('.vertical-tab-nav-item', { hasText: tab }).click();
      if (tab === texts.spellcheck) {
        // Nicht ewig auf ein Wörterbuch warten, das nicht kommt.
        await page
          .locator('.mod-settings')
          .getByText(texts.ready)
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
  await openFile(texts.project);
  const renamedFile = page.locator(`.mod-left-split .nav-file-title[data-path="${texts.renamed}"]`);
  const notices = page.locator('.notice-container .notice');
  for (const mode of ['dunkel', 'hell']) {
    await theme(mode);
    await renamedFile.click({
      button: 'right',
    });
    await page.locator('.menu .menu-item', { hasText: texts.rename }).click();
    await page.keyboard.type(texts.newName);
    await page.keyboard.press('Enter');
    const notice = notices.filter({ hasText: texts.renamedNotice });
    await notice.waitFor();
    await page.locator('.cm-content:visible', { hasText: texts.newName }).first().waitFor();
    await page.mouse.move(WIDTH / 2, HEIGHT - 8);
    await shot(`umbenennen-${mode}`);
    await notice.getByRole('button', { name: texts.undo }).click();
    await renamedFile.waitFor();
    // Hinweise verschwinden erst nach Sekunden; für das nächste Bild weg damit.
    await page.evaluate(() => document.querySelectorAll('.notice').forEach((el) => el.remove()));
  }
} finally {
  await app.close();
  await rm(work, { recursive: true, force: true });
}

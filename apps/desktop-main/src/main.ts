import {
  DEFAULT_LANGUAGE,
  languageArgument,
  loadLanguage,
  parseLanguage,
  t,
  type Language,
} from '@mycel/i18n';
import { RESOURCE_SCHEME, SPELLCHECK_CHANNELS } from '@mycel/core';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  protocol,
  safeStorage,
  session,
  shell,
} from 'electron';
import { writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { appInfoFrom, registerAppInfoIpc } from './app-info/app-info-ipc';
import { AppImageTarget } from './app-update/appimage-target';
import type { InstallTarget } from './app-update/install-target';
import { UpdateChecker, type UpdateFetch } from './app-update/update-checker';
import { registerUpdateIpc } from './app-update/update-ipc';
import { UpdateInstaller } from './app-update/update-installer';
import { UPDATE_KEYS } from './app-update/update-signature';
import { isRegisteredInstallation, WindowsTarget } from './app-update/windows-target';
import { applicationMenuTemplate, runShortcut, shortcutFor } from './app-menu';
import { registerHttpIpc } from './http/http-ipc';
import { registerLanguageIpc } from './language/language-ipc';
import { LanguageSetting } from './language/language-setting';
import { answerUnknownSyncMessages } from './plugin-ipc/unknown-sync-ipc';
import { registerPluginReleaseIpc } from './plugin-release/plugin-release-ipc';
import { registerPrintIpc } from './print/print-ipc';
import { openPrintPage } from './print/print-window';
import { registerRemoteIpc } from './remote/remote-ipc';
import { createResourceHandler } from './resource/resource-protocol';
import { SecretStore, type SecretCipher } from './secrets/secret-store';
import { registerSecretsIpc } from './secrets/secrets-ipc';
import { electronSpellcheckSession } from './spellcheck/electron-session';
import { forwardContextMenu } from './spellcheck/spellcheck-context-menu';
import { registerSpellcheckIpc } from './spellcheck/spellcheck-ipc';
import { SpellcheckSettings } from './spellcheck/spellcheck-settings';
import { GITHUB_APP } from './sync/github-app';
import { gitHubEnvironment, GitHubLogin } from './sync/github-login';
import { registerSyncInfoIpc } from './sync/sync-info-ipc';
import { registerSyncIpc } from './sync/sync-ipc';
import { registerSyncSetupIpc } from './sync/sync-setup-ipc';
import { CreationTimes } from './vault/creation-times';
import { RecentVaults } from './vault/recent-vaults';
import { registerVaultIpc } from './vault/vault-ipc';
import { guardWindowClose } from './window-close';
import {
  chromeWindowOptions,
  FALLBACK_TITLE_BAR_COLORS,
  registerWindowChromeIpc,
  TitleBarTheme,
} from './window-chrome';

/** Gesetzt von `npm run dev`; dann lädt das Fenster den Angular-Dev-Server statt des Builds. */
const devServerUrl = process.env['MYCEL_DEV_SERVER_URL'];

/**
 * Eigenes Profilverzeichnis, etwa für E2E-Tests: Sie laufen dann neben einer offenen Mycel-Instanz,
 * statt am Single-Instance-Lock zu scheitern, und lassen das echte Profil unberührt.
 */
const userDataDir = process.env['MYCEL_USER_DATA_DIR'];

/**
 * Voreinstellung der Suche nach neuen Versionen (`on` oder `off`), solange im Profil nichts
 * anderes steht. Die E2E-Tests schalten sie damit auch im Paket aus, damit sie GitHub nicht
 * anfragen.
 */
const updateCheckDefault = process.env['MYCEL_UPDATE_CHECK'];

/** Sprache der Oberfläche; steht fest, bevor das erste Fenster aufgeht ({@link LanguageSetting}). */
let language: Language = DEFAULT_LANGUAGE;

/** Name, unter dem der Renderer Popout-Fenster öffnet (`POPOUT_NAME_PREFIX` in @mycel/ui). */
const POPOUT_NAME_PREFIX = 'mycel-popout-';

/** Farben der Fensterknöpfe; entsteht, sobald die App bereit ist (`nativeTheme` braucht das). */
let titleBar: TitleBarTheme | null = null;

/** Rahmen der Fenster (Bauplan 9.1, Punkt 4): ohne Systemleiste, mit Fensterknöpfen im Theme. */
function windowChrome() {
  return chromeWindowOptions(process.platform, (titleBar ?? fallbackTheme()).colors);
}

function fallbackTheme(): TitleBarTheme {
  const mode = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  return new TitleBarTheme(FALLBACK_TITLE_BAR_COLORS[mode], () => BrowserWindow.getAllWindows());
}

/**
 * Fensterbild (Bauplan 9.1, Punkt 5). Windows und macOS nehmen das Bild der Programmdatei, unter
 * Linux braucht jedes Fenster es selbst, sonst zeigt die Taskleiste das Standardbild von Electron.
 * Die Datei kopiert `tools/build-main.mjs` neben `main.cjs`.
 */
function iconPath(): string {
  return path.join(__dirname, 'icon.png');
}

/** Wurde das Beenden der App angefordert (statt nur ein Fenster zu schließen)? */
let quitRequested = false;

/** Soll Mycel nach dem Beenden wieder starten, etwa in einer anderen Sprache? */
let restartRequested = false;

/**
 * Das Hauptfenster: In seinem JavaScript-Kontext läuft die App. Popouts öffnet der Renderer mit
 * `window.open` und steuert sie von dort aus; Nachrichten an ihr `webContents` kämen im Kontext
 * des Popouts an, wo niemand zuhört (Bauplan 5, P1).
 */
let mainWindow: BrowserWindow | null = null;

/** Lädt neue Versionen und setzt sie beim Beenden ein. */
let updateInstaller: UpdateInstaller | null = null;

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    title: 'Mycel',
    icon: iconPath(),
    ...windowChrome(),
    webPreferences: {
      // Bewusster Kompromiss (Bauplan 3 und 6.4): Community-Plugins rufen require('fs') und
      // require('electron') im Renderer auf. Eingegrenzt wird das über den eingeschränkten Modus,
      // die statische Analyse und das kuratierte Register, nicht über die Electron-Sandbox.
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
      additionalArguments: [languageArgument(language)],
    },
  });

  mainWindow = window;
  window.once('ready-to-show', () => window.show());

  // Erst sichern lassen, dann schließen (Bauplan 9.1, Punkt 8). Popouts laufen im Kontext des
  // Hauptfensters und schließen mit ihm.
  guardWindowClose(window, {
    ipcMain,
    onTimeout: () => console.warn('Der Renderer hat das Sichern nicht rechtzeitig gemeldet.'),
    confirmDiscard: async (error) => {
      const { response } = await dialog.showMessageBox(window, {
        type: 'warning',
        title: 'Mycel',
        message: t('dialogs.saveFailed'),
        detail: t('dialogs.saveFailedDetail', { error: String(error) }),
        buttons: [t('dialogs.backToMycel'), t('dialogs.quitAnyway')],
        defaultId: 0,
        cancelId: 0,
      });
      return response === 1;
    },
    onKeepOpen: () => {
      quitRequested = false;
      restartRequested = false;
      updateInstaller?.unschedule();
    },
  });
  // Cmd+Q und Beenden über das Menü brechen ab, wenn ein Fenster das Schließen anhält; nach dem
  // Sichern führt dieser Haken das Beenden zu Ende.
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
    if (quitRequested) app.quit();
  });

  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(path.join(__dirname, '../desktop-renderer/browser/index.html'));
  }

  return window;
}

/**
 * Rechte des eigenen Protokolls für Dateien des Vaults; Chromium verlangt sie vor `ready`.
 * `standard` für Pfade und Kennung als Host, `stream` zum Springen in Audio und Video,
 * `supportFetchAPI` und `corsEnabled`, damit Plugins die URLs auch mit `fetch` lesen. Die
 * Content-Security-Policy umgeht das Protokoll nicht (`bypassCSP` bleibt aus).
 */
function declareResourceScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: RESOURCE_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        stream: true,
        supportFetchAPI: true,
        corsEnabled: true,
      },
    },
  ]);
}

/**
 * `SharedArrayBuffer` gibt Chromium sonst nur Seiten mit Cross-Origin-Isolation, Plugins erwarten
 * ihn aber (Copilot legt ihn schon beim Laden an; Bauplan 6.3). Die Schutzwirkung gegen
 * Spectre-artige Angriffe kostet das hier wenig: Fremder Code mit Zugriff auf den Renderer kommt
 * nur als Plugin hinein, und Plugins haben ohnehin vollen Node-Zugriff (Bauplan 6.4).
 */
function enableSharedArrayBuffer(): void {
  app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer');
}

/**
 * Externe Links öffnen im Standardbrowser, nie in einem App-Fenster mit Node-Zugriff. Einzige
 * Ausnahme sind leere Popout-Fenster (Bauplan 5, P1): Der Renderer füllt sie selbst, sie laden
 * nichts von außen.
 */
function keepNavigationInside(): void {
  app.on('web-contents-created', (_event, contents) => {
    answerUnknownSyncMessages(contents, ipcMain, (channel) =>
      console.warn(`Synchrone Nachricht über unbekannten Kanal „${channel}“ mit null beantwortet.`),
    );
    contents.on('before-input-event', (event, input) => {
      const shortcut = shortcutFor(input, process.platform);
      if (!shortcut) return;
      event.preventDefault();
      runShortcut(shortcut, contents);
    });
    contents.setWindowOpenHandler(({ url, frameName }) => {
      if (url === 'about:blank' && frameName.startsWith(POPOUT_NAME_PREFIX)) {
        // Gleiche Prozess-Einstellungen wie das Hauptfenster: Sonst startet Electron das Popout
        // in einem eigenen Prozess, und `window.open` liefert `null` statt des Fensters. Popouts
        // schließen mit ihrem Opener, weil sie in dessen JavaScript-Kontext laufen.
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            title: 'Mycel',
            icon: iconPath(),
            ...windowChrome(),
            webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false },
          },
        };
      }
      if (url.startsWith('https:') || url.startsWith('http:')) {
        void shell.openExternal(url);
      }
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (devServerUrl && url.startsWith(devServerUrl)) return;
      event.preventDefault();
    });
  });
}

/**
 * Der Schlüsselbund des Systems. Unter Linux ohne Schlüsselbund bietet Chromium nur
 * `basic_text` mit festem Schlüssel an; das zählt nicht als Verschlüsselung.
 */
const systemCipher: SecretCipher = {
  isAvailable: async () => {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
    return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
  },
  encrypt: (text) => safeStorage.encryptStringAsync(text),
  decrypt: async (data) => (await safeStorage.decryptStringAsync(data)).result,
};

/** Die Objekte hinter `window.electron.remote` der Plugins (Bauplan 6.2, Stufe 3). */
function remoteTarget(call: { target: string }, sender: unknown): object | null {
  const contents = sender as Electron.WebContents;
  const window = BrowserWindow.fromWebContents(contents);
  switch (call.target) {
    case 'window':
      return window;
    case 'webContents':
      return contents;
    case 'asyncWebContents':
      return {
        capturePage: async (area?: Electron.Rectangle) =>
          (await contents.capturePage(area)).toPNG(),
      };
    case 'app':
      return app;
    default: {
      // Dialoge hängen sich an das Fenster, das fragt; Plugins übergeben keines.
      const bound = (method: (...args: never[]) => unknown) =>
        window
          ? method.bind(dialog, window as never)
          : (method.bind(dialog) as (...args: unknown[]) => unknown);
      return {
        showOpenDialog: bound(dialog.showOpenDialog),
        showOpenDialogSync: bound(dialog.showOpenDialogSync),
        showSaveDialog: bound(dialog.showSaveDialog),
        showSaveDialogSync: bound(dialog.showSaveDialogSync),
        showMessageBox: bound(dialog.showMessageBox),
        showMessageBoxSync: bound(dialog.showMessageBoxSync),
      };
    }
  }
}

/** Wie sich dieses Mycel selbst ersetzt; `null` aus dem Quelltext und unter macOS. */
function installTarget(): InstallTarget | null {
  if (!app.isPackaged) return null;
  switch (process.platform) {
    case 'linux':
      return AppImageTarget.detect({
        env: process.env,
        execPath: process.execPath,
        args: process.argv.slice(1),
        pid: process.pid,
        ppid: process.ppid,
      });
    case 'win32':
      return WindowsTarget.detect({
        execPath: process.execPath,
        localAppData: process.env['LOCALAPPDATA'] ?? '',
        tempFolder: os.tmpdir(),
        isRegistered: isRegisteredInstallation,
        relaunch: () => app.relaunch(),
      });
    default:
      return null;
  }
}

/** Sagt, warum Mycel gleich wieder zugeht. Kurz, weil ein offenes Mycel den Installer aufhält. */
async function explainRunningInstaller(): Promise<void> {
  await dialog.showMessageBox({
    type: 'info',
    title: 'Mycel',
    message: t('dialogs.updating'),
    detail: t('dialogs.updatingHint'),
    signal: AbortSignal.timeout(3000),
  });
}

function start(): void {
  if (userDataDir) app.setPath('userData', userDataDir);
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  enableSharedArrayBuffer();
  keepNavigationInside();
  declareResourceScheme();

  // Vault öffnen und beobachten (Bauplan 5, Phase P0); der Renderer erreicht ihn über IPC.
  const creationTimes = new CreationTimes(
    path.join(app.getPath('userData'), 'creation-times.json'),
  );
  const vaults = registerVaultIpc({
    ipcMain,
    recent: new RecentVaults(path.join(app.getPath('userData'), 'vaults.json')),
    creationTimes,
    trash: (absolutePath) => shell.trashItem(absolutePath),
    reveal: (absolutePath) => shell.showItemInFolder(absolutePath),
    openInSystem: (absolutePath) => shell.openPath(absolutePath),
    chooseFolder: async (sender, mode) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.webContents.id === sender.id);
      // Ein Vault ist ein Ordner: Beim Anlegen sagt der Dialog, dass man einen neuen Ordner
      // anlegen oder einen leeren wählen kann (macOS zeigt den Knopf nur mit `createDirectory`).
      const options: Electron.OpenDialogOptions =
        mode === 'create'
          ? {
              title: t('dialogs.chooseNewVault'),
              buttonLabel: t('dialogs.useAsVault'),
              properties: ['openDirectory', 'createDirectory'],
            }
          : { title: t('dialogs.openVault'), properties: ['openDirectory', 'createDirectory'] };
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },
    onWatchError: (error) => console.error('Vault-Beobachtung fehlgeschlagen:', error),
  });

  // Abgleich mit anderen Geräten über das installierte Git; wann, entscheidet der Renderer.
  const gitHubLogin = new GitHubLogin({
    app: GITHUB_APP,
    fetch: (url, init) => net.fetch(url, init as RequestInit),
    store: new SecretStore(path.join(app.getPath('userData'), 'github-login.json'), systemCipher),
  });
  registerSyncIpc({
    ipcMain,
    vaultOf: (id) => vaults.vaultOf(id),
    creationTimes,
    gitHubCredentials: async () => gitHubEnvironment(await gitHubLogin.token()),
  });
  registerSyncInfoIpc({ ipcMain, vaultOf: (id) => vaults.vaultOf(id) });
  registerSyncSetupIpc({ ipcMain, vaultOf: (id) => vaults.vaultOf(id), login: gitHubLogin });

  // Notizen als PDF speichern und drucken; das Ziel wählt der Nutzer im Dialog.
  registerPrintIpc({
    ipcMain,
    openPage: openPrintPage,
    choosePath: async (senderId, fileName) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.webContents.id === senderId);
      const dialogOptions: Electron.SaveDialogOptions = {
        title: t('dialogs.saveAsPdf'),
        defaultPath: path.join(app.getPath('documents'), fileName),
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      };
      const { canceled, filePath } = await (window
        ? dialog.showSaveDialog(window, dialogOptions)
        : dialog.showSaveDialog(dialogOptions));
      return canceled || !filePath ? null : filePath;
    },
    writeFile,
    reveal: (absolutePath) => shell.showItemInFolder(absolutePath),
  });

  // `requestUrl` der Plugins ohne CORS-Beschränkung (Bauplan 6.2, Stufe 1).
  // Über IPC kommen Bytes immer mit eigenem `ArrayBuffer`; die Typen von `fetch` verlangen genau das.
  registerHttpIpc({ ipcMain, fetch: (url, init) => net.fetch(url, init as RequestInit) });

  // Plugins aus dem Release eines GitHub-Repos installieren (Bauplan 9.2, Zeile 4). `net.fetch` erst
  // beim Aufruf lesen: Der E2E-Test ersetzt es, statt GitHub anzufragen.
  registerPluginReleaseIpc({ ipcMain, fetch: (url, init) => net.fetch(url, init) });

  // Version und System für „Über Mycel“ und Fehlerberichte (Bauplan 9.2, Zeilen 2 und 5).
  registerAppInfoIpc({
    ipcMain,
    info: appInfoFrom({
      name: app.getName(),
      version: app.getVersion(),
      versions: process.versions,
      platform: process.platform,
      arch: process.arch,
      systemVersion: process.getSystemVersion(),
      homeDir: os.homedir(),
    }),
  });

  // Neue Versionen (Bauplan 9.2, Zeile 6): beim Start höchstens einmal am Tag die öffentliche
  // Release-Liste und die signierte Update-Datei einer neueren Version. Ein Paket lädt Mycel nur
  // auf Klick. Ohne Angabe fragt es nur in Paketen, nicht in `npm run dev` und Tests.
  const updateFetch: UpdateFetch = (url, init) => net.fetch(url, init);
  const checker = new UpdateChecker({
    filePath: path.join(app.getPath('userData'), 'update-check.json'),
    fetch: updateFetch,
    currentVersion: app.getVersion(),
    keys: UPDATE_KEYS,
    platform: process.platform,
    arch: process.arch,
    enabledByDefault:
      updateCheckDefault === 'on' || (updateCheckDefault !== 'off' && app.isPackaged),
  });
  const target = installTarget();
  const installer = new UpdateInstaller({
    checker,
    fetch: updateFetch,
    target,
    outcomePath: path.join(app.getPath('userData'), 'update-install.json'),
    currentVersion: app.getVersion(),
  });
  updateInstaller = installer;
  registerUpdateIpc({
    ipcMain,
    checker,
    installer,
    send: (channel, state) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, state);
    },
    quit: () => app.quit(),
  });

  // Sprachwahl. `MYCEL_LANGUAGE` geht vor, damit Tests und Entwicklung eine feste Sprache haben.
  const languageSetting = new LanguageSetting({
    filePath: path.join(app.getPath('userData'), 'language.json'),
    recentVaultsPath: path.join(app.getPath('userData'), 'vaults.json'),
    systemLanguages: () => app.getPreferredSystemLanguages(),
    override: parseLanguage(process.env['MYCEL_LANGUAGE']),
  });
  registerLanguageIpc({
    ipcMain,
    setting: languageSetting,
    restart: async () => {
      // Liegt ein Update zum Einsetzen bereit, startet dessen Installer Mycel neu; beides zugleich
      // käme sich in die Quere.
      const update = await installer.state();
      const byInstaller =
        update.phase === 'ready' && update.onQuit && installer.schedule('restart');
      restartRequested = !byInstaller;
      // Erst nach der Antwort beenden, sonst bleibt der Aufruf im Renderer offen.
      setImmediate(() => app.quit());
    },
  });

  // `window.electron.remote` der Plugins, auf eine feste Liste von Aufrufen beschränkt.
  registerRemoteIpc({ ipcMain, resolve: remoteTarget });

  // `app.secretStorage` der Plugins, verschlüsselt im Profil (Bauplan 6.4).
  registerSecretsIpc({
    ipcMain,
    store: new SecretStore(path.join(app.getPath('userData'), 'secrets.json'), systemCipher),
  });

  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });

  app.on('before-quit', () => {
    quitRequested = true;
  });

  // Alle Fenster sind zu und haben gesichert: Erst jetzt ersetzt Mycel sich, wenn man das wollte.
  app.on('will-quit', (event) => {
    const pending = creationTimes.beforeExit() ?? installer.beforeExit();
    if (!pending) {
      if (!restartRequested) return;
      restartRequested = false;
      // Eine AppImage kann `app.relaunch` nicht neu starten, deshalb weiß es die Installation selbst.
      if (target) target.relaunchAfterExit();
      else app.relaunch();
      return;
    }
    event.preventDefault();
    void pending.finally(() => app.quit());
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });

  // Vor `ready` läuft nur der synchrone Teil von `start`; Texte braucht erst, was danach kommt.
  void app.whenReady().then(async () => {
    language = (await languageSetting.load()).next;
    await loadLanguage(language);
    if (await installer.isBeingReplaced()) {
      await explainRunningInstaller();
      app.quit();
      return;
    }
    // Menü und Fensterknöpfe (Bauplan 9.1, Punkt 4): Unter Windows und Linux fällt das Menü ganz
    // weg, macOS bekommt eines in der Sprache der Oberfläche. Muss vor dem ersten Fenster stehen,
    // sonst blitzt es auf.
    const template = applicationMenuTemplate(process.platform, 'Mycel');
    Menu.setApplicationMenu(
      template ? Menu.buildFromTemplate(template as Electron.MenuItemConstructorOptions[]) : null,
    );
    titleBar = fallbackTheme();
    registerWindowChromeIpc({ ipcMain, theme: titleBar });
    // `getResourcePath` der Plugins und Medien der Leseansicht, nur aus offenen Vaults.
    protocol.handle(
      RESOURCE_SCHEME,
      createResourceHandler((id) => vaults.vaultFor(id)),
    );
    // Rechtschreibprüfung (Bauplan 9.1): Schalter, Sprachen und eigene Wörter. Muss vor dem ersten
    // Fenster eingestellt sein, sonst startet Chromium erst mit der Sprache des Systems.
    const spellcheck = new SpellcheckSettings({
      filePath: path.join(app.getPath('userData'), 'spellcheck.json'),
      session: electronSpellcheckSession(session.defaultSession),
      platform: process.platform,
      onChange: (state) => {
        for (const window of BrowserWindow.getAllWindows()) {
          window.webContents.send(SPELLCHECK_CHANNELS.changed, state);
        }
      },
    });
    registerSpellcheckIpc({ ipcMain, settings: spellcheck });
    // Rechtsklick auf Fehler und in Eingabefelder, auch in Popouts (Bauplan 9.1, Schritt 3). Steht
    // vor dem ersten Fenster, damit keines fehlt.
    app.on('web-contents-created', (_event, contents) =>
      forwardContextMenu(contents, {
        isSpellcheckEnabled: () => spellcheck.isEnabled(),
        host: () => mainWindow?.webContents ?? null,
      }),
    );
    await spellcheck
      .apply()
      .catch((error: unknown) => console.error('Rechtschreibprüfung nicht eingestellt:', error));
    createMainWindow();
  });
}

start();

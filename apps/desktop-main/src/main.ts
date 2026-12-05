import { RESOURCE_SCHEME } from '@mycel/core';
import { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, shell } from 'electron';
import path from 'node:path';
import { registerHttpIpc } from './http/http-ipc';
import { registerRemoteIpc } from './remote/remote-ipc';
import { createResourceHandler } from './resource/resource-protocol';
import { SecretStore, type SecretCipher } from './secrets/secret-store';
import { registerSecretsIpc } from './secrets/secrets-ipc';
import { registerVaultIpc } from './vault/vault-ipc';

/** Gesetzt von `npm run dev`; dann lädt das Fenster den Angular-Dev-Server statt des Builds. */
const devServerUrl = process.env['MYCEL_DEV_SERVER_URL'];

/**
 * Eigenes Profilverzeichnis, etwa für E2E-Tests: Sie laufen dann neben einer offenen Mycel-Instanz,
 * statt am Single-Instance-Lock zu scheitern, und lassen das echte Profil unberührt.
 */
const userDataDir = process.env['MYCEL_USER_DATA_DIR'];

/** Name, unter dem der Renderer Popout-Fenster öffnet (`POPOUT_NAME_PREFIX` in @mycel/ui). */
const POPOUT_NAME_PREFIX = 'mycel-popout-';

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    title: 'Mycel',
    webPreferences: {
      // Bewusster Kompromiss (Bauplan 3 und 6.4): Community-Plugins rufen require('fs') und
      // require('electron') im Renderer auf. Eingegrenzt wird das über den eingeschränkten Modus,
      // die statische Analyse und das kuratierte Register, nicht über die Electron-Sandbox.
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
    },
  });

  window.once('ready-to-show', () => window.show());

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
 * Externe Links öffnen im Standardbrowser, nie in einem App-Fenster mit Node-Zugriff. Einzige
 * Ausnahme sind leere Popout-Fenster (Bauplan 5, P1): Der Renderer füllt sie selbst, sie laden
 * nichts von außen.
 */
function keepNavigationInside(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url, frameName }) => {
      if (url === 'about:blank' && frameName.startsWith(POPOUT_NAME_PREFIX)) {
        // Gleiche Prozess-Einstellungen wie das Hauptfenster: Sonst startet Electron das Popout
        // in einem eigenen Prozess, und `window.open` liefert `null` statt des Fensters. Popouts
        // schließen mit ihrem Opener, weil sie in dessen JavaScript-Kontext laufen.
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            title: 'Mycel',
            autoHideMenuBar: true,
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

function start(): void {
  if (userDataDir) app.setPath('userData', userDataDir);
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  keepNavigationInside();
  declareResourceScheme();

  // Vault öffnen und beobachten (Bauplan 5, Phase P0); der Renderer erreicht ihn über IPC.
  const vaults = registerVaultIpc({
    ipcMain,
    trash: (absolutePath) => shell.trashItem(absolutePath),
    chooseFolder: async (sender) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.webContents.id === sender.id);
      const options: Electron.OpenDialogOptions = {
        title: 'Vault öffnen',
        properties: ['openDirectory', 'createDirectory'],
      };
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },
    onWatchError: (error) => console.error('Vault-Beobachtung fehlgeschlagen:', error),
  });

  // `requestUrl` der Plugins ohne CORS-Beschränkung (Bauplan 6.2, Stufe 1).
  // Über IPC kommen Bytes immer mit eigenem `ArrayBuffer`; die Typen von `fetch` verlangen genau das.
  registerHttpIpc({ ipcMain, fetch: (url, init) => net.fetch(url, init as RequestInit) });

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

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });

  void app.whenReady().then(() => {
    // `getResourcePath` der Plugins und Medien der Leseansicht, nur aus offenen Vaults.
    protocol.handle(
      RESOURCE_SCHEME,
      createResourceHandler((id) => vaults.vaultFor(id)),
    );
    createMainWindow();
  });
}

start();

import { app, BrowserWindow, dialog, ipcMain, net, shell } from 'electron';
import path from 'node:path';
import { registerHttpIpc } from './http/http-ipc';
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

function start(): void {
  if (userDataDir) app.setPath('userData', userDataDir);
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  keepNavigationInside();

  // Vault öffnen und beobachten (Bauplan 5, Phase P0); der Renderer erreicht ihn über IPC.
  registerVaultIpc({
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

  void app.whenReady().then(createMainWindow);
}

start();

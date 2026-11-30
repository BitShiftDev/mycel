import { app, BrowserWindow, shell } from 'electron';
import path from 'node:path';

/** Gesetzt von `npm run dev`; dann lädt das Fenster den Angular-Dev-Server statt des Builds. */
const devServerUrl = process.env['MYCEL_DEV_SERVER_URL'];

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

/** Externe Links öffnen im Standardbrowser, nie in einem App-Fenster mit Node-Zugriff. */
function keepNavigationInside(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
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
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  keepNavigationInside();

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

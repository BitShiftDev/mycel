import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Bauplan 9.1, Punkt 4: Fenster ohne Systemleiste und ohne Menüleiste. Die Tab-Leiste ist
 * Ziehfläche, die Fensterknöpfe sitzen als Überlagerung in ihr, und Zoom und Entwicklerwerkzeuge
 * laufen ohne Menü über eigene Kürzel.
 */
test('Kopfzeile: kein Menü, Tab-Leiste als Ziehfläche, Platz für die Fensterknöpfe', async ({
  app,
  window,
  consoleErrors,
}) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-chrome-'));
  try {
    await writeFile(path.join(root, 'Alpha.md'), 'Alpha');
    await app.evaluate(({ dialog }, vaultRoot) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [vaultRoot],
      })) as unknown as typeof dialog.showOpenDialog;
    }, root);

    // Unter Linux und Windows gibt es kein Anwendungsmenü mehr (macOS behält eins).
    const hasMenu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu() !== null);
    expect(hasMenu).toBe(process.platform === 'darwin');

    const body = window.locator('body');
    await expect(body).toHaveClass(/mod-frameless/);
    const platformClass = { darwin: 'mod-macos', win32: 'mod-windows', linux: 'mod-linux' }[
      process.platform as 'darwin' | 'win32' | 'linux'
    ];
    await expect(body).toHaveClass(new RegExp(platformClass));

    // Ohne Vault ist die Startseite selbst Ziehfläche, ihr Knopf nicht.
    const welcome = window.locator('.mycel-welcome');
    await expect(welcome).toHaveCSS('-webkit-app-region', 'drag');
    await expect(window.getByRole('button', { name: 'Vault öffnen …' })).toHaveCSS(
      '-webkit-app-region',
      'no-drag',
    );

    await window.getByRole('button', { name: 'Vault öffnen …' }).click();
    const explorer = window.locator('.mod-left-split .nav-files-container');
    await explorer.locator('[data-path="Alpha.md"]').click();

    const main = window.locator('.workspace-split.mod-root');
    const header = main.locator('.workspace-tab-header-container');
    await expect(header).toHaveCSS('-webkit-app-region', 'drag');
    await expect(header.locator('.workspace-tab-header').first()).toHaveCSS(
      '-webkit-app-region',
      'no-drag',
    );

    if (process.platform !== 'darwin') {
      // Die rechte Seitenleiste ist zu: Die Leiste des Hauptbereichs reicht bis zum Fensterrand und
      // lässt rechts Platz für die Fensterknöpfe; die linke Leiste liegt weit davon entfernt.
      const controlsWidth = await window.evaluate(() => {
        const overlay = (
          navigator as unknown as {
            windowControlsOverlay: { visible: boolean; getTitlebarAreaRect(): DOMRect };
          }
        ).windowControlsOverlay;
        const rect = overlay.getTitlebarAreaRect();
        return { visible: overlay.visible, width: globalThis.innerWidth - rect.x - rect.width };
      });
      expect(controlsWidth.visible).toBe(true);
      expect(controlsWidth.width).toBeGreaterThan(0);
      await expect(header).toHaveCSS('padding-right', `${controlsWidth.width}px`);
      await expect(window.locator('.mod-left-split .workspace-tab-header-container')).toHaveCSS(
        'padding-right',
        '0px',
      );

      // Öffnet die rechte Seitenleiste, wandert der Platz für die Knöpfe dorthin.
      await window.evaluate(() => {
        (
          window as unknown as { app: { workspace: { rightSplit: { expand(): void } } } }
        ).app.workspace.rightSplit.expand();
      });
      await expect(window.locator('.mod-right-split .workspace-tab-header-container')).toHaveCSS(
        'padding-right',
        `${controlsWidth.width}px`,
      );
      await expect(header).toHaveCSS('padding-right', '0px');
    }

    // Die Fensterknöpfe folgen dem Theme: Der Renderer löst die Rollen auf und meldet sie dem
    // Main-Prozess. Der Test hängt sich an den Kanal, statt die Knöpfe selbst zu lesen.
    await app.evaluate(({ ipcMain }) => {
      const seen: unknown[] = [];
      (globalThis as { __titleBarColors?: unknown[] }).__titleBarColors = seen;
      ipcMain.removeHandler('mycel:window:title-bar-colors');
      ipcMain.handle('mycel:window:title-bar-colors', (_event, colors) => void seen.push(colors));
    });
    const runCommand = (id: string) =>
      window.evaluate(
        (commandId) =>
          (
            globalThis as unknown as {
              app: { commands: { executeCommandById(id: string): boolean } };
            }
          ).app.commands.executeCommandById(commandId),
        id,
      );
    const lastColors = () =>
      app.evaluate(() => (globalThis as { __titleBarColors?: unknown[] }).__titleBarColors?.at(-1));
    await runCommand('theme:use-dark');
    await expect.poll(lastColors).toEqual({ color: '#242320', symbolColor: '#9c968a' });
    await runCommand('theme:use-light');
    await expect.poll(lastColors).toEqual({ color: '#f1efe9', symbolColor: '#6d685c' });

    // Zoom ohne Menü: Strg+Plus vergrößert, Strg+0 stellt zurück. `sendInputEvent` läuft wie echte
    // Tastendrücke durch `before-input-event`; `keyboard.press` von Playwright umgeht das.
    if (process.platform !== 'darwin') {
      const press = (keyCode: string) =>
        app.evaluate(async ({ BrowserWindow }, key) => {
          const contents = BrowserWindow.getAllWindows()[0]!.webContents;
          contents.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers: ['control'] });
          contents.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers: ['control'] });
          await new Promise((resolve) => setTimeout(resolve, 100));
          return contents.getZoomLevel();
        }, keyCode);
      expect(await press('=')).toBeGreaterThan(0);
      expect(await press('0')).toBe(0);
    }

    expect(consoleErrors).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

/**
 * Vault öffnen und beobachten (Bauplan 5, Phase P0) im echten Electron: Der Renderer spricht über
 * IPC mit dem Dateisystem-Adapter, `@parcel/watcher` meldet Änderungen auf der Festplatte.
 * Die Kanalnamen stehen hier als Text, weil der Renderer im Test kein Bundle mit `@mycel/core` hat.
 */
test('Renderer öffnet einen Vault über IPC und erfährt von Änderungen', async ({ window }) => {
  const root = await mkdtemp(path.join(tmpdir(), 'mycel-e2e-vault-'));
  try {
    await writeFile(path.join(root, 'Notiz.md'), '# Notiz');
    // Beim Start öffnet die App den zuletzt benutzten Vault. Ist der Test schneller, findet sie dort
    // schon seinen, öffnet ihn ein zweites Mal, und `Neu.md` fällt in die Lücke, bis der neue Watcher
    // läuft. Der Knopf erscheint erst, wenn die App mit leerer Liste auf der Startseite bleibt.
    await expect(window.getByRole('button', { name: 'Vault öffnen …' })).toBeVisible();

    const opened = await window.evaluate(async (vaultRoot) => {
      const { ipcRenderer } = (window as unknown as { require: NodeJS.Require }).require(
        'electron',
      ) as typeof import('electron');
      const changes: unknown[] = [];
      (window as unknown as { vaultChanges: unknown[] }).vaultChanges = changes;
      ipcRenderer.on('mycel:vault:changed', (_event, batch: unknown[]) => changes.push(...batch));
      const info = await ipcRenderer.invoke('mycel:vault:open', vaultRoot);
      const text = await ipcRenderer.invoke('mycel:vault:call', 'read', ['Notiz.md']);
      return { info, text };
    }, root);

    expect(opened).toEqual({
      info: {
        root,
        name: path.basename(root),
        device: expect.stringMatching(/./),
        resourceBase: expect.stringMatching(/^mycel-file:\/\/[0-9a-f-]{36}\/$/),
      },
      text: '# Notiz',
    });

    await writeFile(path.join(root, 'Neu.md'), '# Neu');
    await expect
      .poll(() =>
        window.evaluate(() => (window as unknown as { vaultChanges: unknown[] }).vaultChanges),
      )
      .toContainEqual({ type: 'create', path: 'Neu.md' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

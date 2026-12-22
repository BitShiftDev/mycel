import {
  parseResourceUrl,
  VAULT_CHANNELS,
  type VaultChange,
  type VaultInfo,
  type VaultOpenMode,
} from '@mycel/core';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecentVaults } from './recent-vaults';
import { registerVaultIpc, type VaultIpcMain, type VaultIpcSender } from './vault-ipc';
import type { WatchVaultOptions } from './vault-watcher';

type Handler = Parameters<VaultIpcMain['handle']>[1];

/** Nachbau von `ipcMain`/`WebContents`, gerade genug für die Brücke. */
function fakeElectron() {
  const handlers = new Map<string, Handler>();
  const ipcMain: VaultIpcMain = {
    handle: (channel, handler) => void handlers.set(channel, handler),
    removeHandler: (channel) => void handlers.delete(channel),
  };
  const destroyListeners: (() => void)[] = [];
  const sender: VaultIpcSender & { sent: unknown[][] } = {
    id: 1,
    sent: [],
    send: (...args) => void sender.sent.push(args),
    isDestroyed: () => false,
    once: (_event, listener) => destroyListeners.push(listener),
  };
  const invoke = (channel: string, ...args: unknown[]) => {
    const handler = handlers.get(channel);
    if (!handler) throw new Error(`Kein Handler für ${channel}`);
    return Promise.resolve(handler({ sender }, ...args));
  };
  return { ipcMain, handlers, sender, invoke, destroy: () => destroyListeners.forEach((l) => l()) };
}

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mycel-ipc-'));
  await writeFile(path.join(root, 'Notiz.md'), '# Notiz');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function setup(chosen: string | null = root, recent?: RecentVaults) {
  const electron = fakeElectron();
  const watchers: { options: WatchVaultOptions; close: ReturnType<typeof vi.fn> }[] = [];
  const reveal = vi.fn();
  const openInSystem = vi.fn(async (_absolutePath: string) => '');
  const chooseFolder = vi.fn(async (_sender: VaultIpcSender, _mode: VaultOpenMode) => chosen);
  const bridge = registerVaultIpc({
    ipcMain: electron.ipcMain,
    recent,
    chooseFolder,
    trash: vi.fn(async () => {}),
    reveal,
    openInSystem,
    watch: async (_root, options) => {
      const close = vi.fn(async () => {});
      watchers.push({ options, close });
      return { close };
    },
  });
  return { ...electron, bridge, watchers, reveal, openInSystem, chooseFolder };
}

describe('registerVaultIpc', () => {
  it('shows entries in the file manager, but only inside the open vault', async () => {
    const { invoke, reveal } = setup();
    await expect(invoke(VAULT_CHANNELS.reveal, 'Notiz.md')).rejects.toThrow(/Kein Vault/);

    await invoke(VAULT_CHANNELS.open, root);
    await invoke(VAULT_CHANNELS.reveal, 'Notiz.md');
    expect(reveal).toHaveBeenCalledWith(path.join(root, 'Notiz.md'));
    await invoke(VAULT_CHANNELS.reveal, '/');
    expect(reveal).toHaveBeenLastCalledWith(root);

    await expect(invoke(VAULT_CHANNELS.reveal, 'fehlt.md')).rejects.toThrow(/fehlt/);
    await expect(invoke(VAULT_CHANNELS.reveal, '../draussen')).rejects.toThrow();
    await expect(invoke(VAULT_CHANNELS.reveal, 42)).rejects.toThrow(/Text/);
    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it('opens files with the default app, but only plain files inside the open vault', async () => {
    const { invoke, openInSystem } = setup();
    await writeFile(path.join(root, 'Bericht.docx'), 'docx');
    await writeFile(path.join(root, 'setup.EXE'), 'exe');
    await mkdir(path.join(root, 'Ordner'));
    await expect(invoke(VAULT_CHANNELS.openInSystem, 'Bericht.docx')).rejects.toThrow(/Kein Vault/);

    await invoke(VAULT_CHANNELS.open, root);
    await invoke(VAULT_CHANNELS.openInSystem, 'Bericht.docx');
    expect(openInSystem).toHaveBeenCalledWith(await realpath(path.join(root, 'Bericht.docx')));

    await expect(invoke(VAULT_CHANNELS.openInSystem, 'fehlt.pdf')).rejects.toThrow(/fehlt/);
    await expect(invoke(VAULT_CHANNELS.openInSystem, 'Ordner')).rejects.toThrow(/Ordner/);
    await expect(invoke(VAULT_CHANNELS.openInSystem, 'setup.EXE')).rejects.toThrow(/Programm/);
    await expect(invoke(VAULT_CHANNELS.openInSystem, '../draussen.docx')).rejects.toThrow();
    await expect(invoke(VAULT_CHANNELS.openInSystem, ['a'])).rejects.toThrow(/Text/);
    expect(openInSystem).toHaveBeenCalledTimes(1);
  });

  it.skipIf(process.platform === 'win32')(
    'follows no link out of the vault or onto a program when opening with the default app',
    async () => {
      const { invoke, openInSystem } = setup();
      const outside = await mkdtemp(path.join(tmpdir(), 'mycel-ipc-outside-'));
      try {
        await writeFile(path.join(outside, 'Geheim.docx'), 'docx');
        await writeFile(path.join(root, 'setup.exe'), 'exe');
        await symlink(path.join(outside, 'Geheim.docx'), path.join(root, 'Link.docx'));
        await symlink(path.join(root, 'setup.exe'), path.join(root, 'Tarnung.docx'));
        await invoke(VAULT_CHANNELS.open, root);

        await expect(invoke(VAULT_CHANNELS.openInSystem, 'Link.docx')).rejects.toThrow(/heraus/);
        await expect(invoke(VAULT_CHANNELS.openInSystem, 'Tarnung.docx')).rejects.toThrow(
          /Programm/,
        );
        expect(openInSystem).not.toHaveBeenCalled();
      } finally {
        await rm(outside, { recursive: true, force: true });
      }
    },
  );

  it.skipIf(process.platform === 'win32')(
    'starts no executable file without extension when opening with the default app',
    async () => {
      const { invoke, openInSystem } = setup();
      await writeFile(path.join(root, 'starte-mich'), '#!/bin/sh\n', { mode: 0o755 });
      await writeFile(path.join(root, 'LIESMICH'), 'Text', { mode: 0o644 });
      await invoke(VAULT_CHANNELS.open, root);

      await expect(invoke(VAULT_CHANNELS.openInSystem, 'starte-mich')).rejects.toThrow(
        /ausführbar/,
      );
      await invoke(VAULT_CHANNELS.openInSystem, 'LIESMICH');
      expect(openInSystem).toHaveBeenCalledTimes(1);
    },
  );

  it('reports in plain text when the system cannot open a file', async () => {
    const { invoke, openInSystem } = setup();
    await writeFile(path.join(root, 'Daten.xyz'), '');
    openInSystem.mockResolvedValueOnce('No application is associated');
    await invoke(VAULT_CHANNELS.open, root);

    await expect(invoke(VAULT_CHANNELS.openInSystem, 'Daten.xyz')).rejects.toThrow(
      /Standardprogramm.*No application is associated/,
    );
  });

  it('opens the chosen folder and serves adapter calls', async () => {
    const { invoke } = setup();

    await expect(invoke(VAULT_CHANNELS.open, root)).resolves.toEqual({
      root,
      name: path.basename(root),
      device: expect.stringMatching(/./),
      resourceBase: expect.stringMatching(/^mycel-file:\/\/[0-9a-f-]{36}\/$/),
    });
    await expect(invoke(VAULT_CHANNELS.call, 'read', ['Notiz.md'])).resolves.toBe('# Notiz');
    await invoke(VAULT_CHANNELS.call, 'write', ['Neu.md', 'neu']);
    await expect(invoke(VAULT_CHANNELS.call, 'list', ['/'])).resolves.toEqual({
      files: ['Neu.md', 'Notiz.md'],
      folders: [],
    });
  });

  it('remembers opened vaults and can forget them again', async () => {
    const recent = new RecentVaults(path.join(root, '..', `${path.basename(root)}-vaults.json`));
    const { invoke } = setup(root, recent);
    await expect(invoke(VAULT_CHANNELS.recent)).resolves.toEqual([]);

    await invoke(VAULT_CHANNELS.open, root);
    await expect(invoke(VAULT_CHANNELS.recent)).resolves.toEqual([
      { path: root, name: path.basename(root), openedAt: expect.any(Number), exists: true },
    ]);

    await invoke(VAULT_CHANNELS.forgetRecent, root);
    await expect(invoke(VAULT_CHANNELS.recent)).resolves.toEqual([]);
  });

  it('reports whether the folder of a recent vault still exists, without storing it', async () => {
    const file = path.join(root, '..', `${path.basename(root)}-vaults.json`);
    const gone = path.join(root, 'verschwunden');
    await mkdir(gone);
    const recent = new RecentVaults(file);
    const { invoke } = setup(gone, recent);
    await invoke(VAULT_CHANNELS.open, gone);
    await rm(gone, { recursive: true });

    await expect(invoke(VAULT_CHANNELS.recent)).resolves.toEqual([
      { path: gone, name: 'verschwunden', openedAt: expect.any(Number), exists: false },
    ]);
    // Der Zustand ist nur für die Anzeige: Die Datei im Profil bleibt davon unberührt.
    expect(await readFile(file, 'utf8')).not.toContain('exists');
  });

  it('restores a forgotten vault and ignores entries that are no vaults', async () => {
    const recent = new RecentVaults(path.join(root, '..', `${path.basename(root)}-vaults.json`));
    const { invoke } = setup(root, recent);
    await invoke(VAULT_CHANNELS.open, root);
    const [entry] = (await invoke(VAULT_CHANNELS.recent)) as { path: string }[];
    await invoke(VAULT_CHANNELS.forgetRecent, root);

    await invoke(VAULT_CHANNELS.restoreRecent, { path: 5 });
    await invoke(VAULT_CHANNELS.restoreRecent, null);
    await expect(invoke(VAULT_CHANNELS.recent)).resolves.toEqual([]);

    await invoke(VAULT_CHANNELS.restoreRecent, entry);
    await expect(invoke(VAULT_CHANNELS.recent)).resolves.toEqual([entry]);
  });

  it('does not remember a folder that could not be opened', async () => {
    const recent = new RecentVaults(path.join(root, '..', `${path.basename(root)}-vaults.json`));
    const { invoke } = setup(root, recent);

    await expect(invoke(VAULT_CHANNELS.open, path.join(root, 'fehlt'))).rejects.toThrow();

    await expect(invoke(VAULT_CHANNELS.recent)).resolves.toEqual([]);
  });

  it('tells the folder dialog whether a vault is opened or created, and opens nothing', async () => {
    const { invoke, chooseFolder } = setup();

    await expect(invoke(VAULT_CHANNELS.choose, 'open')).resolves.toBe(root);
    await invoke(VAULT_CHANNELS.choose, 'create');
    // Alles außer `create` gilt als gewöhnliches Öffnen.
    await invoke(VAULT_CHANNELS.choose, 'irgendwas');

    expect(chooseFolder.mock.calls.map(([, mode]) => mode)).toEqual(['open', 'create', 'open']);
    await expect(invoke(VAULT_CHANNELS.call, 'read', ['Notiz.md'])).rejects.toThrow(
      'Kein Vault geöffnet.',
    );
  });

  it('returns null when the dialog is cancelled and refuses to open without a path', async () => {
    const { invoke } = setup(null);
    await expect(invoke(VAULT_CHANNELS.choose, 'open')).resolves.toBeNull();
    await expect(invoke(VAULT_CHANNELS.open)).rejects.toThrow(/Pfad/);
  });

  it('refuses folders that do not exist', async () => {
    const { invoke } = setup();
    await expect(invoke(VAULT_CHANNELS.open, path.join(root, 'fehlt'))).rejects.toThrow(
      /existiert nicht/,
    );
  });

  it('accepts only adapter methods with argument lists', async () => {
    const { invoke } = setup();
    await invoke(VAULT_CHANNELS.open, root);
    await expect(invoke(VAULT_CHANNELS.call, 'resolve', ['..'])).rejects.toThrow(
      /Unbekannte Vault-Methode/,
    );
    await expect(invoke(VAULT_CHANNELS.call, 'read', 'Notiz.md')).rejects.toThrow(/Liste/);
  });

  it('forwards disk changes to the window that opened the vault', async () => {
    const { invoke, sender, watchers } = setup();
    await invoke(VAULT_CHANNELS.open, root);
    const changes: VaultChange[] = [{ type: 'create', path: 'x.md' }];

    watchers[0]?.options.onChanges(changes);

    expect(sender.sent).toEqual([[VAULT_CHANNELS.changed, changes]]);
  });

  it('stops watching when another vault opens or the window closes', async () => {
    const { invoke, watchers, destroy } = setup();
    await invoke(VAULT_CHANNELS.open, root);
    await invoke(VAULT_CHANNELS.open, root);
    expect(watchers[0]?.close).toHaveBeenCalledOnce();

    destroy();
    await vi.waitFor(() => expect(watchers[1]?.close).toHaveBeenCalledOnce());
    await expect(invoke(VAULT_CHANNELS.call, 'read', ['Notiz.md'])).rejects.toThrow(
      'Kein Vault geöffnet.',
    );
  });

  it('hands out a vault for resource URLs only while it is open', async () => {
    const { invoke, bridge, destroy } = setup();
    const open = async () => {
      const info = (await invoke(VAULT_CHANNELS.open, root)) as VaultInfo;
      return parseResourceUrl(info.resourceBase!)!.vaultId;
    };
    const first = await open();
    expect(bridge.vaultFor(first)?.root).toBe(root);

    const second = await open();
    expect(second).not.toBe(first);
    expect(bridge.vaultFor(first)).toBeNull();
    expect(bridge.vaultFor(second)?.root).toBe(root);

    destroy();
    expect(bridge.vaultFor(second)).toBeNull();
  });

  it('removes its handlers and watchers on close', async () => {
    const { invoke, handlers, watchers, bridge } = setup();
    await invoke(VAULT_CHANNELS.open, root);
    await bridge.close();
    expect(handlers.size).toBe(0);
    expect(watchers[0]?.close).toHaveBeenCalledOnce();
  });
});

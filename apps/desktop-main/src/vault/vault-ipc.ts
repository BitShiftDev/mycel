import {
  isExecutableFile,
  isVaultMethod,
  resourceBaseUrl,
  VAULT_CHANNELS,
  type VaultChange,
  type VaultInfo,
  type VaultOpenMode,
} from '@mycel/core';
import { randomUUID } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import { hostname } from 'node:os';
import path from 'node:path';
import type { CreationTimes } from './creation-times';
import { FsVaultAdapter } from './fs-vault-adapter';
import { isInside } from './is-inside';
import { withFolderState } from './recent-folders';
import { isRecentVault, type RecentVaults } from './recent-vaults';
import { watchVault, type VaultWatch, type WatchVaultOptions } from './vault-watcher';

/** Der Teil von `WebContents`, den die Vault-Brücke braucht. */
export interface VaultIpcSender {
  readonly id: number;
  send(channel: string, ...args: unknown[]): void;
  isDestroyed(): boolean;
  once(event: 'destroyed', listener: () => void): unknown;
}

/** Der Teil von `ipcMain`, den die Vault-Brücke braucht. */
export interface VaultIpcMain {
  handle(
    channel: string,
    listener: (event: { readonly sender: VaultIpcSender }, ...args: unknown[]) => unknown,
  ): void;
  removeHandler(channel: string): void;
}

export interface VaultIpcOptions {
  readonly ipcMain: VaultIpcMain;
  /** Lässt den Nutzer einen Vault-Ordner wählen; `null`, wenn er abbricht. */
  readonly chooseFolder: (sender: VaultIpcSender, mode: VaultOpenMode) => Promise<string | null>;
  /** Papierkorb des Systems, in Electron `shell.trashItem`. */
  readonly trash: (absolutePath: string) => Promise<void>;
  /** Zeigt eine Datei im Dateimanager des Systems, in Electron `shell.showItemInFolder`. */
  readonly reveal: (absolutePath: string) => void;
  /**
   * Öffnet eine Datei mit dem Standardprogramm des Systems, in Electron `shell.openPath`: leerer
   * Text bei Erfolg, sonst der Grund.
   */
  readonly openInSystem: (absolutePath: string) => Promise<string>;
  /** Austauschbar für Tests; Standard ist `@parcel/watcher`. */
  readonly watch?: (root: string, options: WatchVaultOptions) => Promise<VaultWatch>;
  readonly onWatchError?: (error: Error) => void;
  /** Merkt die geöffneten Vaults fürs nächste Mal (Bauplan 9.1, Punkt 8). */
  readonly recent?: RecentVaults;
  /** Hält fest, wann Dateien entstanden sind; ohne sie beginnt die Zeit mit jedem Speichern neu. */
  readonly creationTimes?: CreationTimes;
  /** Name des Rechners; Standard ist der Hostname. */
  readonly device?: string;
}

export interface VaultIpc {
  /** Der offene Vault zur Kennung aus einer Ressourcen-URL; für das eigene Protokoll. */
  vaultFor(resourceId: string): FsVaultAdapter | null;
  /** Der offene Vault eines Fensters; für den Sync. */
  vaultOf(senderId: number): FsVaultAdapter | null;
  close(): Promise<void>;
}

interface VaultSession {
  /** Zufällige Kennung in den Ressourcen-URLs, neu bei jedem Öffnen. */
  readonly resourceId: string;
  readonly adapter: FsVaultAdapter;
  readonly watch: VaultWatch;
}

/**
 * Brücke zwischen Renderer und Dateisystem (Bauplan 4.1, Regel 6): Jedes Fenster öffnet höchstens
 * einen Vault, liest und schreibt ihn über {@link FsVaultAdapter} und bekommt Änderungen auf der
 * Festplatte als `VAULT_CHANNELS.changed` zugeschickt. Schließt sich das Fenster, endet die
 * Beobachtung.
 */
export function registerVaultIpc(options: VaultIpcOptions): VaultIpc {
  const { ipcMain } = options;
  const watch = options.watch ?? watchVault;
  const sessions = new Map<number, VaultSession>();
  const tracked = new Set<number>();

  async function closeSession(senderId: number): Promise<void> {
    const session = sessions.get(senderId);
    sessions.delete(senderId);
    await session?.watch.close();
  }

  async function open(sender: VaultIpcSender, folder: unknown): Promise<VaultInfo> {
    if (typeof folder !== 'string') throw new Error('Der Pfad muss ein Text sein.');
    const root = path.resolve(folder);
    const entry = await stat(root).catch(() => null);
    if (!entry?.isDirectory()) throw new Error(`Ordner "${root}" existiert nicht.`);

    await closeSession(sender.id);
    const adapter = new FsVaultAdapter(root, {
      trash: options.trash,
      creationTimes: options.creationTimes,
    });
    const session: VaultSession = {
      resourceId: randomUUID(),
      adapter,
      watch: await watch(root, {
        onChanges: (changes: VaultChange[]) => {
          if (!sender.isDestroyed()) sender.send(VAULT_CHANNELS.changed, changes);
        },
        onError: options.onWatchError,
      }),
    };
    sessions.set(sender.id, session);

    if (!tracked.has(sender.id)) {
      tracked.add(sender.id);
      sender.once('destroyed', () => {
        tracked.delete(sender.id);
        void closeSession(sender.id);
      });
    }
    const resourceBase = resourceBaseUrl(session.resourceId);
    const name = path.basename(root);
    // Ein Fehler beim Merken darf das Öffnen nicht verhindern.
    await options.recent?.add(root, name).catch((error: unknown) => {
      console.error('Liste der zuletzt geöffneten Vaults ließ sich nicht schreiben:', error);
    });
    return { root, name, resourceBase, device: options.device ?? hostname() };
  }

  async function call(sender: VaultIpcSender, method: unknown, args: unknown): Promise<unknown> {
    const session = sessions.get(sender.id);
    if (!session) throw new Error('Kein Vault geöffnet.');
    if (!isVaultMethod(method)) throw new Error(`Unbekannte Vault-Methode "${String(method)}".`);
    if (!Array.isArray(args)) throw new Error('Argumente müssen eine Liste sein.');
    const fn = session.adapter[method] as (...params: unknown[]) => Promise<unknown>;
    return fn.apply(session.adapter, args);
  }

  /** Zeigt einen Eintrag des offenen Vaults im Dateimanager; Pfade außerhalb lehnt `resolve` ab. */
  async function reveal(sender: VaultIpcSender, vaultPath: unknown): Promise<void> {
    const session = sessions.get(sender.id);
    if (!session) throw new Error('Kein Vault geöffnet.');
    if (typeof vaultPath !== 'string') throw new Error('Der Pfad muss ein Text sein.');
    if (!(await session.adapter.stat(vaultPath))) throw new Error(`"${vaultPath}" fehlt.`);
    options.reveal(session.adapter.resolve(vaultPath));
  }

  /**
   * Öffnet eine Datei des offenen Vaults mit dem Standardprogramm. Der Pfad kommt vom Renderer und
   * damit potenziell aus fremdem Plugin-Code: `resolve` lehnt alles außerhalb des Vaults ab,
   * Ordner gehören zu {@link reveal}, und Programme oder Skripte startet ein Klick nie.
   */
  async function openInSystem(sender: VaultIpcSender, vaultPath: unknown): Promise<void> {
    const session = sessions.get(sender.id);
    if (!session) throw new Error('Kein Vault geöffnet.');
    if (typeof vaultPath !== 'string') throw new Error('Der Pfad muss ein Text sein.');
    const { adapter } = session;
    const entry = await adapter.stat(vaultPath);
    if (!entry) throw new Error(`"${vaultPath}" fehlt.`);
    if (entry.type !== 'file') {
      throw new Error(`"${vaultPath}" ist ein Ordner; „Im Dateimanager zeigen“ öffnet ihn.`);
    }
    // Wie beim eigenen Protokoll: Ein Link darf nicht aus dem Vault hinaus zeigen, und auch sein
    // Ziel darf kein Programm sein (`Bericht.docx` → `setup.exe`).
    const [root, target] = await Promise.all([
      realpath(adapter.root),
      realpath(adapter.resolve(vaultPath)),
    ]);
    if (!isInside(root, target)) throw new Error(`"${vaultPath}" führt aus dem Vault heraus.`);
    if (
      isExecutableFile(adapter.toVaultPath(adapter.resolve(vaultPath))) ||
      isExecutableFile(target.split(path.sep).join('/'))
    ) {
      throw new Error(
        `"${vaultPath}" ist ein Programm oder Skript. Mycel startet so etwas nicht per Klick; ` +
          'über „Im Dateimanager zeigen“ lässt es sich bewusst starten.',
      );
    }
    // Ohne Endung ordnen macOS und manche Linux-Desktops ausführbare Dateien dem Terminal zu und
    // starten sie (`notiz` mit Ausführungsrecht). Unter Windows entscheidet nur die Endung.
    const name = path.basename(target);
    if (
      process.platform !== 'win32' &&
      name.lastIndexOf('.') <= 0 &&
      ((await stat(target)).mode & 0o111) !== 0
    ) {
      throw new Error(
        `"${vaultPath}" ist ausführbar und hat keine Endung. Mycel startet so etwas nicht per ` +
          'Klick; über „Im Dateimanager zeigen“ lässt es sich bewusst öffnen.',
      );
    }
    const failure = await options.openInSystem(target);
    if (failure) {
      throw new Error(
        `"${vaultPath}" ließ sich nicht mit dem Standardprogramm öffnen (${failure}). ` +
          'Ist für dieses Format ein Programm im System eingerichtet?',
      );
    }
  }

  ipcMain.handle(VAULT_CHANNELS.choose, (event, mode) =>
    options.chooseFolder(event.sender, mode === 'create' ? 'create' : 'open'),
  );
  ipcMain.handle(VAULT_CHANNELS.open, (event, folder) => open(event.sender, folder));
  ipcMain.handle(VAULT_CHANNELS.call, (event, method, args) => call(event.sender, method, args));
  ipcMain.handle(VAULT_CHANNELS.reveal, (event, vaultPath) => reveal(event.sender, vaultPath));
  ipcMain.handle(VAULT_CHANNELS.openInSystem, (event, vaultPath) =>
    openInSystem(event.sender, vaultPath),
  );
  // `exists` kommt nur hier dazu und wird nie gespeichert (siehe `RecentVault.exists`).
  ipcMain.handle(VAULT_CHANNELS.recent, async () =>
    withFolderState((await options.recent?.list()) ?? []),
  );
  ipcMain.handle(VAULT_CHANNELS.forgetRecent, async (_event, vaultPath) => {
    if (typeof vaultPath === 'string') await options.recent?.forget(vaultPath);
  });
  ipcMain.handle(VAULT_CHANNELS.restoreRecent, async (_event, entry) => {
    // Vom Renderer kommt nur Text; was keinem Eintrag gleicht, wird übergangen.
    if (isRecentVault(entry)) {
      await options.recent?.restore({
        path: entry.path,
        name: entry.name,
        openedAt: entry.openedAt,
      });
    }
  });

  return {
    vaultFor(resourceId) {
      for (const session of sessions.values()) {
        if (session.resourceId === resourceId) return session.adapter;
      }
      return null;
    },
    vaultOf: (senderId) => sessions.get(senderId)?.adapter ?? null,
    async close() {
      ipcMain.removeHandler(VAULT_CHANNELS.choose);
      ipcMain.removeHandler(VAULT_CHANNELS.open);
      ipcMain.removeHandler(VAULT_CHANNELS.call);
      ipcMain.removeHandler(VAULT_CHANNELS.reveal);
      ipcMain.removeHandler(VAULT_CHANNELS.openInSystem);
      ipcMain.removeHandler(VAULT_CHANNELS.recent);
      ipcMain.removeHandler(VAULT_CHANNELS.forgetRecent);
      ipcMain.removeHandler(VAULT_CHANNELS.restoreRecent);
      await Promise.all([...sessions.keys()].map(closeSession));
    },
  };
}

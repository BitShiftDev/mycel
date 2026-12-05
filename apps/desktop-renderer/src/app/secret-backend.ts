import type { ModuleRequire, SecretBackend } from '@mycel/compat-obsidian';
import { SECRET_CHANNELS, type SecretSnapshot, type SecretWrite } from '@mycel/core';

interface Invoker {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
}

function ipcRenderer(nativeRequire: ModuleRequire): Invoker | null {
  try {
    return (nativeRequire('electron') as { ipcRenderer?: Invoker }).ipcRenderer ?? null;
  } catch {
    return null;
  }
}

/**
 * `app.secretStorage` über den Main-Prozess (Bauplan 6.4). Plugins lesen synchron, deshalb liegen
 * die Werte nach {@link load} im Speicher; Änderungen gehen im Hintergrund an den Schlüsselbund.
 */
export class IpcSecretBackend implements SecretBackend {
  private readonly secrets = new Map<string, string>();
  private persistent = true;
  private warned = false;
  private readonly ipc: Invoker | null;

  constructor(
    nativeRequire: ModuleRequire,
    private readonly vault: string,
    /** Zeigt dem Nutzer eine Meldung. */
    private readonly warn: (message: string) => void,
  ) {
    this.ipc = ipcRenderer(nativeRequire);
    this.persistent = this.ipc !== null;
  }

  async load(): Promise<void> {
    if (!this.ipc) return;
    const snapshot = (await this.ipc.invoke(SECRET_CHANNELS.load, this.vault)) as SecretSnapshot;
    this.persistent = snapshot.persistent;
    // Was während des Ladens schon gesetzt wurde, ist neuer.
    for (const [id, value] of Object.entries(snapshot.secrets)) {
      if (!this.secrets.has(id)) this.secrets.set(id, value);
    }
  }

  get(id: string): string | null {
    return this.secrets.get(id) ?? null;
  }

  set(id: string, value: string | null): void {
    if (value === null) this.secrets.delete(id);
    else this.secrets.set(id, value);
    if (!this.persistent || !this.ipc) {
      if (this.warned || value === null) return;
      this.warned = true;
      this.warn(
        'Kein Schlüsselbund gefunden: Geheimnisse gelten nur, bis Mycel beendet wird. ' +
          'Unter Linux hilft ein Schlüsselbund wie GNOME Keyring oder KWallet.',
      );
      return;
    }
    const write: SecretWrite = { vault: this.vault, id, value };
    this.ipc.invoke(SECRET_CHANNELS.set, write).catch((error: unknown) => {
      console.error(`Geheimnis "${id}" konnte nicht gespeichert werden:`, error);
      this.warn(`Das Geheimnis „${id}“ ließ sich nicht speichern.`);
    });
  }

  ids(): string[] {
    return [...this.secrets.keys()];
  }
}

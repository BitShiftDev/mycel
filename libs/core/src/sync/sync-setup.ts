import type { IpcInvoke } from '../vault/ipc-vault-adapter';

/** Wie weit ein Vault eingerichtet ist. */
export interface SyncSetupStatus {
  /**
   * `none`: kein Git-Repository; `unlinked`: Repository ohne Server; `linked`: eingerichtet.
   */
  readonly repository: 'none' | 'unlinked' | 'linked';
  /** Der Vault nutzt die Anmeldung bei GitHub in Mycel statt der von Git. */
  readonly usesGitHubLogin: boolean;
  readonly isSignedIn: boolean;
}

/** Was unter einer Adresse zu finden ist. */
export type SyncProbe =
  | {
      readonly status: 'ready';
      readonly address: string;
      /** Branch, den die Geräte teilen; `null` in einem leeren Repository. */
      readonly branch: string | null;
    }
  /** Zuerst bei GitHub anmelden, dann noch einmal prüfen. */
  | { readonly status: 'login' }
  /** Angemeldet, aber Mycel darf das Repository nicht sehen, oder es gibt es nicht. */
  | { readonly status: 'access'; readonly repo: string; readonly grantUrl: string };

/** Code, den der Nutzer im Browser eingibt. */
export interface GitHubDeviceCode {
  readonly userCode: string;
  readonly verificationUrl: string;
}

/** Verbindet den offenen Vault mit einem Repository. */
export interface VaultSyncSetup {
  status(): Promise<SyncSetupStatus>;
  /** Sieht nach, ohne am Vault etwas zu ändern. */
  probe(address: string): Promise<SyncProbe>;
  /** Verbindet mit der zuletzt geprüften Adresse. Dateien des Vaults bleiben, wie sie sind. */
  connect(address: string): Promise<void>;
  startLogin(): Promise<GitHubDeviceCode>;
  /** Wartet auf die Bestätigung im Browser; `false`, wenn {@link cancelLogin} sie abbricht. */
  finishLogin(): Promise<boolean>;
  cancelLogin(): Promise<void>;
  /** Vergisst die Anmeldung auf diesem Rechner, für alle Vaults. */
  logout(): Promise<void>;
}

export const SYNC_SETUP_CHANNELS = {
  status: 'mycel:sync-setup:status',
  probe: 'mycel:sync-setup:probe',
  connect: 'mycel:sync-setup:connect',
  startLogin: 'mycel:sync-setup:start-login',
  finishLogin: 'mycel:sync-setup:finish-login',
  cancelLogin: 'mycel:sync-setup:cancel-login',
  logout: 'mycel:sync-setup:logout',
} as const satisfies Record<keyof VaultSyncSetup, string>;

/** {@link VaultSyncSetup} für den Renderer; die Arbeit macht der Main-Prozess. */
export class IpcVaultSyncSetup implements VaultSyncSetup {
  constructor(private readonly invoke: IpcInvoke) {}

  status(): Promise<SyncSetupStatus> {
    return this.invoke(SYNC_SETUP_CHANNELS.status) as Promise<SyncSetupStatus>;
  }

  probe(address: string): Promise<SyncProbe> {
    return this.invoke(SYNC_SETUP_CHANNELS.probe, address) as Promise<SyncProbe>;
  }

  connect(address: string): Promise<void> {
    return this.invoke(SYNC_SETUP_CHANNELS.connect, address) as Promise<void>;
  }

  startLogin(): Promise<GitHubDeviceCode> {
    return this.invoke(SYNC_SETUP_CHANNELS.startLogin) as Promise<GitHubDeviceCode>;
  }

  finishLogin(): Promise<boolean> {
    return this.invoke(SYNC_SETUP_CHANNELS.finishLogin) as Promise<boolean>;
  }

  cancelLogin(): Promise<void> {
    return this.invoke(SYNC_SETUP_CHANNELS.cancelLogin) as Promise<void>;
  }

  logout(): Promise<void> {
    return this.invoke(SYNC_SETUP_CHANNELS.logout) as Promise<void>;
  }
}

import { showNotice, type Workbench } from '@mycel/api-v2';
import {
  describeError,
  IpcVaultSyncSetup,
  type IpcInvoke,
  type SyncSetupStatus,
} from '@mycel/core';
import { openSyncSetup, signInToGitHub } from './sync-setup-dialog';

/** Was sich an der Einrichtung eines Vaults ansehen und ändern lässt. */
export interface SyncSetupActions {
  status(): Promise<SyncSetupStatus>;
  /** Öffnet den Assistenten; `true`, wenn der Vault danach verbunden ist. */
  connect(): Promise<boolean>;
  signIn(): Promise<boolean>;
  signOut(): Promise<void>;
}

export interface SyncSetupHost {
  readonly workbench: Pick<Workbench, 'document' | 'keymap'>;
  readonly vaultName: string;
  readonly invoke: IpcInvoke;
  /** Der Vault ist jetzt mit dieser Adresse verbunden. */
  readonly onConnected: (address: string) => void;
}

/**
 * Lädt erst nach, wenn jemand die Einrichtung öffnet: Man braucht sie selten, und das Startbundle
 * hat keinen Platz dafür.
 */
export function createSyncSetupActions(host: SyncSetupHost): SyncSetupActions {
  const { workbench } = host;
  const setup = new IpcVaultSyncSetup(host.invoke);
  return {
    status: () => setup.status(),
    connect: async () => {
      const address = await openSyncSetup(workbench, setup, host.vaultName);
      if (address !== null) host.onConnected(address);
      return address !== null;
    },
    signIn: () => signInToGitHub(workbench, setup),
    signOut: () =>
      setup
        .logout()
        .catch((error: unknown) => void showNotice(workbench.document, describeError(error))),
  };
}

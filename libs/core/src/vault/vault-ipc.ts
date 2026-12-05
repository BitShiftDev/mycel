import type { VaultAdapter } from './vault-adapter';

/**
 * IPC-Vertrag zwischen Renderer und Main-Prozess für den Vault-Zugriff (Bauplan 4.1, Regel 6).
 * Beide Seiten importieren diese Namen, damit sich Kanäle und Methoden nicht auseinanderleben.
 */
export const VAULT_CHANNELS = {
  /** Renderer → Main: Vault öffnen; ohne Pfad zeigt der Main-Prozess einen Ordnerdialog. */
  open: 'mycel:vault:open',
  /** Renderer → Main: eine Methode des {@link VaultAdapter} aufrufen. */
  call: 'mycel:vault:call',
  /** Main → Renderer: Änderungen auf der Festplatte, gesammelt als {@link VaultChange}[]. */
  changed: 'mycel:vault:changed',
} as const;

/** Methoden des {@link VaultAdapter}, die über IPC erreichbar sind. */
export const VAULT_METHODS = [
  'read',
  'readBinary',
  'write',
  'writeBinary',
  'stat',
  'list',
  'mkdir',
  'rename',
  'trash',
] as const satisfies readonly (keyof VaultAdapter)[];

export type VaultMethod = (typeof VAULT_METHODS)[number];

export function isVaultMethod(name: unknown): name is VaultMethod {
  return typeof name === 'string' && (VAULT_METHODS as readonly string[]).includes(name);
}

/** Der geöffnete Vault, wie ihn der Main-Prozess meldet. */
export interface VaultInfo {
  /** Absoluter Pfad des Vault-Ordners auf der Festplatte. */
  readonly root: string;
  /** Ordnername, zugleich der angezeigte Vault-Name. */
  readonly name: string;
  /**
   * Anfang der Ressourcen-URLs dieses Vaults (siehe `resourceUrl`); fehlt ohne Main-Prozess,
   * etwa in Unit-Tests.
   */
  readonly resourceBase?: string;
}

/**
 * Eine Änderung im Vault, die nicht unbedingt von der App selbst stammt (Bauplan 5: Dateien
 * beobachten). Umbenennungen kommen als `delete` plus `create`, weil das Dateisystem sie so meldet.
 */
export interface VaultChange {
  readonly type: 'create' | 'update' | 'delete';
  /** Vault-relativer, normalisierter Pfad. */
  readonly path: string;
}

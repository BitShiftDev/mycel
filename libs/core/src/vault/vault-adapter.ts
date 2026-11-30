/** Metadaten eines Eintrags im Vault. Zeiten in Millisekunden seit Epoche. */
export interface VaultEntryStat {
  readonly type: 'file' | 'folder';
  readonly size: number;
  readonly ctime: number;
  readonly mtime: number;
}

/**
 * Zugriff auf die Dateien eines Vaults. Alle Pfade sind vault-relativ und normalisiert
 * (siehe `normalizePath`). Die Desktop-Implementierung liegt im Main-Prozess.
 */
export interface VaultAdapter {
  read(path: string): Promise<string>;
  readBinary(path: string): Promise<ArrayBuffer>;
  write(path: string, data: string): Promise<void>;
  writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  stat(path: string): Promise<VaultEntryStat | null>;
  list(folder: string): Promise<{ readonly files: string[]; readonly folders: string[] }>;
  mkdir(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  /** Verschiebt in den Papierkorb des Systems, nicht endgültig löschen. */
  trash(path: string): Promise<void>;
}

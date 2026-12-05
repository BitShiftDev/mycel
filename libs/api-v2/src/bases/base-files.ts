import type { Vault, VaultFile, VaultFolder } from '@mycel/core';

/** Eine neue Base zeigt die Notizen des Vaults mit Name, Ordner und Änderungsdatum. */
const NEW_BASE = `filters: file.ext == "md"
views:
  - type: table
    name: Tabelle
    order:
      - file.name
      - file.folder
      - file.mtime
    sort:
      - property: file.mtime
        direction: DESC
`;

/** Legt eine Base mit freiem Namen im Ordner an. */
export function createBaseFile(vault: Vault, folder: VaultFolder = vault.root): Promise<VaultFile> {
  const prefix = folder.isRoot() ? '' : `${folder.path}/`;
  let path = `${prefix}Unbenannt.base`;
  for (let number = 1; vault.getEntry(path); number++) {
    path = `${prefix}Unbenannt ${number}.base`;
  }
  return vault.create(path, NEW_BASE);
}

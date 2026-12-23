import type { Vault, VaultFile, VaultFolder } from '@mycel/core';
import { t } from '@mycel/i18n';

/** Eine neue Base zeigt die Notizen des Vaults mit Name, Ordner und Änderungsdatum. */
const newBase = () => `filters: file.ext == "md"
views:
  - type: table
    name: ${t('bases.table')}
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
  const name = t('fileActions.untitled');
  let path = `${prefix}${name}.base`;
  for (let number = 1; vault.getEntry(path); number++) {
    path = `${prefix}${name} ${number}.base`;
  }
  return vault.create(path, newBase());
}

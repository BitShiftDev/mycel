import type { Vault, VaultConfig } from '@mycel/core';

/** Einstellungsdatei der Anhänge: `.mycel/attachments.json`. */
export const ATTACHMENTS_CONFIG_ID = 'attachments';
/** Neben der Notiz, solange nichts anderes eingestellt ist. */
export const DEFAULT_ATTACHMENT_FOLDER = './';

/**
 * Eingestellter Ordner für Anhänge: der aus Mycel, sonst der aus Obsidians `app.json`. Die
 * Schreibweise ist dieselbe wie dort (`./` neben der Notiz, `./Bilder` darunter, sonst ab dem
 * Stamm), dazu kommen die Platzhalter aus {@link attachmentFolder}.
 */
export function attachmentFolderSetting(config: VaultConfig): string {
  const own = config.pluginOptions(ATTACHMENTS_CONFIG_ID)['folder'];
  if (typeof own === 'string' && own.trim() !== '') return own.trim();
  const shared = config.get('attachmentFolderPath');
  return typeof shared === 'string' && shared !== '' ? shared : DEFAULT_ATTACHMENT_FOLDER;
}

/**
 * Ordner für die Anhänge einer Notiz, leer für den Stamm des Vaults. `{1}`, `{2}` … stehen für die
 * Ordner, in denen die Notiz liegt, vom Stamm aus: `images/{1}/{2}` ergibt für
 * `1. Semester/Mathe/Vorlesungen/Notiz.md` den Ordner `images/1. Semester/Mathe`. Liegt die Notiz
 * weniger tief, fällt die Stufe weg.
 */
export function attachmentFolder(setting: string, notePath: string): string {
  const parents = notePath.split('/').slice(0, -1);
  const own = setting.trim();
  const isRelative = own === '.' || own.startsWith('./');
  const segments = own
    .split('/')
    .map((segment) =>
      segment
        .replace(/\{([1-9])\}/g, (_, level: string) => parents[Number(level) - 1] ?? '')
        .trim(),
    )
    // `..` führte aus dem Vault hinaus.
    .filter((segment) => segment !== '' && segment !== '.' && segment !== '..');
  return [...(isRelative ? parents : []), ...segments].join('/');
}

/**
 * Freier Pfad für einen Anhang. Der Name ist im ganzen Vault einmalig, damit `![[Bild.png]]` ohne
 * Pfad genügt und beim Verschieben gültig bleibt. `suffix` ist die Endung samt Punkt.
 */
export function availableAttachmentPath(
  vault: Vault,
  folder: string,
  base: string,
  suffix: string,
): string {
  const taken = new Set(vault.files().map((file) => file.name.toLowerCase()));
  let name = `${base}${suffix}`;
  for (let number = 1; taken.has(name.toLowerCase()); number++) {
    name = `${base} ${number}${suffix}`;
  }
  return folder === '' ? name : `${folder}/${name}`;
}

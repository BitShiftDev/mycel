import { mkdir, readdir, rename } from 'node:fs/promises';
import path from 'node:path';

/** Ordner im Vault für Gelöschtes. Android hat keinen Papierkorb, den jede App füllen darf. */
export const TRASH_FOLDER = '.trash';

/** Verschiebt eine Datei oder einen Ordner in den Papierkorb des Vaults, ohne dort etwas zu ersetzen. */
export async function moveToTrash(root: string, target: string): Promise<void> {
  const folder = path.join(root, TRASH_FOLDER);
  await mkdir(folder, { recursive: true });
  const taken = new Set((await readdir(folder)).map((name) => name.toLowerCase()));
  const { name, ext } = path.parse(target);
  let free = name + ext;
  for (let count = 2; taken.has(free.toLowerCase()); count++) free = `${name} ${count}${ext}`;
  await rename(target, path.join(folder, free));
}

import type { Vault } from '@mycel/core';
import {
  parseCanvas,
  renameCanvasFiles,
  serializeCanvas,
  type CanvasDocument,
} from '@mycel/core/canvas';

/** Schreibt neue Pfade in alle geschlossenen Canvas-Dateien, die die alten nennen. */
export async function renameInCanvasFiles(
  vault: Vault,
  renames: ReadonlyMap<string, string>,
  isOpen: (path: string) => boolean,
): Promise<void> {
  for (const file of vault.files()) {
    if (file.extension.toLowerCase() !== 'canvas' || isOpen(file.path)) continue;
    if (renamed(await vault.read(file), renames) === null) continue;
    await vault.process(file, (data) => {
      const next = renamed(data, renames);
      return next ? serializeCanvas(next) : data;
    });
  }
}

/** Das geänderte Canvas; `null`, wenn nichts zu ändern ist oder die Datei kein Canvas ist. */
function renamed(text: string, renames: ReadonlyMap<string, string>): CanvasDocument | null {
  let canvas: CanvasDocument;
  try {
    canvas = parseCanvas(text);
  } catch {
    return null;
  }
  const next = renameCanvasFiles(canvas, renames);
  return next === canvas ? null : next;
}

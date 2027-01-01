import { parseTitleBarColors, type TitleBarColors } from '@mycel/core';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Die zuletzt gemeldeten Farben der Fensterknöpfe als `window-colors.json` im Profil der App. Das
 * Fenster geht damit schon in den Farben des Themes auf, bevor der Renderer sie melden kann.
 */
export class WindowColorsFile {
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  /** `null`, wenn es die Datei noch nicht gibt oder sie beschädigt ist. */
  async load(): Promise<TitleBarColors | null> {
    try {
      return parseTitleBarColors(JSON.parse(await readFile(this.filePath, 'utf8')));
    } catch {
      return null;
    }
  }

  /** Schreibt über eine Hilfsdatei, damit ein Absturz keine halbe Datei zurücklässt. */
  save(colors: TitleBarColors): Promise<void> {
    this.queue = this.queue.then(async () => {
      try {
        await mkdir(path.dirname(this.filePath), { recursive: true });
        const temporary = `${this.filePath}.tmp`;
        await writeFile(temporary, JSON.stringify(colors), 'utf8');
        await rename(temporary, this.filePath);
      } catch (error) {
        console.error('Farben des Fensters nicht gespeichert:', error);
      }
    });
    return this.queue;
  }
}

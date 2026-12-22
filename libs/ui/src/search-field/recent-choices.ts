import { Service } from '@angular/core';

const MAX_FILES = 50;
const MAX_COMMANDS = 20;

function moveToFront(list: string[], value: string, limit: number): void {
  const index = list.indexOf(value);
  if (index >= 0) list.splice(index, 1);
  list.unshift(value);
  list.length = Math.min(list.length, limit);
}

/**
 * Zuletzt geöffnete Dateien und zuletzt genutzte Befehle, neueste zuerst, solange der Vault offen
 * ist. Quick Switcher, Befehlspalette und das gemeinsame Suchfeld nutzen dieselben Listen.
 */
@Service()
export class RecentChoices {
  readonly files: string[] = [];
  readonly commands: string[] = [];

  addFile(path: string): void {
    moveToFront(this.files, path, MAX_FILES);
  }

  renameFile(from: string, to: string): void {
    const index = this.files.indexOf(from);
    if (index >= 0) this.files[index] = to;
  }

  addCommand(id: string): void {
    moveToFront(this.commands, id, MAX_COMMANDS);
  }

  clear(): void {
    this.files.length = 0;
    this.commands.length = 0;
  }
}

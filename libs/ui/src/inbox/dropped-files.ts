/** Was beim Hineinziehen ankam: Dateien und wie viele Ordner dabei waren. */
export interface DroppedFiles {
  readonly files: readonly File[];
  readonly folders: number;
}

export function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') ?? false;
}

/** Muss noch im Ereignis laufen; danach gibt der Browser die Dateien nicht mehr heraus. */
export function droppedFiles(event: DragEvent): DroppedFiles {
  const items = [...(event.dataTransfer?.items ?? [])].filter(({ kind }) => kind === 'file');
  if (items.length === 0) return { files: [...(event.dataTransfer?.files ?? [])], folders: 0 };
  const files: File[] = [];
  let folders = 0;
  for (const item of items) {
    // Einen Ordner reicht der Browser als Datei weiter, die sich nicht lesen lässt.
    if (item.webkitGetAsEntry?.()?.isDirectory) {
      folders++;
      continue;
    }
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return { files, folders };
}

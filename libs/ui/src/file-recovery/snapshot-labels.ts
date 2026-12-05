import moment from 'moment';

/** Zeitpunkt eines Snapshots, für heute und gestern ohne Datum. */
export function snapshotTime(time: number, now: number = Date.now()): string {
  const when = moment(time);
  const clock = when.format('HH:mm:ss');
  if (when.isSame(now, 'day')) return `Heute, ${clock}`;
  if (when.isSame(moment(now).subtract(1, 'day'), 'day')) return `Gestern, ${clock}`;
  return `${when.format('DD.MM.YYYY')}, ${clock}`;
}

/** Name ohne Ordner und, bei Notizen, ohne Endung. */
export function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
}

export function folderName(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '' : path.slice(0, index);
}

export function versionCount(count: number): string {
  return count === 1 ? '1 Version' : `${count} Versionen`;
}

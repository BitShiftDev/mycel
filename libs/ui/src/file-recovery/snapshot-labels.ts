import moment from 'moment';
import { formatDate, t } from '@mycel/i18n';

/** Zeitpunkt eines Snapshots, für heute und gestern ohne Datum. */
export function snapshotTime(time: number, now: number = Date.now()): string {
  const when = moment(time);
  const clock = formatDate(time, { timeStyle: 'medium' });
  if (when.isSame(now, 'day')) return t('fileRecovery.today', { time: clock });
  if (when.isSame(moment(now).subtract(1, 'day'), 'day'))
    return t('fileRecovery.yesterday', { time: clock });
  return t('fileRecovery.onDate', { date: formatDate(time, { dateStyle: 'medium' }), time: clock });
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
  return t('fileRecovery.versionCount', { count });
}

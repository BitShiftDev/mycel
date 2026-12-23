import { t } from '@mycel/i18n';

/** Erkennungsmerkmal eines Fehlers und der Satz, den der Nutzer dafür liest. */
interface KnownError {
  readonly test: (message: string, code: string | null) => boolean;
  /** Erst beim Aufruf, denn der Worker lädt dieses Modul, ohne dass er Texte hat. */
  readonly text: () => string;
}

const IPC_PREFIX = /^Error invoking remote method '[^']*':\s*/;
const ERROR_PREFIX = /^(?:[A-Za-z]*Error):\s*/;
/** Fehlercode von Node am Anfang der Meldung, etwa `ENOENT: no such file or directory, …`. */
const NODE_CODE = /^(E[A-Z0-9]{3,}):/;

const KNOWN: readonly KnownError[] = [
  {
    test: (message) => /failed to move item to trash|trashItem/i.test(message),
    text: () => t('errors.trashRefused'),
  },
  {
    test: (_, code) => code === 'ENOENT',
    text: () => t('errors.notFound'),
  },
  {
    test: (_, code) => code === 'EACCES' || code === 'EPERM',
    text: () => t('errors.noPermission'),
  },
  {
    test: (_, code) => code === 'EEXIST',
    text: () => t('errors.exists'),
  },
  {
    test: (_, code) => code === 'ENOTEMPTY',
    text: () => t('errors.folderNotEmpty'),
  },
  {
    test: (_, code) => code === 'ENOSPC',
    text: () => t('errors.diskFull'),
  },
  {
    test: (_, code) => code === 'EROFS',
    text: () => t('errors.diskReadOnly'),
  },
  {
    test: (_, code) => code === 'EBUSY',
    text: () => t('errors.busy'),
  },
  {
    test: (_, code) => code === 'ENAMETOOLONG',
    text: () => t('errors.nameTooLong'),
  },
  {
    test: (_, code) => code === 'EISDIR',
    text: () => t('errors.isFolder'),
  },
  {
    test: (_, code) => code === 'ENOTDIR',
    text: () => t('errors.notAFolder'),
  },
  {
    test: (_, code) => code === 'EMFILE' || code === 'ENFILE',
    text: () => t('errors.tooManyFiles'),
  },
  {
    test: (_, code) => code === 'EXDEV',
    text: () => t('errors.otherDisk'),
  },
];

function rawMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

/**
 * Macht aus einem Fehler einen Text für Hinweise und Banner (Leitlinie „Rückmeldung“: Fehler in
 * Klartext mit nächstem Schritt). Electron hängt an Fehler aus dem Main-Prozess die Zeile
 * „Error invoking remote method …“, Node meldet Dateifehler mit englischem Text und Code; beides
 * ist für Nutzer wertlos. Bekannte Fälle bekommen einen Satz in der Sprache der Oberfläche, alles
 * andere die Meldung ohne diese Hüllen. Der Original-Fehler gehört weiter in die Konsole.
 */
export function describeError(error: unknown): string {
  let message = rawMessage(error).trim().replace(IPC_PREFIX, '');
  while (ERROR_PREFIX.test(message)) message = message.replace(ERROR_PREFIX, '');
  const own =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : null;
  const code = own && /^E[A-Z0-9]{3,}$/.test(own) ? own : (NODE_CODE.exec(message)?.[1] ?? null);
  const known = KNOWN.find((entry) => entry.test(message, code));
  if (known) return known.text();
  return message === '' ? t('errors.unknown') : message;
}

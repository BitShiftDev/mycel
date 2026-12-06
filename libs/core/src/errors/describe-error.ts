/** Erkennungsmerkmal eines Fehlers und der Satz, den der Nutzer dafür liest. */
interface KnownError {
  readonly test: (message: string, code: string | null) => boolean;
  readonly text: string;
}

const IPC_PREFIX = /^Error invoking remote method '[^']*':\s*/;
const ERROR_PREFIX = /^(?:[A-Za-z]*Error):\s*/;
/** Fehlercode von Node am Anfang der Meldung, etwa `ENOENT: no such file or directory, …`. */
const NODE_CODE = /^(E[A-Z0-9]{3,}):/;

const KNOWN: readonly KnownError[] = [
  {
    test: (message) => /failed to move item to trash|trashItem/i.test(message),
    text: 'Der Papierkorb des Systems hat den Eintrag nicht angenommen, er bleibt unverändert. Auf Netzlaufwerken und manchen Systemen gibt es keinen Papierkorb; dann lässt er sich nur im Dateimanager entfernen.',
  },
  {
    test: (_, code) => code === 'ENOENT',
    text: 'Der Eintrag existiert nicht mehr, vielleicht wurde er außerhalb von Mycel verschoben oder gelöscht.',
  },
  {
    test: (_, code) => code === 'EACCES' || code === 'EPERM',
    text: 'Dafür fehlt die Berechtigung. Prüfen Sie die Zugriffsrechte der Datei oder des Ordners.',
  },
  {
    test: (_, code) => code === 'EEXIST',
    text: 'Am Ziel gibt es schon einen Eintrag mit diesem Namen.',
  },
  {
    test: (_, code) => code === 'ENOTEMPTY',
    text: 'Der Ordner ist nicht leer.',
  },
  {
    test: (_, code) => code === 'ENOSPC',
    text: 'Der Datenträger ist voll. Schaffen Sie Platz und versuchen Sie es erneut.',
  },
  {
    test: (_, code) => code === 'EROFS',
    text: 'Der Datenträger ist schreibgeschützt.',
  },
  {
    test: (_, code) => code === 'EBUSY',
    text: 'Ein anderes Programm verwendet den Eintrag gerade. Schließen Sie es und versuchen Sie es erneut.',
  },
  {
    test: (_, code) => code === 'ENAMETOOLONG',
    text: 'Der Name oder der Pfad ist zu lang.',
  },
  {
    test: (_, code) => code === 'EISDIR',
    text: 'Das ist ein Ordner, erwartet war eine Datei.',
  },
  {
    test: (_, code) => code === 'ENOTDIR',
    text: 'Ein Teil des Pfads ist kein Ordner.',
  },
  {
    test: (_, code) => code === 'EMFILE' || code === 'ENFILE',
    text: 'Zu viele Dateien sind gleichzeitig geöffnet. Schließen Sie einige Tabs und versuchen Sie es erneut.',
  },
  {
    test: (_, code) => code === 'EXDEV',
    text: 'Das Ziel liegt auf einem anderen Datenträger.',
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
 * ist für Nutzer wertlos. Bekannte Fälle bekommen einen deutschen Satz, alles andere die Meldung
 * ohne diese Hüllen. Der Original-Fehler gehört weiter in die Konsole.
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
  if (known) return known.text;
  return message === '' ? 'Ein unbekannter Fehler ist aufgetreten.' : message;
}

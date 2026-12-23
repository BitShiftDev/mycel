import { SYNC_OFFLINE } from '@mycel/core';

/** Ein gescheiterter Aufruf von Git, mit der Meldung für den Nutzer. */
export class GitError extends Error {
  /** Was Git selbst gesagt hat, für die Konsole und für Entscheidungen im Ablauf. */
  readonly output: string;

  constructor(message: string, output: string) {
    super(message);
    this.name = 'GitError';
    this.output = withoutCredentials(output);
  }
}

export const GIT_MISSING =
  'Mycel findet Git nicht. Installiere es von https://git-scm.com und starte Mycel danach neu.';

const LOCKED = /\.lock'?: File exists|another git process/i;

/** Git kam nicht weiter, weil eine Sperrdatei im Repository liegt. */
export function isLockError(error: unknown): error is GitError {
  return error instanceof GitError && LOCKED.test(error.output);
}

const KNOWN: readonly { readonly test: RegExp; readonly text: string }[] = [
  {
    test: /dubious ownership/i,
    text: 'Der Vault-Ordner gehört einem anderen Benutzer dieses Rechners. Git arbeitet darin erst, wenn du ihn mit „git config --global --add safe.directory <Ordner>“ freigibst.',
  },
  {
    test: /not a git repository/i,
    text: 'Dieser Vault ist noch mit keinem Git-Repository verbunden. Das geht unter „Einstellungen → Synchronisierung“.',
  },
  {
    test: /host key verification failed/i,
    text: 'Dieser Rechner kennt den Server noch nicht. Verbinde dich einmal im Terminal mit „git fetch“ und bestätige den Schlüssel des Servers.',
  },
  {
    test: /authentication failed|could not read (?:username|password)|terminal prompts disabled|permission denied \(|invalid username or|returned error: 40[13]|permission to .+ denied/i,
    text: 'Der Server hat die Anmeldung abgelehnt. Melde dich einmal im Terminal mit „git push“ oder mit einem Git-Programm an, Mycel nutzt dieselben Zugangsdaten; oder melde dich unter „Einstellungen → Synchronisierung“ neu an, falls du dich dort angemeldet hattest.',
  },
  {
    test: /repository not found|repository .+ not found|does not appear to be a git repository|returned error: 404/i,
    text: 'Das Repository auf dem Server wurde nicht gefunden. Prüfe die Adresse und ob dein Konto Zugriff hat.',
  },
  {
    test: /could not resolve host|failed to connect|couldn't connect|connection (?:timed out|refused|reset)|network is unreachable|no route to host|operation timed out|operation too slow|could not read from remote repository/i,
    text: SYNC_OFFLINE,
  },
  {
    test: /GH001|exceeds .*file size limit|file is too large/i,
    text: 'Der Server nimmt eine Datei nicht an, weil sie zu groß ist. Sie steckt in einem früheren Commit, den Mycel nicht ändert.',
  },
  {
    test: /GH006|GH013|protected branch|hook declined/i,
    text: 'Der Server nimmt Änderungen auf diesem Branch nicht an, etwa weil er geschützt ist.',
  },
  {
    test: /unrelated histories/i,
    text: 'Dieser Vault und das Repository auf dem Server haben keinen gemeinsamen Ausgangsstand. Mycel führt sie nicht von selbst zusammen.',
  },
  {
    test: LOCKED,
    text: 'Ein anderes Git-Programm arbeitet gerade in diesem Vault. Versuche es gleich noch einmal.',
  },
  {
    test: /failed to sign|gpg failed/i,
    text: 'Git konnte den Commit nicht signieren. Prüfe deinen Signaturschlüssel im Terminal mit „git commit“.',
  },
];

/** Zugangsdaten in einer Adresse gehören weder in Meldungen noch in die Konsole. */
export function withoutCredentials(text: string): string {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1');
}

/** Macht aus der Ausgabe von Git einen Satz mit nächstem Schritt. */
export function describeGitFailure(output: string): string {
  const known = KNOWN.find((entry) => entry.test.test(output));
  if (known) return known.text;
  const lines = withoutCredentials(output)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('hint:'));
  const reason = lines.find((line) => /^(?:fatal|error|remote):/.test(line)) ?? lines.at(-1);
  return `Git meldet: ${reason ?? 'unbekannter Fehler'}`;
}

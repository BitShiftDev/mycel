import { deviceKind, offlineMessage } from '@mycel/core';
import { t } from '@mycel/i18n';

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

export const gitMissing = () => t('git.missing');

const LOCKED = /\.lock'?: File exists|another git process/i;

/** Git kam nicht weiter, weil eine Sperrdatei im Repository liegt. */
export function isLockError(error: unknown): error is GitError {
  return error instanceof GitError && LOCKED.test(error.output);
}

const isMobile = () => deviceKind() !== 'desktop';

const KNOWN: readonly { readonly test: RegExp; readonly text: () => string }[] = [
  {
    test: /dubious ownership/i,
    text: () => t('git.otherOwner'),
  },
  {
    test: /not a git repository/i,
    text: () => t('git.noRepository'),
  },
  {
    // Android bringt kein SSH mit.
    test: /cannot run ssh/i,
    text: () => t('mobile.noSsh'),
  },
  {
    test: /host key verification failed/i,
    text: () => t('git.unknownHost'),
  },
  {
    test: /authentication failed|could not read (?:username|password)|terminal prompts disabled|permission denied \(|invalid username or|returned error: 40[13]|permission to .+ denied/i,
    text: () => t(isMobile() ? 'mobile.loginRefused' : 'git.loginRefused'),
  },
  {
    test: /repository not found|repository .+ not found|does not appear to be a git repository|returned error: 404/i,
    text: () => t('git.repositoryNotFound'),
  },
  {
    test: /could not resolve host|failed to connect|couldn't connect|connection (?:timed out|refused|reset)|network is unreachable|no route to host|operation timed out|operation too slow|could not read from remote repository/i,
    text: offlineMessage,
  },
  {
    test: /GH001|exceeds .*file size limit|file is too large/i,
    text: () => t('git.fileTooLarge'),
  },
  {
    test: /GH006|GH013|protected branch|hook declined/i,
    text: () => t('git.branchProtected'),
  },
  {
    test: /unrelated histories/i,
    text: () => t('git.unrelated'),
  },
  {
    test: LOCKED,
    text: () => t('git.locked'),
  },
  {
    test: /failed to sign|gpg failed/i,
    text: () => t('git.signingFailed'),
  },
];

/** Zugangsdaten in einer Adresse gehören weder in Meldungen noch in die Konsole. */
export function withoutCredentials(text: string): string {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1');
}

/** Macht aus der Ausgabe von Git einen Satz mit nächstem Schritt. */
export function describeGitFailure(output: string): string {
  const known = KNOWN.find((entry) => entry.test.test(output));
  if (known) return known.text();
  const lines = withoutCredentials(output)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('hint:'));
  const reason = lines.find((line) => /^(?:fatal|error|remote):/.test(line)) ?? lines.at(-1);
  return t('git.reported', { reason: reason ?? t('common.unknownError') });
}

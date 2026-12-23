import { t } from '@mycel/i18n';
import type { SyncStepOptions } from '@mycel/core';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { describeGitFailure, GitError, gitMissing } from './git-errors';

/** Ab hier rechnet `git merge-tree --write-tree` das Ergebnis aus, ohne Dateien anzufassen. */
const MIN_VERSION = [2, 38] as const;

/** So lange darf eine Übertragung dauern; danach gilt sie als hängengeblieben. */
export const NETWORK_TIMEOUT_MS = 15 * 60_000;

/** Einstellung in `.git/config`: Dieser Vault nutzt die Anmeldung bei GitHub in Mycel. */
export const GITHUB_LOGIN_SETTING = 'mycel.githubLogin';

/**
 * Einstellung in `.git/config`: Der Vault ist frisch verbunden, und der erste Abgleich darf ihn mit
 * dem Stand auf dem Server zusammenführen, obwohl beide keinen gemeinsamen Anfang haben.
 */
export const JOIN_SETTING = 'mycel.joinHistories';

/** Variablen, die Git in ein anderes Repository oder einen anderen Index lenken würden. */
const REDIRECTING = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
];

export interface GitCall {
  readonly input?: string | Uint8Array;
  readonly env?: Readonly<Record<string, string>>;
  /** Exit-Codes, die kein Fehler sind; Standard ist nur 0. */
  readonly okCodes?: readonly number[];
  readonly timeout?: number;
}

export interface GitResult {
  readonly code: number;
  readonly stdout: Buffer;
  readonly stderr: string;
}

/**
 * Pfad zu Git. Windows sucht ein Programm ohne Pfad zuerst im Arbeitsordner; ein fremder Vault mit
 * einer eigenen `git.exe` darin bekäme sie damit ausgeführt. Deshalb zählen nur Ordner aus `PATH`.
 */
export function findGit(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  exists: (file: string) => boolean = existsSync,
): string {
  if (platform !== 'win32') return 'git';
  const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH');
  const folders = (key ? (env[key] ?? '') : '')
    .split(';')
    .map((folder) => folder.trim().replace(/^"|"$/g, ''))
    .filter((folder) => path.win32.isAbsolute(folder));
  const programs = env['ProgramFiles'] ?? 'C:\\Program Files';
  const candidates = [...folders, path.win32.join(programs, 'Git', 'cmd')].map((folder) =>
    path.win32.join(folder, 'git.exe'),
  );
  const found = candidates.find(exists);
  if (!found) throw new GitError(gitMissing(), 'git.exe not found');
  return found;
}

/** Umgebung für Git: englische Meldungen, keine Fragen im Terminal, das hier niemand sieht. */
function gitEnvironment(extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of REDIRECTING) delete env[name];
  return { ...env, LC_ALL: 'C', LANGUAGE: '', GIT_TERMINAL_PROMPT: '0', ...extra };
}

/** Ruft das installierte Git für einen Ordner auf. */
export class Git {
  private program: string | null = null;

  constructor(
    private readonly root: string,
    /** Zugangsdaten für Vaults mit {@link GITHUB_LOGIN_SETTING}. */
    private readonly gitHubCredentials?: () => Promise<Record<string, string>>,
  ) {}

  /** Wie {@link run}, liefert aber die Ausgabe als Text ohne Umbruch am Ende. */
  async text(args: readonly string[], call: GitCall = {}): Promise<string> {
    return (await this.run(args, call)).stdout.toString('utf8').replace(/\r?\n$/, '');
  }

  /** Ausgabe eines Befehls mit `-z` als Liste. */
  async list(args: readonly string[], call: GitCall = {}): Promise<string[]> {
    const parts = (await this.run(args, call)).stdout.toString('utf8').split('\0');
    if (parts.at(-1) === '') parts.pop();
    return parts;
  }

  run(args: readonly string[], call: GitCall = {}): Promise<GitResult> {
    const program = (this.program ??= findGit(process.platform, process.env));
    return new Promise((resolve, reject) => {
      const child = spawn(program, ['-C', this.root, ...args], {
        env: gitEnvironment(call.env),
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      let timedOut = false;
      const timer = call.timeout
        ? setTimeout(() => {
            timedOut = true;
            child.kill();
          }, call.timeout)
        : null;
      child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
      // Endet Git, bevor es alles gelesen hat, steht der Grund in seinem Exit-Code.
      child.stdin.on('error', () => undefined);
      child.on('error', (error: NodeJS.ErrnoException) => {
        if (timer) clearTimeout(timer);
        const missing = error.code === 'ENOENT';
        reject(
          new GitError(missing ? gitMissing() : describeGitFailure(error.message), error.message),
        );
      });
      child.on('close', (code) => {
        if (timer) clearTimeout(timer);
        const errors = Buffer.concat(stderr).toString('utf8');
        const result = { code: code ?? -1, stdout: Buffer.concat(stdout), stderr: errors };
        if (!timedOut && (call.okCodes ?? [0]).includes(result.code)) {
          resolve(result);
          return;
        }
        const output = timedOut ? 'operation timed out' : `${errors}\n${result.stdout.toString()}`;
        reject(new GitError(describeGitFailure(output), output));
      });
      child.stdin.end(call.input ?? '');
    });
  }

  /** Wirft, wenn Git fehlt oder zu alt ist. */
  async checkVersion(): Promise<void> {
    const output = await this.text(['--version']);
    const [major = 0, minor = 0] = (/(\d+)\.(\d+)/.exec(output) ?? []).slice(1).map(Number);
    if (major > MIN_VERSION[0] || (major === MIN_VERSION[0] && minor >= MIN_VERSION[1])) return;
    throw new GitError(
      t('git.outdated', { needed: MIN_VERSION.join('.'), installed: `${major}.${minor}` }),
      output,
    );
  }

  /**
   * Zusätze für Befehle mit Netz. SSH darf nicht nach einer Passphrase fragen: Ohne Terminal
   * hinge es für immer. Eigene Einstellungen dazu gehen vor. Ohne Zutun des Nutzers öffnet auch
   * der Git Credential Manager kein Anmeldefenster.
   */
  async networkEnvironment({ isUnattended }: SyncStepOptions = {}): Promise<
    Record<string, string>
  > {
    const { env } = process;
    const setting = (key: string) => this.text(['config', '--get', key], { okCodes: [0, 1] });
    const usesGitHubLogin =
      this.gitHubCredentials !== undefined && (await setting(GITHUB_LOGIN_SETTING)) === 'true';
    const quiet: Record<string, string> = {
      ...(isUnattended ? { GCM_INTERACTIVE: 'never' } : {}),
      ...(usesGitHubLogin ? await this.gitHubCredentials!() : {}),
    };
    if (env['GIT_SSH_COMMAND'] || env['GIT_SSH'] || env['SSH_ASKPASS']) return quiet;
    const own = await setting('core.sshCommand');
    return own === ''
      ? { ...quiet, GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o ConnectTimeout=20' }
      : quiet;
  }
}

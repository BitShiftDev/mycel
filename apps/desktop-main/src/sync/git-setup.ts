import {
  parseRepositoryAddress,
  type RepositoryAddress,
  type SyncProbe,
  type SyncSetupStatus,
} from '@mycel/core';
import { homedir } from 'node:os';
import path from 'node:path';
import { Git, GITHUB_LOGIN_SETTING, JOIN_SETTING, NETWORK_TIMEOUT_MS } from './git';
import { GitError } from './git-errors';
import { gitHubEnvironment, type GitHubLogin } from './github-login';
import { entryAt } from './replace-file';

/** Meldungen, bei denen ein anderes Konto oder mehr Rechte helfen könnten. */
const NO_ACCESS =
  /authentication failed|could not read (?:username|password)|terminal prompts disabled|returned error: 40[134]|not found/i;

interface Checked {
  readonly address: string;
  readonly branch: string | null;
  readonly usesGitHubLogin: boolean;
}

/**
 * Verbindet einen Vault mit einem Repository (Git-Sync, Phase 4). Ändert nur das `.git` darin, nie
 * Notizen: Die kommen erst mit dem ersten Abgleich, der beide Seiten zusammenführt.
 */
export class GitSetup {
  private readonly git: Git;
  private checked: Checked | null = null;

  constructor(
    private readonly root: string,
    private readonly login: GitHubLogin,
    /** Außerhalb des Vaults: Einstellungen eines fremden Ordners sollen beim Prüfen nicht zählen. */
    private readonly outside = new Git(homedir()),
  ) {
    this.git = new Git(root);
  }

  async status(): Promise<SyncSetupStatus> {
    await this.git.checkVersion();
    const isSignedIn = await this.login.isSignedIn();
    if (!(await this.hasRepository())) {
      return { repository: 'none', usesGitHubLogin: false, isSignedIn };
    }
    const remotes = await this.git.text(['remote']);
    return {
      repository: remotes === '' ? 'unlinked' : 'linked',
      usesGitHubLogin: (await this.setting(GITHUB_LOGIN_SETTING)) === 'true',
      isSignedIn,
    };
  }

  async probe(input: string): Promise<SyncProbe> {
    this.checked = null;
    const target = parseRepositoryAddress(input);
    await this.git.checkVersion();
    await this.checkFolder();
    const { gitHubRepo } = target;
    if (gitHubRepo === null || !this.login.isAvailable) return this.look(target, false);
    if (await this.hasOwnLogin(target)) {
      try {
        return await this.look(target, false);
      } catch (error) {
        // Git kennt vielleicht nur ein anderes Konto; die Anmeldung in Mycel hilft dann weiter.
        if (!(error instanceof GitError) || !NO_ACCESS.test(error.output)) throw error;
      }
    }
    if (!(await this.login.isSignedIn())) return { status: 'login' };
    try {
      return await this.look(target, true);
    } catch (error) {
      if (!(error instanceof GitError) || !NO_ACCESS.test(error.output)) throw error;
      return { status: 'access', repo: gitHubRepo, grantUrl: this.login.grantUrl };
    }
  }

  async connect(input: string): Promise<void> {
    const { address } = parseRepositoryAddress(input);
    const { checked, git } = this;
    if (checked?.address !== address) throw new Error('Diese Adresse ist noch nicht geprüft.');
    await this.checkFolder();
    if (!(await this.hasRepository())) {
      await git.run(['init', '--quiet', `--initial-branch=${checked.branch ?? 'main'}`]);
    }
    let branch = await git.text(['symbolic-ref', '--quiet', '--short', 'HEAD'], {
      okCodes: [0, 1],
    });
    if (branch === '') {
      throw new Error(
        'Im Repository ist gerade kein Branch aktiv, sondern ein einzelner Commit. Wechsle zuerst ' +
          'mit „git switch“ auf deinen Branch.',
      );
    }
    const head = await git.run(['rev-parse', '--verify', '--quiet', 'HEAD'], { okCodes: [0, 1] });
    if (head.code === 1 && checked.branch !== null && checked.branch !== branch) {
      await git.run(['symbolic-ref', 'HEAD', `refs/heads/${checked.branch}`]);
      branch = checked.branch;
    }
    const set = (key: string, value: string) => git.run(['config', '--local', key, value]);
    await set(`branch.${branch}.remote`, 'origin');
    await set(`branch.${branch}.merge`, `refs/heads/${checked.branch ?? branch}`);
    await set(GITHUB_LOGIN_SETTING, String(checked.usesGitHubLogin));
    await set(JOIN_SETTING, 'true');
    // Zuletzt: Erst damit gilt der Vault als verbunden, vorher lässt sich alles wiederholen.
    await git.run(['remote', 'add', 'origin', address]);
    this.checked = null;
  }

  private async look(target: RepositoryAddress, usesGitHubLogin: boolean): Promise<SyncProbe> {
    const { address } = target;
    const env = {
      ...(await this.outside.networkEnvironment()),
      ...(usesGitHubLogin ? gitHubEnvironment(await this.login.token()) : {}),
    };
    const output = await this.outside.text(['ls-remote', '--symref', '--', address], {
      env,
      timeout: NETWORK_TIMEOUT_MS,
    });
    const branch = sharedBranch(output);
    this.checked = { address, branch, usesGitHubLogin };
    return { status: 'ready', address, branch };
  }

  /**
   * Ob Git selbst schon Zugangsdaten hat. Ein öffentliches Repository ließe sich auch ohne lesen,
   * deshalb sagt ein gelungener Abruf darüber nichts.
   */
  private async hasOwnLogin({ address }: RepositoryAddress): Promise<boolean> {
    try {
      await this.outside.run(['credential', 'fill'], {
        input: `url=${address}\n\n`,
        env: { GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' },
        timeout: 30_000,
      });
      return true;
    } catch {
      return false;
    }
  }

  private async hasRepository(): Promise<boolean> {
    return (await entryAt(path.join(this.root, '.git'))) !== null;
  }

  /** Wirft, wenn der Ordner schon verbunden ist oder in einem fremden Repository liegt. */
  private async checkFolder(): Promise<void> {
    if (await this.hasRepository()) {
      if ((await this.git.text(['remote'])) === '') return;
      throw new Error('Dieser Vault ist schon mit einem Repository verbunden.');
    }
    try {
      await this.git.run(['rev-parse', '--git-dir']);
    } catch (error) {
      if (error instanceof GitError && /not a git repository/i.test(error.output)) return;
      throw error;
    }
    throw new Error(
      'Dieser Vault liegt in einem Ordner, der selbst ein Git-Repository ist. Mycel synchronisiert ' +
        'nur ganze Repositorys; öffne den obersten Ordner als Vault oder verschiebe diesen.',
    );
  }

  private setting(key: string): Promise<string> {
    return this.git.text(['config', '--local', '--get', key], { okCodes: [0, 1] });
  }
}

/** Der Hauptbranch aus der Ausgabe von `git ls-remote --symref`; `null` ohne jeden Branch. */
function sharedBranch(output: string): string | null {
  const branches: string[] = [];
  let main: string | null = null;
  for (const line of output.split(/\r?\n/)) {
    const [left = '', name = ''] = line.split('\t');
    if (name === 'HEAD' && left.startsWith('ref: refs/heads/')) main = left.slice(16);
    else if (name.startsWith('refs/heads/')) branches.push(name.slice(11));
  }
  if (main !== null && branches.includes(main)) return main;
  return ['main', 'master'].find((name) => branches.includes(name)) ?? branches[0] ?? null;
}

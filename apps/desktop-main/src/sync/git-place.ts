import type { SyncSkipped } from '@mycel/core';
import path from 'node:path';
import { isTemporaryName, TEMPORARY_PREFIX, TEMPORARY_SUFFIX } from '../vault/atomic-write';
import type { Git } from './git';
import { entryAt } from './replace-file';

/** Fensterlayout: gehört zum Gerät und änderte sich sonst auf jedem ständig. */
export const LAYOUT_FILE = '.mycel/workspace.json';
export const TEMPORARY_PATTERN = `${TEMPORARY_PREFIX}*${TEMPORARY_SUFFIX}`;

/** GitHub und GitLab lehnen größere Dateien ab, und mit ihnen den ganzen Push. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Hier merkt sich der Sync, was auf dem Server steht, unabhängig von `git fetch` anderer. */
export const REMOTE_REF = 'refs/mycel/remote';
/** Zeile in Commits, aus der der Name des Geräts für Konfliktkopien kommt. */
export const DEVICE_TRAILER = 'Mycel-Device';

/** Einstellung in `.git/config`: eigener Name dieses Geräts für diesen Vault. */
export const DEVICE_SETTING = 'mycel.device';

/** Wo der Vault steht und wohin er gehört. */
export interface Place {
  readonly gitDir: string;
  readonly branch: string;
  readonly remote: string;
  /** Voller Name des Branches auf dem Server. */
  readonly remoteRef: string;
  /** Der Branch kennt seine Gegenstelle schon. */
  readonly hasUpstream: boolean;
}

/** Dateien, die nur dieses Gerät angehen und nie übertragen oder übernommen werden. */
export function isDeviceOnly(vaultPath: string): boolean {
  return vaultPath === LAYOUT_FILE || isTemporaryName(path.posix.basename(vaultPath));
}

/** Liest nur Einstellungen; Programme aus dem Repository (Hooks, Filter) laufen dabei nicht. */
export async function locate(git: Git): Promise<Place> {
  await git.checkVersion();
  if ((await git.text(['rev-parse', '--is-inside-work-tree'])) !== 'true') {
    throw new Error('Dieser Ordner gehört zu einem Git-Repository ohne Arbeitsordner.');
  }
  if ((await git.text(['rev-parse', '--show-prefix'])) !== '') {
    throw new Error(
      'Dieser Vault ist nur ein Unterordner eines Git-Repositorys. Mycel synchronisiert nur ' +
        'ganze Repositorys; öffne den obersten Ordner als Vault.',
    );
  }
  const gitDir = await git.text(['rev-parse', '--absolute-git-dir']);
  const branch = await git.text(['symbolic-ref', '--quiet', '--short', 'HEAD'], {
    okCodes: [0, 1],
  });
  if (branch === '') {
    throw new Error(
      'Im Repository ist gerade kein Branch aktiv, sondern ein einzelner Commit. Wechsle zuerst ' +
        'mit „git switch“ auf deinen Branch.',
    );
  }
  const setting = (key: string) => git.text(['config', '--get', key], { okCodes: [0, 1] });
  const upstream = await setting(`branch.${branch}.remote`);
  const remoteRef = await setting(`branch.${branch}.merge`);
  if (upstream !== '' && upstream !== '.' && remoteRef !== '') {
    return { gitDir, branch, remote: upstream, remoteRef, hasUpstream: true };
  }
  const remotes = (await git.text(['remote'])).split('\n').filter((name) => name !== '');
  const remote = remotes.includes('origin') ? 'origin' : remotes[0];
  if (remote === undefined || (remotes.length > 1 && remote !== 'origin')) {
    throw new Error(
      remotes.length === 0
        ? 'Dieses Git-Repository kennt noch keinen Server. Verbinde es unter „Einstellungen → Synchronisierung“.'
        : 'Dieses Git-Repository kennt mehrere Server. Lege im Terminal mit „git branch --set-upstream-to“ fest, welcher gilt.',
    );
  }
  return { gitDir, branch, remote, remoteRef: `refs/heads/${branch}`, hasUpstream: false };
}

/** Geänderte und neue Einträge, die der Server ablehnte oder deren Inhalt nicht mitkäme. */
export async function findUnfit(
  git: Git,
  root: string,
  limit = MAX_FILE_BYTES,
): Promise<SyncSkipped[]> {
  const candidates = new Set(
    await git.list(['ls-files', '-z', '--modified', '--others', '--exclude-standard']),
  );
  const skipped: SyncSkipped[] = [];
  const large: string[] = [];
  for (const file of candidates) {
    if (file.endsWith('/')) {
      skipped.push({ path: file.slice(0, -1), reason: 'repository' });
      continue;
    }
    const entry = await entryAt(path.join(root, file));
    if (entry?.isFile() && entry.size > limit) large.push(file);
  }
  if (large.length === 0) return skipped;
  // Mit einem Filter wie Git LFS kommt nur ein Verweis ins Repository.
  const attributes = await git.list(['check-attr', '-z', '--stdin', 'filter'], {
    input: large.join('\0'),
  });
  for (let index = 0; index + 2 < attributes.length; index += 3) {
    if (['unspecified', 'unset'].includes(attributes[index + 2]!)) {
      skipped.push({ path: attributes[index]!, reason: 'size' });
    }
  }
  return skipped;
}

/** Der Commit hinter einem Namen; `null`, wenn es ihn nicht gibt. */
export async function commitAt(git: Git, name: string): Promise<string | null> {
  const id = await git.text(['rev-parse', '--verify', '--quiet', `${name}^{commit}`], {
    okCodes: [0, 1],
  });
  return id === '' ? null : id;
}

/** Name dieses Geräts; `fallback` gilt, solange der Nutzer keinen eigenen vergeben hat. */
export async function deviceName(git: Git, fallback: string): Promise<string> {
  const own = await git.text(['config', '--local', '--get', DEVICE_SETTING], { okCodes: [0, 1] });
  return own.trim() || fallback;
}

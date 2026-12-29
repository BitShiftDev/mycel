import { t } from '@mycel/i18n';
import { LAYOUT_FILE, MOBILE_LAYOUT_FILE, type SyncSkipped } from '@mycel/core';
import path from 'node:path';
import { isTemporaryName, TEMPORARY_PREFIX, TEMPORARY_SUFFIX } from '../vault/atomic-write';
import type { Git } from './git';
import { entryAt } from './replace-file';

/** Layouts gehören zum Gerät und änderten sich sonst auf jedem ständig. */
export const LAYOUT_FILES: readonly string[] = [LAYOUT_FILE, MOBILE_LAYOUT_FILE];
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
  return LAYOUT_FILES.includes(vaultPath) || isTemporaryName(path.posix.basename(vaultPath));
}

/** Liest nur Einstellungen; Programme aus dem Repository (Hooks, Filter) laufen dabei nicht. */
export async function locate(git: Git): Promise<Place> {
  await git.checkVersion();
  if ((await git.text(['rev-parse', '--is-inside-work-tree'])) !== 'true') {
    throw new Error(t('git.bareRepository'));
  }
  if ((await git.text(['rev-parse', '--show-prefix'])) !== '') {
    throw new Error(t('git.subfolder'));
  }
  const gitDir = await git.text(['rev-parse', '--absolute-git-dir']);
  const branch = await git.text(['symbolic-ref', '--quiet', '--short', 'HEAD'], {
    okCodes: [0, 1],
  });
  if (branch === '') {
    throw new Error(t('git.noBranch'));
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
    throw new Error(remotes.length === 0 ? t('git.noServer') : t('git.manyServers'));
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

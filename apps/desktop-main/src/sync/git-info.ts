import {
  SYNC_STATISTICS_DAYS,
  type SyncDevice,
  type SyncPlace,
  type SyncStatistics,
  type VaultSyncInfo,
} from '@mycel/core';
import { Git } from './git';
import { withoutCredentials } from './git-errors';
import {
  commitAt,
  DEVICE_SETTING,
  DEVICE_TRAILER,
  deviceName,
  findUnfit,
  isDeviceOnly,
  locate,
  REMOTE_REF,
} from './git-place';

/** So viele Commits liest die Übersicht der Geräte höchstens, damit sie auch bei großen Vaults schnell ist. */
const MAX_COMMITS = 5000;
const MAX_NAME_LENGTH = 40;
/** Git schreibt sonst nebenbei den Index und könnte damit einen laufenden Abgleich aufhalten. */
const READ_ONLY = { GIT_OPTIONAL_LOCKS: '0' };

export interface GitSyncInfoOptions {
  readonly root: string;
  /** Name dieses Rechners. */
  readonly device: string;
  /** Austauschbar für Tests. */
  readonly now?: () => number;
}

/** Liest Angaben für die Einstellungen aus dem Repository, auch während eines Abgleichs. */
export class GitSyncInfo implements VaultSyncInfo {
  private readonly git: Git;

  constructor(private readonly options: GitSyncInfoOptions) {
    this.git = new Git(options.root);
  }

  /** Liest nur Einstellungen; Programme aus dem Repository laufen dabei nicht. */
  async place(): Promise<SyncPlace> {
    const place = await locate(this.git);
    const address = await this.git.text(['remote', 'get-url', place.remote]);
    return {
      target: {
        address: withoutCredentials(address),
        branch: place.remoteRef.replace(/^refs\/heads\//, ''),
      },
      device: await deviceName(this.git, this.options.device),
    };
  }

  async statistics(): Promise<SyncStatistics> {
    await locate(this.git);
    const head = await commitAt(this.git, 'HEAD');
    const [content, historyBytes, skipped, devices] = await Promise.all([
      this.content(head),
      this.historyBytes(),
      findUnfit(this.git, this.options.root),
      this.devices(head),
    ]);
    const pending = await this.pending(head, new Set(skipped.map(({ path }) => path)));
    return { ...content, historyBytes, skipped, devices, pending };
  }

  async setDevice(name: string): Promise<string> {
    const clean = [...name.replace(/[\s\p{Cc}]+/gu, ' ').trim()].slice(0, MAX_NAME_LENGTH).join('');
    await locate(this.git);
    if (clean === '' || clean === this.options.device) {
      // 5: Die Einstellung gab es nicht.
      await this.git.run(['config', '--local', '--unset-all', DEVICE_SETTING], {
        okCodes: [0, 5],
      });
    } else {
      await this.git.run(['config', '--local', '--replace-all', DEVICE_SETTING, clean]);
    }
    return deviceName(this.git, this.options.device);
  }

  private async content(head: string | null): Promise<{ files: number; bytes: number }> {
    if (head === null) return { files: 0, bytes: 0 };
    let files = 0;
    let bytes = 0;
    for (const entry of await this.git.list(['ls-tree', '-r', '-l', '-z', head])) {
      const [, type, , size] = entry.slice(0, entry.indexOf('\t')).split(/ +/);
      if (type !== 'blob') continue;
      files++;
      bytes += Number(size) || 0;
    }
    return { files, bytes };
  }

  private async historyBytes(): Promise<number> {
    const output = await this.git.text(['count-objects', '-v']);
    const kibibytes = (key: string) =>
      Number(new RegExp(`^${key}: (\\d+)$`, 'm').exec(output)?.[1] ?? 0);
    return (kibibytes('size') + kibibytes('size-pack')) * 1024;
  }

  /** Eigene Änderungen seit dem letzten gemeinsamen Stand, gesichert oder nicht. */
  private async pending(head: string | null, skipped: ReadonlySet<string>): Promise<number | null> {
    if (head === null || (await commitAt(this.git, REMOTE_REF)) === null) return null;
    const base = await this.git.text(['merge-base', REMOTE_REF, head], { okCodes: [0, 1] });
    if (base === '') return null;
    const changed = await this.git.list(
      [
        'diff',
        '--name-only',
        '-z',
        '--no-renames',
        '--no-ext-diff',
        '--no-textconv',
        '--ignore-submodules=all',
        base,
      ],
      { env: READ_ONLY },
    );
    const added = await this.git.list(['ls-files', '-z', '--others', '--exclude-standard']);
    return [...new Set([...changed, ...added])].filter(
      (file) => !isDeviceOnly(file) && !skipped.has(file.replace(/\/$/, '')),
    ).length;
  }

  private async devices(head: string | null): Promise<SyncDevice[]> {
    if (head === null) return [];
    const output = await this.git.text([
      '-c',
      'log.showSignature=false',
      'log',
      // Zusammenführen ist keine eigene Änderung.
      '--no-merges',
      `--max-count=${MAX_COMMITS}`,
      `--format=%ct%x00%(trailers:key=${DEVICE_TRAILER},valueonly,separator=%x20)%x00%an`,
      head,
    ]);
    const since = (this.options.now ?? Date.now)() - SYNC_STATISTICS_DAYS * 24 * 60 * 60_000;
    const devices = new Map<string, SyncDevice>();
    for (const line of output.split('\n')) {
      const [seconds = '', device = '', author = ''] = line.split('\0');
      const name = device.trim() || author.trim();
      if (name === '') continue;
      const time = Number(seconds) * 1000;
      const known = devices.get(name);
      devices.set(name, {
        name,
        lastChange: Math.max(known?.lastChange ?? 0, time),
        recentChanges: (known?.recentChanges ?? 0) + (time >= since ? 1 : 0),
      });
    }
    return [...devices.values()].sort((a, b) => b.lastChange - a.lastChange);
  }
}

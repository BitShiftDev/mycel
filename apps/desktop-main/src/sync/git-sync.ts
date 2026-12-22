import {
  conflictPath,
  type SyncApplied,
  type SyncConflict,
  type SyncPrepared,
  type SyncSkipped,
  type SyncStepOptions,
  type SyncTarget,
  type VaultChange,
  type VaultSyncTransport,
} from '@mycel/core';
import { randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isTemporaryName, TEMPORARY_PREFIX, TEMPORARY_SUFFIX } from '../vault/atomic-write';
import type { CreationTimes } from '../vault/creation-times';
import { Git, JOIN_SETTING, NETWORK_TIMEOUT_MS } from './git';
import { GitError, withoutCredentials } from './git-errors';
import { mergeContents } from './merge-contents';
import { checkInside, entryAt, isUntouched, moveIntoPlace, removeFile } from './replace-file';

/** Fensterlayout: gehört zum Gerät und änderte sich sonst auf jedem ständig. */
const LAYOUT_FILE = '.mycel/workspace.json';
const TEMPORARY_PATTERN = `${TEMPORARY_PREFIX}*${TEMPORARY_SUFFIX}`;

/** GitHub und GitLab lehnen größere Dateien ab, und mit ihnen den ganzen Push. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Hier merkt sich der Sync, was auf dem Server steht, unabhängig von `git fetch` anderer. */
const REMOTE_REF = 'refs/mycel/remote';
const NO_COMMIT = '0'.repeat(40);

/** Zeile in Commits, aus der der Name des Geräts für Konfliktkopien kommt. */
const DEVICE_TRAILER = 'Mycel-Device';

const FILE_MODE = /^100/;
const SUBMODULE_MODE = '160000';

/**
 * Zusammengeführt wird nur in Mycel: `merge.default=binary` lässt Git jede Datei melden, die beide
 * Seiten geändert haben, statt Zeilen selbst zu mischen oder Konfliktmarken zu schreiben. Verschobene
 * Dateien und Ordner erkennt Git trotzdem.
 */
const MERGE_SETTINGS = ['-c', 'merge.default=binary', '-c', 'merge.directoryRenames=true'];

export interface GitSyncOptions {
  readonly root: string;
  /** Name dieses Rechners. */
  readonly device: string;
  readonly creationTimes?: CreationTimes | undefined;
  /** Zugangsdaten aus der Anmeldung bei GitHub in Mycel, als Umgebung für Git. */
  readonly gitHubCredentials?: (() => Promise<Record<string, string>>) | undefined;
  /** Austauschbar für Tests. */
  readonly maxFileBytes?: number;
}

/** Wo der Vault steht und wohin er gehört. */
interface Place {
  readonly gitDir: string;
  readonly branch: string;
  readonly remote: string;
  /** Voller Name des Branches auf dem Server. */
  readonly remoteRef: string;
  /** Der Branch kennt seine Gegenstelle schon. */
  readonly hasUpstream: boolean;
}

interface Prepared {
  readonly place: Place;
  /** Commit dieses Geräts; `null` in einem Repository ohne Commit. */
  readonly local: string | null;
  /** Commit, auf dem alle Geräte danach stehen; `null`, wenn es noch gar nichts gibt. */
  readonly target: string | null;
  /** Commit auf dem Server; `null`, wenn der Branch dort fehlt. */
  readonly remote: string | null;
}

interface TreeChange {
  readonly path: string;
  readonly oldMode: string;
  readonly newMode: string;
  readonly oldId: string;
  readonly newId: string;
}

/** Eine Fassung einer Datei aus der Liste der Konflikte. */
interface Side {
  readonly mode: string;
  readonly id: string;
}

const isMissing = (mode: string) => mode === '000000';

/** Dateien, die nur dieses Gerät angehen und nie übertragen oder übernommen werden. */
function isDeviceOnly(vaultPath: string): boolean {
  return vaultPath === LAYOUT_FILE || isTemporaryName(path.posix.basename(vaultPath));
}

/**
 * Gleicht einen Vault über das installierte Git mit seinem Repository ab (Git-Sync, Phase 2).
 *
 * Grundsätze: Kein Schritt verwirft still eine Fassung, es gibt weder erzwungene Pushes noch Rebase
 * noch Konfliktmarken in Notizen. Nach einem Absturz an beliebiger Stelle genügt der nächste
 * Abgleich: Der Branch rückt erst vor, wenn alle Dateien im Ordner stehen. Umgekehrt sähen die
 * noch alten Dateien aus wie eigene Änderungen und nähmen die fremden zurück.
 */
export class GitSync implements VaultSyncTransport {
  private readonly git: Git;
  private prepared: Prepared | null = null;
  private isBusy = false;

  constructor(private readonly options: GitSyncOptions) {
    this.git = new Git(options.root, options.gitHubCredentials);
  }

  target(): Promise<SyncTarget> {
    return this.exclusive(async () => {
      const place = await this.locate();
      const address = await this.git.text(['remote', 'get-url', place.remote]);
      return {
        address: withoutCredentials(address),
        branch: place.remoteRef.replace(/^refs\/heads\//, ''),
      };
    });
  }

  prepare(options: SyncStepOptions = {}): Promise<SyncPrepared> {
    return this.exclusive(async () => {
      this.prepared = null;
      const place = await this.locate();
      await this.checkReady(place);
      const { saved, skipped } = await this.commitChanges();
      const local = await this.commitAt('HEAD');
      const remote = await this.fetch(place, options);
      const merged = await this.combine(place, local, remote);
      this.prepared = { place, local, remote, target: merged.target };
      return { saved, skipped, conflicts: merged.conflicts, kept: merged.kept };
    });
  }

  apply(): Promise<SyncApplied> {
    return this.exclusive(async () => {
      const { place, local, target } = this.requirePrepared();
      if (target === null || target === local) return { changes: [], conflicts: [] };
      const head = await this.git.text(['symbolic-ref', '--short', 'HEAD']);
      if (head !== place.branch || (await this.commitAt('HEAD')) !== local) {
        throw new Error(
          'Während des Abgleichs hat ein anderes Programm im Repository gearbeitet. ' +
            'Es ist nichts verloren, synchronisiere einfach noch einmal.',
        );
      }
      const applied = await this.updateFolder(place, local, target);
      const note = 'mycel: Sync';
      const ref = `refs/heads/${place.branch}`;
      await this.git.run(['update-ref', '-m', note, ref, target, local ?? NO_COMMIT]);
      await this.updateIndex(local, target);
      return applied;
    });
  }

  publish(options: SyncStepOptions = {}): Promise<'published' | 'outdated'> {
    return this.exclusive(async () => {
      const { place, target, remote } = this.requirePrepared();
      if (target === null || target === remote) {
        await this.endJoining();
        return 'published';
      }
      const upstream = place.hasUpstream ? [] : ['--set-upstream'];
      // Mit `--set-upstream` braucht Git den Branch statt des Commits; beide sind hier gleich.
      const source = place.hasUpstream ? target : `refs/heads/${place.branch}`;
      try {
        await this.git.run(
          ['push', '--porcelain', ...upstream, place.remote, `${source}:${place.remoteRef}`],
          { env: await this.git.networkEnvironment(options), timeout: NETWORK_TIMEOUT_MS },
        );
        await this.endJoining();
        return 'published';
      } catch (error) {
        if (
          error instanceof GitError &&
          /\[rejected\]|\[remote rejected\] \((?:cannot lock ref|failed to update ref|incorrect old value)/.test(
            error.output,
          )
        ) {
          return 'outdated';
        }
        throw error;
      }
    });
  }

  /** Ab jetzt gibt es einen gemeinsamen Stand; fremde Repositorys mischt Mycel nicht mehr dazu. */
  private async endJoining(): Promise<void> {
    // 5: Die Einstellung gab es nicht.
    await this.git.run(['config', '--local', '--unset-all', JOIN_SETTING], { okCodes: [0, 5] });
  }

  private requirePrepared(): Prepared {
    if (!this.prepared) throw new Error('Der Abgleich ist nicht vorbereitet.');
    return this.prepared;
  }

  private async exclusive<T>(task: () => Promise<T>): Promise<T> {
    if (this.isBusy) throw new Error('Dieser Vault wird schon synchronisiert.');
    this.isBusy = true;
    try {
      return await task();
    } finally {
      this.isBusy = false;
    }
  }

  // --- Vorher prüfen ---------------------------------------------------------------------------

  /** Liest nur Einstellungen; Programme aus dem Repository (Hooks, Filter) laufen dabei nicht. */
  private async locate(): Promise<Place> {
    const { git } = this;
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

  /** Greift nicht in Angefangenes ein, das jemand mit einem anderen Programm fertigstellen will. */
  private async checkReady(place: Place): Promise<void> {
    const running: readonly (readonly [string, string])[] = [
      ['MERGE_HEAD', 'Merge'],
      ['rebase-merge', 'Rebase'],
      ['rebase-apply', 'Rebase'],
      ['CHERRY_PICK_HEAD', 'Cherry-Pick'],
      ['REVERT_HEAD', 'Revert'],
      ['BISECT_LOG', 'Bisect'],
    ];
    for (const [name, label] of running) {
      if (await entryAt(path.join(place.gitDir, name))) {
        throw new Error(
          `Im Repository läuft noch ein ${label}. Schließe ihn im Terminal ab oder brich ihn ab, ` +
            'dann kann Mycel synchronisieren.',
        );
      }
    }
    const partly = await this.partlyStaged();
    if (partly !== null) {
      throw new Error(
        `Für „${partly}“ ist in Git ein anderer Stand vorgemerkt als im Ordner. Committe ihn oder ` +
          'nimm die Vormerkung mit „git reset“ zurück, sonst ginge er verloren.',
      );
    }
  }

  /** Eine Datei, deren vorgemerkter Stand nirgends sonst steht; `null`, wenn es keine gibt. */
  private async partlyStaged(): Promise<string | null> {
    const records = await this.git.list([
      'status',
      '--porcelain=v2',
      '-z',
      '--untracked-files=no',
      '--no-renames',
      '--ignore-submodules=all',
    ]);
    for (const record of records) {
      if (!/^[1u] /.test(record)) continue;
      const fields = record.split(' ');
      const [staged, worktree] = fields[1] ?? '';
      const file = fields.slice(record.startsWith('u') ? 10 : 8).join(' ');
      if (isDeviceOnly(file)) continue;
      if (record.startsWith('u')) return file;
      if (staged === '.' || (staged === 'A' && worktree === 'D')) continue;
      if (worktree !== '.') return file;
      // Aus Git genommen, aber noch da: Ein Commit von allem nähme die Datei wieder auf.
      if (staged === 'D' && (await entryAt(path.join(this.options.root, file)))) {
        const ignored = await this.git.run(['check-ignore', '--quiet', '--', file], {
          okCodes: [0, 1],
        });
        if (ignored.code === 1) return file;
      }
    }
    return null;
  }

  // --- Eigenen Stand sichern -------------------------------------------------------------------

  private async commitChanges(): Promise<{
    readonly saved: number;
    readonly skipped: SyncSkipped[];
  }> {
    const { git } = this;
    await this.excludeDeviceFiles();
    const skipped = await this.findUnfit();
    const spec = [
      ':(top)',
      ...skipped.map(({ path: file }) => `:(top,exclude,literal)${file}`),
    ].join('\0');
    await git.run(['add', '--all', '--pathspec-from-file=-', '--pathspec-file-nul'], {
      input: spec,
    });
    // Schon früher aufgenommen: Aus Git nehmen, im Ordner bleiben sie.
    const tracked = await git.list([
      'ls-files',
      '-z',
      '--',
      `:(top,literal)${LAYOUT_FILE}`,
      `:(top,glob)**/${TEMPORARY_PATTERN}`,
    ]);
    if (tracked.length > 0) {
      await git.run(
        ['rm', '--cached', '--quiet', '--force', '--pathspec-from-file=-', '--pathspec-file-nul'],
        { input: tracked.join('\0'), env: { GIT_LITERAL_PATHSPECS: '1' } },
      );
    }

    const head = await this.commitAt('HEAD');
    const changed = await git.list([
      'diff-index',
      '--cached',
      '--name-only',
      '--no-renames',
      '-z',
      head ?? (await this.emptyTree()),
    ]);
    if (changed.length === 0) return { saved: 0, skipped };
    try {
      await git.run(['commit', '--quiet', '--file=-'], {
        input: this.commitMessage(`Sync von ${this.options.device}`),
        env: await this.identity(),
      });
    } catch (error) {
      // Nichts Halbes zurücklassen: Der nächste Versuch hielte es sonst für eine fremde Vormerkung.
      await git.run(['reset', '--quiet']).catch(() => undefined);
      throw error;
    }
    return { saved: changed.filter((file) => !isDeviceOnly(file)).length, skipped };
  }

  /** Trägt Gerätedateien nur in diesem Klon ein; `.gitignore` im Vault bleibt, wie sie ist. */
  private async excludeDeviceFiles(): Promise<void> {
    const relative = await this.git.text(['rev-parse', '--git-path', 'info/exclude']);
    const file = path.resolve(this.options.root, relative);
    const current = await readFile(file, 'utf8').catch(() => '');
    const lines = current.split(/\r?\n/);
    const missing = [`/${LAYOUT_FILE}`, TEMPORARY_PATTERN].filter((line) => !lines.includes(line));
    if (missing.length === 0) return;
    await mkdir(path.dirname(file), { recursive: true });
    const start = current === '' || current.endsWith('\n') ? '' : '\n';
    await appendFile(file, `${start}# Mycel: nur für dieses Gerät\n${missing.join('\n')}\n`);
  }

  /** Geänderte und neue Einträge, die der Server ablehnte oder deren Inhalt nicht mitkäme. */
  private async findUnfit(): Promise<SyncSkipped[]> {
    const limit = this.options.maxFileBytes ?? MAX_FILE_BYTES;
    const candidates = new Set(
      await this.git.list(['ls-files', '-z', '--modified', '--others', '--exclude-standard']),
    );
    const skipped: SyncSkipped[] = [];
    const large: string[] = [];
    for (const file of candidates) {
      if (file.endsWith('/')) {
        skipped.push({ path: file.slice(0, -1), reason: 'repository' });
        continue;
      }
      const entry = await entryAt(path.join(this.options.root, file));
      if (entry?.isFile() && entry.size > limit) large.push(file);
    }
    if (large.length === 0) return skipped;
    // Mit einem Filter wie Git LFS kommt nur ein Verweis ins Repository.
    const attributes = await this.git.list(['check-attr', '-z', '--stdin', 'filter'], {
      input: large.join('\0'),
    });
    for (let index = 0; index + 2 < attributes.length; index += 3) {
      if (['unspecified', 'unset'].includes(attributes[index + 2]!)) {
        skipped.push({ path: attributes[index]!, reason: 'size' });
      }
    }
    return skipped;
  }

  private commitMessage(subject: string): string {
    const device = this.options.device.replace(/\s+/g, ' ').trim();
    return `${subject.replace(/\s+/g, ' ').trim()}\n\n${DEVICE_TRAILER}: ${device}\n`;
  }

  /** Ohne eingerichteten Namen lehnt Git jeden Commit ab; dann steht dort Mycel. */
  private async identity(): Promise<Record<string, string>> {
    const own = async (key: string, variables: readonly string[]) =>
      variables.some((name) => process.env[name]) ||
      (await this.git.text(['config', '--get', key], { okCodes: [0, 1] })) !== '';
    const hasName = await own('user.name', ['GIT_AUTHOR_NAME', 'GIT_COMMITTER_NAME']);
    const hasMail = await own('user.email', ['GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_EMAIL', 'EMAIL']);
    return {
      ...(hasName ? {} : { GIT_AUTHOR_NAME: 'Mycel', GIT_COMMITTER_NAME: 'Mycel' }),
      ...(hasMail
        ? {}
        : { GIT_AUTHOR_EMAIL: 'mycel@localhost', GIT_COMMITTER_EMAIL: 'mycel@localhost' }),
    };
  }

  /** Der Commit hinter einem Namen; `null`, wenn es ihn nicht gibt. */
  private async commitAt(name: string): Promise<string | null> {
    const id = await this.git.text(['rev-parse', '--verify', '--quiet', `${name}^{commit}`], {
      okCodes: [0, 1],
    });
    return id === '' ? null : id;
  }

  private emptyTree(): Promise<string> {
    return this.git.text(['mktree']);
  }

  // --- Stand der anderen holen und zusammenführen ----------------------------------------------

  private async fetch(place: Place, options: SyncStepOptions): Promise<string | null> {
    try {
      await this.git.run(
        [
          'fetch',
          '--quiet',
          '--no-recurse-submodules',
          place.remote,
          `+${place.remoteRef}:${REMOTE_REF}`,
        ],
        { env: await this.git.networkEnvironment(options), timeout: NETWORK_TIMEOUT_MS },
      );
    } catch (error) {
      // Auf dem Server fehlt der Branch noch, etwa in einem neuen Repository.
      if (error instanceof GitError && /couldn't find remote ref/i.test(error.output)) return null;
      throw error;
    }
    return this.commitAt(REMOTE_REF);
  }

  private async combine(
    place: Place,
    local: string | null,
    remote: string | null,
  ): Promise<{
    readonly target: string | null;
    readonly conflicts: SyncConflict[];
    readonly kept: string[];
  }> {
    const none = { conflicts: [], kept: [] };
    if (remote === null || local === null) return { target: local ?? remote, ...none };
    if (await this.isAncestor(remote, local)) return { target: local, ...none };
    if (await this.isAncestor(local, remote)) return { target: remote, ...none };

    const { tree, conflicts, kept } = await this.mergeTrees(place, local, remote);
    const target = await this.git.text(
      ['commit-tree', tree, '-p', local, '-p', remote, '-F', '-'],
      {
        input: this.commitMessage(`Sync von ${this.options.device}: zusammengeführt`),
        env: await this.identity(),
      },
    );
    return { target, conflicts, kept };
  }

  private async isAncestor(older: string, newer: string): Promise<boolean> {
    const result = await this.git.run(['merge-base', '--is-ancestor', older, newer], {
      okCodes: [0, 1],
    });
    return result.code === 0;
  }

  private async mergeTrees(
    place: Place,
    local: string,
    remote: string,
  ): Promise<{ tree: string; conflicts: SyncConflict[]; kept: string[] }> {
    const { git } = this;
    const isJoining =
      (await git.text(['config', '--local', '--get', JOIN_SETTING], { okCodes: [0, 1] })) ===
      'true';
    const join = isJoining ? ['--allow-unrelated-histories'] : [];
    const result = await git.run(
      [...MERGE_SETTINGS, 'merge-tree', '--write-tree', '-z', ...join, local, remote],
      { okCodes: [0, 1] },
    );
    const parts = result.stdout.toString('utf8').split('\0');
    const merged = parts[0]!;
    if (result.code === 0) return { tree: merged, conflicts: [], kept: [] };

    /** Je Pfad die gemeinsame, die eigene und die fremde Fassung (1, 2, 3). */
    const sides = new Map<string, Map<string, Side>>();
    for (const part of parts.slice(1)) {
      if (part === '') break;
      const tab = part.indexOf('\t');
      const [mode = '', id = '', stage = ''] = part.slice(0, tab).split(' ');
      const file = part.slice(tab + 1);
      const entry = sides.get(file) ?? new Map<string, Side>();
      sides.set(file, entry.set(stage, { mode, id }));
    }

    const names = new Map(
      (await git.list(['ls-tree', '-r', '-z', merged])).map((line) => {
        const tab = line.indexOf('\t');
        return [line.slice(tab + 1).toLowerCase(), line.slice(0, tab).split(' ')[2] ?? ''];
      }),
    );
    const conflicts: SyncConflict[] = [];
    const kept: string[] = [];
    const entries: string[] = [];
    for (const [file, stages] of sides) {
      const [base, mine, theirs] = ['1', '2', '3'].map((stage) => stages.get(stage));
      if (!mine || !theirs) {
        // Löschen gegen Ändern: Git lässt die geänderte Fassung stehen. Verschieben beide eine
        // Datei an verschiedene Orte, steht sie an beiden, dann fehlt hier die gemeinsame Fassung.
        if (base && (mine || theirs) && !isDeviceOnly(file)) kept.push(file);
        continue;
      }
      if (isDeviceOnly(file)) continue;
      if (mine.mode === SUBMODULE_MODE || theirs.mode === SUBMODULE_MODE) {
        throw new Error(
          `„${file}“ ist ein eigenes Git-Repository und auf beiden Geräten verschieden. Mycel ` +
            'kann das nicht zusammenführen; löse es im Terminal mit „git merge“.',
        );
      }
      const isPlain = FILE_MODE.test(mine.mode) && FILE_MODE.test(theirs.mode);
      const outcome = isPlain
        ? mergeContents(
            file,
            base ? await this.blob(base.id) : null,
            await this.blob(mine.id),
            await this.blob(theirs.id),
          )
        : { data: await this.blob(mine.id), conflict: mine.id !== theirs.id };
      const id = await git.text(['hash-object', '-w', '--stdin'], { input: outcome.data });
      entries.push(`${mine.mode} ${id} 0\t${file}`);
      if (!outcome.conflict) continue;

      const device = await this.deviceBehind(remote, file);
      const copy = await this.freeName(file, device, async (candidate) => {
        const existing = names.get(candidate.toLowerCase());
        if (existing !== undefined) return existing === theirs.id;
        return (await entryAt(path.join(this.options.root, candidate))) === null;
      });
      names.set(copy.toLowerCase(), theirs.id);
      entries.push(`${theirs.mode} ${theirs.id} 0\t${copy}`);
      conflicts.push({ path: file, copy });
    }
    return { tree: await this.editTree(place, merged, entries), conflicts, kept };
  }

  private async blob(id: string): Promise<Buffer> {
    return (await this.git.run(['cat-file', 'blob', id])).stdout;
  }

  /** Das Gerät, von dem die fremde Fassung stammt, sonst der Name aus dem Commit. */
  private async deviceBehind(remote: string, file: string): Promise<string> {
    const format = `--format=%(trailers:key=${DEVICE_TRAILER},valueonly,separator=%x20)%x00%an`;
    const ask = (paths: readonly string[]) =>
      this.git.text(['-c', 'log.showSignature=false', 'log', '-1', format, remote, ...paths]);
    // Unter diesem Pfad kennt die andere Seite die Datei nicht, wenn sie hier verschoben wurde.
    const found = (await ask(['--', `:(top,literal)${file}`])) || (await ask([]));
    const [device = '', author = ''] = found.split('\0');
    return device.trim() || author.trim() || 'anderes Gerät';
  }

  private async freeName(
    file: string,
    device: string,
    isFree: (candidate: string) => Promise<boolean>,
  ): Promise<string> {
    const now = new Date();
    for (let attempt = 1; ; attempt++) {
      const candidate = conflictPath(file, device, now, attempt);
      if (await isFree(candidate)) return candidate;
    }
  }

  /** Ersetzt Einträge eines Baums über einen eigenen Index; der des Repositorys bleibt unberührt. */
  private async editTree(place: Place, tree: string, entries: readonly string[]): Promise<string> {
    if (entries.length === 0) return tree;
    return this.withIndex(place, tree, async (env) => {
      await this.git.run(['update-index', '-z', '--index-info'], {
        env,
        input: `${entries.join('\0')}\0`,
      });
      return this.git.text(['write-tree'], { env });
    });
  }

  private async withIndex<T>(
    place: Place,
    tree: string,
    task: (env: Record<string, string>) => Promise<T>,
  ): Promise<T> {
    const file = path.join(place.gitDir, `mycel-index-${randomUUID()}`);
    const env = { GIT_INDEX_FILE: file };
    try {
      await this.git.run(['read-tree', tree], { env });
      return await task(env);
    } finally {
      await rm(file, { force: true });
    }
  }

  // --- Ergebnis in den Ordner übernehmen -------------------------------------------------------

  private async updateFolder(
    place: Place,
    local: string | null,
    target: string,
  ): Promise<SyncApplied> {
    const { root } = this.options;
    const changes = (await this.treeChanges(local ?? (await this.emptyTree()), target)).filter(
      (change) => !isDeviceOnly(change.path),
    );
    // Im Git-Verzeichnis, damit weder Watcher noch andere Programme halbe Dateien sehen.
    const staging = path.join(place.gitDir, `mycel-sync-${randomUUID()}`);
    const outcome = { changes: [] as VaultChange[], conflicts: [] as SyncConflict[] };
    try {
      const incoming = changes.filter(({ newMode }) => this.isWritable(newMode));
      await this.checkOut(place, target, incoming, staging);

      const before = new Map<string, Stats | null>();
      for (const { path: file } of changes) before.set(file, await entryAt(path.join(root, file)));
      await this.git.run(['update-index', '-q', '--refresh'], { okCodes: [0, 1] });
      const edited = new Set(await this.git.list(['diff-files', '--name-only', '-z']));
      const isClean = async (file: string) =>
        !edited.has(file) &&
        isUntouched(before.get(file) ?? null, await entryAt(path.join(root, file)));

      // Erst löschen: Aus einer Datei kann ein Ordner werden, und nur die Schreibweise eines
      // Namens zu ändern, geht unter Windows und macOS nur in dieser Reihenfolge.
      const removals = changes.filter(({ newMode }) => !this.isWritable(newMode));
      for (const change of [...removals, ...incoming]) {
        try {
          await checkInside(root, change.path);
          if (isMissing(change.newMode)) await this.removeOne(change, isClean, outcome.changes);
          else if (this.isWritable(change.newMode)) {
            await this.writeOne(change, path.join(staging, change.path), isClean, target, outcome);
          }
        } catch (error) {
          console.error(`Sync: „${change.path}“ nicht übernommen:`, error);
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(
            `„${change.path}“ ließ sich nicht übernehmen (${reason}). Vielleicht ist die Datei in ` +
              'einem anderen Programm offen. Der nächste Abgleich macht dort weiter.',
          );
        }
      }
      return outcome;
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** Dateien und Links; Unterprojekte verwaltet Git selbst. */
  private isWritable(mode: string): boolean {
    return !isMissing(mode) && mode !== SUBMODULE_MODE;
  }

  private async treeChanges(from: string, to: string): Promise<TreeChange[]> {
    const parts = await this.git.list(['diff-tree', '-r', '-z', '--raw', '--no-renames', from, to]);
    const changes: TreeChange[] = [];
    for (let index = 0; index + 1 < parts.length; index += 2) {
      const [oldMode = '', newMode = '', oldId = '', newId = ''] =
        parts[index]!.slice(1).split(' ');
      changes.push({ path: parts[index + 1]!, oldMode, newMode, oldId, newId });
    }
    return changes;
  }

  /** Legt Dateien so ab, wie Git sie auschecken würde, mit Zeilenenden, Filtern und Rechten. */
  private async checkOut(
    place: Place,
    tree: string,
    changes: readonly TreeChange[],
    folder: string,
  ): Promise<void> {
    if (changes.length === 0) return;
    await this.withIndex(place, tree, (env) =>
      this.git.run(
        ['checkout-index', '-z', '--stdin', '--force', '--quiet', `--prefix=${folder}/`],
        { env, input: changes.map((change) => change.path).join('\0') },
      ),
    );
  }

  private async removeOne(
    change: TreeChange,
    isClean: (file: string) => Promise<boolean>,
    changes: VaultChange[],
  ): Promise<void> {
    if (change.oldMode === SUBMODULE_MODE) return;
    // Eben noch geändert: Die Datei bleibt und kommt mit dem nächsten Abgleich zurück.
    if (!(await isClean(change.path))) return;
    await removeFile(this.options.root, path.join(this.options.root, change.path));
    changes.push({ type: 'delete', path: change.path });
  }

  private async writeOne(
    change: TreeChange,
    source: string,
    isClean: (file: string) => Promise<boolean>,
    commit: string,
    outcome: { readonly changes: VaultChange[]; readonly conflicts: SyncConflict[] },
  ): Promise<void> {
    const { root } = this.options;
    const target = path.join(root, change.path);
    const current = await entryAt(target);
    const isNew = isMissing(change.oldMode);
    if (current && (isNew || !(await isClean(change.path)))) {
      await this.mergeIntoFile(change, source, current, commit, outcome);
      return;
    }
    await this.replace(source, target, current);
    outcome.changes.push({ type: current ? 'update' : 'create', path: change.path });
  }

  private async replace(source: string, target: string, current: Stats | null): Promise<void> {
    await moveIntoPlace(source, target);
    const after = current?.isFile() ? await entryAt(target) : null;
    if (current && after) await this.options.creationTimes?.carryOver(current, after);
  }

  /** Die Datei hat sich seit dem Sichern geändert: Beide Fassungen bleiben, wie beim Speichern. */
  private async mergeIntoFile(
    change: TreeChange,
    source: string,
    current: Stats,
    commit: string,
    outcome: { readonly changes: VaultChange[]; readonly conflicts: SyncConflict[] },
  ): Promise<void> {
    const { root } = this.options;
    const target = path.join(root, change.path);
    if (current.isDirectory()) throw new Error('An dieser Stelle liegt ein Ordner.');
    const isPlain = current.isFile() && FILE_MODE.test(change.newMode);
    const mine = isPlain ? await readFile(target) : null;
    const theirs = isPlain ? await readFile(source) : null;
    const base =
      isPlain && FILE_MODE.test(change.oldMode)
        ? (await this.git.run(['cat-file', '--filters', `--path=${change.path}`, change.oldId]))
            .stdout
        : null;
    const merged = mine && theirs ? mergeContents(change.path, base, mine, theirs) : null;

    if (!merged || merged.conflict) {
      const device = await this.deviceBehind(commit, change.path);
      const copy = await this.freeName(change.path, device, async (candidate) => {
        const existing = await entryAt(path.join(root, candidate));
        if (!existing) return true;
        if (!theirs || !existing.isFile()) return false;
        return (await readFile(path.join(root, candidate))).equals(theirs);
      });
      await moveIntoPlace(source, path.join(root, copy));
      outcome.changes.push({ type: 'create', path: copy });
      outcome.conflicts.push({ path: change.path, copy });
    }
    if (merged && mine && !mine.equals(merged.data)) {
      const temporary = `${source}.merged`;
      await writeFile(temporary, merged.data, { mode: current.mode & 0o777 });
      await this.replace(temporary, target, current);
      outcome.changes.push({ type: 'update', path: change.path });
    }
  }

  /** Zieht den Index nach; der Ordner stimmt schon. */
  private async updateIndex(local: string | null, target: string): Promise<void> {
    const args = local === null ? ['read-tree', target] : ['read-tree', '-i', '-m', local, target];
    try {
      await this.git.run(args);
    } catch {
      // Jemand hat den Index inzwischen geändert.
      await this.git.run(['reset', '--quiet'], { okCodes: [0, 1] });
    }
    await this.git.run(['update-index', '-q', '--refresh'], { okCodes: [0, 1] });
  }
}

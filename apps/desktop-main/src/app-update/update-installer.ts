import { t } from '@mycel/i18n';
import {
  compareVersions,
  parseUpdateOutcome,
  parseVersion,
  releaseFileUrl,
  type UpdateInstallError,
  type UpdateInstallState,
  type UpdateOutcome,
} from '@mycel/core';
import { createHash } from 'node:crypto';
import { createReadStream, rmSync } from 'node:fs';
import { open, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { InstallFailure, type InstallTarget } from './install-target';
import {
  CheckFailure,
  DOWNLOAD_HEADERS,
  messageOf,
  requestGitHub,
  type UpdateChecker,
  type UpdateFetch,
  type VerifiedPackage,
} from './update-checker';

/** So viel soll nach dem Download frei bleiben, damit Notizen und Profil noch Platz haben. */
const SPARE_BYTES = 50 * 1024 * 1024;

/** Kommt so lange nichts an, gilt die Verbindung als abgebrochen. */
const STALL_TIMEOUT_MS = 60_000;

/** Abstand der Meldungen zum Fortschritt. */
const PROGRESS_INTERVAL_MS = 250;

/**
 * Länger braucht kein Installer. Danach gilt eine laufende PID als die eines anderen Programms, das
 * dieselbe Nummer bekommen hat.
 */
const INSTALLER_TIMEOUT_MS = 15 * 60_000;

/** Ein Installer hat übernommen; ob er fertig wurde, zeigt erst die Version beim nächsten Start. */
interface PendingInstall {
  readonly kind: 'installing';
  readonly version: string;
  readonly pid: number;
}

function parsePendingInstall(value: unknown): PendingInstall | null {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Partial<
    Record<keyof PendingInstall, unknown>
  >;
  const { kind, version, pid } = record;
  return kind === 'installing' &&
    typeof version === 'string' &&
    typeof pid === 'number' &&
    Number.isSafeInteger(pid) &&
    pid > 0
    ? { kind, version, pid }
    : null;
}

function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Der Fehler, wie ihn der Nutzer sieht. */
function failureOf(error: unknown, needed: number): UpdateInstallError {
  if (error instanceof InstallFailure) return error.detail;
  if (error instanceof CheckFailure) {
    const { detail } = error;
    if (detail.code === 'network') return { code: 'network', message: detail.message };
    if (detail.code === 'http') {
      return detail.status === 404
        ? { code: 'gone' }
        : { code: 'network', message: t('updates.statusReason', { status: detail.status }) };
    }
    return detail.code === 'rate-limited'
      ? { code: 'network', message: t('updates.rateLimitedReason') }
      : { code: 'unexpected', message: detail.message };
  }
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === 'ENOSPC' || code === 'EDQUOT') return { code: 'disk-full', needed };
  return { code: 'unexpected', message: messageOf(error) };
}

export interface UpdateInstallerOptions {
  readonly checker: Pick<UpdateChecker, 'latestPackage'>;
  readonly fetch: UpdateFetch;
  /** `null`, wenn sich diese Installation nicht selbst ersetzen kann. */
  readonly target: InstallTarget | null;
  /** `update-install.json` im Profil: was beim Beenden geschah, für die Meldung nach dem Start. */
  readonly outcomePath: string;
  /** Version der laufenden App. */
  readonly currentVersion: string;
  readonly stallTimeoutMs?: number;
  /** Freier Platz im Ordner in Bytes. */
  readonly freeSpace?: (folder: string) => Promise<number>;
}

async function freeSpaceIn(folder: string): Promise<number> {
  const { bavail, bsize } = await statfs(folder);
  return bavail * bsize;
}

/**
 * Lädt eine neue Version und setzt sie beim Beenden ein. Installiert wird nur, was der
 * Main-Prozess selbst geprüft hat: Größe und SHA-512 kommen aus einer Update-Datei, deren Signatur
 * direkt vor dem Download gültig war, und werden vor dem Einsetzen noch einmal verglichen.
 *
 * Eingesetzt wird erst, wenn alle Fenster zu und die Notizen gesichert sind ({@link beforeExit}).
 * Unter Windows übernimmt dann der geladene Installer, siehe {@link InstallTarget.installsAfterExit}.
 */
export class UpdateInstaller {
  private phase: UpdateInstallState = { phase: 'unavailable' };
  private listener: () => void = () => undefined;
  private preparing: Promise<void> | null = null;
  private download: AbortController | null = null;
  /** Der letzte Download, bis er seine Datei geschlossen und aufgeräumt hat. */
  private running: Promise<void> = Promise.resolve();
  private ready: VerifiedPackage | null = null;
  /** Was beim Beenden geschehen soll. */
  private plan: 'none' | 'install' | 'restart' = 'none';
  private finishing: Promise<void> | null = null;
  private isFinished = false;
  private outcome: Promise<UpdateOutcome | null> | null = null;

  constructor(private readonly options: UpdateInstallerOptions) {}

  /** Meldet jeden neuen Stand, auch den Fortschritt beim Laden. */
  onChange(listener: () => void): void {
    this.listener = listener;
  }

  /** Der Stand, sobald feststeht, ob sich diese Installation selbst ersetzen kann. */
  async state(): Promise<UpdateInstallState> {
    this.preparing ??= this.prepare();
    await this.preparing;
    return this.phase;
  }

  /** Beginnt den Download, wenn gerade keiner läuft; den Stand meldet {@link onChange}. */
  async start(): Promise<void> {
    await this.state();
    const { target } = this.options;
    if (!target || this.phase.phase !== 'idle') return;
    const download = new AbortController();
    this.download = download;
    this.set({ phase: 'checking' });
    // Ein eben abgebrochener Download räumt seine Datei noch weg.
    this.running = this.running.then(() => this.run(target, download));
    await this.running;
  }

  /** Bricht den Download ab; das Geladene löscht {@link run}. */
  cancel(): void {
    if (!this.download) return;
    this.download.abort();
    this.download = null;
    this.set({ phase: 'idle', error: null });
  }

  /** Merkt vor, was beim Beenden geschieht; `false`, wenn nichts bereitliegt. */
  schedule(plan: 'install' | 'restart'): boolean {
    if (!this.ready) return false;
    this.plan = plan;
    this.set(this.readyState(this.ready, true));
    return true;
  }

  /** Nach „Zurück zu Mycel“: Das Beenden ist abgesagt, damit auch das Update. */
  unschedule(): void {
    if (!this.ready || this.plan === 'none' || this.finishing) return;
    this.plan = 'none';
    this.set(this.readyState(this.ready, false));
  }

  /**
   * Letzter Schritt vor dem Ende des Prozesses, wenn alle Fenster zu sind. Liefert ein Versprechen,
   * solange etwas einzusetzen ist: Der Aufrufer hält das Beenden an und beendet danach erneut.
   * Ohne Auftrag räumt er nur auf.
   */
  beforeExit(): Promise<void> | null {
    if (this.isFinished) return null;
    if (this.finishing) return this.finishing;
    const { target } = this.options;
    if (!target || !this.ready || this.plan === 'none') {
      if (target && (this.download || this.ready)) {
        this.download?.abort();
        rmSync(target.downloadPath, { force: true });
      }
      this.isFinished = true;
      return null;
    }
    this.finishing = this.finish(target, this.ready).finally(() => {
      this.isFinished = true;
    });
    return this.finishing;
  }

  /**
   * Die Oberfläche steht, der Start ist gelungen. Läuft die eben eingesetzte Version, entfällt die
   * Sicherung der alten. Die Meldung gibt es einmal, auch wenn das Fenster neu lädt.
   */
  async started(): Promise<UpdateOutcome | null> {
    const first = this.outcome === null;
    this.outcome ??= this.readOutcome();
    const outcome = await this.outcome;
    return first ? outcome : null;
  }

  /**
   * Ob ein Installer gerade diese Version ersetzt, weil man Mycel kurz nach dem Beenden wieder
   * geöffnet hat. Er beendet Mycel dann ohne Rückfrage, also darf jetzt niemand zu tippen beginnen.
   */
  async isBeingReplaced(): Promise<boolean> {
    const { outcomePath, currentVersion } = this.options;
    try {
      const pending = parsePendingInstall(JSON.parse(await readFile(outcomePath, 'utf8')));
      if (!pending || pending.version === currentVersion) return false;
      const age = Date.now() - (await stat(outcomePath)).mtimeMs;
      return age < INSTALLER_TIMEOUT_MS && isProcessRunning(pending.pid);
    } catch {
      return false;
    }
  }

  private readyState(file: VerifiedPackage, onQuit: boolean): UpdateInstallState {
    const installsAfterExit = this.options.target?.installsAfterExit ?? false;
    return { phase: 'ready', version: file.version, onQuit, installsAfterExit };
  }

  private async checkSpace(
    target: InstallTarget,
    stage: 'download' | 'install',
    packageSize: number,
  ): Promise<void> {
    for (const { folder, bytes } of target.requiredSpace(stage, packageSize)) {
      const needed = bytes + SPARE_BYTES;
      const free = await (this.options.freeSpace ?? freeSpaceIn)(folder);
      if (free < needed) throw new InstallFailure({ code: 'disk-full', needed });
    }
  }

  private set(state: UpdateInstallState): void {
    this.phase = state;
    this.listener();
  }

  /** Löscht dabei Reste eines Downloads, den ein Absturz unterbrochen hat. */
  private async prepare(): Promise<void> {
    const { target } = this.options;
    if (!target || !(await target.isWritable())) return;
    await rm(target.downloadPath, { force: true }).catch(() => undefined);
    this.phase = { phase: 'idle', error: null };
  }

  private async run(target: InstallTarget, download: AbortController): Promise<void> {
    const { signal } = download;
    let next: UpdateInstallState;
    let needed = 0;
    try {
      signal.throwIfAborted();
      const { state, package: file } = await this.options.checker.latestPackage();
      if (!file) {
        throw new InstallFailure({
          code: state.error ? 'check' : state.rejected ? 'forged' : 'gone',
        });
      }
      needed = file.size + SPARE_BYTES;
      if (!(await target.isWritable())) {
        throw new InstallFailure({ code: 'not-writable', folder: target.folder });
      }
      await target.prepareDownload();
      await this.checkSpace(target, 'download', file.size);
      await this.fetchPackage(file, target.downloadPath, signal);
      signal.throwIfAborted();
      this.ready = file;
      next = this.readyState(file, false);
    } catch (error) {
      await rm(target.downloadPath, { force: true }).catch(() => undefined);
      next = { phase: 'idle', error: failureOf(error, needed) };
    }
    // Nach einem Abbruch gilt längst ein neuer Stand.
    if (signal.aborted) return;
    this.download = null;
    this.set(next);
  }

  private async fetchPackage(
    file: VerifiedPackage,
    destination: string,
    signal: AbortSignal,
  ): Promise<void> {
    const { version, size: total } = file;
    const report = (received: number) => {
      signal.throwIfAborted();
      this.set({ phase: 'downloading', version, received, total });
    };
    report(0);

    // `net.fetch` wartet auf eine stehende Verbindung beliebig lange.
    const stalled = new AbortController();
    const limit = this.options.stallTimeoutMs ?? STALL_TIMEOUT_MS;
    let timer = setTimeout(() => stalled.abort(), limit);
    const stop = AbortSignal.any([signal, stalled.signal]);
    const stopped = new Promise<never>((_resolve, reject) => {
      stop.addEventListener('abort', () =>
        reject(new InstallFailure({ code: 'network', message: t('updates.stalled') })),
      );
    });
    stopped.catch(() => undefined);

    try {
      const response = await Promise.race([
        requestGitHub(
          this.options.fetch,
          releaseFileUrl(file.tag, file.name),
          DOWNLOAD_HEADERS,
          stop,
        ),
        stopped,
      ]);
      const reader = response.body?.getReader();
      if (!reader)
        throw new InstallFailure({ code: 'network', message: t('updates.emptyResponse') });
      await rm(destination, { force: true });
      // `wx` legt die Datei neu an und folgt keinem Link, den jemand dorthin gelegt hat.
      const output = await open(destination, 'wx', 0o600);
      const hash = createHash('sha512');
      let received = 0;
      let reported = Date.now();
      try {
        for (;;) {
          const { done, value } = await Promise.race([
            reader.read().catch((error: unknown) => {
              throw new InstallFailure({ code: 'network', message: messageOf(error) });
            }),
            stopped,
          ]);
          if (done) break;
          clearTimeout(timer);
          timer = setTimeout(() => stalled.abort(), limit);
          received += value.byteLength;
          if (received > file.size) throw new InstallFailure({ code: 'forged' });
          hash.update(value);
          await output.writeFile(value);
          if (Date.now() - reported >= PROGRESS_INTERVAL_MS) {
            reported = Date.now();
            report(received);
          }
        }
        await output.sync();
      } finally {
        await output.close();
        void reader.cancel().catch(() => undefined);
      }
      if (received < file.size) {
        throw new InstallFailure({
          code: 'network',
          message: t('updates.incomplete'),
        });
      }
      if (hash.digest('hex') !== file.sha512) throw new InstallFailure({ code: 'forged' });
    } finally {
      clearTimeout(timer);
    }
  }

  private async finish(target: InstallTarget, file: VerifiedPackage): Promise<void> {
    const { version, size } = file;
    let outcome: UpdateOutcome | PendingInstall;
    try {
      await this.verifyDownload(target.downloadPath, file);
      await this.checkSpace(target, 'install', size);
      const pid = await target.install(this.plan === 'restart');
      outcome = pid === null ? { kind: 'updated', version } : { kind: 'installing', version, pid };
    } catch (error) {
      console.error('Update nicht installiert:', error);
      await rm(target.downloadPath, { force: true }).catch(() => undefined);
      outcome = { kind: 'failed', version, error: failureOf(error, size) };
    }
    await this.writeOutcome(outcome).catch((error: unknown) =>
      console.error('Ergebnis des Updates nicht gespeichert:', error),
    );
    // Auch nach einem Fehler: Wer neu starten wollte, bekommt dann die alte Version zurück.
    if (this.plan === 'restart' && outcome.kind !== 'installing') target.relaunchAfterExit();
  }

  /** Zwischen Download und Beenden können Stunden liegen, in denen die Datei offen herumlag. */
  private async verifyDownload(downloadPath: string, file: VerifiedPackage): Promise<void> {
    if ((await stat(downloadPath)).size !== file.size) throw new InstallFailure({ code: 'forged' });
    const hash = createHash('sha512');
    await pipeline(createReadStream(downloadPath), hash);
    if (hash.digest('hex') !== file.sha512) throw new InstallFailure({ code: 'forged' });
  }

  private async writeOutcome(outcome: UpdateOutcome | PendingInstall): Promise<void> {
    const temporary = `${this.options.outcomePath}.tmp`;
    await writeFile(temporary, JSON.stringify(outcome, null, 2), 'utf8');
    await rename(temporary, this.options.outcomePath);
  }

  private async readOutcome(): Promise<UpdateOutcome | null> {
    const { outcomePath, currentVersion, target } = this.options;
    let outcome: UpdateOutcome | null;
    try {
      const stored: unknown = JSON.parse(await readFile(outcomePath, 'utf8'));
      const pending = parsePendingInstall(stored);
      outcome = pending ? this.outcomeOf(pending) : parseUpdateOutcome(stored);
    } catch {
      return null;
    }
    if (outcome && !parseVersion(outcome.version)) outcome = null;
    // Jemand hat nach dem Update die gesicherte alte Version gestartet: Sie darf sich nicht selbst
    // wegräumen, und die Meldung gilt erst der neuen.
    if (outcome?.kind === 'updated' && outcome.version !== currentVersion) return null;
    try {
      if (outcome?.kind === 'updated') await target?.cleanUp();
      await rm(outcomePath, { force: true });
    } catch (error) {
      console.error('Sicherung der alten Version nicht gelöscht:', error);
    }
    return outcome;
  }

  /**
   * Läuft noch die alte Version, ist der Installer gescheitert. Eine noch neuere hat man inzwischen
   * von Hand installiert, dann gibt es nichts mehr zu melden.
   */
  private outcomeOf({ version }: PendingInstall): UpdateOutcome | null {
    const difference = compareVersions(this.options.currentVersion, version);
    if (difference > 0) return null;
    return difference === 0
      ? { kind: 'updated', version }
      : { kind: 'failed', version, error: { code: 'interrupted' } };
  }
}

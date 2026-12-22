import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { access, chmod, constants, copyFile, link, open, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { InstallTarget, SpaceRequirement } from './install-target';

type Environment = Readonly<Record<string, string | undefined>>;

/** Was der Prozess über seinen Start weiß. */
export interface AppImageProcess {
  readonly env: Environment;
  readonly execPath: string;
  /** Argumente ohne das Programm selbst. */
  readonly args: readonly string[];
  readonly pid: number;
  readonly ppid: number;
}

/** Ordner, in den eine AppImage sich ohne FUSE entpackt (`--appimage-extract-and-run`). */
const EXTRACTED_PREFIX = 'appimage_extracted_';
const EXTRACT_AND_RUN = '--appimage-extract-and-run';

/** Setzt der Startcode der AppImage bei jedem Start neu. */
const RUNTIME_VARIABLES = ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD'];
/** Listen, denen `AppRun` Ordner aus der eingehängten AppImage voranstellt. */
const PATH_VARIABLES = ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR'];

/**
 * Wartet auf das Ende der Prozesse vor `--`, dann startet es das Programm dahinter. Eine eigene
 * Shell statt `app.relaunch`: Dessen Hilfsprogramm liegt in der eingehängten AppImage, die mit dem
 * Beenden verschwindet. Nach 30 Sekunden startet es trotzdem, etwa wenn ein beendeter Prozess als
 * Zombie stehen bleibt.
 */
const WAIT_THEN_START = `
tries=0
while [ "$1" != "--" ]; do
  while kill -0 "$1" 2>/dev/null && [ "$tries" -lt 300 ]; do
    sleep 0.1
    tries=$((tries + 1))
  done
  shift
done
shift
exec "$@"
`;

/**
 * Die AppImage hinter dem laufenden Prozess, sonst `null`. `APPIMAGE` allein genügt nicht: Die
 * Variable vererbt sich auch an ein Mycel aus dem Quelltext, das aus dem Terminal einer anderen
 * AppImage startet, und dann ersetzte Mycel dieses fremde Programm.
 */
export function findAppImage({ env, execPath }: AppImageProcess): string | null {
  const file = env['APPIMAGE'];
  const mount = env['APPDIR'];
  if (!file || !mount || !path.isAbsolute(file) || !path.isAbsolute(mount)) return null;
  try {
    const inside = path.relative(realpathSync(mount), realpathSync(execPath));
    if (inside === '' || inside.startsWith('..') || path.isAbsolute(inside)) return null;
    // Hinter einem symbolischen Link soll die Datei selbst ersetzt werden, nicht der Link.
    return realpathSync(file);
  } catch {
    return null;
  }
}

/** Umgebung für den Neustart, ohne Verweise auf die AppImage, die gerade endet. */
export function cleanEnvironment(env: Environment): Record<string, string> {
  const mount = env['APPDIR'];
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || RUNTIME_VARIABLES.includes(name)) continue;
    if (!mount || !PATH_VARIABLES.includes(name)) {
      result[name] = value;
      continue;
    }
    const kept = value
      .split(':')
      .filter((entry) => entry !== mount && !entry.startsWith(`${mount}/`));
    if (kept.length > 0) result[name] = kept.join(':');
  }
  return result;
}

/** Aufruf der Shell, die nach dem Ende dieses Prozesses die AppImage startet. */
export function relaunchCommand(
  appImage: string,
  { env, args, pid, ppid }: AppImageProcess,
): { command: string; args: string[] } {
  // Ohne FUSE läuft Mycel aus einem entpackten Ordner, den der Elternprozess nach dem Ende löscht.
  // Startet Mycel vorher neu, nimmt er ihm die Dateien weg.
  const isExtracted = path.basename(env['APPDIR'] ?? '').startsWith(EXTRACTED_PREFIX);
  return {
    command: '/bin/sh',
    args: [
      '-c',
      WAIT_THEN_START,
      'mycel-relaunch',
      String(pid),
      ...(isExtracted ? [String(ppid)] : []),
      '--',
      appImage,
      ...(isExtracted ? [EXTRACT_AND_RUN] : []),
      ...args,
    ],
  };
}

async function syncPath(target: string): Promise<void> {
  const handle = await open(target, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/**
 * Ersetzt eine AppImage. Das neue Paket liegt schon daneben, also auf demselben Dateisystem, und
 * `rename` tauscht es in einem Schritt: An dem Pfad steht immer eine vollständige Version. Der
 * Dateiname bleibt, damit eigene Starter weiter gehen.
 */
export class AppImageTarget implements InstallTarget {
  readonly folder: string;
  readonly downloadPath: string;
  readonly backupPath: string;
  readonly installsAfterExit = false;

  constructor(
    private readonly appImage: string,
    private readonly process: AppImageProcess,
  ) {
    const { dir, name, ext } = path.parse(appImage);
    this.folder = dir;
    this.downloadPath = path.join(dir, `.${name}${ext}.update`);
    // Sichtbar und mit Endung, damit man die alte Version per Doppelklick starten kann, falls die
    // neue es nicht tut.
    this.backupPath = path.join(dir, `${name}.vorher${ext}`);
  }

  /** `null`, wenn Mycel nicht aus einer AppImage läuft. */
  static detect(process: AppImageProcess): AppImageTarget | null {
    const appImage = findAppImage(process);
    return appImage ? new AppImageTarget(appImage, process) : null;
  }

  async isWritable(): Promise<boolean> {
    try {
      await access(this.appImage, constants.W_OK);
      await access(this.folder, constants.W_OK | constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }

  /** Das Paket liegt schon im Ordner; der Tausch selbst braucht höchstens eine Kopie auf FAT. */
  requiredSpace(stage: 'download' | 'install', packageSize: number): SpaceRequirement[] {
    return stage === 'download' ? [{ folder: this.folder, bytes: packageSize }] : [];
  }

  async prepareDownload(): Promise<void> {
    // Der Ordner der AppImage ist da.
  }

  async install(): Promise<null> {
    const { mode } = await stat(this.appImage);
    await chmod(this.downloadPath, (mode & 0o777) | 0o100);
    await syncPath(this.downloadPath);
    await this.backUp();
    await rename(this.downloadPath, this.appImage);
    // Der Tausch gilt schon; ohne dies könnte ihn höchstens ein Stromausfall zurücknehmen.
    await syncPath(this.folder).catch(() => undefined);
    return null;
  }

  /** Ein zweiter Name für dieselbe Datei kostet keinen Platz; FAT und exFAT brauchen eine Kopie. */
  private async backUp(): Promise<void> {
    await rm(this.backupPath, { force: true });
    try {
      await link(this.appImage, this.backupPath);
    } catch {
      try {
        await copyFile(this.appImage, this.backupPath, constants.COPYFILE_EXCL);
      } catch (error) {
        await rm(this.backupPath, { force: true });
        throw error;
      }
    }
  }

  async cleanUp(): Promise<void> {
    await rm(this.backupPath, { force: true });
  }

  relaunchAfterExit(): void {
    const { command, args } = relaunchCommand(this.appImage, this.process);
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      env: cleanEnvironment(this.process.env),
    });
    child.on('error', (error) => console.error('Mycel startet nicht von selbst neu:', error));
    child.unref();
  }
}

import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { InstallFailure, type InstallTarget, type SpaceRequirement } from './install-target';

/** `nsis.guid` aus electron-builder.yml: Darunter merkt sich der Installer den Ordner von Mycel. */
export const WINDOWS_INSTALL_GUID = 'c80ddfc8-0b6a-55fd-ae76-e0db6281298c';

/**
 * Platz für den Installer: Er entpackt die neue Version erst in den Temp-Ordner und kopiert sie von
 * dort. Geht ihm dabei der Platz aus, ist die alte schon weg, deshalb großzügig.
 */
const INSTALL_BYTES = 1024 * 1024 * 1024;

/**
 * So meldet Node, dass Windows ein Programm nicht starten lässt: keine Rechte, Virenschutz, Smart
 * App Control oder eine Richtlinie der Firma.
 */
const BLOCKED_CODES = ['EACCES', 'EPERM', 'UNKNOWN'];

export interface WindowsInstallation {
  readonly execPath: string;
  /** `%LOCALAPPDATA%`. */
  readonly localAppData: string;
  readonly tempFolder: string;
  /** Ob der Installer Mycel für diesen Nutzer in genau diesen Ordner installiert hat. */
  readonly isRegistered: (folder: string) => Promise<boolean>;
  /** Startet Mycel nach dem Ende dieses Prozesses neu (`app.relaunch`). */
  readonly relaunch: () => void;
}

/**
 * Sucht den Ordner unter dem Eintrag des Installers. `reg query` sucht selbst und antwortet mit dem
 * Exit-Code: Seine Ausgabe wäre bei Umlauten im Pfad unlesbar. Eine Installation für alle Nutzer
 * steht unter `HKLM` und zählt nicht, weil sie Administratorrechte braucht.
 */
export function isRegisteredInstallation(folder: string): Promise<boolean> {
  const systemRoot = process.env['SystemRoot'] ?? 'C:\\Windows';
  return new Promise((resolve) => {
    execFile(
      path.join(systemRoot, 'System32', 'reg.exe'),
      ['query', `HKCU\\Software\\${WINDOWS_INSTALL_GUID}`, '/f', folder, '/d', '/e', '/reg:64'],
      { windowsHide: true },
      (error) => resolve(error === null),
    );
  });
}

/**
 * Ersetzt eine Installation unter Windows. Laufende Programme lassen sich dort nicht überschreiben,
 * deshalb startet Mycel als Letztes den geprüften Installer. Der wartet auf das Ende von Mycel,
 * installiert still in den Ordner, den er sich gemerkt hat, und behält die Verknüpfungen.
 */
export class WindowsTarget implements InstallTarget {
  readonly folder: string;
  readonly downloadPath: string;
  readonly installsAfterExit = true;
  /** Hier legt der Installer von electron-builder eine Kopie von sich ab, die Mycel nicht braucht. */
  private readonly updateFolder: string;
  private cleaning: Promise<void> = Promise.resolve();

  constructor(private readonly installation: WindowsInstallation) {
    this.folder = path.dirname(installation.execPath);
    this.updateFolder = path.join(installation.localAppData, 'mycel-updater');
    this.downloadPath = path.join(this.updateFolder, 'update.exe');
  }

  /** `null`, wenn Mycel nicht vom Installer stammt. */
  static detect(installation: WindowsInstallation): WindowsTarget | null {
    const { dir, name } = path.parse(installation.execPath);
    if (!path.isAbsolute(installation.localAppData)) return null;
    return existsSync(path.join(dir, `Uninstall ${name}.exe`))
      ? new WindowsTarget(installation)
      : null;
  }

  isWritable(): Promise<boolean> {
    return this.installation.isRegistered(this.folder);
  }

  requiredSpace(stage: 'download' | 'install', packageSize: number): SpaceRequirement[] {
    return [
      {
        folder: this.updateFolder,
        bytes: INSTALL_BYTES + (stage === 'download' ? packageSize : 0),
      },
      { folder: this.installation.tempFolder, bytes: INSTALL_BYTES },
      { folder: this.folder, bytes: INSTALL_BYTES },
    ];
  }

  async prepareDownload(): Promise<void> {
    await this.cleaning;
    await mkdir(this.updateFolder, { recursive: true });
  }

  async install(restart: boolean): Promise<number> {
    try {
      return await this.startInstaller(restart);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (!code || !BLOCKED_CODES.includes(code)) throw error;
      console.error('Windows startet den Installer nicht:', error);
      throw new InstallFailure({ code: 'blocked' });
    }
  }

  /** Einen Teil der Fehler wirft `spawn` sofort, andere meldet es erst als Ereignis. */
  private startInstaller(restart: boolean): Promise<number> {
    return new Promise((resolve, reject) => {
      const child = spawn(
        this.downloadPath,
        ['/S', '/currentuser', '--updated', ...(restart ? ['--force-run'] : [])],
        // Nicht im Ordner von Mycel, sonst könnte der Installer ihn nicht ersetzen.
        { cwd: this.installation.tempFolder, detached: true, stdio: 'ignore' },
      );
      child.once('error', reject);
      child.once('spawn', () => {
        child.unref();
        resolve(child.pid!);
      });
    });
  }

  /** Läuft nebenher: Der Installer endet erst, nachdem er Mycel gestartet hat, und sperrt seine Datei. */
  async cleanUp(): Promise<void> {
    this.cleaning = rm(this.updateFolder, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    }).catch((error: unknown) => console.error('Installer nicht gelöscht:', error));
  }

  relaunchAfterExit(): void {
    this.installation.relaunch();
  }
}

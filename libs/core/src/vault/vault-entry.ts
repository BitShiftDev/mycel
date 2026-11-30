/** Zeiten in Millisekunden seit Epoche, Größe in Byte. */
export interface VaultFileStat {
  readonly ctime: number;
  readonly mtime: number;
  readonly size: number;
}

/** Letzter Pfadbestandteil; der Stamm `/` heißt wie der leere Name. */
function nameOf(path: string): string {
  return path === '/' ? '' : path.slice(path.lastIndexOf('/') + 1);
}

/**
 * Gemeinsame Basis von Datei und Ordner im Vault-Modell.
 *
 * Einträge haben eine feste Identität: Beim Umbenennen ändert der Vault Pfad und Eltern desselben
 * Objekts, statt ein neues zu erzeugen. Plugins halten Dateiobjekte über lange Zeit fest und
 * erwarten, dass sie nach einem Umbenennen noch stimmen (Bauplan 6.2, Stufe 1: `TFile`).
 */
abstract class VaultEntryBase {
  private currentPath: string;
  private currentParent: VaultFolder | null;

  protected constructor(path: string, parent: VaultFolder | null) {
    this.currentPath = path;
    this.currentParent = parent;
  }

  /** Vault-relativer, normalisierter Pfad; der Stamm ist `/`. */
  get path(): string {
    return this.currentPath;
  }

  /** Name mit Endung, ohne Ordner. */
  get name(): string {
    return nameOf(this.currentPath);
  }

  get parent(): VaultFolder | null {
    return this.currentParent;
  }

  /** Nur für den Vault: verschiebt den Eintrag im Modell. */
  relocate(path: string, parent: VaultFolder | null): void {
    this.currentPath = path;
    this.currentParent = parent;
  }
}

/** Eine Datei im Vault. */
export class VaultFile extends VaultEntryBase {
  stat: VaultFileStat;

  constructor(path: string, parent: VaultFolder, stat: VaultFileStat) {
    super(path, parent);
    this.stat = stat;
  }

  /** Endung ohne Punkt, so geschrieben wie im Dateinamen; leer, wenn es keine gibt. */
  get extension(): string {
    const name = this.name;
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? '' : name.slice(dot + 1);
  }

  /** Name ohne Endung. */
  get basename(): string {
    const name = this.name;
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? name : name.slice(0, dot);
  }
}

/** Ein Ordner im Vault; der Stamm hat den Pfad `/` und keine Eltern. */
export class VaultFolder extends VaultEntryBase {
  /** Direkte Kinder in Einfügereihenfolge; die Oberfläche sortiert selbst. */
  readonly children: VaultEntry[] = [];

  constructor(path: string, parent: VaultFolder | null) {
    super(path, parent);
  }

  isRoot(): boolean {
    return this.parent === null;
  }
}

export type VaultEntry = VaultFile | VaultFolder;

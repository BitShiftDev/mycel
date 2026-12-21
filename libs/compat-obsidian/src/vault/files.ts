import { VaultFile, VaultFolder, type VaultEntry, type VaultFileStat } from '@mycel/api-v2';
import type { Vault } from './vault';

interface FileLink {
  readonly entry: VaultEntry;
  readonly vault: Vault;
}

/** Verbindung jeder Hülle zu ihrem Eintrag im Vault-Modell; außerhalb, damit Plugins sie nicht sehen. */
const links = new WeakMap<TAbstractFile, FileLink>();
/** Genau eine Hülle je Eintrag: Plugins vergleichen Dateien mit `===` und nutzen sie als Map-Schlüssel. */
const wrappers = new WeakMap<VaultEntry, TAbstractFile>();

const EMPTY_STAT: VaultFileStat = Object.freeze({ ctime: 0, mtime: 0, size: 0 });

/**
 * Datei oder Ordner, wie Plugins sie sehen (Bauplan 6.2, Stufe 1).
 *
 * Eine dünne Hülle um den Eintrag im Vault-Modell von `@mycel/core`: Pfad, Name und Eltern lesen
 * immer den aktuellen Stand. Weil das Modell beim Umbenennen dasselbe Objekt behält, stimmt ein
 * festgehaltenes `TFile` auch danach noch.
 */
export abstract class TAbstractFile {
  get vault(): Vault {
    const link = links.get(this);
    if (!link) throw new Error('Diese Datei gehört zu keinem Vault von Mycel.');
    return link.vault;
  }

  /** Vault-relativer Pfad mit Endung; der Stamm ist `/`. */
  get path(): string {
    return links.get(this)?.entry.path ?? '';
  }

  get name(): string {
    return links.get(this)?.entry.name ?? '';
  }

  get parent(): TFolder | null {
    const link = links.get(this);
    const parent = link?.entry.parent;
    return parent ? (wrapEntry(parent, link.vault) as TFolder) : null;
  }
}

export class TFile extends TAbstractFile {
  get stat(): VaultFileStat {
    const entry = links.get(this)?.entry;
    return entry instanceof VaultFile ? entry.stat : EMPTY_STAT;
  }

  get basename(): string {
    const entry = links.get(this)?.entry;
    return entry instanceof VaultFile ? entry.basename : '';
  }

  get extension(): string {
    const entry = links.get(this)?.entry;
    return entry instanceof VaultFile ? entry.extension : '';
  }
}

/**
 * Datei außerhalb des Vaults (`TExternalFile`, seit API 1.14.4). Mycel öffnet keine solchen
 * Dateien; die Klasse gibt es, damit Plugins mit `instanceof` prüfen und von ihr erben können.
 */
export class TExternalFile extends TFile {
  /** Der Pfad im Dateisystem; ohne eigenen Ort der Pfad, unter dem die Datei geführt wird. */
  getRealPath(): string {
    return this.path;
  }
}

export class TFolder extends TAbstractFile {
  /** Direkte Kinder; jeder Zugriff liefert eine frische Liste mit denselben Hüllen. */
  get children(): TAbstractFile[] {
    const link = links.get(this);
    if (!link || !(link.entry instanceof VaultFolder)) return [];
    return link.entry.children.map((child) => wrapEntry(child, link.vault));
  }

  isRoot(): boolean {
    const entry = links.get(this)?.entry;
    return entry instanceof VaultFolder && entry.isRoot();
  }
}

/** Die Hülle zu einem Eintrag; legt sie beim ersten Zugriff an. */
export function wrapEntry(entry: VaultFile, vault: Vault): TFile;
export function wrapEntry(entry: VaultFolder, vault: Vault): TFolder;
export function wrapEntry(entry: VaultEntry, vault: Vault): TAbstractFile;
export function wrapEntry(entry: VaultEntry, vault: Vault): TAbstractFile {
  let wrapper = wrappers.get(entry);
  if (!wrapper) {
    wrapper = entry instanceof VaultFile ? new TFile() : new TFolder();
    links.set(wrapper, { entry, vault });
    wrappers.set(entry, wrapper);
  }
  return wrapper;
}

/** Der Eintrag im Vault-Modell hinter einer Hülle; wirft bei Objekten, die Mycel nicht kennt. */
export function entryOf(file: TFile): VaultFile;
export function entryOf(file: TFolder): VaultFolder;
export function entryOf(file: TAbstractFile): VaultEntry;
export function entryOf(file: TAbstractFile): VaultEntry {
  const entry = file instanceof TAbstractFile ? links.get(file)?.entry : undefined;
  if (!entry) throw new Error('Unbekannte Datei: nicht über den Vault von Mycel erhalten.');
  return entry;
}

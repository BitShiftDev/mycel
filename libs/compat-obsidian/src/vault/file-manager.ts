import { normalizePath, updateFrontMatter } from '@mycel/api-v2';
import type { DataWriteOptions } from './data-adapter';
import type { TAbstractFile, TFile, TFolder } from './files';
import type { MetadataCache } from './metadata-cache';
import type { Vault } from './vault';

/**
 * `app.fileManager` (Bauplan 6.2, Stufe 1): Dateioperationen, die Nutzereinstellungen beachten.
 *
 * Stand P2: Die Einstellungen aus `.obsidian/app.json` liest Mycel noch nicht; es gelten die
 * Standardwerte (neue Dateien und Anhänge im Vault-Stamm, Wiki-Links). `renameFile` passt Links in
 * anderen Notizen noch nicht an.
 */
export class FileManager {
  readonly #vault: Vault;
  readonly #metadataCache: MetadataCache;

  constructor(vault: Vault, metadataCache: MetadataCache) {
    this.#vault = vault;
    this.#metadataCache = metadataCache;
  }

  /** Ordner für neue Dateien; nach Standardeinstellung der Vault-Stamm. */
  getNewFileParent(_sourcePath: string, _newFilePath?: string): TFolder {
    return this.#vault.getRoot();
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): neue Notiz in `folder`, bei Bedarf mit Zähler. */
  async createNewMarkdownFile(
    folder: TFolder | null | undefined,
    name?: string,
    contents = '',
  ): Promise<TFile> {
    const parent = folder ?? this.getNewFileParent('');
    const prefix = parent.isRoot() ? '' : `${parent.path}/`;
    const base = normalizePath(`${prefix}${(name || 'Unbenannt').replace(/\.md$/i, '')}`);
    return this.#vault.create(this.#vault.getAvailablePath(base, 'md'), contents);
  }

  async renameFile(file: TAbstractFile, newPath: string): Promise<void> {
    return this.#vault.rename(file, newPath);
  }

  async trashFile(file: TAbstractFile): Promise<void> {
    return this.#vault.trash(file, true);
  }

  /**
   * Link auf eine Datei als Wiki-Link, kurz wie `fileToLinktext`: `[[Notiz#Abschnitt|Text]]`.
   * `subpath` beginnt mit `#`; ein leerer `alias` bedeutet keinen Anzeigetext.
   */
  generateMarkdownLink(file: TFile, sourcePath: string, subpath = '', alias = ''): string {
    const linktext = this.#metadataCache.fileToLinktext(file, sourcePath);
    return `[[${linktext}${subpath}${alias ? `|${alias}` : ''}]]`;
  }

  /**
   * Liest die Frontmatter, lässt `fn` das Objekt verändern und schreibt sie in einem Schritt der
   * Warteschlange des Vaults zurück. Wirft bei ungültigem YAML und reicht Fehler aus `fn` weiter;
   * die Datei bleibt dann unverändert.
   */
  async processFrontMatter(
    file: TFile,
    fn: (frontmatter: Record<string, unknown>) => void,
    _options?: DataWriteOptions,
  ): Promise<void> {
    await this.#vault.process(file, (data) => updateFrontMatter(data, fn));
  }

  /**
   * Freier Pfad für einen Anhang. Nach Standardeinstellung liegen Anhänge im Vault-Stamm; gibt es
   * den Namen schon, bekommt er einen Zähler: `Bild.png`, `Bild 1.png`, `Bild 2.png`.
   */
  async getAvailablePathForAttachment(filename: string, _sourcePath?: string): Promise<string> {
    const name = normalizePath(filename).split('/').pop() ?? filename;
    const dot = name.lastIndexOf('.');
    const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    let path = name;
    for (let n = 1; await this.#vault.adapter.exists(path); n++) path = `${base} ${n}${extension}`;
    return path;
  }
}

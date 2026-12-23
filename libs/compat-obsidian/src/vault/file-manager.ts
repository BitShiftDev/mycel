import {
  normalizePath,
  updateFrontMatter,
  type FileOperations,
  type FilePrompts,
} from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import type { DataWriteOptions } from './data-adapter';
import { entryOf, type TAbstractFile, type TFile, type TFolder } from './files';
import type { MetadataCache } from './metadata-cache';
import type { Vault } from './vault';

/** Optionen für {@link FileManager.createNewNote}, wie `NewNoteOptions` in `obsidian.d.ts`. */
export interface NewNoteOptions {
  /** Pfad der aktuellen Datei, für die Wahl des Ordners. */
  sourcePath?: string;
  /** Ordner der neuen Datei statt des eingestellten Ablageorts. */
  parent?: TFolder;
  /** Name oder Pfad; Standard „Unbenannt“. */
  name?: string;
}

/** Eine Endung am Namen, etwa `.canvas`; „Fassung 1.2“ oder „z. B. Notizen“ haben keine. */
const EXTENSION = /\.([a-z][a-z0-9]{0,7})$/i;

/**
 * `app.fileManager` (Bauplan 6.2, Stufe 1): Dateioperationen, die Nutzereinstellungen beachten.
 *
 * Aus `.obsidian/app.json` gilt bisher nur der Ablageort neuer Dateien und `alwaysUpdateLinks`
 * (für `renameFile`); Anhänge landen im Vault-Stamm, Links sind Wiki-Links.
 */
export class FileManager {
  readonly #vault: Vault;
  readonly #metadataCache: MetadataCache;
  readonly #operations: FileOperations | null;
  readonly #prompts: () => FilePrompts | null;
  readonly #open: ((file: TFile) => Promise<void>) | null;

  /**
   * `operations` sind dieselben Dateioperationen wie im Dateibaum; ohne sie (Unit-Tests ohne
   * Workspace) benennt `renameFile` nur um und lässt Links, wie sie sind. `prompts` liefert
   * Löschen und Umbenennen des Dateibaums, sobald es ihn gibt; `open` zeigt eine
   * neue Notiz im Workspace.
   */
  constructor(
    vault: Vault,
    metadataCache: MetadataCache,
    operations: FileOperations | null = null,
    prompts: () => FilePrompts | null = () => null,
    open: ((file: TFile) => Promise<void>) | null = null,
  ) {
    this.#vault = vault;
    this.#metadataCache = metadataCache;
    this.#operations = operations;
    this.#prompts = prompts;
    this.#open = open;
  }

  /**
   * Ordner für neue Dateien nach `newFileLocation` aus `app.json`: Vault-Stamm (Standard), neben
   * der Datei in `sourcePath` oder der Ordner aus `newFileFolderPath`. Gibt es den Ordner nicht,
   * gilt der Stamm.
   */
  getNewFileParent(sourcePath: string, _newFilePath?: string): TFolder {
    const location = this.#vault.getConfig('newFileLocation');
    if (location === 'current') {
      return this.#vault.getFileByPath(sourcePath)?.parent ?? this.#vault.getRoot();
    }
    if (location === 'folder') {
      const path = this.#vault.getConfig('newFileFolderPath');
      const folder = typeof path === 'string' ? this.#vault.getFolderByPath(path) : null;
      if (folder) return folder;
    }
    return this.#vault.getRoot();
  }

  /**
   * Neue, leere Notiz am eingestellten Ablageort; ein Name mit anderer Endung (`Brett.canvas`)
   * gibt eine Datei dieses Typs. Ein Name mit `/` ist ein Pfad, ab `parent` oder ab dem Stamm;
   * fehlende Ordner entstehen. Gibt es den Namen schon, bekommt er einen Zähler.
   */
  async createNewNote(options: NewNoteOptions = {}): Promise<TFile> {
    const name =
      normalizePath(options.name?.trim() || t('fileActions.untitled')).replace(/^\//, '') ||
      t('fileActions.untitled');
    const parent =
      options.parent ??
      (name.includes('/')
        ? this.#vault.getRoot()
        : this.getNewFileParent(options.sourcePath ?? '', name));
    const prefix = parent.isRoot() ? '' : `${parent.path}/`;
    const extension = EXTENSION.exec(name)?.[1] ?? 'md';
    const base = `${prefix}${name.replace(EXTENSION, '')}`;
    await this.#ensureFolder(base.slice(0, Math.max(0, base.lastIndexOf('/'))));
    return this.#vault.create(this.#vault.getAvailablePath(base, extension), '');
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): neue Notiz in `folder`, bei Bedarf mit Zähler. */
  async createNewMarkdownFile(
    folder: TFolder | null | undefined,
    name?: string,
    contents = '',
  ): Promise<TFile> {
    const parent = folder ?? this.getNewFileParent('');
    const prefix = parent.isRoot() ? '' : `${parent.path}/`;
    const base = normalizePath(
      `${prefix}${(name || t('fileActions.untitled')).replace(/\.md$/i, '')}`,
    );
    return this.#vault.create(this.#vault.getAvailablePath(base, 'md'), contents);
  }

  /** Inoffiziell (Stufe 3): wie {@link createNewMarkdownFile} und öffnet die Notiz (Tag Folder). */
  async createAndOpenMarkdownFile(
    folder?: TFolder | null,
    name?: string,
    contents = '',
  ): Promise<TFile> {
    const file = await this.createNewMarkdownFile(folder, name, contents);
    await this.#open?.(file);
    return file;
  }

  /**
   * Benennt um oder verschiebt (`newPath` ist der volle neue Pfad) und passt Links in anderen
   * Notizen an, solange `alwaysUpdateLinks` in `app.json` nicht ausdrücklich `false` ist. Offene
   * Editoren werden vorher gesichert und mitgeschrieben, damit nichts Ungespeichertes verloren
   * geht.
   */
  async renameFile(file: TAbstractFile, newPath: string): Promise<void> {
    if (!this.#operations) return this.#vault.rename(file, newPath);
    await this.#operations.moveTo(entryOf(file), newPath);
  }

  /** Verschiebt in den Papierkorb; `true`, wenn der Eintrag weg ist. Fehler werden geworfen. */
  async trashFile(file: TAbstractFile): Promise<boolean> {
    await this.#vault.trash(file, true);
    return true;
  }

  /**
   * Löscht nach dem Willen des Nutzers (Copilot, Folder Notes, Media Extended). Weicht vom Vorbild
   * ab, mit Absicht: keine Rückfrage, sondern Papierkorb sofort und ein Hinweis mit „Rückgängig“,
   * wie im Dateibaum; nur ein Ordner, der zu groß zum Vorhalten ist, fragt vorher (Bauplan 9.1,
   * Punkt 6). `true`, wenn der Eintrag weg ist. Ohne Dateibaum direkt in den Papierkorb.
   */
  async promptForDeletion(file: TAbstractFile): Promise<boolean> {
    const prompts = this.#prompts();
    if (!prompts) return this.trashFile(file);
    return prompts.trash(entryOf(file).path);
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): lässt den Nutzer einen neuen Namen eingeben (Excalidraw,
   * Copilot, Folder Notes, Thino). Mycel zeigt dafür die Zeile im Dateibaum als Eingabefeld, mit
   * derselben Prüfung des Namens und Links, die mitziehen; das Ergebnis wartet nicht auf die
   * Eingabe.
   */
  async promptForFileRename(file: TAbstractFile): Promise<void> {
    const shown = await this.#prompts()?.rename(entryOf(file).path);
    if (!shown) throw new Error(t('fileActions.cannotRenameHere', { name: file.name }));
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

  /** Legt `path` samt fehlender Elternordner an. */
  async #ensureFolder(path: string): Promise<void> {
    let current = '';
    for (const segment of path.split('/').filter(Boolean)) {
      current = current ? `${current}/${segment}` : segment;
      if (!this.#vault.getAbstractFileByPath(current)) await this.#vault.createFolder(current);
    }
  }
}

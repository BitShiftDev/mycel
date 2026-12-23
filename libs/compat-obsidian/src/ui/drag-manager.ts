import { t } from '@mycel/i18n';
import { EXPLORER_DRAG_TYPE, VAULT_FILE_DRAG_TYPE } from '@mycel/api-v2';
import type { App } from '../api/app';
import { TFile, TFolder, type TAbstractFile } from '../vault/files';

/** Was gerade gezogen wird. Plugins hängen eigene Felder an und erkennen sie am `source` wieder. */
export interface Draggable {
  source?: string;
  type: string;
  icon?: string;
  title?: string;
  file?: TAbstractFile | null;
  files?: TAbstractFile[];
  linktext?: string;
  sourcePath?: string;
  [key: string]: unknown;
}

/** Antwort eines Ziels in `handleDrop`; ohne Antwort nimmt es nichts an. */
export interface DropResult {
  action?: string | null;
  dropEffect?: DataTransfer['dropEffect'];
  hoverEl?: HTMLElement;
  hoverClass?: string;
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3; im Korpus 12 von 100): `app.dragManager`. Plugins melden damit
 * an, welche Datei oder welchen Link sie ziehen, und lesen beim Ablegen {@link draggable}.
 * {@link onDragStart} legt dazu den Link als Text und den Pfad für Mycels Canvas ab, damit Ziehen
 * aus Plugin-Listen in Editor und Canvas ankommt. Was Mycels Dateibaum zieht, steht ebenfalls hier.
 */
export class DragManager {
  draggable: Draggable | null = null;
  /** Hinweis neben dem Zeiger; Mycel zeigt ihn nicht, der Zeiger selbst sagt, was geschieht. */
  action: string | null = null;
  readonly #app: App;
  #sources: { els: HTMLElement[]; cls: string } | null = null;
  #hover: { el: HTMLElement; cls: string } | null = null;

  constructor(app: App, document: Document) {
    this.#app = app;
    document.addEventListener('dragstart', (event) => this.#adoptExplorerDrag(event));
    // In der Einfangphase, damit ein Plugin, das das Ereignis anhält, den Zustand nicht festhält.
    document.addEventListener('dragend', () => this.#clear(), true);
  }

  dragFile(_event: DragEvent, file: TFile, source?: string): Draggable {
    return { source, type: 'file', icon: 'lucide-file', title: file.basename, file };
  }

  dragFiles(_event: DragEvent, files: TAbstractFile[], source?: string): Draggable {
    return {
      source,
      type: 'files',
      icon: 'lucide-files',
      title: t('pluginUi.files', { count: files.length }),
      files,
    };
  }

  dragFolder(_event: DragEvent, folder: TFolder, source?: string): Draggable {
    return { source, type: 'folder', icon: 'lucide-folder', title: folder.name, file: folder };
  }

  dragLink(
    _event: DragEvent,
    linktext: string,
    sourcePath: string,
    title?: string,
    source?: string,
  ): Draggable {
    const [path = ''] = linktext.split('#');
    return {
      source,
      type: 'link',
      icon: 'lucide-link',
      title: title || linktext,
      linktext,
      sourcePath,
      file: this.#app.metadataCache.getFirstLinkpathDest(path, sourcePath),
    };
  }

  /** Beginnt das Ziehen; ohne `draggable` bleibt es beim gewöhnlichen Ziehen des Browsers. */
  onDragStart(event: DragEvent, draggable: Draggable | null | undefined): void {
    if (!draggable) return;
    this.draggable = draggable;
    const data = event.dataTransfer;
    if (!data) return;
    data.effectAllowed = 'all';
    const files = filesOf(draggable);
    if (files.length > 0 && draggable.type !== 'link') {
      data.setData(VAULT_FILE_DRAG_TYPE, files.map((file) => file.path).join('\n'));
    }
    // Hat das Plugin schon einen Text gesetzt (Tag Wrangler, Quiet Outline), gilt der.
    if (data.getData('text/plain') === '') {
      const text = this.#textOf(draggable, files);
      if (text) data.setData('text/plain', text);
    }
  }

  /** Macht `el` ziehbar; `create` liefert beim Start, was gezogen wird. Meldet ab. */
  handleDrag(el: HTMLElement, create: (event: DragEvent) => Draggable | null): () => void {
    el.draggable = true;
    const listener = (event: DragEvent) => this.onDragStart(event, create(event));
    el.addEventListener('dragstart', listener);
    return () => el.removeEventListener('dragstart', listener);
  }

  /**
   * Macht `el` zum Ziel. `accept` läuft beim Darüberziehen mit `isOver = true` und beim Ablegen mit
   * `false`; liefert es ein Ergebnis, ist die Ablage erlaubt. Meldet ab.
   */
  handleDrop(
    el: HTMLElement,
    accept: (
      event: DragEvent,
      draggable: Draggable | null,
      isOver: boolean,
    ) => DropResult | null | undefined,
  ): () => void {
    const over = (event: DragEvent) => {
      const result = accept(event, this.draggable, true);
      if (!result) return;
      event.preventDefault();
      if (event.dataTransfer && result.dropEffect)
        event.dataTransfer.dropEffect = result.dropEffect;
      this.setAction(result.action ?? null);
      if (result.hoverEl && result.hoverClass) this.updateHover(result.hoverEl, result.hoverClass);
    };
    const leave = () => this.updateHover(null);
    const drop = (event: DragEvent) => {
      const result = accept(event, this.draggable, false);
      this.updateHover(null);
      if (result) event.preventDefault();
    };
    el.addEventListener('dragover', over);
    el.addEventListener('dragleave', leave);
    el.addEventListener('drop', drop);
    return () => {
      el.removeEventListener('dragover', over);
      el.removeEventListener('dragleave', leave);
      el.removeEventListener('drop', drop);
    };
  }

  /** Klasse an den gezogenen Elementen, bis das Ziehen endet. */
  updateSource(els: HTMLElement[] | null, cls: string): void {
    if (this.#sources) toggleAll(this.#sources.els, this.#sources.cls, false);
    this.#sources = els ? { els, cls } : null;
    if (els) toggleAll(els, cls, true);
  }

  /** Klasse am Element unter dem Zeiger; das vorige verliert sie. */
  updateHover(el: HTMLElement | null, cls = 'is-being-dragged-over'): void {
    if (this.#hover) toggleAll([this.#hover.el], this.#hover.cls, false);
    this.#hover = el ? { el, cls } : null;
    if (el) toggleAll([el], cls, true);
  }

  setAction(action: string | null): void {
    this.action = action;
  }

  #clear(): void {
    this.draggable = null;
    this.action = null;
    this.updateSource(null, '');
    this.updateHover(null);
  }

  #textOf(draggable: Draggable, files: readonly TFile[]): string {
    if (typeof draggable.linktext === 'string') return `[[${draggable.linktext}]]`;
    const links = files.map((file) => {
      const link = this.#app.fileManager.generateMarkdownLink(file, '');
      return file.extension === 'md' ? link : `!${link}`;
    });
    return links.join('\n') || (draggable.title ?? '');
  }

  /** Mycels Dateibaum zieht selbst; Plugins mit eigenen Ablagen (Excalidraw) erfahren hier, was. */
  #adoptExplorerDrag(event: DragEvent): void {
    if (this.draggable) return;
    const paths = event.dataTransfer?.getData(EXPLORER_DRAG_TYPE);
    if (!paths) return;
    const entries = (JSON.parse(paths) as string[]).flatMap(
      (path) => this.#app.vault.getAbstractFileByPath(path) ?? [],
    );
    const [first] = entries;
    if (entries.length > 1) this.draggable = this.dragFiles(event, entries, 'file-explorer');
    else if (first instanceof TFile) this.draggable = this.dragFile(event, first, 'file-explorer');
    else if (first instanceof TFolder) {
      this.draggable = this.dragFolder(event, first, 'file-explorer');
    }
  }
}

function filesOf(draggable: Draggable): TFile[] {
  const entries = draggable.files ?? (draggable.file ? [draggable.file] : []);
  return entries.filter((entry): entry is TFile => entry instanceof TFile);
}

function toggleAll(els: readonly HTMLElement[], cls: string, on: boolean): void {
  const classes = cls.split(/\s+/).filter(Boolean);
  for (const el of els) for (const name of classes) el.classList.toggle(name, on);
}

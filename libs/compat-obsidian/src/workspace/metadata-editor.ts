import { Notice } from '../ui/notice';
import type { MarkdownView } from './markdown-view';

/** Ändert die Frontmatter im Editor; `false`, wenn das nicht geht (ungültiges YAML). */
type ApplyFrontmatter = (update: (frontmatter: Record<string, unknown>) => void) => boolean;

/** Eine Zeile im Eigenschaften-Editor, wie Plugins sie inoffiziell durchgehen. */
export interface RenderedProperty {
  readonly containerEl: HTMLElement;
  readonly entry: { readonly key: string; readonly value: unknown };
  /** Plugins stoßen damit das Neuzeichnen an; Mycel zeichnet Änderungen selbst. */
  renderProperty(entry?: unknown, force?: boolean): void;
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `markdownView.metadataEditor`, über das Plugins wie Pretty
 * Properties und Metadata Menu die Zeilen der Eigenschaften finden. Eine Sicht auf das DOM des
 * Eigenschaften-Editors aus API v2: Jeder Zugriff liest, was gerade gezeichnet ist.
 */
export class MetadataEditorView {
  readonly #rows = new WeakMap<HTMLElement, RenderedProperty>();
  readonly #detached = new Map<string, HTMLElement>();

  constructor(
    readonly owner: MarkdownView,
    private readonly apply: ApplyFrontmatter,
  ) {}

  /**
   * Führt `properties` in die Frontmatter der Notiz ein, als Editor-Änderung mit Rückgängig.
   * Templater gibt hierüber die Eigenschaften einer eingefügten Vorlage weiter: Listen werden
   * vereinigt, ein gefüllter Wert der Vorlage gilt, ein leerer lässt den vorhandenen stehen.
   */
  insertProperties(properties: Record<string, unknown>): void {
    if (Object.keys(properties).length === 0) return;
    const applied = this.apply((frontmatter) => {
      for (const [key, value] of Object.entries(properties)) {
        frontmatter[key] = merged(frontmatter[key], value);
      }
    });
    if (!applied) {
      new Notice(
        'Die Eigenschaften ließen sich nicht einfügen. Bitte die Frontmatter der Notiz prüfen.',
      );
    }
  }

  get containerEl(): HTMLElement | null {
    const view = this.owner;
    const scope = view.getMode() === 'preview' ? view.previewMode.containerEl : view.contentEl;
    return scope.querySelector<HTMLElement>('.metadata-container');
  }

  get contentEl(): HTMLElement {
    return this.#findOrDetached('metadata-content', 'div');
  }

  get propertyListEl(): HTMLElement {
    return this.#findOrDetached('metadata-properties', 'div');
  }

  get addPropertyButtonEl(): HTMLElement {
    return this.#findOrDetached('metadata-add-button', 'button');
  }

  get rendered(): RenderedProperty[] {
    const rows = this.containerEl?.querySelectorAll<HTMLElement>('.metadata-property') ?? [];
    return [...rows].filter((row) => row.dataset['propertyKey']).map((row) => this.#row(row));
  }

  /**
   * Das Element mit dieser Klasse, ohne gezeichnete Eigenschaften ein loses: Plugins hängen es
   * ungeprüft um oder hören darauf (Metadata Menu).
   */
  #findOrDetached(className: string, tag: 'div' | 'button'): HTMLElement {
    const drawn = this.containerEl?.querySelector<HTMLElement>(`.${className}`);
    if (drawn) return drawn;
    let detached = this.#detached.get(className);
    if (!detached) {
      detached = this.owner.contentEl.ownerDocument.createElement(tag);
      detached.className = className;
      this.#detached.set(className, detached);
    }
    return detached;
  }

  #row(containerEl: HTMLElement): RenderedProperty {
    let row = this.#rows.get(containerEl);
    if (!row) {
      const view = this.owner;
      const key = containerEl.dataset['propertyKey'] ?? '';
      row = {
        containerEl,
        entry: {
          key,
          get value(): unknown {
            const file = view.file;
            return file ? view.app.metadataCache.getFileCache(file)?.frontmatter?.[key] : undefined;
          },
        },
        renderProperty: () => undefined,
      };
      this.#rows.set(containerEl, row);
    }
    return row;
  }
}

function merged(current: unknown, added: unknown): unknown {
  if (current === undefined) return added;
  if (added === undefined || added === null || added === '') return current;
  if (!Array.isArray(current) && !Array.isArray(added)) return added;
  const list = [current].flat().filter((item) => item !== null && item !== '');
  for (const item of [added].flat()) {
    if (!list.some((existing) => JSON.stringify(existing) === JSON.stringify(item))) {
      list.push(item);
    }
  }
  return list;
}

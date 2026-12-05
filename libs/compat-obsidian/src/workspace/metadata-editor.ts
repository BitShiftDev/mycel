import type { MarkdownView } from './markdown-view';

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

  constructor(readonly owner: MarkdownView) {}

  get containerEl(): HTMLElement | null {
    const view = this.owner;
    const scope = view.getMode() === 'preview' ? view.previewMode.containerEl : view.contentEl;
    return scope.querySelector<HTMLElement>('.metadata-container');
  }

  get contentEl(): HTMLElement | null {
    return this.#find('.metadata-content');
  }

  get propertyListEl(): HTMLElement | null {
    return this.#find('.metadata-properties');
  }

  get addPropertyButtonEl(): HTMLElement | null {
    return this.#find('.metadata-add-button');
  }

  get rendered(): RenderedProperty[] {
    const rows = this.containerEl?.querySelectorAll<HTMLElement>('.metadata-property') ?? [];
    return [...rows].filter((row) => row.dataset['propertyKey']).map((row) => this.#row(row));
  }

  #find(selector: string): HTMLElement | null {
    return this.containerEl?.querySelector<HTMLElement>(selector) ?? null;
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

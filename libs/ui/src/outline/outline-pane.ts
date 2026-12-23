import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { Menu, type VaultFile } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { toggleFileBookmark } from '../bookmarks/bookmark-actions';
import { Icon } from '../icons/icon';
import { VaultSession } from '../session/vault-session';
import {
  activeOutlineEntry,
  outlineEntries,
  visibleActiveEntry,
  visibleOutline,
  type OutlineEntry,
} from './outline-entries';

/**
 * Inhalt der View „Gliederung“ (Bauplan 5, P4: outline): die Überschriften der Notiz im aktiven
 * Editor als Baum.
 *
 * Anders als in Obsidian folgt die Liste dem Text im Editor, nicht dem gespeicherten Stand, und
 * markiert den Abschnitt, in dem der Cursor steht. Ein Filterfeld steht immer sichtbar oben, und
 * Einträge lassen sich per Tastatur und Kontextmenü (Lesezeichen, Link kopieren) bedienen.
 */
@Component({
  selector: 'my-outline-pane',
  imports: [Icon],
  templateUrl: './outline-pane.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'outline link-pane' },
})
export class OutlinePane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Teil von „Umfeld“: eigene Überschrift, ohne Hinweise für den leeren Zustand. */
  readonly embedded = input(false, { transform: booleanAttribute });

  protected readonly filter = signal('');

  protected readonly file = computed<VaultFile | null>(() => {
    this.session.editorVersion();
    return this.session.workbench()?.activeEditor.view?.file ?? null;
  });

  protected readonly entries = computed(() => {
    this.session.editorVersion();
    const headings = this.session.workbench()?.activeEditor.metadata()?.headings ?? [];
    return outlineEntries(headings);
  });

  /** Zugeklappte Überschriften; beginnt bei jeder anderen Notiz neu. */
  private readonly collapsed = linkedSignal<VaultFile | null, ReadonlySet<string>>({
    source: this.file,
    computation: (file, previous) =>
      previous && previous.source?.path === file?.path ? previous.value : new Set<string>(),
  });

  protected readonly visible = computed(() =>
    visibleOutline(this.entries(), this.collapsed(), this.filter()),
  );

  protected readonly active = computed(() => {
    this.session.selectionVersion();
    const cursor = this.session.workbench()?.activeEditor.cursor() ?? null;
    return visibleActiveEntry(this.visible(), activeOutlineEntry(this.entries(), cursor));
  });

  protected readonly allCollapsed = computed(() => {
    const parents = this.entries().filter((entry) => entry.hasChildren);
    return parents.length > 0 && parents.every((entry) => this.collapsed().has(entry.key));
  });

  protected readonly hasParents = computed(() => this.entries().some((entry) => entry.hasChildren));

  constructor() {
    // Die aktuelle Überschrift bleibt im Blick, auch in langen Gliederungen.
    afterRenderEffect(() => {
      this.active();
      // Im Umfeld würde das die ganze Spalte verschieben, während man darunter liest.
      if (this.embedded()) return;
      this.host.nativeElement
        .querySelector('.tree-item-self.is-active')
        ?.scrollIntoView({ block: 'nearest' });
    });
  }

  protected isCollapsed(entry: OutlineEntry): boolean {
    return this.collapsed().has(entry.key);
  }

  protected toggle(entry: OutlineEntry): void {
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (!next.delete(entry.key)) next.add(entry.key);
      return next;
    });
  }

  protected toggleAll(): void {
    const collapse = !this.allCollapsed();
    this.collapsed.set(
      new Set(
        collapse
          ? this.entries()
              .filter((entry) => entry.hasChildren)
              .map((e) => e.key)
          : [],
      ),
    );
  }

  protected setFilter(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.filter.set(event.target.value);
  }

  protected clearFilter(input: HTMLInputElement): void {
    this.filter.set('');
    input.value = '';
    input.focus();
  }

  protected reveal(entry: OutlineEntry): void {
    this.session.workbench()?.activeEditor.reveal(entry.offset);
  }

  protected showMenu(entry: OutlineEntry, event: MouseEvent): void {
    const workbench = this.session.workbench();
    const file = this.file();
    if (!workbench || !file) return;
    event.preventDefault();
    const bookmarks = workbench.bookmarks;
    const subpath = `#${entry.heading}`;
    const document = this.host.nativeElement.ownerDocument;
    const menu = new Menu(workbench.icons).addItem({
      title: t('outline.goToHeading'),
      icon: 'corner-down-right',
      onClick: () => this.reveal(entry),
    });
    if (bookmarks) {
      menu.addItem({
        title: bookmarks.findFile(file.path, subpath)
          ? t('menu.removeBookmark')
          : t('menu.addBookmark'),
        icon: 'bookmark',
        onClick: () => toggleFileBookmark(bookmarks, document, file.path, subpath),
      });
    }
    menu
      .addItem({
        title: t('outline.copyLink'),
        icon: 'link',
        onClick: () =>
          void navigator.clipboard
            .writeText(`[[${file.basename}${subpath}]]`)
            .catch((error: unknown) => console.error('Link ließ sich nicht kopieren:', error)),
      })
      .showAtMouseEvent(event);
  }
}

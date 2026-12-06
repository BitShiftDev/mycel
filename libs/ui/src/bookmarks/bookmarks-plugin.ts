import type { EnvironmentInjector } from '@angular/core';
import { Bookmarks, type Workspace, type WorkspaceLeaf } from '@mycel/api-v2';
import { VaultFile } from '@mycel/core';
import { activeOutlineEntry, outlineEntries } from '../outline/outline-entries';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { toggleFileBookmark, toggleFolderBookmark } from './bookmark-actions';
import { BOOKMARKS_HOVER_SOURCE } from './bookmarks-ids';
import type { BookmarksPane } from './bookmarks-pane';

/** View-Typ wie beim gleichnamigen Core-Plugin. */
export const BOOKMARKS_VIEW_TYPE = 'bookmarks';

class BookmarksView extends AngularView<BookmarksPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./bookmarks-pane').then((module) => module.BookmarksPane) },
      injector,
    );
  }

  getViewType(): string {
    return BOOKMARKS_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Lesezeichen';
  }

  override getIcon(): string {
    return 'bookmark';
  }
}

let workspace: Workspace | null = null;

const dock = dockViewPlugin({
  id: 'bookmarks',
  viewType: BOOKMARKS_VIEW_TYPE,
  side: 'left',
  commandName: 'Lesezeichen anzeigen',
  icon: 'bookmark',
  createView: (leaf, { injector }) => new BookmarksView(leaf, injector),
  load: ({ workbench, vault, disposables }) => {
    const bookmarks = new Bookmarks(vault.adapter, { vault });
    disposables.add(() => bookmarks.dispose());
    disposables.add(workbench.provideBookmarks(bookmarks));
    void bookmarks.load();
    disposables.add(
      workbench.hoverLinks.registerSource(BOOKMARKS_HOVER_SOURCE, {
        display: 'Lesezeichen',
        defaultMod: true,
      }),
    );
    const document = workbench.document;
    disposables.add(
      workbench.fileMenus.add((menu, { entry, source }) => {
        // Das Menü eines Tabs bringt seinen Eintrag selbst mit.
        if (source !== 'file-explorer-context-menu') return;
        const isFile = entry instanceof VaultFile;
        const found = isFile ? bookmarks.findFile(entry.path) : bookmarks.findFolder(entry.path);
        const toggle = isFile ? toggleFileBookmark : toggleFolderBookmark;
        menu.addItem({
          title: found ? 'Lesezeichen entfernen' : 'Lesezeichen setzen',
          icon: 'bookmark',
          // Das Dokument des Hauptfensters: dort erscheint der Hinweis mit „Rückgängig“.
          onClick: () => toggle(bookmarks, document, entry.path),
        });
      }),
    );

    disposables.add(
      workbench.commands.register({
        id: 'bookmarks:bookmark-current-view',
        name: 'Lesezeichen für die aktive Datei setzen oder entfernen',
        icon: 'bookmark',
        isEnabled: () => workspace?.getActiveFile() != null,
        run: () => {
          const path = workspace?.getActiveFile();
          if (path) toggleFileBookmark(bookmarks, document, path);
        },
      }),
    );

    /** Überschrift des Abschnitts, in dem der Cursor steht. */
    const headingAtCursor = () => {
      const active = workbench.activeEditor;
      const entries = outlineEntries(active.metadata()?.headings ?? []);
      return activeOutlineEntry(entries, active.cursor());
    };
    disposables.add(
      workbench.commands.register({
        id: 'bookmarks:bookmark-current-heading',
        name: 'Lesezeichen für die Überschrift am Cursor setzen oder entfernen',
        icon: 'heading',
        isEnabled: () => headingAtCursor() !== null,
        run: () => {
          const file = workbench.activeEditor.view?.file;
          const heading = headingAtCursor();
          if (file && heading) {
            toggleFileBookmark(bookmarks, document, file.path, `#${heading.heading}`);
          }
        },
      }),
    );
  },
});

/**
 * Lesezeichen als internes Plugin (Bauplan 5, P4): Speicher (`workbench.bookmarks`), die View in
 * der linken Seitenleiste und Befehle zum Setzen. `bookmarks:open` zeigt die View.
 */
export const bookmarksPlugin: CorePlugin = {
  id: 'bookmarks',
  load(context) {
    workspace = null;
    context.disposables.add(() => {
      workspace = null;
    });
    dock.load(context);
  },
  async onLayoutReady(current) {
    workspace = current;
    await dock.onLayoutReady?.(current);
  },
};

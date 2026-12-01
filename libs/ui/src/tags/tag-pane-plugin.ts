import type { EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { TagNotesOpener } from './tag-notes-opener';
import { TagPane } from './tag-pane';

/** View-Typ wie beim Core-Plugin `tag-pane`, damit `getLeavesOfType('tag')` greift. */
export const TAG_VIEW_TYPE = 'tag';

class TagView extends AngularView<TagPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(leaf, TagPane, injector);
  }

  getViewType(): string {
    return TAG_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Tags';
  }

  override getIcon(): string {
    return 'tag';
  }
}

/**
 * Tag-Übersicht als internes Plugin (Bauplan 5, P2), standardmäßig in der rechten Seitenleiste.
 * Übernimmt auch Klicks auf Tags in der Leseansicht und zeigt die Notizen mit diesem Tag; dafür
 * lädt es nach `markdownEditorPlugin`, das den Renderer bereitstellt.
 */
export const tagPanePlugin = dockViewPlugin({
  id: 'tag-pane',
  viewType: TAG_VIEW_TYPE,
  side: 'right',
  commandName: 'Tags anzeigen',
  icon: 'tag',
  createView: (leaf, { injector }) => new TagView(leaf, injector),
  load: ({ workbench, injector, disposables }) => {
    const renderer = workbench.markdownRenderer;
    if (!renderer) return;
    const opener = injector.get(TagNotesOpener);
    renderer.tagOpener = (tag) => opener.open(tag);
    disposables.add(() => {
      renderer.tagOpener = null;
    });
  },
});

import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import type { WorkspaceLeaf } from '@mycel/api-v2';
import { AngularView } from '../workspace/angular-view';
import { dockViewPlugin } from '../workspace/dock-view-plugin';
import { GlobalSearch } from '../search/global-search';
import type { TagPane } from './tag-pane';

/** View-Typ wie beim Core-Plugin `tag-pane`, damit `getLeavesOfType('tag')` greift. */
export const TAG_VIEW_TYPE = 'tag';

class TagView extends AngularView<TagPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(leaf, { load: () => import('./tag-pane').then((module) => module.TagPane) }, injector);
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
 * Übernimmt auch Klicks auf Tags in der Leseansicht und sucht die Notizen mit diesem Tag; dafür
 * lädt es nach `markdownEditorPlugin`, das den Renderer bereitstellt.
 */
export const tagPanePlugin = dockViewPlugin({
  id: 'tag-pane',
  viewType: TAG_VIEW_TYPE,
  side: 'right',
  commandName: t('commands.showTags'),
  icon: 'tag',
  createView: (leaf, { injector }) => new TagView(leaf, injector),
  load: ({ workbench, injector, disposables }) => {
    const renderer = workbench.markdownRenderer;
    if (!renderer) return;
    const globalSearch = injector.get(GlobalSearch);
    renderer.tagOpener = (tag) => globalSearch.open(`tag:${tag}`);
    disposables.add(() => {
      renderer.tagOpener = null;
    });
  },
});

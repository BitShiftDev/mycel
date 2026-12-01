import { MARKDOWN_VIEW_TYPE, MarkdownView } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/**
 * Öffnet `.md`-Dateien im Editor mit Live Preview (Bauplan 5, P1). Die View selbst ist reines DOM
 * aus API v2; Angular rendert nicht hinein (Bauplan 4.1, Regel 3).
 */
export const markdownEditorPlugin: CorePlugin = {
  id: 'markdown-editor',
  load({ workbench, vault, disposables }) {
    disposables.add(
      workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault)),
    );
    disposables.add(workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE));
  },
};

import {
  FileExplorerView as FileExplorerRuntime,
  MarkdownView as MarkdownRuntime,
  PdfView as PdfRuntime,
  type WorkspaceView,
} from '@mycel/api-v2';
import { FileExplorerView } from './file-explorer-view';
import { InternalView } from './internal-view-base';
import { MarkdownView } from './markdown-view';
import { PdfView } from './pdf-view';
import type { View } from './view';
import type { WorkspaceLeaf } from './workspace-leaf';

export { InternalView };

const internalViews = new WeakMap<WorkspaceView, View>();

/**
 * Je View von API v2 immer dieselbe Hülle, damit Vergleiche mit `===` halten. Editor,
 * Dateibaum und PDF bekommen eigene Hüllen, alle anderen eigenen Views ein {@link InternalView}.
 */
export function internalViewOf(leaf: WorkspaceLeaf, view: WorkspaceView): View {
  let wrapper = internalViews.get(view);
  if (!wrapper) {
    wrapper = createWrapper(leaf, view);
    internalViews.set(view, wrapper);
  }
  return wrapper;
}

function createWrapper(leaf: WorkspaceLeaf, view: WorkspaceView): View {
  if (view instanceof MarkdownRuntime) return new MarkdownView(leaf, view);
  if (view instanceof FileExplorerRuntime) return new FileExplorerView(leaf, view);
  if (view instanceof PdfRuntime) return new PdfView(leaf, view);
  return new InternalView(leaf, view);
}

/** Die Hülle zum Editor aus API v2; `leaf` ist die Hülle seines Tabs. */
export function markdownViewOf(leaf: WorkspaceLeaf, view: MarkdownRuntime): MarkdownView {
  return internalViewOf(leaf, view) as MarkdownView;
}

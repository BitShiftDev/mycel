import type { CorePlugin, CorePluginContext } from '../session/core-plugin';

let open: CorePluginContext | null = null;

/**
 * Werkzeuge beim Schreiben: Formatbefehle, Suchen und Ersetzen, Vorschläge für Links und Tags und
 * eingefügte Bilder. Das Startbundle hat keinen Platz; alles Weitere lädt per `import()`, noch vor
 * den Community-Plugins.
 */
export const editorToolsPlugin: CorePlugin = {
  id: 'editor-tools',
  load(context) {
    open = context;
    context.disposables.add(() => (open = null));
  },
  async onLayoutReady(workspace) {
    const context = open;
    const { installEditorTools } = await import('./editor-tools');
    // Der Vault kann inzwischen wieder zu sein.
    if (context && context === open) installEditorTools(context, workspace);
  },
};

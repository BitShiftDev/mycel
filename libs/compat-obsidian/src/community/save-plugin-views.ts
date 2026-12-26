import { hasVault, type App } from '../api/app';
import { pluginRegistrations, type Plugin } from '../api/plugin';
import { TextFileView } from '../workspace/text-file-view';

/** So lange wartet das Entladen höchstens; ein hängendes Plugin muss sich abschalten lassen. */
export const SAVE_VIEWS_WAIT_MS = 5000;

/**
 * Speichert, was in den offenen Views eines Plugins noch offen ist, bevor es entlädt. Danach ist es
 * zu spät: Excalidraw räumt in `onunload` seine Einstellungen weg, ohne die seine Zeichnungen beim
 * Schließen nicht mehr speichern, und die letzten Striche wären verloren.
 */
export async function savePluginViews(app: App, plugin: Plugin): Promise<void> {
  if (!hasVault(app)) return;
  const types = new Set(pluginRegistrations(plugin).viewTypes);
  const saves: Promise<void>[] = [];
  app.workspace.iterateAllLeaves(({ view }) => {
    if (!(view instanceof TextFileView) || !types.has(view.getViewType())) return;
    const path = view.file?.path ?? '?';
    saves.push(
      // Auch ein Fehler, den `save` sofort wirft, soll die übrigen nicht aufhalten.
      Promise.resolve()
        .then(() => view.save())
        .catch((error: unknown) => console.error(`Speichern von „${path}“ fehlgeschlagen:`, error)),
    );
  });
  if (saves.length === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, SAVE_VIEWS_WAIT_MS);
  });
  await Promise.race([Promise.all(saves), timeout]);
  clearTimeout(timer);
}

import { MarkdownView, type Workspace } from '@mycel/api-v2';
import { describeError } from '@mycel/core';
import { t } from '@mycel/i18n';

/**
 * Speichert alles, was in offenen Tabs noch nicht gespeichert ist, und beschreibt, welche Notizen
 * dabei scheiterten; `null`, wenn alle gesichert sind. Vor dem Beenden ginge ein Fehler sonst nur in
 * die Konsole, und der Text wäre mit dem Fenster weg; dem Sync fehlte er.
 */
export async function saveOpenViews(workspace: Workspace): Promise<string | null> {
  const failed: string[] = [];
  for (const leaf of workspace.openLeaves()) {
    const view = leaf.view;
    try {
      await view?.flush?.();
    } catch (error) {
      // Ansichten von Plugins melden ihre Fehler selbst; hier hielten sie sonst alles auf.
      console.error(`Speichern in „${view?.getDisplayText() ?? ''}“ fehlgeschlagen:`, error);
    }
    if (!(view instanceof MarkdownView) || !view.hasUnsavedChanges()) continue;
    failed.push(
      `${t('common.quoted', { name: view.file?.path ?? '' })} (${describeError(view.lastSaveError)})`,
    );
  }
  if (failed.length === 0) return null;
  return failed.length === 1
    ? t('session.unsavedNote', { note: failed[0]! })
    : t('session.unsavedNotes', { count: failed.length, notes: failed.join('; ') });
}

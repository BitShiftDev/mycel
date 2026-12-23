import type { Injector } from '@angular/core';
import { t } from '@mycel/i18n';
import { openSingleTab } from '../workspace/open-single-tab';
import { showError } from '../workspace/offer-undo';
import { VaultSession } from '../session/vault-session';
import { StudyLibrary, type QuizRequest } from './study-library';

export const FLASHCARDS_VIEW_TYPE = 'mycel-flashcards';

/** Öffnet die Karteikarten; mit `request` beginnt dort gleich eine Runde. */
export async function openFlashcards(
  injector: Injector,
  request: QuizRequest | null = null,
): Promise<void> {
  const session = injector.get(VaultSession);
  const workspace = session.workspace();
  const workbench = session.workbench();
  if (!workspace || !workbench) return;
  injector.get(StudyLibrary).request.set(request);
  try {
    await openSingleTab(workspace, FLASHCARDS_VIEW_TYPE);
  } catch (error) {
    showError(workbench.document, t('study.openFailed'), error);
  }
}

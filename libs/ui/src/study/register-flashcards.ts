import { currentProfile, t } from '@mycel/i18n';
import { type EnvironmentInjector } from '@angular/core';
import { type Workspace, type WorkspaceLeaf } from '@mycel/api-v2';
import { isConflictCopy } from '@mycel/core';
import { isDeckPath } from '@mycel/core/study';
import type { CorePluginContext } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { addRibbonAction } from '../workspace/ribbon-action';
import type { FlashcardsPane } from './flashcards-pane';
import { FLASHCARDS_VIEW_TYPE, openFlashcards } from './open-flashcards';

export const OPEN_FLASHCARDS_COMMAND = 'mycel-flashcards:open';
export const QUIZ_FILE_COMMAND = 'mycel-flashcards:quiz-file';

class FlashcardsView extends AngularView<FlashcardsPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./flashcards-pane').then((module) => module.FlashcardsPane) },
      injector,
    );
  }

  getViewType(): string {
    return FLASHCARDS_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.flashcards');
  }

  override getIcon(): string {
    return 'layers';
  }
}

/**
 * Karteikarten abfragen: Ansicht, Befehle und Einträge in den Menüs der Dateien. Ohne Lernplan
 * im Profil bleibt nur die Ansicht, damit ein gespeicherter Tab weiter aufgeht.
 */
export function registerFlashcards(
  { workbench, injector, disposables }: CorePluginContext,
  workspaceOf: () => Workspace | null,
): void {
  const open = () => void openFlashcards(injector);
  const quiz = (path: string) => void openFlashcards(injector, { paths: [path], mode: 'all' });
  const activeDeck = () => {
    const path = workspaceOf()?.getActiveFile() ?? '';
    return isDeckPath(path) && !isConflictCopy({ path }) ? path : null;
  };
  disposables.add(
    workbench.views.register(FLASHCARDS_VIEW_TYPE, (leaf) => new FlashcardsView(leaf, injector)),
  );
  if (!currentProfile().features.studyPlan) return;
  disposables.add(
    workbench.commands.register({
      id: OPEN_FLASHCARDS_COMMAND,
      name: t('commands.openFlashcards'),
      icon: 'layers',
      isEnabled: () => workspaceOf() !== null,
      run: open,
    }),
  );
  disposables.add(
    workbench.commands.register({
      id: QUIZ_FILE_COMMAND,
      name: t('commands.studyFile'),
      icon: 'layers',
      isEnabled: () => activeDeck() !== null,
      run: () => {
        const path = activeDeck();
        if (path) quiz(path);
      },
    }),
  );
  disposables.add(
    workbench.fileMenus.add((menu, { entry }) => {
      if (!isDeckPath(entry.path) || isConflictCopy(entry)) return;
      menu.addItem({
        title: t('menu.studyFlashcards'),
        icon: 'layers',
        onClick: () => quiz(entry.path),
      });
    }),
  );
  disposables.add(
    addRibbonAction(workbench, {
      icon: 'layers',
      label: t('commands.openFlashcards'),
      commandId: OPEN_FLASHCARDS_COMMAND,
      run: open,
    }),
  );
}

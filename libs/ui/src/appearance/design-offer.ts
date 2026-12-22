import { showNotice, type NoticeHandle, type Workbench } from '@mycel/api-v2';

const BACK_DURATION_MS = 15_000;

/**
 * Bietet einem bestehenden Vault einmal die neue Oberfläche an. Ein Hinweis statt eines Dialogs: Er
 * sperrt nichts und bleibt stehen, bis der Nutzer antwortet. Die Antwort steht danach als Wahl in
 * `.mycel/appearance.json`, deshalb fragt Mycel nicht wieder. Mit einem Community-Theme gäbe es
 * nichts zu sehen, dann fragt es erst, wenn das eingebaute Theme gilt.
 */
export function offerNewDesign(workbench: Workbench): NoticeHandle | null {
  const { appearance, document } = workbench;
  if (appearance.config.designDecided || appearance.settings.cssTheme !== '') return null;
  const choose = (design: 'mycel' | 'classic') =>
    void appearance
      .setDesign(design)
      .catch((error: unknown) => console.error('Oberfläche nicht gespeichert:', error));
  return showNotice(
    document,
    'Mycel hat eine neue Oberfläche: eine beschriftete Navigation links und das Umfeld der Notiz rechts.',
    {
      duration: 0,
      mascot: 'schaut',
      secondaryAction: { label: 'Nicht jetzt', run: () => choose('classic') },
      action: {
        label: 'Ansehen',
        run: () => {
          choose('mycel');
          showNotice(
            document,
            'Das ist die neue Oberfläche. Zurück geht es jederzeit unter „Einstellungen → Darstellung“.',
            {
              duration: BACK_DURATION_MS,
              action: { label: 'Zurück', run: () => choose('classic') },
            },
          );
        },
      },
    },
  );
}

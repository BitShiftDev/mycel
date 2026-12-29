import { t } from '@mycel/i18n';
import { deviceKind, showNotice, type NoticeHandle, type Workbench } from '@mycel/api-v2';

const BACK_DURATION_MS = 15_000;

/**
 * Bietet einem bestehenden Vault einmal die neue Oberfläche an. Ein Hinweis statt eines Dialogs: Er
 * sperrt nichts und bleibt stehen, bis der Nutzer antwortet. Die Antwort steht danach als Wahl in
 * `.mycel/appearance.json`, deshalb fragt Mycel nicht wieder. Mit einem Community-Theme gäbe es
 * nichts zu sehen, dann fragt es erst, wenn das eingebaute Theme gilt.
 */
export function offerNewDesign(workbench: Workbench): NoticeHandle | null {
  const { appearance, document } = workbench;
  if (deviceKind() !== 'desktop') return null;
  if (appearance.config.designDecided || appearance.settings.cssTheme !== '') return null;
  const choose = (design: 'mycel' | 'classic') =>
    void appearance
      .setDesign(design)
      .catch((error: unknown) => console.error('Oberfläche nicht gespeichert:', error));
  return showNotice(document, t('appearance.offer'), {
    duration: 0,
    mascot: 'schaut',
    secondaryAction: { label: t('appearance.notNow'), run: () => choose('classic') },
    action: {
      label: t('appearance.tryIt'),
      run: () => {
        choose('mycel');
        showNotice(document, t('appearance.offerShown'), {
          duration: BACK_DURATION_MS,
          action: { label: t('common.back'), run: () => choose('classic') },
        });
      },
    },
  });
}

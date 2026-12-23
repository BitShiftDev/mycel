import { t } from '@mycel/i18n';
import type { CorePlugin } from '../session/core-plugin';
import { addRibbonAction } from '../workspace/ribbon-action';

/** Schlüssel in `localStorage`; die Ansicht gehört zum Gerät, nicht zum Vault. */
export const MORE_OPEN_KEY = 'mycel.navigationMore';
/** An der Ribbon-Leiste, solange Mycels eigene Knöpfe aufgeklappt sind. */
export const MORE_OPEN_CLASS = 'mycel-ribbon-more-open';

/**
 * „Mehr“ in der Navigation der neuen Oberfläche: klappt Mycels eigene Knöpfe der Ribbon-Leiste
 * (Graph, Canvas, Base …) auf und zu. Knöpfe von Plugins stehen immer da, sonst wüsste niemand, wo
 * sie geblieben sind. Klassisch und bei eingeklappter Navigation ist der Knopf ausgeblendet
 * (design.css).
 */
export const navigationPlugin: CorePlugin = {
  id: 'navigation',
  load({ workbench, disposables }) {
    const ribbonEl = workbench.ribbonContainerEl;
    const storage = workbench.document.defaultView?.localStorage ?? null;
    const toggle = () => ribbonEl.querySelector<HTMLElement>(':scope > .mycel-ribbon-more');
    const apply = (open: boolean) => {
      ribbonEl.classList.toggle(MORE_OPEN_CLASS, open);
      toggle()?.setAttribute('aria-expanded', String(open));
    };
    disposables.add(
      addRibbonAction(workbench, {
        icon: 'chevron-right',
        label: t('navigation.more'),
        className: 'mycel-ribbon-more',
        run: () => {
          const open = !ribbonEl.classList.contains(MORE_OPEN_CLASS);
          storage?.setItem(MORE_OPEN_KEY, String(open));
          apply(open);
        },
      }),
    );
    apply(storage?.getItem(MORE_OPEN_KEY) === 'true');
    disposables.add(() => ribbonEl.classList.remove(MORE_OPEN_CLASS));
  },
};

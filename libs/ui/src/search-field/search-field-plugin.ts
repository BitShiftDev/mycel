import { t } from '@mycel/i18n';
import type { CorePlugin } from '../session/core-plugin';
import { SearchField } from './search-field';

/** Öffnet das gemeinsame Suchfeld über allem. */
export const SEARCH_FIELD_COMMAND = 'mycel-search:open';

/**
 * Das gemeinsame Suchfeld als internes Plugin. Strg+O und Strg+P öffnen in der neuen Oberfläche
 * dasselbe Feld, dort schon auf Dateien oder Befehle eingestellt; ihre Befehle gehören weiter
 * Quick Switcher und Befehlspalette, damit Plugins sie wie gewohnt aufrufen.
 */
export const searchFieldPlugin: CorePlugin = (() => {
  let preload: (() => void) | null = null;

  return {
    id: 'mycel-search',
    load({ workbench, injector, disposables }) {
      const { appearance } = workbench;
      let isOpen = false;
      disposables.add(
        workbench.commands.register({
          id: SEARCH_FIELD_COMMAND,
          name: t('commands.searchEverywhere'),
          icon: 'search',
          hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'O' }],
          isEnabled: () => isOpen && appearance.usesNewDesign,
          run: () => injector.get(SearchField).open(),
        }),
      );
      preload = () => {
        isOpen = true;
        if (appearance.usesNewDesign) void injector.get(SearchField).preload();
      };
      disposables.add(() => (preload = null));
      // Wer erst später zur neuen Oberfläche wechselt, tippt sonst beim ersten Öffnen ins Leere.
      disposables.add(
        appearance.onCssChange(() => {
          if (isOpen) preload?.();
        }),
      );
    },
    onLayoutReady() {
      preload?.();
    },
  };
})();

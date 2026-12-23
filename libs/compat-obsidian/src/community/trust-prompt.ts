import { t } from '@mycel/i18n';
import { ModalFrame, type Workbench } from '@mycel/api-v2';
import { createChild } from '../dom/create-element';
import { CAPABILITY_LABELS, type PluginCapability } from './plugin-analysis';

/** Ein Plugin, das nach der Freigabe geladen würde. */
export interface TrustPromptPlugin {
  readonly name: string;
  readonly capabilities: readonly PluginCapability[];
}

/**
 * Fragt, ob Community-Plugins in diesem Vault laufen dürfen (Bauplan 6.4: Aktivierung mit klarer
 * Warnung). Nennt die Plugins samt den Hinweisen der statischen Analyse. Standard ist „nein“:
 * Escape, Klick daneben und der vorausgewählte Knopf lassen den eingeschränkten Modus an.
 *
 * Reines DOM mit den Klassen der übrigen Dialoge (Bauplan 4.1, Tabelle).
 */
export function confirmCommunityPlugins(
  workbench: Workbench,
  plugins: readonly TrustPromptPlugin[],
): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (trusted: boolean) => {
      frame.close();
      resolve(trusted);
    };
    const frame = new ModalFrame({
      document: workbench.document,
      keymap: workbench.keymap,
      className: 'modal mycel-trust-prompt',
      onCloseRequest: () => finish(false),
    });
    const { modalEl } = frame;
    modalEl.setAttribute('aria-labelledby', 'mycel-trust-title');

    createChild(modalEl, 'div', {
      cls: 'modal-title',
      text: t('communityPlugins.trustTitle'),
      attr: { id: 'mycel-trust-title' },
    });
    const contentEl = createChild(modalEl, 'div', 'modal-content');

    createChild(contentEl, 'p', {
      text:
        plugins.length === 0
          ? t('communityPlugins.trustNone')
          : t('communityPlugins.trustSome', { count: plugins.length }),
    });

    if (plugins.length > 0) {
      const listEl = createChild(contentEl, 'ul', 'mycel-trust-plugins');
      for (const plugin of plugins) {
        const itemEl = createChild(listEl, 'li');
        createChild(itemEl, 'span', { cls: 'mycel-trust-plugin-name', text: plugin.name });
        createChild(itemEl, 'div', {
          cls: 'mycel-plugin-capabilities',
          text:
            plugin.capabilities.length === 0
              ? t('communityPlugins.nothingFound')
              : plugin.capabilities.map((capability) => CAPABILITY_LABELS[capability]).join(', '),
        });
      }
      createChild(contentEl, 'p', {
        cls: 'mycel-trust-hint',
        text: t('communityPlugins.analysisHint'),
      });
    }

    createChild(contentEl, 'p', {
      cls: 'mod-warning',
      text: t('communityPlugins.trustWarning'),
    });

    const buttonsEl = createChild(modalEl, 'div', 'modal-button-container');
    const stayEl = createChild(buttonsEl, 'button', { text: t('communityPlugins.stayRestricted') });
    const trustEl = createChild(buttonsEl, 'button', {
      cls: 'mod-warning',
      text: t('communityPlugins.trust'),
    });
    stayEl.addEventListener('click', () => finish(false));
    trustEl.addEventListener('click', () => finish(true));

    frame.open();
    stayEl.focus();
  });
}

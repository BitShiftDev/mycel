import { ModalFrame, type Workbench } from '@mycel/api-v2';
import { createChild } from '../dom/create-element';
import { CAPABILITY_LABELS } from './plugin-analysis';
import type { PluginInstallPlan } from './plugin-install';

export interface InstallPromptAnswer {
  readonly install: boolean;
  /** Nach dem Installieren aktivieren; nur bei neuen Plugins gefragt. */
  readonly enable: boolean;
}

/**
 * Fragt vor dem Schreiben eines Plugins aus einem Release (Bauplan 6.4: GitHub-URLs nur mit
 * zusätzlicher Bestätigung; Bauplan 9.2, Zeile 4). Zeigt, was installiert wird und woher, die
 * Hinweise der statischen Analyse und was es ersetzt. Standard ist „nein“: Escape, Klick daneben
 * und der vorausgewählte Knopf brechen ab.
 *
 * Reines DOM mit den Klassen der übrigen Dialoge (Bauplan 4.1, Tabelle).
 */
export function confirmPluginInstall(
  workbench: Workbench,
  plan: PluginInstallPlan,
  options: { readonly restricted: boolean },
): Promise<InstallPromptAnswer> {
  const { manifest, existing } = plan;
  const isUpdate = existing !== null && existing.repo === plan.repo;
  return new Promise((resolve) => {
    let enableEl: HTMLInputElement | null = null;
    const finish = (install: boolean) => {
      frame.close();
      resolve({ install, enable: install && (enableEl?.checked ?? false) });
    };
    const frame = new ModalFrame({
      document: workbench.document,
      keymap: workbench.keymap,
      className: 'modal mycel-install-prompt',
      onCloseRequest: () => finish(false),
    });
    const { modalEl } = frame;
    modalEl.setAttribute('aria-labelledby', 'mycel-install-title');

    createChild(modalEl, 'div', {
      cls: 'modal-title',
      text: isUpdate ? `„${manifest.name}“ aktualisieren?` : `„${manifest.name}“ installieren?`,
      attr: { id: 'mycel-install-title' },
    });
    const contentEl = createChild(modalEl, 'div', 'modal-content');

    const factsEl = createChild(contentEl, 'dl', 'mycel-install-facts');
    const fact = (label: string, value: string) => {
      createChild(factsEl, 'dt', { text: label });
      createChild(factsEl, 'dd', { text: value });
    };
    fact('Version', isUpdate ? `${existing.version} → ${manifest.version}` : manifest.version);
    if (manifest.author) fact('Autor', manifest.author);
    fact('Quelle', `github.com/${plan.repo}, Release ${plan.tag}`);
    if (manifest.description) fact('Beschreibung', manifest.description);

    if (existing !== null && !isUpdate) {
      createChild(contentEl, 'p', {
        cls: 'mod-warning mycel-install-replaces',
        text:
          existing.repo === null
            ? `Unter der ID „${manifest.id}“ ist schon ein Plugin installiert (Version ${existing.version}, Herkunft unbekannt). Installieren ersetzt seinen Code; seine Einstellungen bleiben.`
            : `Unter der ID „${manifest.id}“ ist schon ein Plugin aus github.com/${existing.repo} installiert. Installieren ersetzt es durch das aus github.com/${plan.repo}; die Einstellungen bleiben.`,
      });
    }

    createChild(contentEl, 'div', {
      // Ohne Befund kein Warnton: Die Klasse der Hinweise färbt in `--text-warning`.
      cls: plan.capabilities.length === 0 ? 'mycel-plugin-status' : 'mycel-plugin-capabilities',
      text:
        plan.capabilities.length === 0
          ? 'Code-Analyse: keine auffälligen Zugriffe gefunden.'
          : `Code-Analyse: ${plan.capabilities.map((capability) => CAPABILITY_LABELS[capability]).join(', ')}`,
    });
    createChild(contentEl, 'p', {
      cls: 'mycel-trust-hint',
      text: 'Die Hinweise stammen aus einer einfachen Code-Analyse und sind nicht vollständig.',
    });
    createChild(contentEl, 'p', {
      cls: 'mod-warning',
      text: 'Plugins sind Programme von Dritten und werden von niemandem für Mycel geprüft. Sie laufen mit vollem Zugriff auf deine Dateien, das Netzwerk und andere Programme. Installiere nur, was du kennst und dem du vertraust.',
    });

    if (existing === null) {
      const labelEl = createChild(contentEl, 'label', 'mycel-install-enable');
      enableEl = createChild(labelEl, 'input', { attr: { type: 'checkbox' } });
      enableEl.checked = true;
      labelEl.append(
        options.restricted
          ? ' Danach aktivieren (Mycel fragt dann, ob dieser Vault Plugins laden darf)'
          : ' Danach aktivieren',
      );
    }

    const buttonsEl = createChild(modalEl, 'div', 'modal-button-container');
    const cancelEl = createChild(buttonsEl, 'button', { text: 'Abbrechen' });
    const installEl = createChild(buttonsEl, 'button', {
      cls: 'mod-cta',
      text: isUpdate ? 'Aktualisieren' : 'Installieren',
    });
    cancelEl.addEventListener('click', () => finish(false));
    installEl.addEventListener('click', () => finish(true));

    frame.open();
    cancelEl.focus();
  });
}

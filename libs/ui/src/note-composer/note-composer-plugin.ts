import {
  extractSelection,
  headingSectionAt,
  MarkdownView,
  mergeNotes,
  noteComposerSettingsFromJson,
  noteNameFromText,
  templatesSettingsFromJson,
  type ComposeResult,
  type ExtractTarget,
  type NoteComposerHost,
  type VaultFile,
  type Workspace,
  type WorkspaceLeaf,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { CorePluginSettingTab } from '../settings/core-plugin-setting-tab';
import { registerLeafMenuItems } from '../workspace/leaf-menu-items';
import { offerUndo, showError } from '../workspace/offer-undo';
import { addStatusBarButton } from '../workspace/status-bar-button';

type Modals = typeof import('./note-composer-modals');

/** ID wie beim Kern-Plugin; zugleich Name der Einstellungsdatei `note-composer.json`. */
export const NOTE_COMPOSER_ID = 'note-composer';
/** IDs wie die gleichnamigen Befehle, die Plugins per `executeCommandById` aufrufen. */
export const MERGE_NOTE_COMMAND = 'note-composer:merge-file';
export const EXTRACT_SELECTION_COMMAND = 'note-composer:split-file';
export const EXTRACT_HEADING_COMMAND = 'note-composer:extract-heading';

function relinkedLabel(count: number): string {
  if (count === 0) return '';
  return count === 1
    ? ' Verweise in 1 Notiz angepasst.'
    : ` Verweise in ${count} Notizen angepasst.`;
}

/** Zeigt eine Notiz in ihrem offenen Tab oder im zuletzt genutzten. */
async function showNote(workspace: Workspace, file: VaultFile): Promise<void> {
  const open = workspace
    .getLeavesOfType('markdown')
    .find((leaf) => leaf.view instanceof MarkdownView && leaf.view.file === file);
  if (open) workspace.setActiveLeaf(open);
  else await workspace.openFile(file.path);
}

/**
 * Note Composer als internes Plugin (Bauplan 5, P4: note-composer): Notizen zusammenführen und
 * Auswahl oder Abschnitt in eine eigene Notiz auslagern; Verweise ziehen mit.
 *
 * Abweichungen vom Vorbild mit Absicht: keine Rückfrage vor dem Zusammenführen, dafür Rückgängig
 * für alle betroffenen Dateien; neue Notizen entstehen neben der Ausgangsnotiz; bei einer Auswahl
 * steht „Auswahl auslagern“ sichtbar in der Statusleiste, und das Kontextmenü eines Tabs bietet
 * das Zusammenführen an.
 */
export const noteComposerPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  /** Gesetzt in `load`, gerufen in `onLayoutReady`. */
  let follow: ((workspace: Workspace) => void) | null = null;

  return {
    id: NOTE_COMPOSER_ID,
    load({ workbench, vault, metadataCache, disposables }) {
      workspace = null;
      const { config, document } = workbench;
      const settings = () => noteComposerSettingsFromJson(config.pluginOptions(NOTE_COMPOSER_ID));

      const viewOf = (leaf: WorkspaceLeaf | null | undefined) => {
        const view = leaf?.view;
        return view instanceof MarkdownView && view.file ? view : null;
      };
      const activeView = () => viewOf(workspace?.getMostRecentContentLeaf());
      /** Aktiver Editor beim Bearbeiten, nicht in der Leseansicht. */
      const editing = () => {
        const view = activeView();
        return view?.getMode() === 'source' ? view : null;
      };
      const selecting = () => {
        const view = editing();
        return view && !view.editorView.state.selection.main.empty ? view : null;
      };
      const headingOf = (view: MarkdownView) =>
        headingSectionAt(view.getViewData(), view.editorView.state.selection.main.head);

      const run = async (
        what: string,
        message: (result: ComposeResult) => string,
        work: (host: NoteComposerHost) => Promise<ComposeResult>,
        after?: (result: ComposeResult, current: Workspace) => Promise<void>,
      ) => {
        const current = workspace;
        if (!current) return;
        try {
          const result = await work({ vault, metadataCache, workspace: current });
          await after?.(result, current);
          offerUndo(document, message(result) + relinkedLabel(result.relinked), result.changes);
        } catch (error) {
          showError(document, what, error);
        }
      };

      /** Die Dialoge lädt erst der erste Aufruf, damit das Startbundle klein bleibt. */
      const openModal = (create: (modals: Modals) => { open(): unknown }) =>
        void import('./note-composer-modals')
          .then((modals) => (workspace ? create(modals).open() : undefined))
          .catch((error: unknown) =>
            showError(document, 'Der Dialog ließ sich nicht öffnen', error),
          );

      const merge = (source: VaultFile) => {
        const title = source.basename;
        openModal(
          ({ MergeTargetModal }) =>
            new MergeTargetModal(workbench, vault, source, (target, prepend) =>
              run(
                'Zusammenführen ist gescheitert',
                (result) => `„${title}“ in „${result.file.basename}“ eingefügt.`,
                (host) => mergeNotes(host, source, target, { prepend }),
                (result, current) => showNote(current, result.file),
              ),
            ),
        );
      };

      const extract = (view: MarkdownView, range: { from: number; to: number }, name: string) => {
        const source = view.file;
        if (!source) return;
        const text = view.getViewData().slice(range.from, range.to);
        openModal(
          ({ ExtractModal }) =>
            new ExtractModal(workbench, vault, source, name, (target: ExtractTarget) => {
              // Während der Dialog offen war, kann sich die Datei von außen geändert haben.
              if (view.file !== source || view.getViewData().slice(range.from, range.to) !== text) {
                showError(document, 'Auslagern ist gescheitert', 'Die Notiz hat sich geändert.');
                return;
              }
              const templates = templatesSettingsFromJson(config.pluginOptions('templates'));
              return run(
                'Auslagern ist gescheitert',
                (result) => `Nach „${result.file.basename}“ ausgelagert.`,
                (host) =>
                  extractSelection(host, source, range, target, {
                    settings: settings(),
                    formats: templates,
                  }),
              );
            }),
        );
      };
      const extractCurrentSelection = () => {
        const view = selecting();
        if (!view) return;
        const { from, to } = view.editorView.state.selection.main;
        const first = view.editorView.state.sliceDoc(from, to).trimStart();
        // Beginnt die Auswahl mit einer Überschrift, ist sie der naheliegende Name.
        extract(view, { from, to }, first.startsWith('#') ? noteNameFromText(first) : '');
      };

      disposables.add(
        workbench.commands.register({
          id: MERGE_NOTE_COMMAND,
          name: 'Notiz mit anderer zusammenführen',
          icon: 'corner-down-right',
          isEnabled: () => activeView() !== null,
          run: () => {
            const file = activeView()?.file;
            if (file) merge(file);
          },
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: EXTRACT_SELECTION_COMMAND,
          name: 'Auswahl in neue Notiz auslagern',
          icon: 'file-plus',
          isEnabled: () => selecting() !== null,
          run: extractCurrentSelection,
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: EXTRACT_HEADING_COMMAND,
          name: 'Abschnitt in neue Notiz auslagern',
          icon: 'file-plus',
          isEnabled: () => {
            const view = editing();
            return view !== null && headingOf(view) !== null;
          },
          run: () => {
            const view = editing();
            const section = view ? headingOf(view) : null;
            if (view && section) extract(view, section, noteNameFromText(section.heading));
          },
        }),
      );
      disposables.add(
        registerLeafMenuItems(workbench, (leaf) => {
          const file = viewOf(leaf)?.file;
          if (!file) return [];
          return [
            {
              title: 'Mit anderer Notiz zusammenführen …',
              icon: 'corner-down-right',
              onClick: () => merge(file),
            },
          ];
        }),
      );

      const status = addStatusBarButton(workbench, 'plugin-note-composer', extractCurrentSelection);
      status.el.textContent = 'Auswahl auslagern';
      status.el.title = 'Auswahl in neue Notiz auslagern';
      disposables.add(status.disposable);
      const update = () => (status.el.hidden = selecting() === null);
      disposables.add(workbench.activeEditor.on(update));
      follow = (current) => disposables.add(current.on(update));

      disposables.add(
        workbench.settingTabs.add(
          new CorePluginSettingTab(document, config, NOTE_COMPOSER_ID, 'Note Composer', [
            {
              kind: 'dropdown',
              key: 'replacementText',
              name: 'An der Stelle der Auswahl',
              desc: 'Was nach dem Auslagern in der Ausgangsnotiz stehen bleibt.',
              fallback: 'link',
              entries: [
                ['link', 'Link auf die Notiz'],
                ['embed', 'Einbettung der Notiz'],
                ['none', 'Nichts'],
              ],
            },
            {
              kind: 'text',
              key: 'template',
              name: 'Vorlage für ausgelagerte Notizen',
              desc: 'Mit {{content}}, {{newTitle}}, {{fromTitle}}, {{date}}; leer für keine.',
              placeholder: 'z. B. Vorlagen/Auszug',
            },
          ]),
        ),
      );
      disposables.add(() => {
        workspace = null;
        follow = null;
      });
    },
    onLayoutReady(current) {
      workspace = current;
      follow?.(current);
      follow = null;
    },
  };
})();

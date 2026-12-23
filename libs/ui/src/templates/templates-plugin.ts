import { t } from '@mycel/i18n';
import {
  DEFAULT_TEMPLATE_DATE_FORMAT,
  DEFAULT_TEMPLATE_TIME_FORMAT,
  expandTemplate,
  insertionContext,
  insertTemplate,
  listTemplateFiles,
  MarkdownView,
  prepareFuzzySearch,
  prepareTemplate,
  PromptModal,
  renderMatches,
  sortSearchResults,
  templatesSettingsFromJson,
  type SearchResult,
  type TemplatesSettings,
  type Vault,
  type VaultFile,
  type Workbench,
  type Workspace,
} from '@mycel/api-v2';
import moment from 'moment';
import type { CorePlugin } from '../session/core-plugin';
import { CorePluginSettingTab } from '../settings/core-plugin-setting-tab';

/** ID wie beim Kern-Plugin; zugleich Name der Einstellungsdatei `templates.json`. */
export const TEMPLATES_ID = 'templates';
/** IDs wie die gleichnamigen Befehle, die Plugins per `executeCommandById` aufrufen. */
export const INSERT_TEMPLATE_COMMAND = 'templates:insert-template';
export const INSERT_DATE_COMMAND = 'templates:insert-current-date';
export const INSERT_TIME_COMMAND = 'templates:insert-current-time';

export interface TemplateMatch {
  readonly file: VaultFile;
  /** Pfad unterhalb des Vorlagenordners, ohne `.md`. */
  readonly name: string;
  readonly match: SearchResult;
}

/** Name einer Vorlage in der Auswahl: Pfad unterhalb des Ordners, ohne `.md`. */
function templateName(file: VaultFile, folder: string): string {
  const relative = folder === '' ? file.path : file.path.slice(folder.length + 1);
  return relative.slice(0, -'.md'.length);
}

/** Ordnet Vorlagen: ohne Anfrage nach Pfad, sonst nach der unscharfen Suche über den Namen. */
export function rankTemplates(
  files: readonly VaultFile[],
  folder: string,
  query: string,
): TemplateMatch[] {
  const items = files.map((file) => ({ file, name: templateName(file, folder) }));
  if (query.trim() === '') {
    return items.map((item) => ({ ...item, match: { score: 0, matches: [] } }));
  }
  const search = prepareFuzzySearch(query);
  const results = items.flatMap((item) => {
    const match = search(item.name);
    return match ? [{ ...item, match }] : [];
  });
  sortSearchResults(results);
  return results;
}

/** Fügt eine Vorlagendatei in den Editor ein: Eigenschaften zusammengeführt, Text am Cursor. */
export async function insertTemplateFile(
  vault: Vault,
  view: MarkdownView,
  file: VaultFile,
  settings: TemplatesSettings,
): Promise<boolean> {
  const title = view.file?.basename ?? '';
  const context = insertionContext(settings, title);
  const template = prepareTemplate(await vault.cachedRead(file), (text) =>
    expandTemplate(text, context),
  );
  return insertTemplate(view, template);
}

class TemplateModal extends PromptModal<TemplateMatch> {
  constructor(
    workbench: Workbench,
    private readonly vault: Vault,
    private readonly view: MarkdownView,
    private readonly settings: TemplatesSettings,
  ) {
    super(workbench);
    this.setPlaceholder(t('templates.search'));
    this.emptyStateText =
      settings.folder === ''
        ? t('templates.none')
        : t('templates.noneIn', { folder: settings.folder });
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('templates.insert') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  protected getSuggestions(query: string): TemplateMatch[] {
    const { folder } = this.settings;
    return rankTemplates(listTemplateFiles(this.vault, folder), folder, query);
  }

  protected renderSuggestion(item: TemplateMatch, el: HTMLElement): void {
    const titleEl = el.ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    renderMatches(titleEl, item.name, item.match.matches);
    const contentEl = el.ownerDocument.createElement('div');
    contentEl.className = 'suggestion-content';
    contentEl.append(titleEl);
    el.classList.add('mod-complex');
    el.append(contentEl);
  }

  protected async onChooseSuggestion(item: TemplateMatch): Promise<void> {
    try {
      await insertTemplateFile(this.vault, this.view, item.file, this.settings);
    } catch (error) {
      console.error('Vorlage konnte nicht eingefügt werden:', error);
    }
  }
}

/**
 * Vorlagen als internes Plugin (Bauplan 5, P4): eine Notiz aus dem Vorlagenordner an der
 * Cursorposition einfügen, mit `{{title}}`, `{{date}}` und `{{time}}`; Eigenschaften der Vorlage
 * kommen in die Frontmatter der Notiz. Dazu Befehle für Datum und Uhrzeit. Die Einstellungen
 * stehen in `templates.json` wie beim Kern-Plugin.
 */
export const templatesPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;

  /** Aktiver Editor mit Datei, nicht in der Leseansicht. */
  const activeEditor = (): MarkdownView | null => {
    const view = workspace?.activeLeaf?.view;
    return view instanceof MarkdownView && view.file && view.getMode() === 'source' ? view : null;
  };

  return {
    id: TEMPLATES_ID,
    load({ workbench, vault, disposables }) {
      workspace = null;
      const { config } = workbench;
      const settings = () => templatesSettingsFromJson(config.pluginOptions(TEMPLATES_ID));
      /** Fügt `{{date}}` oder `{{time}}` jetzt ein, wie ein Text ohne Eigenschaften. */
      const insertNow = (variable: '{{date}}' | '{{time}}') => {
        const view = activeEditor();
        if (!view) return;
        const body = expandTemplate(
          variable,
          insertionContext(settings(), view.file?.basename ?? ''),
        );
        insertTemplate(view, { properties: null, body });
      };

      disposables.add(
        workbench.commands.register({
          id: INSERT_TEMPLATE_COMMAND,
          name: t('commands.insertTemplate'),
          icon: 'file-text',
          isEnabled: () => activeEditor() !== null,
          run: () => {
            const view = activeEditor();
            if (view) void new TemplateModal(workbench, vault, view, settings()).open();
          },
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: INSERT_DATE_COMMAND,
          name: t('commands.insertDate'),
          isEnabled: () => activeEditor() !== null,
          run: () => insertNow('{{date}}'),
        }),
      );
      disposables.add(
        workbench.commands.register({
          id: INSERT_TIME_COMMAND,
          name: t('commands.insertTime'),
          isEnabled: () => activeEditor() !== null,
          run: () => insertNow('{{time}}'),
        }),
      );
      disposables.add(
        workbench.settingTabs.add(
          new CorePluginSettingTab(workbench.document, config, TEMPLATES_ID, t('templates.title'), [
            {
              kind: 'text',
              key: 'folder',
              name: t('templates.folder'),
              desc: t('templates.folderHint'),
              placeholder: t('templates.folderExample'),
            },
            {
              kind: 'text',
              key: 'dateFormat',
              name: t('dailyNotes.dateFormat'),
              desc: t('templates.formatHint', { placeholder: '{{date}}' }),
              placeholder: DEFAULT_TEMPLATE_DATE_FORMAT,
              preview: (value) => moment().format(value || DEFAULT_TEMPLATE_DATE_FORMAT),
            },
            {
              kind: 'text',
              key: 'timeFormat',
              name: t('templates.timeFormat'),
              desc: t('templates.formatHint', { placeholder: '{{time}}' }),
              placeholder: DEFAULT_TEMPLATE_TIME_FORMAT,
              preview: (value) => moment().format(value || DEFAULT_TEMPLATE_TIME_FORMAT),
            },
          ]),
        ),
      );
      disposables.add(() => (workspace = null));
    },
    onLayoutReady(current) {
      workspace = current;
    },
  };
})();

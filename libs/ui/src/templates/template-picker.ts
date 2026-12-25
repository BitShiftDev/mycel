import {
  availableChildPath,
  expandTemplate,
  focusEditor,
  insertionContext,
  insertTemplate,
  listTemplateFiles,
  noteNameFromText,
  noteNameProblem,
  prepareFuzzySearch,
  prepareTemplate,
  PromptModal,
  renderMatches,
  showNotice,
  sortSearchResults,
  templatesSettingsFromJson,
  VaultChanges,
  type MarkdownView,
  type SearchResult,
  type TemplatesSettings,
  type Vault,
  type VaultFile,
  type Workbench,
  type Workspace,
} from '@mycel/api-v2';
import { askForText } from '@mycel/api-v2/editor-tools';
import { VaultFolder, type VaultConfig } from '@mycel/core';
import { createLessonNote, formatDay, isFolderFor, newLessonNoteName } from '@mycel/core/lessons';
import {
  currentLanguage,
  currentProfile,
  LANGUAGES,
  loadWorkTemplates,
  PROFILE_TEMPLATES,
  t,
  vaultWords,
  type WorkTemplate,
  type WorkTemplateId,
  type WorkTemplates,
} from '@mycel/i18n';
import moment from 'moment';
import { isProjectFolder } from '../folder-page/project-tasks';
import { offerUndo, showError } from '../workspace/offer-undo';
import { TEMPLATES_ID } from './templates-id';

/** Eine Vorlage, wie sie zur Auswahl steht. */
export interface TemplateChoice {
  /** Bei eigenen der Pfad unterhalb des Vorlagenordners, ohne `.md`. */
  readonly name: string;
  readonly description: string;
  /** Überschrift in der Auswahl; `null`, wenn es nur eine Art gibt. */
  readonly group: string | null;
  /**
   * Welcher mitgelieferten Vorlage sie entspricht. Auch eine Kopie im Vault behält damit, was
   * Mycel beim Anlegen sonst noch tut, etwa den Ordner eines Projekts.
   */
  readonly id: WorkTemplateId | null;
  readonly example: string;
  read(): Promise<string>;
}

export interface TemplateMatch {
  readonly choice: TemplateChoice;
  readonly match: SearchResult;
}

export interface TemplateHost {
  readonly workbench: Workbench;
  readonly vault: Vault;
}

const settingsOf = (config: VaultConfig): TemplatesSettings =>
  templatesSettingsFromJson(config.pluginOptions(TEMPLATES_ID));

/** Die mitgelieferten Vorlagen, wenn das Profil sie zeigt. */
const includedTemplates = (): Promise<WorkTemplates | null> =>
  currentProfile().features.noteTemplates ? loadWorkTemplates() : Promise.resolve(null);

const entriesOf = ({ templates }: WorkTemplates) =>
  Object.entries(templates) as [WorkTemplateId, WorkTemplate][];

/**
 * Alle Vorlagen zur Auswahl. Eine eigene geht der mitgelieferten mit demselben Namen vor, auch wenn
 * die unter früheren Begriffen so hieß. Ohne Vorlagenordner zählt beim Einfügen jede Notiz (`allNotes`), wie beim Kern-Plugin.
 */
export async function templateChoices(
  vault: Vault,
  { folder }: TemplatesSettings,
  allNotes: boolean,
): Promise<TemplateChoice[]> {
  const included = await includedTemplates();
  const known = included ? entriesOf(included) : [];
  const files = folder === '' && !allNotes ? [] : listTemplateFiles(vault, folder);
  const own = files.map((file): TemplateChoice => {
    const relative = folder === '' ? file.path : file.path.slice(folder.length + 1);
    const name = relative.slice(0, -'.md'.length);
    const same = folder === '' ? undefined : known.find(([, each]) => isNamed(each, name));
    return {
      name,
      description: '',
      group: included ? t(folder === '' ? 'templates.notes' : 'templates.own') : null,
      id: same?.[0] ?? null,
      example: same?.[1].example ?? '',
      read: () => vault.cachedRead(file),
    };
  });
  const rest = known
    .filter(([id]) => !own.some((choice) => choice.id === id))
    .map(([id, { name, description, example, text }]): TemplateChoice => ({
      name,
      description,
      group: own.length > 0 ? t('templates.included') : null,
      id,
      example,
      read: async () => text,
    }));
  // Steht jede Notiz zur Wahl, gingen die mitgelieferten dahinter unter.
  return folder === '' ? [...rest, ...own] : [...own, ...rest];
}

/** Ob eine Notiz so heißt wie die Vorlage, in diesem Profil oder in einem anderen. */
function isNamed({ name, otherNames }: WorkTemplate, noteName: string): boolean {
  return [name, ...otherNames].some((each) => isSameName(each, noteName));
}

function isSameName(a: string, b: string): boolean {
  return a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();
}

/** Ordnet Vorlagen: ohne Anfrage bleibt die Reihenfolge, sonst nach der unscharfen Suche. */
export function rankTemplates(choices: readonly TemplateChoice[], query: string): TemplateMatch[] {
  if (query.trim() === '') {
    return choices.map((choice) => ({ choice, match: { score: 0, matches: [] } }));
  }
  const search = prepareFuzzySearch(query);
  const results = choices.flatMap((choice) => {
    const match = search(choice.name);
    // Ein Treffer steht nicht mehr bei seiner Gruppe, sondern nach Rang.
    return match ? [{ choice: { ...choice, group: null }, match }] : [];
  });
  sortSearchResults(results);
  return results;
}

/** Fügt eine Vorlage in den Editor ein: Eigenschaften zusammengeführt, Text am Cursor. */
export function insertTemplateText(
  view: MarkdownView,
  text: string,
  settings: TemplatesSettings,
): boolean {
  const context = insertionContext(settings, view.file?.basename ?? '');
  return insertTemplate(
    view,
    prepareTemplate(text, (part) => expandTemplate(part, context)),
  );
}

class TemplateModal extends PromptModal<TemplateMatch> {
  constructor(
    { workbench }: TemplateHost,
    private readonly choices: readonly TemplateChoice[],
    { folder }: TemplatesSettings,
    purpose: string,
    private readonly onChoice: (choice: TemplateChoice) => Promise<void>,
  ) {
    super(workbench);
    this.setPlaceholder(t('templates.search'));
    this.emptyStateText = folder === '' ? t('templates.none') : t('templates.noneIn', { folder });
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  protected getSuggestions(query: string): TemplateMatch[] {
    return rankTemplates(this.choices, query);
  }

  protected override groupOf({ choice }: TemplateMatch): string | null {
    return choice.group;
  }

  protected renderSuggestion({ choice, match }: TemplateMatch, el: HTMLElement): void {
    const { ownerDocument } = el;
    const contentEl = ownerDocument.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    renderMatches(titleEl, choice.name, match.matches);
    contentEl.append(titleEl);
    if (choice.description) {
      const noteEl = ownerDocument.createElement('div');
      noteEl.className = 'suggestion-note';
      noteEl.textContent = choice.description;
      contentEl.append(noteEl);
    }
    el.classList.add('mod-complex');
    el.append(contentEl);
  }

  protected onChooseSuggestion({ choice }: TemplateMatch): Promise<void> {
    return this.onChoice(choice);
  }
}

/** Lässt eine Vorlage wählen und fügt sie an der Cursorposition ein. */
export async function pickTemplateToInsert(host: TemplateHost, view: MarkdownView): Promise<void> {
  const { workbench, vault } = host;
  const settings = settingsOf(workbench.config);
  const choices = await templateChoices(vault, settings, true);
  const insert = async (choice: TemplateChoice) => {
    try {
      insertTemplateText(view, await choice.read(), settings);
    } catch (error) {
      showError(workbench.document, t('templates.insertFailed'), error);
    }
  };
  await new TemplateModal(host, choices, settings, t('templates.insert'), insert).open();
}

/**
 * Lässt eine Vorlage und einen Namen wählen und legt daraus eine Notiz an. `folder` ist der
 * ausdrücklich gewählte Ordner, `fallback` der, in dem man gerade arbeitet.
 */
export async function pickTemplateForNewNote(
  host: TemplateHost,
  workspace: Workspace,
  place: { readonly folder: VaultFolder | null; readonly fallback: VaultFolder },
): Promise<void> {
  const { workbench, vault } = host;
  const { document, keymap } = workbench;
  const settings = settingsOf(workbench.config);
  const choices = await templateChoices(vault, settings, false);
  const create = async (choice: TemplateChoice) => {
    const answer = await askForText({
      document,
      keymap,
      title: t(choice.id === 'project' ? 'templates.projectName' : 'templates.noteName'),
      value: choice.id === 'minutes' ? `${choice.name} ${dayInName()}` : '',
      placeholder: choice.example,
      submitLabel: t('templates.create'),
      problem: (value) => {
        // Ohne Eingabe heißt die Notiz wie die Vorlage.
        const name = noteNameFromText(value);
        return name === '' ? null : noteNameProblem(name);
      },
    });
    if (answer === null) return;
    const wanted = noteNameFromText(answer) || choice.name.split('/').at(-1)!;
    try {
      const text = await choice.read();
      const changes = new VaultChanges(vault, workspace);
      const isProject = choice.id === 'project';
      const parent = isProject
        ? await createProjectFolder(
            changes,
            place.folder ?? projectsFolder(vault) ?? vault.root,
            wanted,
          )
        : folderFor(choice.id, place.folder ?? place.fallback);
      const path = availableChildPath(parent, isProject ? parent.name : wanted, '.md');
      const title = path.split('/').at(-1)!.slice(0, -'.md'.length);
      const note = await changes.create(
        path,
        expandTemplate(text, insertionContext(settings, title)),
      );
      focusEditor(await workspace.showFile(note.path));
      if (isProject) {
        const lessonNote = newLessonNoteName().replace(/\.md$/, '');
        const message = t('templates.projectCreated', { name: parent.name, note: lessonNote });
        offerUndo(document, message, changes);
      }
    } catch (error) {
      showError(document, t('templates.createFailed'), error);
    }
  };
  await new TemplateModal(host, choices, settings, t('templates.create'), create).open();
}

/** Heute, so geschrieben, wie Mycel es in Namen von Protokollen wiedererkennt. */
function dayInName(): string {
  const day = moment().format('YYYY-MM-DD');
  return currentLanguage() === 'de' ? formatDay(day) : day;
}

/** Protokolle kommen in den Unterordner dafür, wenn es ihn gibt. */
function folderFor(id: WorkTemplateId | null, folder: VaultFolder): VaultFolder {
  if (id !== 'minutes') return folder;
  return (
    folder.children.find(
      (child): child is VaultFolder =>
        child instanceof VaultFolder && isFolderFor(child.name, 'notes'),
    ) ?? folder
  );
}

/** Ordner, in dem neue Projekte liegen, wenn es ihn gibt. */
function projectsFolder(vault: Vault): VaultFolder | null {
  return (
    vault.root.children.find(
      (child): child is VaultFolder => child instanceof VaultFolder && isProjectFolder(child.name),
    ) ?? null
  );
}

/** Ein Projekt ist für Mycel ein Ordner mit Terminen; erst damit steht es auf „Heute“. */
async function createProjectFolder(
  changes: VaultChanges,
  parent: VaultFolder,
  name: string,
): Promise<VaultFolder> {
  const folder = await changes.createFolder(availableChildPath(parent, name, ''));
  await changes.create(
    availableChildPath(folder, newLessonNoteName().replace(/\.md$/, ''), '.md'),
    createLessonNote([]),
  );
  return folder;
}

/**
 * Text für ein neues Protokoll zu einer Besprechung: die eigene Vorlage „Protokoll“, oder wie das
 * Profil sie nennt, sonst die mitgelieferte. Ist die eigene leer, bleibt es die Notiz auch, damit Vorlagen-Plugins sie füllen
 * können. Ohne mitgelieferte Vorlagen im Profil immer leer.
 */
export async function minutesText(
  { workbench, vault }: TemplateHost,
  title: string,
  day: string | null,
): Promise<string> {
  const included = await includedTemplates();
  if (!included) return '';
  const settings = settingsOf(workbench.config);
  const own =
    settings.folder === '' ? null : ownMinutes(vault, settings.folder, included.templates.minutes);
  const text = own ? await vault.cachedRead(own) : included.templates.minutes.text;
  const now = moment();
  const date = day === null ? now : moment(day).set({ hour: now.hour(), minute: now.minute() });
  return expandTemplate(text, insertionContext(settings, title, date));
}

function ownMinutes(
  vault: Vault,
  folder: string,
  { name, otherNames }: WorkTemplate,
): VaultFile | null {
  const inLanguages = LANGUAGES.map(
    (language) => vaultWords(language, PROFILE_TEMPLATES.work).newNotes.notes,
  );
  const files = listTemplateFiles(vault, folder);
  // Der heutige Name geht einem früheren vor.
  for (const each of [name, ...otherNames, ...inLanguages]) {
    const file = files.find(({ basename }) => isSameName(each, basename));
    if (file) return file;
  }
  return null;
}

/** Legt die mitgelieferten Vorlagen als Notizen ab, damit man sie ändern kann. */
export async function copyTemplates(
  { workbench, vault }: TemplateHost,
  workspace: Workspace,
): Promise<void> {
  const { config, document } = workbench;
  try {
    const included = await loadWorkTemplates();
    const { folder: chosen } = settingsOf(config);
    const path = chosen || included.folder;
    const changes = new VaultChanges(vault, workspace);
    const missing = entriesOf(included).filter(
      ([, { name, otherNames }]) =>
        ![name, ...otherNames].some((each) => vault.getFile(`${path}/${each}.md`)),
    );
    if (missing.length > 0 && !vault.getFolder(path)) await changes.createFolder(path);
    for (const [, { name, text }] of missing) await changes.create(`${path}/${name}.md`, text);
    if (chosen === '') await config.updatePluginOptions(TEMPLATES_ID, { folder: path });
    if (missing.length === 0) showNotice(document, t('templates.nothingToCopy', { folder: path }));
    else {
      const message = t('templates.copied', { count: missing.length, folder: path });
      offerUndo(document, message, changes);
    }
  } catch (error) {
    showError(document, t('templates.copyFailed'), error);
  }
}

import type { Unsubscribe, VaultConfig, VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import type { ActiveEditor } from '../editor/active-editor';
import type { MarkdownView } from '../editor/markdown-view';
import type { Workspace } from '../workspace/workspace';
import { FILE_EXPLORER_CONFIG_ID } from './file-visibility';
import { headingFileName } from './heading-title';

/** Schlüssel in `.mycel/file-explorer.json`. */
const SETTING_KEY = 'renameFromHeading';

/** Ruhezeit nach der letzten Eingabe, bevor die Datei umbenannt wird. */
const DEFAULT_DELAY_MS = 1000;

/**
 * Die Einstellung „Dateiname folgt der ersten Überschrift“. Gespeichert wird sie mit den übrigen
 * Einstellungen des Dateibaums in `.mycel/file-explorer.json`; ohne Eintrag ist sie aus, damit sich
 * bestehende Vaults nicht von allein ändern.
 */
export class HeadingRenameSettings {
  constructor(private readonly config: VaultConfig) {}

  get enabled(): boolean {
    return this.config.pluginOptions(FILE_EXPLORER_CONFIG_ID)[SETTING_KEY] === true;
  }

  setEnabled(on: boolean): Promise<void> {
    return this.config.updatePluginOptions(FILE_EXPLORER_CONFIG_ID, { [SETTING_KEY]: on });
  }
}

export interface HeadingRenameOptions {
  readonly activeEditor: ActiveEditor;
  readonly settings: HeadingRenameSettings;
  /** Warum der Name nicht geht (ungültig oder vergeben); `null`, wenn er geht. */
  readonly problem: (workspace: Workspace, file: VaultFile, name: string) => string | null;
  /** Benennt um, zieht Links nach und meldet Fehler selbst (`FileActions.rename`). */
  readonly rename: (workspace: Workspace, file: VaultFile, name: string) => Promise<unknown>;
  /** Kurzer Hinweis an den Nutzer, wenn der Name nicht übernommen werden konnte. */
  readonly notify: (message: string) => void;
  /** Ruhezeit in Millisekunden; Standard 1 s. */
  readonly delay?: number;
}

/**
 * Hält den Namen einer Notiz bei der ersten Überschrift: Ändert man die erste Zeile `# Titel`,
 * heißt die Datei nach kurzer Ruhe `Titel.md`, und Links in anderen Notizen ziehen mit (über
 * dieselbe Umbenennung wie im Dateibaum, also mit Rückgängig, wenn Links geändert wurden).
 *
 * Nur eine Eingabe löst das aus: Öffnen, Laden von der Festplatte und Wechsel des Tabs benennen
 * nie um, auch wenn Überschrift und Name auseinanderliegen. Ist der Name nicht möglich, etwa weil
 * es die Datei schon gibt, bleibt alles, wie es ist, und ein Hinweis nennt den Grund (je Titel
 * einmal). Zeichen, die in Namen nicht gehen, fallen weg.
 *
 * Weicht vom Vorbild ab, mit Absicht: Dort steht über der Notiz ein eigener Titel, der den Namen
 * ändert; hier ist die Überschrift im Text selbst der Titel (Bauplan 1, Grundsatz 5).
 */
export class HeadingRename {
  private readonly subscription: Unsubscribe;
  private readonly delay: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Der Dateiname, den die Überschrift beim letzten Ereignis vorgab. */
  private seen: string | null = null;
  private refused: string | null = null;

  constructor(private readonly options: HeadingRenameOptions) {
    this.delay = options.delay ?? DEFAULT_DELAY_MS;
    this.subscription = options.activeEditor.on((event) => {
      if (event.type === 'editor') this.editorChanged();
      else if (event.type === 'document') this.documentChanged();
    });
  }

  dispose(): void {
    this.subscription();
    this.cancel();
  }

  private editorChanged(): void {
    this.cancel();
    const view = this.options.activeEditor.view;
    this.seen = view ? headingFileName(view.getViewData()) : null;
  }

  private documentChanged(): void {
    const view = this.options.activeEditor.view;
    if (!view?.file || view.file.extension !== 'md') return;
    const title = headingFileName(view.getViewData());
    const changed = title !== this.seen;
    this.seen = title;
    // Ohne ungespeicherte Änderung hat niemand getippt: Datei geladen oder von außen ersetzt.
    if (!changed || !view.hasUnsavedChanges() || !this.options.settings.enabled) return;
    this.cancel();
    if (title === null) return;
    const path = view.file.path;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.apply(view, path);
    }, this.delay);
  }

  private async apply(view: MarkdownView, path: string): Promise<void> {
    const { options } = this;
    const file = view.file;
    // Inzwischen anderer Tab oder umbenannt: Der Auslöser gilt nicht mehr.
    if (view !== options.activeEditor.view || file?.path !== path || !options.settings.enabled) {
      return;
    }
    const base = headingFileName(view.getViewData());
    if (base === null || base === file.basename) return;
    const name = `${base}.md`;
    const workspace = view.leaf.workspace;
    const problem = options.problem(workspace, file, name);
    if (problem) {
      const key = `${path}\n${name}`;
      if (this.refused !== key) {
        this.refused = key;
        options.notify(t('fileActions.keepsName', { name: file.basename, reason: problem }));
      }
      return;
    }
    this.refused = null;
    await options.rename(workspace, file, name);
  }

  private cancel(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }
}

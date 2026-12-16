import type { Extension } from '@codemirror/state';
import {
  type CommandDefinition,
  type Disposable,
  type Hotkey,
  type HoverLinkSource,
  type Modifier,
  type PropertyType,
} from '@mycel/api-v2';
import type { Editor } from '../editor/editor';
import type { MarkdownFileInfo } from '../editor/editor-fields';
import { activeEditingView } from '../editor/editor-integration';
import { createElement } from '../dom/create-element';
import type { EditorSuggest } from '../ui/editor-suggest';
import {
  hideSettingTab,
  loadDefinitions,
  type PluginSettingTab,
  showSettingTab,
} from '../ui/setting-tab';
import { PluginViewHost, type ViewCreator } from '../workspace/view-host';
import { workbenchOf } from './app-context';
import type { App } from './app';
import { rememberSettingTab } from './app-setting';
import type { MarkdownView } from '../workspace/markdown-view';
import { rememberPluginCommand } from './commands';
import { Component } from './component';
import {
  adaptCodeBlockHandler,
  adaptPostProcessor,
  MarkdownPreviewRenderer,
  type MarkdownPostProcessor,
  type MarkdownPostProcessorContext,
} from './markdown';
import { setIcon } from './icons';
import { protocolHandlersOf, type ObsidianProtocolHandler } from './protocol-handlers';

/** Manifest eines Plugins, wie in `obsidian.d.ts` als `PluginManifest` deklariert. */
export interface PluginManifest {
  /** Vault-relativer Ordner des Plugins, gesetzt vom Loader. */
  dir?: string;
  id: string;
  name: string;
  author: string;
  version: string;
  minAppVersion: string;
  description: string;
  authorUrl?: string;
  isDesktopOnly?: boolean;
}

/** Befehl eines Plugins, wie in `obsidian.d.ts` als `Command` deklariert. */
export interface Command {
  id: string;
  name: string;
  icon?: string;
  mobileOnly?: boolean;
  repeatable?: boolean;
  callback?: () => unknown;
  checkCallback?: (checking: boolean) => boolean | void;
  editorCallback?: (editor: Editor, ctx: MarkdownView | MarkdownFileInfo) => unknown;
  editorCheckCallback?: (
    checking: boolean,
    editor: Editor,
    ctx: MarkdownView | MarkdownFileInfo,
  ) => boolean | void;
  /** Standardkürzel; Nutzer können sie später in den Einstellungen ändern. */
  hotkeys?: Hotkey[];
}

/** Ordner für `data.json`, wenn der Loader keinen gesetzt hat. */
const DEFAULT_PLUGIN_ROOT = '.obsidian/plugins';

/** Befehle je Plugin, für `removeCommand()`; außerhalb der Instanz, siehe `Component`. */
const pluginCommands = new WeakMap<Plugin, Map<string, Disposable>>();

/** Codeblock-Sprachen je Plugin (kleingeschrieben), damit erneutes Anmelden ersetzt. */
const pluginCodeBlocks = new WeakMap<Plugin, Map<string, Disposable>>();

/** Angemeldete View-Typen je Plugin, für die Diagnose (Bauplan 10, Schritt 2). */
const pluginViewTypes = new WeakMap<Plugin, Set<string>>();

/** Was ein geladenes Plugin gerade angemeldet hat; Grundlage für Smoke-Test und Fehlerbericht. */
export interface PluginRegistrations {
  /** Befehls-IDs mit Plugin-Präfix, wie sie die Befehlspalette kennt. */
  readonly commands: readonly string[];
  readonly viewTypes: readonly string[];
}

export function pluginRegistrations(plugin: Plugin): PluginRegistrations {
  const prefix = `${plugin.manifest.id}:`;
  return {
    // Ohne Befehle, die `app.commands.removeCommand` inzwischen entfernt hat.
    commands: [...(pluginCommands.get(plugin)?.keys() ?? [])]
      .map((id) => `${prefix}${id}`)
      .filter((id) => workbenchOf(plugin.app).commands.get(id) !== undefined),
    viewTypes: [...(pluginViewTypes.get(plugin) ?? [])],
  };
}

/**
 * Basisklasse der Community-Plugins (Bauplan 6.2, Stufe 1). Jede Methode meldet über die
 * {@link Workbench} an und räumt beim Entladen automatisch auf.
 */
export abstract class Plugin extends Component {
  app: App;
  manifest: PluginManifest;

  constructor(app: App, manifest: PluginManifest) {
    super();
    this.app = app;
    this.manifest = manifest;
  }

  override onload(): Promise<void> | void {}

  addRibbonIcon(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement {
    const workbench = workbenchOf(this.app);
    const el = createElement(workbench.document, 'div', {
      cls: 'side-dock-ribbon-action clickable-icon',
      attr: { 'aria-label': title, 'data-tooltip-position': 'right' },
    });
    setIcon(el, icon);
    el.addEventListener('click', (evt) => callback(evt));
    registerDisposable(this, workbench.addRibbonItem(el));
    return el;
  }

  addStatusBarItem(): HTMLElement {
    const workbench = workbenchOf(this.app);
    const el = createElement(workbench.document, 'div', {
      cls: ['status-bar-item', `plugin-${this.manifest.id.replace(/\s/g, '-')}`],
    });
    registerDisposable(this, workbench.addStatusBarItem(el));
    return el;
  }

  /** Registriert einen Befehl; ID und Name bekommen Plugin-ID bzw. -Namen als Präfix. */
  addCommand(command: Command): Command {
    const prefixed: Command = {
      ...command,
      id: `${this.manifest.id}:${command.id}`,
      name: `${this.manifest.name}: ${command.name}`,
    };
    const definition = toCommandDefinition(prefixed, this.app);
    const commands = pluginCommands.get(this) ?? new Map<string, Disposable>();
    pluginCommands.set(this, commands);
    // Gleiche ID noch einmal ersetzt den Befehl, statt zu werfen; Plugins wie Highlightr melden
    // Befehle beim Neuaufbau ihrer Liste erneut an.
    commands.get(command.id)?.dispose();
    const registration = workbenchOf(this.app).commands.register(definition);
    rememberPluginCommand(definition, prefixed, registration);
    commands.set(command.id, registration);
    registerDisposable(this, registration);
    return prefixed;
  }

  /** Entfernt einen Befehl; `commandId` ist die ID ohne Plugin-Präfix. */
  removeCommand(commandId: string): void {
    const commands = pluginCommands.get(this);
    commands?.get(commandId)?.dispose();
    commands?.delete(commandId);
  }

  addSettingTab(settingTab: PluginSettingTab): void {
    const { settingTabs } = workbenchOf(this.app);
    // Ein Plugin darf mehrere Tabs anmelden (Smart Connections); der erste trägt die Plugin-ID,
    // unter der `app.setting.openTabById` ihn findet.
    let id = this.manifest.id;
    for (let n = 2; settingTabs.get(id); n++) id = `${this.manifest.id}:${n}`;
    const ownName = (settingTab as { name?: unknown }).name;
    const name = typeof ownName === 'string' && ownName ? ownName : this.manifest.name;
    this.register(rememberSettingTab(id, settingTab));
    const registration = settingTabs.add({
      id,
      name,
      group: 'plugins',
      containerEl: settingTab.containerEl,
      display: () => showSettingTab(settingTab),
      hide: () => hideSettingTab(settingTab),
    });
    registerDisposable(this, registration);
    // `addSettingTab()` füllt `settingItems` (`obsidian.d.ts`); ein Fehler darin darf `onload()`
    // nicht abbrechen, der Dialog meldet ihn beim Öffnen.
    try {
      loadDefinitions(settingTab);
    } catch (error) {
      console.error(`Einstellungen von "${this.manifest.id}" ließen sich nicht lesen:`, error);
    }
  }

  /** Liest `data.json` im Plugin-Ordner; `null`, wenn es die Datei nicht gibt (Bauplan 6.1, Schritt 5). */
  async loadData(): Promise<unknown> {
    const { vault } = workbenchOf(this.app);
    const path = dataPath(this.manifest);
    if (!(await vault.stat(path))) return null;
    return JSON.parse(await vault.read(path)) as unknown;
  }

  /** Schreibt `data.json` im Plugin-Ordner; bestehende Plugin-Daten bleiben so lesbar. */
  async saveData(data: unknown): Promise<void> {
    await workbenchOf(this.app).vault.write(dataPath(this.manifest), JSON.stringify(data, null, 2));
  }

  onUserEnable(): void {}

  /**
   * Meldet einen View-Typ an (Bauplan 6.2, Stufe 1). Der Workspace erzeugt die View, sobald ein
   * Tab diesen Typ zeigt; beim Entladen des Plugins öffnen solche Tabs wieder als fehlende View.
   */
  registerView(type: string, viewCreator: ViewCreator): void {
    const workbench = workbenchOf(this.app);
    const registration = workbench.views.register(type, (leaf) => {
      const view = viewCreator(this.app.workspace.wrapLeaf(leaf));
      return new PluginViewHost(view, leaf, workbench.keymap);
    });
    const types = pluginViewTypes.get(this) ?? new Set<string>();
    pluginViewTypes.set(this, types);
    types.add(type);
    registerDisposable(this, registration);
    this.register(() => types.delete(type));
  }

  /**
   * Legt den Typ einer Eigenschaft fest, solange das Plugin geladen ist, ohne `types.json` zu
   * ändern. Hat ein anderes Plugin den Namen schon angemeldet, gilt dessen Typ.
   */
  registerPropertyType(name: string, type: string): void {
    registerDisposable(this, this.app.metadataTypeManager.registerType(name, type as PropertyType));
  }

  /** Öffnet Dateien mit diesen Endungen (ohne Punkt) in der View des Typs. */
  registerExtensions(extensions: string[], viewType: string): void {
    const registration = workbenchOf(this.app).views.registerExtensions(extensions, viewType);
    registerDisposable(this, registration);
  }

  /**
   * Meldet eine Quelle von Hover-Links bei der Seitenvorschau an (Bauplan 5, P2); sie wird beim
   * Entladen des Plugins abgemeldet.
   */
  registerHoverLinkSource(id: string, info: HoverLinkSource): void {
    registerDisposable(this, workbenchOf(this.app).hoverLinks.registerSource(id, info));
  }

  /**
   * Meldet einen Post-Processor für die Leseansicht an (Bauplan 6.2, Stufe 1); er wird beim
   * Entladen des Plugins abgemeldet.
   */
  registerMarkdownPostProcessor(
    postProcessor: MarkdownPostProcessor,
    sortOrder?: number,
  ): MarkdownPostProcessor {
    const registration = workbenchOf(this.app).postProcessors.register(
      adaptPostProcessor(postProcessor),
      sortOrder ?? postProcessor.sortOrder ?? 0,
    );
    registerDisposable(this, registration);
    return postProcessor;
  }

  /**
   * Rendert Codeblöcke einer Sprache selbst, etwa ```` ```dataview ````. Der Handler bekommt den
   * Quelltext und ein leeres `div.block-language-<sprache>` an Stelle des Codeblocks.
   */
  registerMarkdownCodeBlockProcessor(
    language: string,
    handler: (
      source: string,
      el: HTMLElement,
      ctx: MarkdownPostProcessorContext,
    ) => Promise<unknown> | void,
    sortOrder?: number,
  ): MarkdownPostProcessor {
    // Dieselbe Sprache noch einmal vom selben Plugin ersetzt den alten Handler; Admonition meldet
    // seine Typen beim Neuaufbau erneut an. Gegen fremde Plugins bleibt der Konflikt ein Fehler.
    const languages = pluginCodeBlocks.get(this) ?? new Map<string, Disposable>();
    pluginCodeBlocks.set(this, languages);
    const key = language.toLowerCase();
    languages.get(key)?.dispose();
    const registration = workbenchOf(this.app).postProcessors.registerCodeBlock(
      language,
      adaptCodeBlockHandler(handler),
      sortOrder,
    );
    languages.set(key, registration);
    registerDisposable(this, registration);
    return MarkdownPreviewRenderer.createCodeBlockPostProcessor(language, handler);
  }

  /**
   * Hängt eine CodeMirror-Erweiterung in alle Markdown-Editoren, auch in schon offene. Das Array
   * darf das Plugin später ändern; `workspace.updateOptions()` übernimmt die Änderung.
   */
  registerEditorExtension(extension: Extension): void {
    const registration = workbenchOf(this.app).editorExtensions.register(extension);
    registerDisposable(this, registration);
  }

  /**
   * Meldet eine Vorschlagsliste für den Editor an (Bauplan 6.2, Stufe 1). Sie landet hinten in
   * `workspace.editorSuggest.suggests`; beim Entladen des Plugins schließt und verschwindet sie.
   */
  registerEditorSuggest(editorSuggest: EditorSuggest<unknown>): void {
    const { suggests } = this.app.workspace.editorSuggest;
    suggests.push(editorSuggest);
    this.register(() => {
      editorSuggest.close();
      const list = this.app.workspace.editorSuggest.suggests;
      const index = list.indexOf(editorSuggest);
      if (index >= 0) list.splice(index, 1);
    });
  }

  /**
   * Nimmt einen Handler für Links der Form `<schema>://<action>?…` an. Er wird gemerkt und beim
   * Entladen abgemeldet, aber noch nie aufgerufen (siehe {@link protocolHandler}); viele Plugins
   * melden ihn in `onload()` an und scheiterten sonst ganz.
   */
  registerObsidianProtocolHandler(action: string, handler: ObsidianProtocolHandler): void {
    const handlers = protocolHandlersOf(this.app);
    handlers.set(action, handler);
    this.register(() => {
      if (handlers.get(action) === handler) handlers.delete(action);
    });
  }

  /**
   * Eigene Ansichten für Bases. Mycel zeigt sie noch nicht an und sagt das, wie `obsidian.d.ts`
   * es für abgeschaltete Bases vorsieht, mit `false`.
   */
  registerBasesView(_viewId: string, _registration: unknown): boolean {
    return false;
  }

  /**
   * Nimmt einen Befehl für die Kommandozeile an. Mycel hat noch kein CLI (Bauplan 5, P6); der
   * Handler wird nie aufgerufen, aber Plugins wie Excalidraw melden ihn in `onload()` an und
   * scheiterten sonst ganz.
   */
  registerCliHandler(
    _command: string,
    _description: string,
    _flags: Record<string, unknown> | null,
    _handler: (params: Record<string, unknown>) => string | Promise<string>,
  ): void {}
}

/**
 * Hilfsfunktionen außerhalb der Klasse, damit Unterklassen in Plugins sie nicht durch
 * gleichnamige Mitglieder überschreiben.
 */
function registerDisposable(plugin: Plugin, disposable: Disposable): void {
  plugin.register(() => disposable.dispose());
}

function dataPath(manifest: PluginManifest): string {
  const dir = manifest.dir ?? `${DEFAULT_PLUGIN_ROOT}/${manifest.id}`;
  return `${dir}/data.json`;
}

/**
 * Bildet einen Obsidian-Befehl auf API v2 ab. Es gilt der erste vorhandene Callback in der
 * Reihenfolge aus `obsidian.d.ts`: `editorCheckCallback`, `editorCallback`, `checkCallback`,
 * `callback`. Editor-Befehle sind nur ausführbar, solange der aktive Tab eine Notiz bearbeitet.
 */
function toCommandDefinition(command: Command, app: App): CommandDefinition {
  const { id, name, icon, callback, checkCallback, editorCallback, editorCheckCallback } = command;
  const hotkeys = validHotkeys(command.hotkeys);
  const base = {
    id,
    name,
    ...(icon === undefined ? {} : { icon }),
    ...(hotkeys.length === 0 ? {} : { hotkeys }),
  };

  if (editorCheckCallback) {
    return {
      ...base,
      isEnabled: () => {
        const view = activeEditingView(app);
        return view !== null && Boolean(editorCheckCallback(true, view.editor, view));
      },
      run: () => {
        const view = activeEditingView(app);
        if (view) editorCheckCallback(false, view.editor, view);
      },
    };
  }
  if (editorCallback) {
    return {
      ...base,
      isEnabled: () => activeEditingView(app) !== null,
      run: () => {
        const view = activeEditingView(app);
        if (view) editorCallback(view.editor, view);
      },
    };
  }
  if (checkCallback) {
    return {
      ...base,
      isEnabled: () => Boolean(checkCallback(true)),
      run: () => checkCallback(false),
    };
  }
  if (callback) return { ...base, run: () => callback() };
  return { ...base, isEnabled: () => false, run: () => undefined };
}

const MODIFIERS = new Set<string>(['Mod', 'Ctrl', 'Meta', 'Shift', 'Alt']);

/** Übernimmt nur wohlgeformte Kürzel; Plugins sind JavaScript, die Typen sind kein Schutz. */
function validHotkeys(hotkeys: unknown): Hotkey[] {
  if (!Array.isArray(hotkeys)) return [];
  return hotkeys.flatMap((hotkey: unknown): Hotkey[] => {
    if (typeof hotkey !== 'object' || hotkey === null) return [];
    const { modifiers, key } = hotkey as { modifiers?: unknown; key?: unknown };
    if (typeof key !== 'string' || key === '' || !Array.isArray(modifiers)) return [];
    if (!modifiers.every((modifier) => typeof modifier === 'string' && MODIFIERS.has(modifier))) {
      return [];
    }
    return [{ modifiers: [...(modifiers as Modifier[])], key }];
  });
}

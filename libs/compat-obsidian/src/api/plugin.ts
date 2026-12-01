import { type CommandDefinition, type Disposable } from '@mycel/api-v2';
import { createElement } from '../dom/create-element';
import type { PluginSettingTab } from '../ui/setting-tab';
import { workbenchOf, type App } from './app';
import { Component } from './component';
import {
  adaptCodeBlockHandler,
  adaptPostProcessor,
  MarkdownPreviewRenderer,
  type MarkdownPostProcessor,
  type MarkdownPostProcessorContext,
} from './markdown';
import { setIcon } from './icons';
import { notSupported } from './not-supported';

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

/** Befehl eines Plugins, wie in `obsidian.d.ts` als `Command` deklariert (ohne Hotkeys). */
export interface Command {
  id: string;
  name: string;
  icon?: string;
  mobileOnly?: boolean;
  repeatable?: boolean;
  callback?: () => unknown;
  checkCallback?: (checking: boolean) => boolean | void;
  editorCallback?: (editor: never, ctx: never) => unknown;
  editorCheckCallback?: (checking: boolean, editor: never, ctx: never) => boolean | void;
  hotkeys?: unknown[];
}

/** Ordner für `data.json`, wenn der Loader keinen gesetzt hat. */
const DEFAULT_PLUGIN_ROOT = '.obsidian/plugins';

/** Befehle je Plugin, für `removeCommand()`; außerhalb der Instanz, siehe `Component`. */
const pluginCommands = new WeakMap<Plugin, Map<string, Disposable>>();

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
    const registration = workbenchOf(this.app).commands.register(toCommandDefinition(prefixed));

    const commands = pluginCommands.get(this) ?? new Map<string, Disposable>();
    pluginCommands.set(this, commands);
    commands.get(command.id)?.dispose();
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
    const registration = workbenchOf(this.app).settingTabs.add({
      id: this.manifest.id,
      name: this.manifest.name,
      containerEl: settingTab.containerEl,
      display: () => settingTab.display(),
      hide: () => settingTab.hide(),
    });
    registerDisposable(this, registration);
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

  registerView(): never {
    return notSupported('Plugin.registerView');
  }

  registerExtensions(): never {
    return notSupported('Plugin.registerExtensions');
  }

  registerHoverLinkSource(): never {
    return notSupported('Plugin.registerHoverLinkSource');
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
    const registration = workbenchOf(this.app).postProcessors.registerCodeBlock(
      language,
      adaptCodeBlockHandler(handler),
      sortOrder,
    );
    registerDisposable(this, registration);
    return MarkdownPreviewRenderer.createCodeBlockPostProcessor(language, handler);
  }

  registerEditorExtension(): never {
    return notSupported('Plugin.registerEditorExtension');
  }

  registerEditorSuggest(): never {
    return notSupported('Plugin.registerEditorSuggest');
  }

  registerObsidianProtocolHandler(): never {
    return notSupported('Plugin.registerObsidianProtocolHandler');
  }

  registerBasesView(): never {
    return notSupported('Plugin.registerBasesView');
  }

  registerCliHandler(): never {
    return notSupported('Plugin.registerCliHandler');
  }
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
 * Bildet einen Obsidian-Befehl auf API v2 ab. Editor-Befehle brauchen einen aktiven Editor;
 * den gibt es erst mit P1, bis dahin sind sie nicht ausführbar.
 */
function toCommandDefinition(command: Command): CommandDefinition {
  const { id, name, icon, callback, checkCallback } = command;
  const base = icon === undefined ? { id, name } : { id, name, icon };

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

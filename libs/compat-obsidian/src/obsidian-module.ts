import {
  getAllTags,
  getFrontMatterInfo,
  getLinkpath,
  Keymap,
  normalizePath,
  parseFrontMatterAliases,
  parseFrontMatterEntry,
  parseFrontMatterStringArray,
  parseFrontMatterTags,
  parseLinktext,
  parseYaml,
  prepareFuzzySearch,
  prepareSimpleSearch,
  renderMatches,
  renderResults,
  resolveSubpath,
  Scope,
  sortSearchResults,
  stringifyYaml,
} from '@mycel/api-v2';
import moment from 'moment';
import { App } from './api/app';
import { Component } from './api/component';
import { debounce } from './api/debounce';
import { Events } from './api/events';
import { addIcon, getIcon, getIconIds, setIcon } from './api/icons';
import { getLanguage } from './api/language';
import { MarkdownPreviewRenderer, MarkdownRenderChild, MarkdownRenderer } from './api/markdown';
import { Platform } from './api/platform';
import { Plugin } from './api/plugin';
import { COMPAT_API_VERSION, requireApiVersion } from './api/version';
import { Editor } from './editor/editor';
import {
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  editorViewField,
} from './editor/editor-fields';
import { AbstractInputSuggest } from './ui/abstract-input-suggest';
import {
  AbstractTextComponent,
  BaseComponent,
  ButtonComponent,
  DropdownComponent,
  ExtraButtonComponent,
  SliderComponent,
  TextAreaComponent,
  TextComponent,
  ToggleComponent,
  ValueComponent,
} from './ui/components';
import { EditorSuggest } from './ui/editor-suggest';
import { Modal } from './ui/modal';
import { PopoverSuggest } from './ui/popover-suggest';
import { Notice } from './ui/notice';
import { Setting } from './ui/setting';
import { PluginSettingTab, SettingTab } from './ui/setting-tab';
import { FuzzySuggestModal, SuggestModal } from './ui/suggest-modal';
import { HoverPopover } from './ui/hover-popover';
import { FileSystemAdapter } from './vault/data-adapter';
import { FileManager } from './vault/file-manager';
import { TAbstractFile, TFile, TFolder } from './vault/files';
import { MetadataCache } from './vault/metadata-cache';
import { Vault } from './vault/vault';
import { MarkdownEditView, MarkdownPreviewView, MarkdownView } from './workspace/markdown-view';
import { EditableFileView, TextFileView } from './workspace/text-file-view';
import { FileView, ItemView, View } from './workspace/view';
import { Workspace } from './workspace/workspace';
import { WorkspaceLeaf } from './workspace/workspace-leaf';

/** Was Plugins unter `require('obsidian')` sehen; nur öffentliche API, keine Interna von Mycel. */
const publicApi = {
  AbstractInputSuggest,
  AbstractTextComponent,
  App,
  BaseComponent,
  ButtonComponent,
  Component,
  DropdownComponent,
  EditableFileView,
  Editor,
  EditorSuggest,
  Events,
  ExtraButtonComponent,
  FileManager,
  FileSystemAdapter,
  FileView,
  FuzzySuggestModal,
  HoverPopover,
  ItemView,
  Keymap,
  MarkdownEditView,
  MarkdownPreviewRenderer,
  MarkdownPreviewView,
  MarkdownRenderChild,
  MarkdownRenderer,
  MarkdownView,
  MetadataCache,
  Modal,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  PopoverSuggest,
  Scope,
  Setting,
  SettingTab,
  SliderComponent,
  SuggestModal,
  TAbstractFile,
  TextAreaComponent,
  TextComponent,
  TextFileView,
  TFile,
  TFolder,
  ToggleComponent,
  ValueComponent,
  Vault,
  View,
  Workspace,
  WorkspaceLeaf,
  addIcon,
  apiVersion: COMPAT_API_VERSION,
  debounce,
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  editorViewField,
  getAllTags,
  getFrontMatterInfo,
  getIcon,
  getIconIds,
  getLanguage,
  getLinkpath,
  moment,
  normalizePath,
  parseFrontMatterAliases,
  parseFrontMatterEntry,
  parseFrontMatterStringArray,
  parseFrontMatterTags,
  parseLinktext,
  parseYaml,
  prepareFuzzySearch,
  prepareSimpleSearch,
  renderMatches,
  renderResults,
  requireApiVersion,
  resolveSubpath,
  setIcon,
  sortSearchResults,
  stringifyYaml,
};

/** Namen, die Bundler und Laufzeit abfragen, ohne dass ein Plugin sie als API nutzt. */
const IGNORED_NAMES = new Set(['__esModule', 'default', 'then', 'toJSON', 'constructor']);

export interface ObsidianModuleOptions {
  /**
   * Wird gerufen, wenn ein Plugin einen Namen abfragt, den die Schicht noch nicht hat. Liefert
   * die Liste fehlender Symbole für Smoke-Test und Fehlerbericht (Bauplan 10, Schritt 2).
   */
  readonly onMissingSymbol?: (name: string) => void;
}

/** Baut das Modul `obsidian`, das der Plugin-Loader unter `require('obsidian')` herausgibt. */
export function createObsidianModule(options: ObsidianModuleOptions = {}): object {
  const target = Object.freeze({ ...publicApi });
  const { onMissingSymbol } = options;
  if (!onMissingSymbol) return target;

  return new Proxy(target, {
    get(object, name, receiver) {
      if (typeof name === 'string' && !(name in object) && !IGNORED_NAMES.has(name)) {
        onMissingSymbol(name);
      }
      return Reflect.get(object, name, receiver);
    },
  });
}

import {
  getAllTags,
  getFrontMatterInfo,
  getLinkpath,
  iterateCacheRefs,
  iterateRefs,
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
  stripHeading,
  stripHeadingForLink,
} from '@mycel/api-v2';
import moment from 'moment';
import { App } from './api/app';
import { BasesView, parsePropertyId } from './api/bases-view';
import { allowEs5Subclass } from './loader/es5-subclass';
import { Component } from './api/component';
import { debounce } from './api/debounce';
import { Events } from './api/events';
import {
  arrayBufferToBase64,
  arrayBufferToHex,
  base64ToArrayBuffer,
  getBlobArrayBuffer,
  hexToArrayBuffer,
} from './api/binary';
import { addIcon, getIcon, getIconIds, removeIcon, setIcon } from './api/icons';
import { request, requestUrl } from './api/request-url';
import { sanitizeHTMLToDom } from './api/sanitize';
import { SecretStorage } from './api/secret-storage';
import { displayTooltip, setTooltip } from './api/tooltip';
import { htmlToMarkdown } from './api/html-to-markdown';
import { getLanguage } from './api/language';
import {
  finishRenderMath,
  loadMathJax,
  loadMermaid,
  loadPdfJs,
  loadPixi,
  loadPrism,
  renderMath,
} from './api/libraries';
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
  livePreviewState,
} from './editor/editor-fields';
import { AbstractInputSuggest } from './ui/abstract-input-suggest';
import {
  AbstractTextComponent,
  BaseComponent,
  ButtonComponent,
  ColorComponent,
  DisplayValueComponent,
  DropdownComponent,
  ExtraButtonComponent,
  MomentFormatComponent,
  ProgressBarComponent,
  SearchComponent,
  SliderComponent,
  TextAreaComponent,
  TextComponent,
  ToggleComponent,
  ValueComponent,
} from './ui/components';
import { EditorSuggest } from './ui/editor-suggest';
import { ConfirmationButton, ConfirmationModal } from './ui/confirmation-modal';
import { Menu, MenuItem, MenuSeparator } from './ui/menu';
import { Modal } from './ui/modal';
import { SettingGroup, SettingPage } from './ui/setting-group';
import { PopoverSuggest } from './ui/popover-suggest';
import { SecretComponent } from './ui/secret-component';
import { Notice } from './ui/notice';
import { Setting } from './ui/setting';
import { PluginSettingTab, SettingTab } from './ui/setting-tab';
import { FuzzySuggestModal, SuggestModal } from './ui/suggest-modal';
import { HoverPopover, PopoverState } from './ui/hover-popover';
import { FileSystemAdapter } from './vault/data-adapter';
import { FileManager } from './vault/file-manager';
import { TAbstractFile, TExternalFile, TFile, TFolder } from './vault/files';
import { MetadataCache } from './vault/metadata-cache';
import { Vault } from './vault/vault';
import { MarkdownEditView, MarkdownPreviewView, MarkdownView } from './workspace/markdown-view';
import { EditableFileView, TextFileView } from './workspace/text-file-view';
import { FileView, ItemView, View } from './workspace/view';
import { Workspace } from './workspace/workspace';
import {
  WorkspaceContainer,
  WorkspaceFloating,
  WorkspaceItem,
  WorkspaceParent,
  WorkspaceRoot,
  WorkspaceSidedock,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceWindow,
} from './workspace/workspace-items';
import { WorkspaceLeaf } from './workspace/workspace-leaf';
import { WorkspaceRibbon } from './workspace/workspace-ribbon';
import { Tasks } from './api/tasks';

/** Was Plugins unter `require('obsidian')` sehen; nur öffentliche API, keine Interna von Mycel. */
const publicApi = {
  AbstractInputSuggest,
  AbstractTextComponent,
  App,
  BaseComponent,
  BasesView,
  ButtonComponent,
  ColorComponent,
  DisplayValueComponent,
  Component,
  ConfirmationButton,
  ConfirmationModal,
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
  Menu,
  MenuItem,
  MenuSeparator,
  MetadataCache,
  Modal,
  MomentFormatComponent,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  PopoverState,
  PopoverSuggest,
  ProgressBarComponent,
  Scope,
  SearchComponent,
  SecretComponent,
  SecretStorage,
  Setting,
  SettingGroup,
  SettingPage,
  SettingTab,
  SliderComponent,
  SuggestModal,
  TAbstractFile,
  Tasks,
  TExternalFile,
  TFile,
  TFolder,
  TextAreaComponent,
  TextComponent,
  TextFileView,
  ToggleComponent,
  ValueComponent,
  Vault,
  View,
  Workspace,
  WorkspaceContainer,
  WorkspaceFloating,
  WorkspaceItem,
  WorkspaceLeaf,
  WorkspaceParent,
  WorkspaceRibbon,
  WorkspaceRoot,
  WorkspaceSidedock,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceWindow,
  addIcon,
  apiVersion: COMPAT_API_VERSION,
  arrayBufferToBase64,
  arrayBufferToHex,
  base64ToArrayBuffer,
  debounce,
  displayTooltip,
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  editorViewField,
  finishRenderMath,
  getAllTags,
  getBlobArrayBuffer,
  getFrontMatterInfo,
  getIcon,
  getIconIds,
  getLanguage,
  getLinkpath,
  hexToArrayBuffer,
  htmlToMarkdown,
  iterateCacheRefs,
  iterateRefs,
  livePreviewState,
  loadMathJax,
  loadMermaid,
  loadPdfJs,
  loadPixi,
  loadPrism,
  moment,
  normalizePath,
  parseFrontMatterAliases,
  parseFrontMatterEntry,
  parseFrontMatterStringArray,
  parseFrontMatterTags,
  parseLinktext,
  parsePropertyId,
  parseYaml,
  prepareFuzzySearch,
  prepareSimpleSearch,
  removeIcon,
  renderMath,
  renderMatches,
  renderResults,
  request,
  requestUrl,
  requireApiVersion,
  resolveSubpath,
  sanitizeHTMLToDom,
  setIcon,
  setTooltip,
  sortSearchResults,
  stringifyYaml,
  stripHeading,
  stripHeadingForLink,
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
  // Jede Klasse so, dass auch nach ES5 übersetzte Plugins von ihr erben können.
  const target = Object.freeze(
    Object.fromEntries(
      Object.entries(publicApi).map(([name, value]) => [name, allowEs5Subclass<unknown>(value)]),
    ),
  );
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

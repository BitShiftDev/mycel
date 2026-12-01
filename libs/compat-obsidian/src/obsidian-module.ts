import {
  Keymap,
  normalizePath,
  prepareFuzzySearch,
  prepareSimpleSearch,
  renderMatches,
  renderResults,
  Scope,
  sortSearchResults,
} from '@mycel/api-v2';
import { App } from './api/app';
import { Component } from './api/component';
import { debounce } from './api/debounce';
import { Events } from './api/events';
import { addIcon, getIcon, getIconIds, setIcon } from './api/icons';
import { MarkdownPreviewRenderer, MarkdownRenderChild, MarkdownRenderer } from './api/markdown';
import { Plugin } from './api/plugin';
import { COMPAT_API_VERSION, requireApiVersion } from './api/version';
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
import { Modal } from './ui/modal';
import { PopoverSuggest } from './ui/popover-suggest';
import { Notice } from './ui/notice';
import { Setting } from './ui/setting';
import { PluginSettingTab, SettingTab } from './ui/setting-tab';
import { FuzzySuggestModal, SuggestModal } from './ui/suggest-modal';

/** Was Plugins unter `require('obsidian')` sehen; nur öffentliche API, keine Interna von Mycel. */
const publicApi = {
  AbstractInputSuggest,
  AbstractTextComponent,
  App,
  BaseComponent,
  ButtonComponent,
  Component,
  DropdownComponent,
  Events,
  ExtraButtonComponent,
  FuzzySuggestModal,
  Keymap,
  MarkdownPreviewRenderer,
  MarkdownRenderChild,
  MarkdownRenderer,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  PopoverSuggest,
  Scope,
  Setting,
  SettingTab,
  SliderComponent,
  SuggestModal,
  TextAreaComponent,
  TextComponent,
  ToggleComponent,
  ValueComponent,
  addIcon,
  apiVersion: COMPAT_API_VERSION,
  debounce,
  getIcon,
  getIconIds,
  normalizePath,
  prepareFuzzySearch,
  prepareSimpleSearch,
  renderMatches,
  renderResults,
  requireApiVersion,
  setIcon,
  sortSearchResults,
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

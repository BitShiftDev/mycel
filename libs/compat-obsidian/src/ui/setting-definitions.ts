/**
 * Typen der deklarativen Einstellungen (seit API 1.13), Namen und Felder wie in `obsidian.d.ts`
 * (Bauplan 6.2, Stufe 1). Ein Tab beschreibt seine Seite als Daten, Mycel zeichnet sie
 * (`declarative-settings.ts`).
 */
import type { TFile, TFolder } from '../vault/files';
import type { ExtraButtonComponent } from './components';
import type { Setting } from './setting';
import type { SettingGroup, SettingPage } from './setting-group';

/** Fester Wert oder Funktion, die bei jedem Zeichnen neu ausgewertet wird. */
export type Dynamic<T> = T | (() => T);

interface SettingControlBase<V> {
  /** Name für `getControlValue` und `setControlValue` des Tabs. */
  key: string;
  defaultValue?: V;
  /** Eine nicht leere Meldung lehnt den Wert ab; er wird dann nicht gespeichert. */
  validate?: (value: V) => string | void | Promise<string | void>;
  disabled?: Dynamic<boolean>;
}

export interface SettingToggleControl extends SettingControlBase<boolean> {
  type: 'toggle';
}

export interface SettingDropdownControl extends SettingControlBase<string> {
  type: 'dropdown';
  options: Record<string, string>;
}

export interface SettingTextControl extends SettingControlBase<string> {
  type: 'text';
  placeholder?: string;
}

export interface SettingTextAreaControl extends SettingControlBase<string> {
  type: 'textarea';
  placeholder?: string;
  rows?: number;
}

export interface SettingNumberControl extends SettingControlBase<number> {
  type: 'number';
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
}

export interface SettingFileControl extends SettingControlBase<string> {
  type: 'file';
  placeholder?: string;
  filter?: (file: TFile) => boolean;
}

export interface SettingFolderControl extends SettingControlBase<string> {
  type: 'folder';
  placeholder?: string;
  filter?: (folder: TFolder) => boolean;
  includeRoot?: boolean;
}

export interface SettingSliderControl extends SettingControlBase<number> {
  type: 'slider';
  min: number;
  max: number;
  step: number;
  displayFormat?: (value: number) => string;
}

export interface SettingColorControl extends SettingControlBase<string> {
  type: 'color';
}

export interface SettingSecretControl extends SettingControlBase<string> {
  type: 'secret';
}

export type SettingControl =
  | SettingToggleControl
  | SettingDropdownControl
  | SettingTextControl
  | SettingTextAreaControl
  | SettingNumberControl
  | SettingFileControl
  | SettingFolderControl
  | SettingSliderControl
  | SettingColorControl
  | SettingSecretControl;

interface SettingDefinitionBase {
  name: string;
  id?: string;
  desc?: string | DocumentFragment;
  aliases?: string[];
  searchable?: Dynamic<boolean>;
  visible?: Dynamic<boolean>;
}

/**
 * Eine Zeile. Höchstens eines von `control`, `action` und `render` ist gesetzt; anders als in
 * `obsidian.d.ts` keine Vereinigung, weil Mycel die Werte aus fremdem Code ohnehin prüfen muss.
 */
export interface SettingDefinition extends SettingDefinitionBase {
  type?: undefined;
  control?: SettingControl;
  /** Klick auf die Zeile; `index` zählt innerhalb der Gruppe oder Liste. */
  action?: (el: HTMLElement, index: number) => void;
  /** Sperrt Zeilen mit `action`. */
  disabled?: Dynamic<boolean>;
  /** Zeichnet die Zeile selbst; die Rückgabe räumt vor dem Abbau auf. */
  render?: (setting: Setting, group: SettingGroup) => void | (() => void);
}

export interface SettingDefinitionPage {
  type: 'page';
  name: string;
  id?: string;
  desc?: string | DocumentFragment;
  displayValue?: Dynamic<string>;
  status?: Dynamic<'warning' | null>;
  items?: SettingDefinitionItem[];
  page?: () => SettingPage;
  visible?: Dynamic<boolean>;
}

export type SettingGroupItem = SettingDefinition | SettingDefinitionPage;

export interface SettingDefinitionGroup {
  type: 'group' | 'list';
  id?: string;
  heading?: string;
  cls?: string;
  search?: { placeholder?: string; match: (def: SettingDefinition, query: string) => boolean };
  extraButtons?: ((component: ExtraButtonComponent) => unknown)[];
  items?: SettingGroupItem[];
  visible?: Dynamic<boolean>;
}

export interface SettingDefinitionList extends SettingDefinitionGroup {
  type: 'list';
  emptyState?: string | DocumentFragment;
  onReorder?: (oldIndex: number, newIndex: number) => void;
  onDelete?: (index: number) => void;
  addItem?: { name: string; action: (el: HTMLElement) => void };
}

export type SettingDefinitionItem =
  SettingDefinition | SettingDefinitionGroup | SettingDefinitionList | SettingDefinitionPage;

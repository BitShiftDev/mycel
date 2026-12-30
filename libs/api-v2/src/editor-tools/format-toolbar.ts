import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView, showPanel, type Panel, type ViewUpdate } from '@codemirror/view';
import { t } from '@mycel/i18n';
import type { CommandRegistry } from '../commands/command-registry';
import { cellFieldOf } from '../editor/cell-field';
import type { MarkdownView } from '../editor/markdown-view';
import { enterText, textStart } from '../editor/text-start';
import type { IconRegistry } from '../icons/icon-registry';
import { Menu } from '../menu/menu';
import { showNotice } from '../notice/notice';
import { cellState, focusedCell } from './edit-cell';
import { floatingToolbar } from './floating-toolbar';
import { isLiteralAt, isPropertiesAt, lineFormats, type LineFormats } from './line-format';
import { inlineFormats, type InlineFormat } from './toggle-format';

/** Was an der Auswahl gilt; danach richten sich gedrückte und gesperrte Knöpfe. */
export interface FormatStatus extends LineFormats {
  readonly inline: ReadonlySet<InlineFormat>;
}

/** Ein Knopf für einen Befehl, ein Knopf mit Menü für mehrere oder ein Trenner. */
export type ToolbarItem =
  | 'separator'
  | { readonly command: string; readonly icon?: string }
  | { readonly label: string; readonly icon: string; readonly commands: readonly string[] };

/**
 * Wie sich der Knopf eines Befehls verhält; ohne Eintrag ist er nie gedrückt und nur in Tabellenzellen
 * gesperrt.
 */
export interface ToolbarRule {
  isActive?(status: FormatStatus, state: EditorState): boolean;
  /** Betrifft ganze Zeilen; in einer Tabellenzelle ist der Knopf gesperrt. */
  readonly isBlock?: boolean;
  /** Bleibt in Code und Formeln frei; in den Eigenschaften ist auch dieser Knopf gesperrt. */
  readonly worksInCode?: boolean;
}

/** Fest über oder unter dem Text, oder schwebend an dem, was markiert ist. */
export type ToolbarPosition = 'top' | 'bottom' | 'floating';

export interface FormatToolbarOptions {
  readonly position: ToolbarPosition;
  /**
   * Liegt über der Bildschirmtastatur: Statt „Mehr“ wischt man, und rechts steht ein Knopf, der das
   * Schreiben beendet.
   */
  readonly isAboveKeyboard?: boolean;
  readonly commands: CommandRegistry;
  readonly icons: IconRegistry;
  readonly items: readonly ToolbarItem[];
  readonly rules: ReadonlyMap<string, ToolbarRule>;
  /** Macht den Tab der Notiz zum aktiven, denn Befehle wirken auf die aktive Notiz. */
  readonly activate: (view: MarkdownView) => void;
}

/** Abstand der schwebenden Leiste zum Rand der Notiz. */
const EDGE_GAP = 8;

const theme = EditorView.theme({
  '.cm-panel.mycel-format-toolbar': {
    padding: '4px 20px',
    fontFamily: 'var(--font-interface)',
  },
  '.cm-panel.mycel-format-toolbar[hidden]': { display: 'none' },
  '.cm-panel.mycel-format-toolbar + .cm-panel': {
    borderTop: '1px solid var(--background-modifier-border)',
  },
  '.cm-tooltip.mycel-format-toolbar': {
    padding: '2px',
    border: '1px solid var(--background-modifier-border)',
    borderRadius: 'var(--radius-l)',
    background: 'var(--background-primary)',
    boxShadow: '0 6px 20px color-mix(in oklab, var(--mycel-shadow-color) 18%, transparent)',
    fontFamily: 'var(--font-interface)',
  },
  '.cm-tooltip.mycel-format-toolbar[hidden]': { display: 'none' },
  '.mycel-format-toolbar-row': {
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    maxWidth: 'calc(var(--mycel-text-column) - 40px)',
    margin: '0 auto',
    // Der Fokusring liegt außen um die Knöpfe.
    padding: '2px',
    overflow: 'hidden',
  },
  '.mycel-format-toolbar-row > *': { flex: 'none' },
  '.mycel-format-toolbar-row > [hidden]': { display: 'none' },
  '.mycel-format-toolbar .clickable-icon': {
    boxSizing: 'border-box',
    minWidth: '30px',
    height: '30px',
    margin: '0',
    gap: '1px',
    boxShadow: 'none',
    '--icon-size': '17px',
  },
  '.mycel-format-toolbar .clickable-icon.has-menu .svg-icon:last-child': {
    '--icon-size': '11px',
  },
  '.mycel-format-toolbar .clickable-icon.is-active': {
    background: 'var(--background-modifier-active-hover)',
    color: 'var(--text-accent)',
  },
  '.mycel-format-toolbar .clickable-icon[aria-disabled="true"]': {
    background: 'none',
    color: 'var(--text-muted)',
    opacity: '0.4',
    cursor: 'default',
  },
  '.mycel-format-toolbar-separator': {
    width: '1px',
    height: '18px',
    margin: '0 5px',
    background: 'var(--background-modifier-border)',
  },
});

/** Ein Eintrag der Leiste mit den Befehlen dahinter; Trenner haben keine. */
interface Entry {
  readonly el: HTMLElement;
  readonly item: ToolbarItem;
  readonly commands: readonly string[];
}

/** Die Leiste einer Notiz; Knöpfe sind Befehle, damit eigene Kürzel und Namen überall gleich sind. */
export class FormatToolbar implements Panel {
  readonly dom: HTMLElement;
  readonly top: boolean;
  private readonly row: HTMLElement;
  private readonly entries: readonly Entry[];
  private readonly more: HTMLButtonElement;
  private readonly resizes: ResizeObserver | null;
  private status: FormatStatus;
  /** Wofür {@link status} gilt: der Text der Notiz oder der Tabellenzelle. */
  private state: EditorState;
  private inCell = false;
  private isLiteral = false;
  private inProperties = false;
  private menu: Menu | null = null;
  /** Der eine Knopf, den Tab erreicht; zwischen den übrigen wandern die Pfeiltasten. */
  private tabStop: HTMLElement | null = null;

  constructor(
    private readonly note: MarkdownView,
    private readonly view: EditorView,
    private readonly options: FormatToolbarOptions,
  ) {
    this.top = options.position === 'top';
    this.state = view.state;
    this.status = statusOf(view.state);
    this.dom = this.document.createElement('div');
    this.dom.className = 'mycel-format-toolbar';
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', t('editor.toolbar'));
    this.row = this.document.createElement('div');
    this.row.className = 'mycel-format-toolbar-row';
    this.entries = options.items.flatMap((item) => this.entry(item) ?? []);
    this.more = this.button(t('editor.toolbarMore'), 'ellipsis', (event) => this.showMore(event));
    this.more.setAttribute('aria-haspopup', 'menu');
    this.more.hidden = true;
    this.row.append(...this.entries.map(({ el }) => el), this.more);
    this.dom.append(this.row);
    if (options.isAboveKeyboard) {
      this.dom.classList.add('is-above-keyboard');
      const done = this.button(t('mobile.done'), 'check', () => {
        const { activeElement } = this.document;
        if (activeElement instanceof HTMLElement) activeElement.blur();
      });
      done.classList.add('mycel-format-toolbar-done');
      this.dom.append(done);
    }

    // Der Fokus bleibt im Text oder in der Zelle, und die Auswahl mit ihm.
    this.dom.addEventListener('mousedown', (event) => event.preventDefault());
    this.dom.addEventListener('keydown', (event) => this.onKeyDown(event));
    // Zellen sind eigene Felder; der Editor erfährt nicht, was darin markiert ist.
    for (const type of ['focusin', 'focusout', 'selectionchange']) {
      view.dom.addEventListener(type, this.onCellChange);
    }
    const Observer = this.document.defaultView?.ResizeObserver;
    this.resizes = Observer ? new Observer(() => this.fit()) : null;
    this.resizes?.observe(this.row);
    // Die schwebende Leiste ist so breit wie ihre Knöpfe; wie viel Platz ist, sagt die Notiz.
    if (options.position === 'floating') this.resizes?.observe(view.scrollDOM);
    this.refresh();
    this.moveTabStop(this.buttons()[0]);
  }

  /** Ob ein Menü der Leiste offen ist; es hat dann den Fokus. */
  get isMenuOpen(): boolean {
    return this.menu?.isOpen ?? false;
  }

  /** Beim Verschieben in ein eigenes Fenster wechselt es. */
  private get document(): Document {
    return this.view.dom.ownerDocument;
  }

  update(update: ViewUpdate): void {
    if (
      update.docChanged ||
      update.selectionSet ||
      update.startState.facet(EditorView.editable) !== update.state.facet(EditorView.editable) ||
      syntaxTree(update.startState) !== syntaxTree(update.state)
    ) {
      this.refresh();
    }
  }

  destroy(): void {
    this.menu?.hide();
    this.resizes?.disconnect();
    for (const type of ['focusin', 'focusout', 'selectionchange']) {
      this.view.dom.removeEventListener(type, this.onCellChange);
    }
  }

  private readonly onCellChange = (event: Event): void => {
    if ((event.target as Element).matches('.table-cell-input')) this.refresh();
  };

  // --- Aufbau ---

  private entry(item: ToolbarItem): Entry | null {
    if (item === 'separator') {
      const el = this.document.createElement('div');
      el.className = 'mycel-format-toolbar-separator';
      el.setAttribute('role', 'separator');
      return { el, item, commands: [] };
    }
    if ('commands' in item) {
      const { commands } = item;
      const el = this.button(item.label, item.icon, (event) => {
        this.showMenu(el, event, (menu) => this.addCommands(menu, commands));
      });
      el.classList.add('has-menu');
      el.setAttribute('aria-haspopup', 'menu');
      const arrow = this.options.icons.createElement(this.document, 'chevron-down');
      if (arrow) el.append(arrow);
      return { el, item, commands };
    }
    const command = this.options.commands.get(item.command);
    if (!command) return null;
    const icon = item.icon ?? command.icon ?? 'square';
    const el = this.button(command.name, icon, () => this.run(command.id));
    el.dataset['tooltipCommand'] = command.id;
    return { el, item, commands: [command.id] };
  }

  private button(label: string, icon: string, run: (event: MouseEvent) => void): HTMLButtonElement {
    const el = this.document.createElement('button');
    el.type = 'button';
    el.className = 'clickable-icon';
    el.tabIndex = -1;
    el.setAttribute('aria-label', label);
    el.dataset['tooltipPosition'] = this.top ? 'bottom' : 'top';
    // Icons von Plugins kennt Mycel nicht alle; ein Knopf ohne Icon wäre nicht zu sehen.
    const svg = this.options.icons.createElement(this.document, icon, { placeholder: true });
    if (svg) el.append(svg);
    el.addEventListener('click', (event) => {
      if (el.getAttribute('aria-disabled') !== 'true') run(event);
    });
    return el;
  }

  // --- Zustand ---

  private refresh(): void {
    // Solange ein Menü offen ist, gilt die Stelle, für die es aufging.
    if (this.menu?.isOpen) return;
    let { state } = this.view;
    const start = textStart(state);
    if (start !== null) state = state.update({ selection: { anchor: start } }).state;
    this.dom.hidden = !state.facet(EditorView.editable) || state.readOnly;
    const cell = focusedCell(this.view);
    const { from, to } = state.selection.main;
    this.inCell = cell !== null;
    this.isLiteral = !cell && isLiteralAt(state, from) && isLiteralAt(state, to);
    this.inProperties = this.isLiteral && isPropertiesAt(state, from);
    this.state = cell ? cellState(cell) : state;
    this.status = statusOf(this.state);
    for (const { el, item, commands } of this.entries) {
      if (item === 'separator') continue;
      const isActive = commands.some((id) => this.isActive(id));
      el.classList.toggle('is-active', isActive);
      if ('command' in item && this.options.rules.get(item.command)?.isActive) {
        el.setAttribute('aria-pressed', String(isActive));
      }
      el.setAttribute('aria-disabled', String(!commands.some((id) => this.isEnabled(id))));
    }
  }

  private isActive(id: string): boolean {
    const rule = this.options.rules.get(id);
    if (this.isLiteral && !rule?.worksInCode) return false;
    return rule?.isActive?.(this.status, this.state) ?? false;
  }

  private isEnabled(id: string): boolean {
    const rule = this.options.rules.get(id);
    // Fremde Befehle kennen Zellen nicht und schrieben an die letzte Stelle im Text daneben.
    if (!rule) return !this.inCell;
    if (this.inCell && rule.isBlock) return false;
    return !this.isLiteral || (rule.worksInCode === true && !this.inProperties);
  }

  // --- Ausführen ---

  private run(id: string): void {
    this.options.activate(this.note);
    if (!focusedCell(this.view)) {
      // Auch Befehle, die nichts von den Eigenschaften wissen, schreiben so in den Text.
      enterText(this.view);
      this.view.focus();
    }
    const { commands } = this.options;
    const name = commands.get(id)?.name;
    // Ob ein Befehl gerade geht, sagt erst der Klick: Bei Plugins kann schon die Frage dauern.
    if (!commands.execute(id) && name !== undefined) {
      showNotice(this.document, t('editor.toolbarUnavailable', { name }));
    }
    this.refresh();
  }

  private addCommands(menu: Menu, ids: readonly string[], ownIcon?: string): void {
    for (const id of ids) {
      const command = this.options.commands.get(id);
      if (!command) continue;
      const isToggle = this.options.rules.get(id)?.isActive !== undefined;
      const icon = ownIcon ?? command.icon;
      menu.addItem({
        title: command.name,
        ...(icon ? { icon } : {}),
        ...(isToggle ? { checked: this.isActive(id) } : {}),
        disabled: !this.isEnabled(id),
        onClick: () => this.run(id),
      });
    }
  }

  private showMore(event: MouseEvent): void {
    this.showMenu(this.more, event, (menu) => {
      for (const { el, item, commands } of this.entries) {
        if (!el.hidden) continue;
        if (item === 'separator') menu.addSeparator();
        else if ('command' in item) this.addCommands(menu, commands, item.icon);
        else {
          const submenu = new Menu(this.options.icons);
          this.addCommands(submenu, commands);
          menu.addItem({
            title: item.label,
            icon: item.icon,
            disabled: !commands.some((id) => this.isEnabled(id)),
            submenu,
            onClick: () => undefined,
          });
        }
      }
    });
  }

  private showMenu(el: HTMLElement, event: MouseEvent, fill: (menu: Menu) => void): void {
    const cell = cellFieldOf(this.view);
    // Mit Eingabe oder Leertaste ausgelöst zählt ein Klick null.
    const byKeyboard = event.detail === 0;
    const menu = new Menu(this.options.icons);
    fill(menu);
    menu.onHide(() => {
      this.menu = null;
      el.setAttribute('aria-expanded', 'false');
      if (byKeyboard) el.focus();
      else if (!cell?.resume()) this.view.focus();
      this.refresh();
    });
    const { left, top, bottom } = el.getBoundingClientRect();
    const above = this.options.position === 'bottom';
    menu.showAtPosition({ x: left, y: above ? top - 4 : bottom + 4, above }, this.document);
    this.menu = menu;
    el.setAttribute('aria-expanded', 'true');
  }

  // --- Platz und Tastatur ---

  /** Blendet aus, was nicht in die Breite passt; es steht dann unter „Mehr“. */
  fit(): void {
    if (this.row.clientWidth === 0 || this.options.isAboveKeyboard) return;
    if (this.options.position === 'floating') {
      this.row.style.maxWidth = `${this.view.scrollDOM.clientWidth - 2 * EDGE_GAP - 10}px`;
    }
    for (const { el } of this.entries) el.hidden = false;
    this.more.hidden = true;
    const available = this.row.clientWidth - 4;
    this.more.hidden = false;
    const start = this.entries[0]?.el.offsetLeft ?? 0;
    const ends = this.entries.map(({ el }) => el.offsetLeft + el.offsetWidth - start);
    const isTight = (ends.at(-1) ?? 0) > available;
    const limit = isTight ? available - this.more.offsetWidth - 2 : available;
    this.more.hidden = !isTight;
    this.entries.forEach(({ el }, index) => (el.hidden = ends[index]! > limit));
    const last = this.entries.filter(({ el }) => !el.hidden).at(-1);
    if (isTight && last?.item === 'separator') last.el.hidden = true;
    if (this.tabStop?.hidden) this.moveTabStop(this.buttons()[0]);
  }

  private buttons(): HTMLElement[] {
    return [...this.row.querySelectorAll<HTMLElement>('button:not([hidden])')];
  }

  private moveTabStop(el: HTMLElement | undefined): void {
    if (!el) return;
    if (this.tabStop) this.tabStop.tabIndex = -1;
    this.tabStop = el;
    el.tabIndex = 0;
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.view.focus();
      return;
    }
    const buttons = this.buttons();
    const current = buttons.indexOf(this.document.activeElement as HTMLElement);
    const next = {
      ArrowRight: (current + 1) % buttons.length,
      ArrowLeft: (current - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (next === undefined || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    this.moveTabStop(buttons[next]);
    buttons[next]?.focus();
  }
}

function statusOf(state: EditorState): FormatStatus {
  return { ...lineFormats(state), inline: inlineFormats(state) };
}

/** Formatierungsleiste an einer Notiz; in der Leseansicht fehlt sie mit dem Editor. */
export function formatToolbar(note: MarkdownView, options: FormatToolbarOptions): Extension {
  const create = (view: EditorView) => new FormatToolbar(note, view, options);
  return [
    options.position === 'floating' ? floatingToolbar(create, EDGE_GAP) : showPanel.of(create),
    theme,
  ];
}

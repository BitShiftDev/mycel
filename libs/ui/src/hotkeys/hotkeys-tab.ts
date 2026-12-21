import {
  addButton,
  addDropdown,
  createSettingRow,
  formatHotkey,
  showNotice,
  type Hotkey,
  type Workbench,
} from '@mycel/api-v2';
import { describeError, type Unsubscribe } from '@mycel/core';
import {
  checkHotkey,
  describeEntry,
  hasHotkey,
  hotkeyFromEvent,
  hotkeyEntries,
  HOTKEY_FILTERS,
  matchesFilter,
  matchesQuery,
  withHotkey,
  type HotkeyEntry,
  type HotkeyFilter,
} from './hotkeys-tab-model';

/** Etwas länger als üblich: Wer zurücknehmen will, muss das Ergebnis erst ansehen. */
const UNDO_DURATION_MS = 12_000;

interface CommandRow {
  entry: HotkeyEntry;
  readonly settingEl: HTMLElement;
  readonly descEl: HTMLElement;
  readonly controlEl: HTMLElement;
  readonly errorEl: HTMLElement;
}

/**
 * Inhalt des Tabs „Tastenkürzel“ (Bauplan 6.2, Stufe 3: `hotkeys.json`): alle Befehle, eigene wie
 * die von Plugins, mit ihren wirksamen Kürzeln. Reines DOM mit den Strukturklassen der
 * Einstellungen (`setting-item`, `setting-command-hotkeys`, `setting-hotkey`), damit Themes sie
 * treffen.
 *
 * Bewusst anders als das Vorbild: Doppelbelegungen stehen in Klartext mit dem Namen des anderen
 * Befehls in der Zeile und lassen sich filtern, Suche geht auch per Tastendruck („Kürzel
 * drücken …“), Entfernen und Zurücksetzen wirken sofort und bieten „Rückgängig“ an, und ein
 * Kürzel, das beim Schreiben stören würde, wird mit Grund abgelehnt statt still angenommen.
 *
 * Lädt erst beim ersten Öffnen des Tabs nach (siehe `hotkeys-plugin.ts`).
 */
export class HotkeysTabView {
  private rows = new Map<string, CommandRow>();
  private query = '';
  private searchHotkey: Hotkey | null = null;
  private filter: HotkeyFilter = 'all';
  private subscription: Unsubscribe | null = null;
  /** Zeile, die gerade auf ein neues Kürzel wartet. */
  private recording: string | null = null;

  private listEl!: HTMLElement;
  private countEl!: HTMLElement;
  private emptyEl!: HTMLElement;
  private searchEl!: HTMLInputElement;
  private captureEl!: HTMLButtonElement;

  constructor(
    private readonly containerEl: HTMLElement,
    private readonly workbench: Workbench,
  ) {}

  private get document(): Document {
    return this.containerEl.ownerDocument;
  }

  private get isMac(): boolean {
    return this.workbench.keymap.isMac;
  }

  show(): void {
    this.containerEl.replaceChildren();
    this.recording = null;
    this.build();
    this.subscription = this.workbench.commands.onHotkeysChange(() => this.refresh());
  }

  hide(): void {
    this.subscription?.();
    this.subscription = null;
    this.recording = null;
    this.rows.clear();
    this.containerEl.replaceChildren();
  }

  // --- Gerüst ---

  private build(): void {
    createSettingRow(this.containerEl, {
      name: 'Tastenkürzel',
      heading: true,
      desc: 'Kürzel für jeden Befehl, auch für die von Community-Plugins. Änderungen gelten sofort und stehen in .mycel/hotkeys.json; Kürzel aus .obsidian/hotkeys.json übernimmt Mycel, ohne die Datei zu ändern.',
    });

    const toolbar = createSettingRow(this.containerEl, { name: 'Suchen' });
    toolbar.settingEl.classList.add('mycel-hotkey-toolbar');
    this.countEl = toolbar.descEl;
    this.countEl.setAttribute('aria-live', 'polite');
    this.searchEl = this.document.createElement('input');
    this.searchEl.type = 'search';
    this.searchEl.spellcheck = false;
    this.searchEl.placeholder = 'Befehl oder Kürzel …';
    this.searchEl.setAttribute('aria-label', 'Befehle oder Kürzel suchen');
    this.searchEl.addEventListener('input', () => {
      this.query = this.searchEl.value;
      this.searchHotkey = null;
      this.updateCapture(false);
      this.applyFilter();
    });
    toolbar.controlEl.append(this.searchEl);
    this.captureEl = addButton(toolbar.controlEl, {
      text: 'Kürzel drücken …',
      label: 'Nach einem Kürzel suchen: danach die Tasten drücken',
      onClick: () => this.updateCapture(true),
    });
    this.captureEl.addEventListener('keydown', (event) => this.onCaptureKey(event));
    this.captureEl.addEventListener('blur', () => this.updateCapture(false));
    addDropdown(toolbar.controlEl, {
      entries: HOTKEY_FILTERS,
      value: this.filter,
      label: 'Welche Befehle',
      onChange: (value) => {
        this.filter = value as HotkeyFilter;
        this.applyFilter();
      },
    });

    this.listEl = this.document.createElement('div');
    this.listEl.className = 'mycel-hotkey-list';
    this.containerEl.append(this.listEl);
    this.emptyEl = this.document.createElement('div');
    this.emptyEl.className = 'mycel-setting-empty';
    this.emptyEl.hidden = true;
    this.containerEl.append(this.emptyEl);

    this.rows.clear();
    for (const entry of hotkeyEntries(this.workbench.commands, this.isMac)) {
      const row = createSettingRow(this.listEl, { name: entry.name });
      row.settingEl.dataset['commandId'] = entry.id;
      const errorEl = this.document.createElement('div');
      errorEl.className = 'setting-item-error';
      errorEl.setAttribute('role', 'alert');
      errorEl.hidden = true;
      row.descEl.after(errorEl);
      row.controlEl.classList.add('setting-command-hotkeys');
      const commandRow: CommandRow = { entry, ...row, errorEl };
      this.rows.set(entry.id, commandRow);
      this.renderRow(commandRow);
    }
    this.applyFilter();
  }

  /** Stellt alle Zeilen nach dem neuen Stand nach, ohne Suche, Filter und Fokus zu verlieren. */
  private refresh(): void {
    const focus = this.focusKey();
    const entries = hotkeyEntries(this.workbench.commands, this.isMac);
    for (const entry of entries) {
      const row = this.rows.get(entry.id);
      if (!row) continue;
      row.entry = entry;
      this.renderRow(row);
    }
    this.applyFilter();
    if (focus) this.restoreFocus(focus);
  }

  private renderRow(row: CommandRow): void {
    const { entry } = row;
    row.descEl.textContent = describeEntry(entry, this.isMac);
    row.settingEl.classList.toggle('is-conflict', entry.conflicts.size > 0);
    row.settingEl.classList.toggle('is-custom', entry.custom);
    row.controlEl.replaceChildren();

    entry.hotkeys.forEach((hotkey, index) => {
      const label = formatHotkey(hotkey, this.isMac);
      const chipEl = this.document.createElement('span');
      chipEl.className = 'setting-hotkey';
      chipEl.textContent = label;
      const removeEl = this.iconButton('x', `Kürzel ${label} entfernen`, () =>
        this.remove(row, index),
      );
      removeEl.classList.add('setting-delete-hotkey');
      removeEl.dataset['focus'] = `remove:${index}`;
      chipEl.append(removeEl);
      row.controlEl.append(chipEl);
    });
    if (entry.hotkeys.length === 0 && entry.custom) {
      const noneEl = this.document.createElement('span');
      noneEl.className = 'setting-hotkey mod-empty';
      noneEl.textContent = 'Kein Kürzel';
      row.controlEl.append(noneEl);
    }

    if (this.recording === entry.id) {
      const recordEl = this.document.createElement('button');
      recordEl.type = 'button';
      recordEl.className = 'setting-hotkey mod-active';
      recordEl.textContent = 'Tasten drücken …';
      recordEl.setAttribute(
        'aria-label',
        `Neues Kürzel für ${entry.name}: Tasten drücken, Escape bricht ab`,
      );
      recordEl.dataset['focus'] = 'record';
      recordEl.addEventListener('keydown', (event) => this.onRecordKey(row, event));
      recordEl.addEventListener('blur', () => {
        if (this.recording !== entry.id) return;
        this.recording = null;
        this.renderRow(row);
      });
      row.controlEl.append(recordEl);
    } else {
      const addEl = this.iconButton('plus', `Kürzel für ${entry.name} hinzufügen`, () =>
        this.startRecording(row),
      );
      addEl.dataset['focus'] = 'add';
      row.controlEl.append(addEl);
    }

    if (entry.custom) {
      const resetEl = this.iconButton(
        'rotate-ccw',
        `${entry.name} auf die Vorgabe zurücksetzen`,
        () => this.reset(row),
      );
      resetEl.dataset['focus'] = 'reset';
      row.controlEl.append(resetEl);
    }
  }

  private iconButton(icon: string, label: string, onClick: () => void): HTMLButtonElement {
    const buttonEl = this.document.createElement('button');
    buttonEl.type = 'button';
    buttonEl.className = 'clickable-icon';
    buttonEl.setAttribute('aria-label', label);
    const iconEl = this.workbench.icons.createElement(this.document, icon, { placeholder: true });
    if (iconEl) buttonEl.append(iconEl);
    buttonEl.addEventListener('click', (event) => {
      event.stopPropagation();
      onClick();
    });
    return buttonEl;
  }

  // --- Suche und Filter ---

  private applyFilter(): void {
    let shown = 0;
    for (const row of this.rows.values()) {
      const visible =
        matchesFilter(row.entry, this.filter) &&
        (this.searchHotkey
          ? hasHotkey(row.entry, this.searchHotkey, this.isMac)
          : matchesQuery(row.entry, this.query, this.isMac));
      row.settingEl.hidden = !visible;
      if (visible) shown++;
    }
    const total = this.rows.size;
    this.countEl.textContent =
      shown === total ? `${total} Befehle` : `${shown} von ${total} Befehlen`;
    this.renderEmpty(shown);
  }

  private renderEmpty(shown: number): void {
    this.emptyEl.hidden = shown > 0;
    if (shown > 0) return;
    const what = this.searchHotkey
      ? `Kein Befehl hat ${formatHotkey(this.searchHotkey, this.isMac)}.`
      : 'Kein Befehl passt zu Suche und Auswahl.';
    this.emptyEl.replaceChildren(what, ' ');
    addButton(this.emptyEl, { text: 'Suche zurücksetzen', onClick: () => this.clearSearch() });
  }

  private clearSearch(): void {
    this.query = '';
    this.searchEl.value = '';
    this.searchHotkey = null;
    this.filter = 'all';
    const selectEl = this.containerEl.querySelector<HTMLSelectElement>(
      '.mycel-hotkey-toolbar select',
    );
    if (selectEl) selectEl.value = 'all';
    this.applyFilter();
    this.searchEl.focus();
  }

  private updateCapture(active: boolean): void {
    this.captureEl.classList.toggle('mod-active', active);
    this.captureEl.textContent = active
      ? 'Tasten drücken …'
      : this.searchHotkey
        ? formatHotkey(this.searchHotkey, this.isMac)
        : 'Kürzel drücken …';
    this.captureEl.setAttribute('aria-pressed', String(active));
  }

  /** Suche per Tastendruck: das nächste Kürzel filtert die Liste. */
  private onCaptureKey(event: KeyboardEvent): void {
    if (!this.captureEl.classList.contains('mod-active')) return;
    if (this.passesThrough(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape' && !this.hasModifier(event)) {
      this.updateCapture(false);
      return;
    }
    const hotkey = hotkeyFromEvent(event, this.isMac);
    if (!hotkey) return;
    this.searchHotkey = hotkey;
    this.query = '';
    this.searchEl.value = '';
    this.updateCapture(false);
    this.applyFilter();
  }

  // --- Ändern ---

  private startRecording(row: CommandRow): void {
    const previous = this.recording ? this.rows.get(this.recording) : undefined;
    this.recording = row.entry.id;
    if (previous && previous !== row) this.renderRow(previous);
    row.errorEl.hidden = true;
    this.renderRow(row);
    row.controlEl.querySelector<HTMLElement>('[data-focus="record"]')?.focus();
  }

  private onRecordKey(row: CommandRow, event: KeyboardEvent): void {
    if (this.passesThrough(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape' && !this.hasModifier(event)) {
      this.stopRecording(row);
      return;
    }
    const hotkey = hotkeyFromEvent(event, this.isMac);
    if (!hotkey) return;
    const problem = checkHotkey(hotkey, this.isMac);
    if (problem) {
      row.errorEl.textContent = problem;
      row.errorEl.hidden = false;
      return;
    }
    row.errorEl.hidden = true;
    this.recording = null;
    const next = withHotkey(row.entry.hotkeys, hotkey, this.isMac);
    if (next === row.entry.hotkeys) {
      this.renderRow(row);
      this.focusIn(row, 'add');
      return;
    }
    this.save(row.entry.id, next);
  }

  private stopRecording(row: CommandRow): void {
    this.recording = null;
    row.errorEl.hidden = true;
    this.renderRow(row);
    this.focusIn(row, 'add');
  }

  private remove(row: CommandRow, index: number): void {
    const { entry } = row;
    const hotkey = entry.hotkeys[index];
    if (!hotkey) return;
    const before = this.workbench.commands.customHotkeysOf(entry.id) ?? null;
    const next = entry.hotkeys.filter((_, i) => i !== index);
    this.save(entry.id, next, {
      message: `${formatHotkey(hotkey, this.isMac)} für „${entry.name}“ entfernt.`,
      undo: before,
    });
  }

  private reset(row: CommandRow): void {
    const { entry } = row;
    const before = this.workbench.commands.customHotkeysOf(entry.id) ?? null;
    this.save(entry.id, null, {
      message: `„${entry.name}“ hat wieder seine Vorgabe.`,
      undo: before,
    });
  }

  /** Schreibt sofort; mit `undo` zeigt ein Hinweis „Rückgängig“ für den alten Stand. */
  private save(
    id: string,
    hotkeys: readonly Hotkey[] | null,
    undo?: { message: string; undo: readonly Hotkey[] | null },
  ): void {
    const report = (error: unknown) => {
      console.error('Tastenkürzel nicht gespeichert:', error);
      showNotice(
        this.document,
        `Tastenkürzel nicht gespeichert: ${describeError(error)} Das Kürzel gilt bis zum Schließen des Vaults.`,
        { duration: UNDO_DURATION_MS },
      );
    };
    this.workbench.config.setHotkeys(id, hotkeys).catch(report);
    if (!undo) return;
    showNotice(this.document, undo.message, {
      duration: UNDO_DURATION_MS,
      action: {
        label: 'Rückgängig',
        run: () => void this.workbench.config.setHotkeys(id, undo.undo).catch(report),
      },
    });
  }

  // --- Tastatur und Fokus ---

  /** Tab und Umschalt+Tab wandern weiter, statt ein Kürzel zu werden: keine Tastaturfalle. */
  private passesThrough(event: KeyboardEvent): boolean {
    return event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey;
  }

  private hasModifier(event: KeyboardEvent): boolean {
    return event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
  }

  private focusKey(): { id: string; focus: string } | null {
    const active = this.document.activeElement;
    if (!(active instanceof HTMLElement) || !this.listEl.contains(active)) return null;
    const id = active.closest<HTMLElement>('[data-command-id]')?.dataset['commandId'];
    const focus = active.dataset['focus'];
    return id && focus ? { id, focus } : null;
  }

  private restoreFocus({ id, focus }: { id: string; focus: string }): void {
    const row = this.rows.get(id);
    if (row) this.focusIn(row, focus);
  }

  /** Fokus auf ein Element der Zeile; fehlt es (Kürzel entfernt), auf „hinzufügen“. */
  private focusIn(row: CommandRow, focus: string): void {
    const target =
      row.controlEl.querySelector<HTMLElement>(`[data-focus="${focus}"]`) ??
      row.controlEl.querySelector<HTMLElement>('[data-focus="add"]');
    target?.focus();
  }
}

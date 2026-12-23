import { t } from '@mycel/i18n';
import {
  addButton,
  addDropdown,
  addToggle,
  createSettingRow,
  showNotice,
  type SettingTabView,
  type Workbench,
} from '@mycel/api-v2';
import { trackDrag, type Drag } from '@mycel/api-v2/editor-tools';
import { describeButton, type ButtonLook } from './toolbar-items';
import {
  ALL_ENTRIES,
  DEFAULT_TOOLBAR,
  isSameEntries,
  moveEntry,
  SEPARATOR,
  SLIM_ENTRIES,
  TOOLBAR_POSITIONS,
  visibleIds,
  type ToolbarEntry,
  type ToolbarSettings,
  type ToolbarSettingsStore,
} from './toolbar-settings';

/** So lange wie beim Zurücknehmen von Änderungen an Dateien (`offerUndo`). */
const UNDO_DURATION_MS = 12_000;
/** So weit bewegt sich der Zeiger, bis aus dem Drücken ein Ziehen wird. */
const DRAG_THRESHOLD = 4;

/** Inhalt des Tabs „Formatierungsleiste“; jede Änderung gilt sofort in allen offenen Notizen. */
export class ToolbarSettingView implements SettingTabView {
  private readonly previewEl: HTMLElement;
  private readonly listEl: HTMLElement;
  /** Sagt Screenreadern, wohin ein Knopf gerückt ist. */
  private readonly statusEl: HTMLElement;
  private rows: readonly HTMLElement[] = [];
  private drag: Drag | null = null;
  private isShown = false;

  constructor(
    private readonly containerEl: HTMLElement,
    private readonly workbench: Workbench,
    private readonly store: ToolbarSettingsStore,
  ) {
    this.previewEl = this.element('div', 'mycel-toolbar-preview');
    this.listEl = this.element('div', 'mycel-toolbar-list');
    this.statusEl = this.element('div', 'mycel-toolbar-status');
    this.statusEl.setAttribute('role', 'status');
  }

  display(): void {
    this.isShown = true;
    this.render();
  }

  hide(): void {
    this.isShown = false;
    this.drag?.cancel();
    this.containerEl.replaceChildren();
  }

  private render(): HTMLButtonElement {
    const { containerEl, store } = this;
    const { isEnabled, position } = store.settings;
    containerEl.replaceChildren();
    const show = createSettingRow(containerEl, {
      name: t('toolbarSettings.show'),
      desc: t('toolbarSettings.showHint'),
    });
    addToggle(show.controlEl, {
      value: isEnabled,
      label: t('toolbarSettings.show'),
      onChange: (next) => {
        store.update({ isEnabled: next });
        this.renderPreview();
      },
    });
    const place = createSettingRow(containerEl, {
      name: t('toolbarSettings.position'),
      desc: t('toolbarSettings.positionHint'),
    });
    addDropdown(place.controlEl, {
      entries: TOOLBAR_POSITIONS.map((each) => [each, t(`toolbarSettings.${each}`)] as const),
      value: position,
      label: t('toolbarSettings.position'),
      onChange: (next) =>
        store.update({ position: TOOLBAR_POSITIONS.find((each) => each === next) ?? position }),
    });
    const presets = createSettingRow(containerEl, {
      name: t('toolbarSettings.presets'),
      desc: t('toolbarSettings.presetsHint'),
    });
    for (const [name, entries] of [
      [t('toolbarSettings.slim'), SLIM_ENTRIES],
      [t('toolbarSettings.all'), ALL_ENTRIES],
    ] as const) {
      addButton(presets.controlEl, {
        text: name,
        onClick: () => {
          if (isSameEntries(entries, store.settings.entries)) return;
          this.replace({ entries }, t('toolbarSettings.presetApplied', { name }));
          this.renderButtons();
        },
      });
    }
    const buttons = createSettingRow(containerEl, {
      name: t('toolbarSettings.buttons'),
      desc: t('toolbarSettings.buttonsHint'),
      heading: true,
    });
    addButton(buttons.controlEl, {
      text: t('toolbarSettings.addSeparator'),
      onClick: () => {
        const { entries } = store.settings;
        this.setEntries([...entries, { id: SEPARATOR, isHidden: false }], entries.length);
      },
    });
    containerEl.append(this.previewEl, this.listEl, this.statusEl);
    this.renderButtons();
    const reset = createSettingRow(containerEl, {
      name: t('toolbarSettings.reset'),
      desc: t('toolbarSettings.resetHint'),
    });
    return addButton(reset.controlEl, {
      text: t('toolbarSettings.reset'),
      onClick: () => {
        this.replace(DEFAULT_TOOLBAR, t('toolbarSettings.wasReset'));
        this.render().focus();
      },
    });
  }

  /** Ersetzt, was der Nutzer eingerichtet hat, und bietet an, es zurückzuholen. */
  private replace(change: Partial<ToolbarSettings>, message: string): void {
    const before = this.store.settings;
    this.store.update(change);
    showNotice(this.workbench.document, message, {
      duration: UNDO_DURATION_MS,
      action: {
        label: t('app.undo'),
        run: () => {
          this.store.update(before);
          if (this.isShown) this.render();
        },
      },
    });
  }

  private setEntries(entries: readonly ToolbarEntry[], focused: number): void {
    this.store.update({ entries });
    this.renderButtons();
    this.rows[focused]?.querySelector<HTMLElement>('.mycel-setting-handle')?.focus();
  }

  private move(from: number, to: number): void {
    const { entries } = this.store.settings;
    const moved = moveEntry(entries, from, to);
    if (moved === entries) return;
    this.setEntries(moved, to);
    this.statusEl.textContent = t('toolbarSettings.moved', {
      name: this.describe(entries[from]!.id).name,
      position: to + 1,
      count: entries.length,
    });
  }

  private describe(id: string): ButtonLook {
    if (id === SEPARATOR) {
      return { name: t('toolbarSettings.separator'), icon: 'separator-vertical', hasMenu: false };
    }
    const look = describeButton(id, this.workbench.commands);
    return look ?? { name: id, icon: 'square', hasMenu: false };
  }

  // --- Vorschau und Liste ---

  private renderButtons(): void {
    this.renderPreview();
    this.rows = this.store.settings.entries.map((entry, index) => this.row(entry, index));
    this.listEl.replaceChildren(...this.rows);
  }

  private renderPreview(): void {
    const { isEnabled, entries } = this.store.settings;
    const ids = visibleIds(entries);
    const { previewEl } = this;
    previewEl.classList.toggle('is-disabled', !isEnabled);
    if (ids.length === 0) {
      previewEl.removeAttribute('role');
      previewEl.removeAttribute('aria-label');
      previewEl.textContent = t('toolbarSettings.previewEmpty');
      return;
    }
    const names = ids.filter((id) => id !== SEPARATOR).map((id) => this.describe(id).name);
    previewEl.setAttribute('role', 'img');
    previewEl.setAttribute(
      'aria-label',
      t('toolbarSettings.preview', { buttons: names.join(', ') }),
    );
    previewEl.replaceChildren(
      ...ids.map((id) => {
        if (id === SEPARATOR) return this.element('span', 'mycel-toolbar-preview-separator');
        const { icon, hasMenu } = this.describe(id);
        const el = this.icon(icon, 'mycel-toolbar-preview-button');
        if (hasMenu) el.append(this.icon('chevron-down', 'mycel-toolbar-preview-arrow'));
        return el;
      }),
    );
  }

  private row({ id, isHidden }: ToolbarEntry, index: number): HTMLElement {
    const { name, icon } = this.describe(id);
    const { settingEl, controlEl } = createSettingRow(this.listEl, { name });
    settingEl.classList.toggle('is-hidden-button', isHidden);
    settingEl.prepend(this.handle(name, index), this.icon(icon, 'mycel-toolbar-list-icon'));
    if (id === SEPARATOR) {
      addButton(controlEl, {
        text: t('common.remove'),
        label: t('toolbarSettings.removeSeparator', { position: index + 1 }),
        onClick: () => {
          const { entries } = this.store.settings;
          this.setEntries(
            entries.filter((_, each) => each !== index),
            Math.min(index, entries.length - 2),
          );
        },
      });
      return settingEl;
    }
    addToggle(controlEl, {
      value: !isHidden,
      label: t('toolbarSettings.showButton', { name }),
      onChange: (isOn) => {
        settingEl.classList.toggle('is-hidden-button', !isOn);
        this.store.update({
          entries: this.store.settings.entries.map((entry, each) =>
            each === index ? { id, isHidden: !isOn } : entry,
          ),
        });
        this.renderPreview();
      },
    });
    return settingEl;
  }

  private handle(name: string, index: number): HTMLElement {
    const handleEl = this.icon('grip-vertical', 'clickable-icon mycel-setting-handle');
    handleEl.setAttribute('role', 'button');
    handleEl.setAttribute('aria-label', t('toolbarSettings.move', { name }));
    handleEl.tabIndex = 0;
    handleEl.addEventListener('keydown', (event) => {
      const to = {
        ArrowUp: index - 1,
        ArrowDown: index + 1,
        Home: 0,
        End: this.rows.length - 1,
      }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      this.move(index, to);
    });
    handleEl.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      handleEl.focus();
      this.startDrag(index, event);
    });
    return handleEl;
  }

  private startDrag(from: number, start: PointerEvent): void {
    const { rows } = this;
    const view = this.containerEl.ownerDocument.defaultView;
    const scroller = this.containerEl.parentElement;
    if (!view) return;
    let isDragging = false;
    let to = from;
    const mark = (y: number | null) => {
      for (const row of rows) row.classList.remove('mycel-drop-before', 'mycel-drop-after');
      if (y === null) return;
      const centers = rows.map((row) => {
        const { top, height } = row.getBoundingClientRect();
        return top + height / 2;
      });
      const slot = centers.filter((center) => center < y).length;
      // Die Zeile verlässt zuerst ihren Platz; dahinter rückt alles um eins auf.
      to = slot > from ? slot - 1 : slot;
      if (to === from) return;
      if (slot < rows.length) rows[slot]?.classList.add('mycel-drop-before');
      else rows.at(-1)?.classList.add('mycel-drop-after');
    };
    this.drag?.cancel();
    this.drag = trackDrag(view, {
      scrollers: scroller ? [scroller] : [],
      move: ({ y }) => {
        isDragging ||= Math.abs(y - start.clientY) > DRAG_THRESHOLD;
        if (isDragging) mark(y);
        rows[from]?.classList.toggle('is-dragged', isDragging);
        return isDragging;
      },
      end: () => {
        this.drag = null;
        mark(null);
        rows[from]?.classList.remove('is-dragged');
      },
      drop: () => this.move(from, to),
      cancel: () => undefined,
    });
  }

  private icon(name: string, className: string): HTMLElement {
    const el = this.element('div', className);
    const { icons, document } = this.workbench;
    const svg = icons.createElement(document, name);
    if (svg) el.append(svg);
    return el;
  }

  private element(tag: 'div' | 'span', className: string): HTMLElement {
    const el = this.workbench.document.createElement(tag);
    el.className = className;
    return el;
  }
}

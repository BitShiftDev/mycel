import { formatDate, t } from '@mycel/i18n';
import { describeError } from '@mycel/core';
import {
  addButton,
  createSettingRow,
  ModalFrame,
  type SavedWorkspace,
  type SavedWorkspaces,
  type Workbench,
} from '@mycel/api-v2';

/** Was der Dialog auslöst; das Plugin führt es aus und bietet Rückgängig an. */
export interface WorkspaceActions {
  save(name: string): void;
  load(name: string): void;
  remove(name: string): void;
}

/** Zahl der Tabs im Hauptbereich und in eigenen Fenstern eines gespeicherten Layouts. */
export function savedTabCount(layout: unknown): number {
  const count = (node: unknown): number => {
    if (typeof node !== 'object' || node === null) return 0;
    const { type, children } = node as { type?: unknown; children?: unknown };
    if (type === 'leaf') return 1;
    return Array.isArray(children) ? children.reduce((sum: number, c) => sum + count(c), 0) : 0;
  };
  const { main, floating } = (layout ?? {}) as { main?: unknown; floating?: unknown };
  return count(main) + (Array.isArray(floating) ? count({ children: floating }) : 0);
}

function description(entry: SavedWorkspace): string {
  const tabs = t('workspaces.tabs', { count: savedTabCount(entry.layout) });
  if (!entry.savedAt) return tabs;
  const date = formatDate(entry.savedAt, { dateStyle: 'medium', timeStyle: 'short' });
  return t('workspaces.tabsSaved', { tabs, date });
}

/**
 * Dialog „Arbeitsbereiche“ als reines DOM: oben die aktuelle Anordnung unter einem Namen
 * speichern, darunter jeder gespeicherte Arbeitsbereich mit sichtbaren Knöpfen. Laden,
 * Überschreiben und Löschen wirken sofort und lassen sich zurücknehmen, statt nachzufragen.
 */
export class WorkspacesModal {
  private readonly frame: ModalFrame;
  private readonly nameInput: HTMLInputElement;
  private readonly listEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private unsubscribe: (() => void) | null = null;
  private renaming: string | null = null;

  constructor(
    workbench: Workbench,
    private readonly saved: SavedWorkspaces,
    private readonly actions: WorkspaceActions,
  ) {
    const document = workbench.document;
    this.frame = new ModalFrame({
      document,
      keymap: workbench.keymap,
      onCloseRequest: () => this.close(),
    });
    const modalEl = this.frame.modalEl;
    modalEl.classList.add('mycel-workspaces');
    modalEl.setAttribute('aria-label', t('workspaces.title'));

    const create = <K extends keyof HTMLElementTagNameMap>(
      parent: HTMLElement,
      tag: K,
      className: string,
    ) => {
      const el = document.createElement(tag);
      el.className = className;
      parent.append(el);
      return el;
    };
    const closeEl = create(modalEl, 'button', 'modal-close-button');
    closeEl.type = 'button';
    closeEl.setAttribute('aria-label', t('common.close'));
    closeEl.addEventListener('click', () => this.close());
    create(modalEl, 'div', 'modal-title').textContent = t('workspaces.title');
    const contentEl = create(modalEl, 'div', 'modal-content');

    const formEl = create(contentEl, 'form', 'mycel-workspaces-new');
    this.nameInput = create(formEl, 'input', '');
    this.nameInput.type = 'text';
    this.nameInput.placeholder = t('workspaces.name');
    this.nameInput.setAttribute('aria-label', t('workspaces.name'));
    const submit = create(formEl, 'button', 'mod-cta');
    submit.type = 'submit';
    submit.textContent = t('common.save');
    formEl.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = this.nameInput.value.trim();
      if (name === '') {
        this.nameInput.focus();
        return;
      }
      this.actions.save(name);
      this.nameInput.value = '';
    });

    this.statusEl = create(contentEl, 'div', 'mycel-workspaces-status');
    this.statusEl.setAttribute('role', 'alert');
    this.listEl = create(contentEl, 'div', 'mycel-workspaces-list');
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  open(): void {
    if (this.frame.isOpen) return;
    this.renaming = null;
    this.unsubscribe = this.saved.on(() => this.render());
    this.render();
    this.frame.open();
    this.nameInput.focus();
  }

  close(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.frame.close();
  }

  private render(): void {
    this.statusEl.textContent = '';
    this.listEl.replaceChildren();
    const entries = this.saved.list();
    if (entries.length === 0) {
      const emptyEl = this.listEl.ownerDocument.createElement('p');
      emptyEl.className = 'mycel-workspaces-empty';
      emptyEl.textContent = t('workspaces.empty');
      this.listEl.append(emptyEl);
      return;
    }
    for (const entry of entries) {
      if (entry.name === this.renaming) this.renderRename(entry);
      else this.renderEntry(entry);
    }
  }

  private renderEntry(entry: SavedWorkspace): void {
    const active = entry.name === this.saved.activeName;
    const row = createSettingRow(this.listEl, {
      name: active ? t('workspaces.active', { name: entry.name }) : entry.name,
      desc: description(entry),
    });
    row.settingEl.dataset['workspace'] = entry.name;
    row.settingEl.classList.toggle('is-active', active);
    const button = (text: string, onClick: () => void) =>
      addButton(row.controlEl, { text, label: `${text}: ${entry.name}`, onClick });
    button(t('workspaces.loadEntry'), () => {
      this.close();
      this.actions.load(entry.name);
    }).classList.add('mod-cta');
    button(t('workspaces.overwrite'), () => this.actions.save(entry.name));
    button(t('common.rename'), () => {
      this.renaming = entry.name;
      this.render();
    });
    button(t('common.delete'), () => this.actions.remove(entry.name)).classList.add('mod-warning');
  }

  private renderRename(entry: SavedWorkspace): void {
    const row = createSettingRow(this.listEl, { name: entry.name, desc: t('workspaces.newName') });
    const input = row.controlEl.ownerDocument.createElement('input');
    input.type = 'text';
    input.value = entry.name;
    input.setAttribute('aria-label', t('workspaces.newNameFor', { name: entry.name }));
    row.controlEl.append(input);
    const finish = (apply: boolean) => {
      const next = input.value.trim();
      this.renaming = null;
      try {
        if (apply && !this.saved.rename(entry.name, next)) {
          this.renaming = entry.name;
          this.statusEl.textContent = next
            ? t('workspaces.nameTaken', { name: next })
            : t('workspaces.nameEmpty');
          return;
        }
      } catch (error) {
        this.statusEl.textContent = describeError(error);
        return;
      }
      this.render();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      // Escape soll nur das Umbenennen abbrechen, nicht den Dialog schließen.
      event.preventDefault();
      event.stopPropagation();
      finish(event.key === 'Enter');
    });
    addButton(row.controlEl, { text: t('common.apply'), onClick: () => finish(true) });
    addButton(row.controlEl, { text: t('common.cancel'), onClick: () => finish(false) });
    input.focus();
    input.select();
  }
}

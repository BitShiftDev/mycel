import { Workbench } from '@mycel/api-v2';
import { MemoryVaultAdapter, VaultConfig } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HotkeysTabView } from './hotkeys-tab';

let containerEl: HTMLElement;

beforeEach(() => {
  containerEl = document.createElement('div');
  document.body.append(containerEl);
});

afterEach(() => {
  document.body.replaceChildren();
});

async function open(files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter(files);
  const config = new VaultConfig(adapter);
  await config.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    config,
    isMac: false,
  });
  workbench.commands.register({
    id: 'editor:bold',
    name: 'Fett',
    hotkeys: [{ modifiers: ['Mod'], key: 'B' }],
    run: () => {},
  });
  workbench.commands.register({ id: 'kanban:open', name: 'Kanban: Brett öffnen', run: () => {} });
  const view = new HotkeysTabView(containerEl, workbench);
  view.show();
  return { adapter, config, workbench, view };
}

function row(id: string): HTMLElement {
  const el = containerEl.querySelector<HTMLElement>(`[data-command-id="${id}"]`);
  if (!el) throw new Error(`Zeile ${id} fehlt`);
  return el;
}

function chips(id: string): string[] {
  return [...row(id).querySelectorAll('.setting-hotkey')].map((el) => el.textContent ?? '');
}

function press(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function button(el: HTMLElement, label: RegExp): HTMLButtonElement {
  const found = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    label.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
  );
  if (!found) throw new Error(`Knopf ${label} fehlt`);
  return found;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('HotkeysTabView', () => {
  it('zeigt Kürzel aus hotkeys.json und nimmt neue per Tastendruck auf', async () => {
    const { adapter, workbench } = await open({
      '.obsidian/hotkeys.json': JSON.stringify({ 'editor:bold': [] }),
    });
    expect(chips('editor:bold')).toEqual(['Kein Kürzel']);
    expect(chips('kanban:open')).toEqual([]);

    button(row('kanban:open'), /hinzufügen/).click();
    const recordEl = row('kanban:open').querySelector<HTMLElement>('.setting-hotkey.mod-active')!;
    expect(document.activeElement).toBe(recordEl);
    // Ohne Strg oder Alt: abgelehnt, mit Grund.
    expect(press(recordEl, { key: 'k', code: 'KeyK' }).defaultPrevented).toBe(true);
    expect(row('kanban:open').querySelector('.setting-item-error')?.textContent).toMatch(
      /geht nicht allein/,
    );
    press(recordEl, { key: 'Control', ctrlKey: true });
    press(recordEl, { key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true });

    expect(chips('kanban:open')).toEqual(['Strg+Umschalt+K']);
    expect(workbench.commands.hotkeysOf('kanban:open')).toEqual([
      { modifiers: ['Mod', 'Shift'], key: 'K' },
    ]);
    // Der Fokus bleibt in der Zeile, auf „hinzufügen“.
    expect(row('kanban:open').contains(document.activeElement)).toBe(true);
    await settle();
    expect(JSON.parse(await adapter.read('.mycel/hotkeys.json'))).toEqual({
      'kanban:open': [{ modifiers: ['Mod', 'Shift'], key: 'K' }],
    });
  });

  it('entfernt sofort und bietet Rückgängig an; Escape bricht die Aufnahme ab', async () => {
    const { workbench } = await open();
    button(row('editor:bold'), /Strg\+B entfernen/).click();
    expect(chips('editor:bold')).toEqual(['Kein Kürzel']);
    expect(row('editor:bold').querySelector('.setting-item-description')?.textContent).toBe(
      'Selbst festgelegt; Vorgabe: Strg+B.',
    );
    const notice = document.querySelector('.notice')!;
    expect(notice.textContent).toMatch(/Strg\+B für „Fett“ entfernt/);
    button(notice as HTMLElement, /Rückgängig/).click();
    expect(chips('editor:bold')).toEqual(['Strg+B']);
    expect(workbench.commands.customHotkeysOf('editor:bold')).toBeUndefined();

    button(row('editor:bold'), /hinzufügen/).click();
    const recordEl = row('editor:bold').querySelector<HTMLElement>('.mod-active')!;
    const escape = press(recordEl, { key: 'Escape' });
    expect(escape.defaultPrevented).toBe(true);
    expect(row('editor:bold').querySelector('.mod-active')).toBeNull();
  });

  it('filtert nach Suche, Kürzel und Doppelbelegung und sagt, wenn nichts passt', async () => {
    const { config } = await open();
    const search = containerEl.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'brett';
    search.dispatchEvent(new Event('input'));
    expect(row('editor:bold').hidden).toBe(true);
    expect(row('kanban:open').hidden).toBe(false);
    expect(containerEl.textContent).toContain('1 von 2 Befehlen');

    const capture = button(containerEl, /Nach einem Kürzel suchen/);
    capture.click();
    press(capture, { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(capture.textContent).toBe('Strg+B');
    expect(row('editor:bold').hidden).toBe(false);
    expect(row('kanban:open').hidden).toBe(true);

    await config.setHotkeys('kanban:open', [{ modifiers: ['Mod'], key: 'B' }]);
    expect(row('kanban:open').classList.contains('is-conflict')).toBe(true);
    expect(row('kanban:open').textContent).toContain('ist auch bei „Fett“ belegt');

    const select = containerEl.querySelector<HTMLSelectElement>('select')!;
    select.value = 'custom';
    select.dispatchEvent(new Event('change'));
    search.value = 'gibt es nicht';
    search.dispatchEvent(new Event('input'));
    expect(containerEl.querySelector('.mycel-setting-empty')?.textContent).toMatch(
      /Kein Befehl passt/,
    );
    button(containerEl, /Suche zurücksetzen/).click();
    expect(row('editor:bold').hidden).toBe(false);
    expect(select.value).toBe('all');
  });

  it('meldet sich beim Ausblenden ab', async () => {
    const { workbench, view } = await open();
    view.hide();
    expect(containerEl.childElementCount).toBe(0);
    const spy = vi.spyOn(containerEl, 'replaceChildren');
    workbench.commands.setCustomHotkeys(new Map());
    expect(spy).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench, type Disposable } from '@mycel/api-v2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Plugin } from '../api/plugin';
import { createObsidianModule } from '../obsidian-module';
import { AbstractInputSuggest } from './abstract-input-suggest';
import { Modal } from './modal';
import { FuzzySuggestModal, SuggestModal } from './suggest-modal';

let workbench: Workbench;
let app: App;
let detach: Disposable;

beforeEach(() => {
  workbench = new Workbench({
    document,
    vault: new MemoryVaultAdapter({}),
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  detach = workbench.keymap.attach(document);
  app = new App(workbench);
});

afterEach(() => {
  detach.dispose();
  document.body.replaceChildren();
});

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

class ColorModal extends FuzzySuggestModal<string> {
  chosen: string[] = [];
  closedWithout = false;
  getItems() {
    return ['Rot', 'Grün', 'Dunkelrot'];
  }
  getItemText(item: string) {
    return item;
  }
  onChooseItem(item: string) {
    this.chosen.push(item);
  }
}

describe('Modal', () => {
  it('lässt Plugins eigene Tasten im Bereich des Dialogs anmelden', () => {
    const modal = new Modal(app);
    const confirm = vi.fn(() => false);
    modal.scope.register(['Mod'], 'Enter', confirm);
    modal.open();
    const event = press('Enter', { ctrlKey: true });
    expect(confirm).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
    press('Escape');
    expect(document.querySelector('.modal-container')).toBeNull();
  });
});

describe('FuzzySuggestModal', () => {
  it('zeigt alle Einträge, filtert unscharf und markiert Treffer', async () => {
    const modal = new ColorModal(app);
    modal.setPlaceholder('Farbe');
    modal.open();
    await flush();
    expect(modal.modalEl.classList.contains('prompt')).toBe(true);
    expect(modal.inputEl.placeholder).toBe('Farbe');
    expect(document.activeElement).toBe(modal.inputEl);
    expect(modal.resultContainerEl.children).toHaveLength(3);

    type(modal.inputEl, 'rot');
    await flush();
    const items = [...modal.resultContainerEl.querySelectorAll('.suggestion-item')];
    expect(items.map((el) => el.textContent)).toEqual(['Rot', 'Dunkelrot']);
    expect(items[1]?.querySelector('.suggestion-highlight')?.textContent).toBe('rot');

    press('ArrowDown');
    press('Enter');
    expect(modal.chosen).toEqual(['Dunkelrot']);
    expect(document.querySelector('.prompt')).toBeNull();
  });

  it('ruft onNoSuggestion und zeigt emptyStateText', async () => {
    const modal = new ColorModal(app);
    modal.emptyStateText = 'Keine Farbe.';
    modal.open();
    type(modal.inputEl, 'blau');
    await flush();
    expect(modal.resultContainerEl.textContent).toBe('Keine Farbe.');
  });

  it('beginnt beim erneuten Öffnen leer, außer das Plugin gibt einen Text vor', async () => {
    const modal = new ColorModal(app);
    modal.open();
    type(modal.inputEl, 'rot');
    press('Escape');
    modal.open();
    await flush();
    expect(modal.inputEl.value).toBe('');
    expect(modal.resultContainerEl.children).toHaveLength(3);

    modal.close();
    modal.inputEl.value = 'dunkel';
    modal.open();
    await flush();
    expect(modal.inputEl.value).toBe('dunkel');
    expect(modal.resultContainerEl.textContent).toBe('Dunkelrot');
  });
});

describe('SuggestModal', () => {
  it('nimmt asynchrone Vorschläge, beachtet limit und schließt vor der Wahl', async () => {
    const order: string[] = [];
    class NumberModal extends SuggestModal<number> {
      async getSuggestions() {
        return [1, 2, 3, 4];
      }
      renderSuggestion(value: number, el: HTMLElement) {
        el.textContent = String(value);
      }
      onChooseSuggestion(value: number, evt: MouseEvent | KeyboardEvent) {
        order.push(`wahl ${value} ${evt instanceof MouseEvent ? 'maus' : 'taste'}`);
      }
      override onClose() {
        order.push('zu');
      }
    }
    const modal = new NumberModal(app);
    modal.limit = 2;
    modal.open();
    await flush();
    expect(modal.resultContainerEl.textContent).toBe('12');
    (modal.resultContainerEl.children[1] as HTMLElement).click();
    expect(order).toEqual(['zu', 'wahl 2 maus']);
  });

  it('wählt mit selectActiveSuggestion den markierten Eintrag', async () => {
    const modal = new ColorModal(app);
    modal.open();
    await flush();
    modal.selectActiveSuggestion(new KeyboardEvent('keydown'));
    expect(modal.chosen).toEqual(['Rot']);
  });
});

describe('AbstractInputSuggest', () => {
  class FolderSuggest extends AbstractInputSuggest<string> {
    protected getSuggestions(query: string): string[] {
      return ['Archiv', 'Projekte', 'Projekte/Mycel'].filter((folder) =>
        folder.toLowerCase().includes(query.toLowerCase()),
      );
    }
    renderSuggestion(value: string, el: HTMLElement) {
      el.textContent = value;
    }
  }

  it('schlägt beim Tippen vor und übernimmt die Wahl über onSelect', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    const selected: string[] = [];
    const suggest = new FolderSuggest(app, input).onSelect((value) => {
      suggest.setValue(value);
      selected.push(value);
    });
    input.focus();
    type(input, 'proj');
    await flush();
    const items = [...document.querySelectorAll('.suggestion-container .suggestion-item')];
    expect(items.map((el) => el.textContent)).toEqual(['Projekte', 'Projekte/Mycel']);

    press('ArrowDown');
    press('Enter');
    expect(selected).toEqual(['Projekte/Mycel']);
    expect(suggest.getValue()).toBe('Projekte/Mycel');
    expect(document.querySelector('.suggestion-container')).toBeNull();
  });

  it('schließt beim Verlassen des Felds und ohne Treffer', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    new FolderSuggest(app, input);
    input.focus();
    await flush();
    expect(document.querySelector('.suggestion-container')).not.toBeNull();
    type(input, 'nichts');
    await flush();
    expect(document.querySelector('.suggestion-container')).toBeNull();
    type(input, 'a');
    await flush();
    input.blur();
    expect(document.querySelector('.suggestion-container')).toBeNull();
  });
});

describe('app.commands und Kürzel von Plugins', () => {
  class HotkeyPlugin extends Plugin {}

  it('führt Befehle per ID aus und meldet Plugin-Kürzel beim Keymap an', () => {
    const plugin = new HotkeyPlugin(app, {
      id: 'demo',
      name: 'Demo',
      author: '',
      version: '1.0.0',
      minAppVersion: '1.0.0',
      description: '',
    });
    const callback = vi.fn();
    const command = plugin.addCommand({
      id: 'run',
      name: 'Ausführen',
      hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'd' }],
      callback,
    });
    workbench.commands.register({ id: 'app:intern', name: 'Intern', run: () => undefined });

    expect(app.commands.findCommand('demo:run')).toBe(command);
    expect(Object.keys(app.commands.commands)).toEqual(['demo:run', 'app:intern']);
    expect(app.commands.findCommand('app:intern')?.checkCallback?.(true)).toBe(true);
    expect(app.commands.executeCommandById('demo:run')).toBe(true);
    expect(app.commands.executeCommandById('fehlt')).toBe(false);

    press('D', { ctrlKey: true, shiftKey: true, code: 'KeyD' });
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('gibt Scope, Keymap und die Suchfunktionen im Modul obsidian heraus', () => {
    const obsidian = createObsidianModule() as Record<string, unknown>;
    for (const name of [
      'Scope',
      'Keymap',
      'SuggestModal',
      'FuzzySuggestModal',
      'AbstractInputSuggest',
      'PopoverSuggest',
      'prepareFuzzySearch',
      'prepareSimpleSearch',
      'renderMatches',
      'renderResults',
      'sortSearchResults',
    ]) {
      expect(obsidian[name], name).toBeDefined();
    }
    expect(app.scope).toBe(workbench.keymap.rootScope);
  });
});

describe('PopoverSuggest', () => {
  it('zeigt jede Liste über showSuggestions, damit Plugins die Methode einwickeln können', async () => {
    const original = AbstractInputSuggest.prototype.showSuggestions;
    const seen: unknown[] = [];
    AbstractInputSuggest.prototype.showSuggestions = function (values) {
      seen.push(values);
      original.call(this, values);
    };
    try {
      class Colors extends AbstractInputSuggest<string> {
        getSuggestions() {
          return ['Rot'];
        }
        renderSuggestion(value: string, el: HTMLElement) {
          el.textContent = value;
        }
      }
      const input = document.body.appendChild(document.createElement('input'));
      new Colors(app, input);
      input.focus();
      type(input, 'r');
      await flush();
      expect(seen).toEqual([['Rot']]);
      expect(document.querySelector('.suggestion-item')?.textContent).toBe('Rot');
    } finally {
      AbstractInputSuggest.prototype.showSuggestions = original;
    }
  });
});

describe('chooser', () => {
  it('zeigt Plugins die Vorschläge und lässt sie auswählen', async () => {
    const modal = new ColorModal(app);
    modal.open();
    await flush();
    expect(modal.chooser.values.map(({ item }) => item)).toEqual(['Rot', 'Grün', 'Dunkelrot']);
    expect(modal.chooser.suggestions).toHaveLength(3);
    expect(modal.chooser.selectedItem).toBe(0);
    modal.chooser.setSelectedItem(-1);
    expect(modal.chooser.selectedItem).toBe(2);
    modal.chooser.moveDown();
    expect(modal.chooser.selectedItem).toBe(0);
    modal.chooser.useSelectedItem(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(modal.chosen).toEqual(['Rot']);
  });

  it('leitet Pfeiltasten über ein ersetztes setSelectedItem', async () => {
    const modal = new ColorModal(app);
    const { chooser } = modal;
    const original = chooser.setSelectedItem.bind(chooser);
    // Wie Note Toolbar: Der mittlere Eintrag ist ein Trenner.
    chooser.setSelectedItem = (index, event) =>
      original(index === 1 ? (chooser.selectedItem === 0 ? 2 : 0) : index, event);
    modal.open();
    await flush();
    press('ArrowDown');
    expect(chooser.selectedItem).toBe(2);
    press('ArrowUp');
    expect(chooser.selectedItem).toBe(0);
  });

  it('fragt beim Öffnen und Tippen über updateSuggestions, auch mit eigener Liste', async () => {
    class ModeModal extends ColorModal {
      override updateSuggestions(): void {
        if (this.inputEl.value === '!') this.chooser.setSuggestions(null);
        else super.updateSuggestions();
      }
    }
    const modal = new ModeModal(app);
    modal.open();
    await flush();
    expect(modal.chooser.values).toHaveLength(3);
    type(modal.inputEl, '!');
    await flush();
    expect(modal.chooser.values).toEqual([]);
    modal.chooser.addMessage('Nichts');
    expect(modal.resultContainerEl.textContent).toContain('Nichts');
  });
});

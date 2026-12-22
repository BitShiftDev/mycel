// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandRegistry } from '../commands/command-registry';
import { Keymap } from '../keymap/keymap';
import { PromptModal } from './prompt-modal';
import { renderMatches, renderResults } from './render-matches';
import { SuggestPopover } from './suggest-popover';

function press(keymap: Keymap, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
  keymap.handleKeydown(event);
  return event;
}

class FruitModal extends PromptModal<string> {
  readonly chosen: [string, boolean][] = [];
  fruits = ['Apfel', 'Birne', 'Kirsche'];

  protected getSuggestions(query: string): readonly string[] | Promise<readonly string[]> {
    return this.fruits.filter((fruit) => fruit.toLowerCase().includes(query.toLowerCase()));
  }

  protected renderSuggestion(value: string, el: HTMLElement): void {
    el.textContent = value;
  }

  protected onChooseSuggestion(value: string, event: MouseEvent | KeyboardEvent): void {
    this.chosen.push([value, event.ctrlKey]);
  }
}

function texts(): string[] {
  return [...document.querySelectorAll('.prompt-results > *')].map((el) => el.textContent ?? '');
}

afterEach(() => document.body.replaceChildren());

describe('renderMatches', () => {
  it('hebt Treffer hervor und berücksichtigt den Versatz', () => {
    const el = document.createElement('div');
    renderMatches(el, 'Hallo Welt', [[0, 5]]);
    expect(el.innerHTML).toBe('<span class="suggestion-highlight">Hallo</span> Welt');

    const shifted = document.createElement('div');
    renderMatches(shifted, 'Welt', [[6, 8]], -6);
    expect(shifted.innerHTML).toBe('<span class="suggestion-highlight">We</span>lt');
  });

  it('übersteht Treffer außerhalb des Texts und fehlende Treffer', () => {
    const el = document.createElement('div');
    renderMatches(el, 'abc', [
      [2, 9],
      [1, 2],
    ]);
    expect(el.innerHTML).toBe(
      'a<span class="suggestion-highlight">b</span><span class="suggestion-highlight">c</span>',
    );
    const plain = document.createElement('div');
    renderMatches(plain, 'abc', null);
    expect(plain.innerHTML).toBe('abc');
  });
});

describe('PromptModal', () => {
  it('baut den Vorschlagsdialog mit den Strukturklassen der Themes', async () => {
    const keymap = new Keymap({ isMac: false });
    const modal = new FruitModal({ document, keymap });
    modal.setPlaceholder('Obst suchen').setInstructions([{ command: '↵', purpose: 'Wählen' }]);
    await modal.open();

    const prompt = document.querySelector('.modal-container > .prompt');
    expect(prompt).not.toBeNull();
    expect(document.activeElement).toBe(modal.inputEl);
    expect(modal.inputEl.placeholder).toBe('Obst suchen');
    expect(texts()).toEqual(['Apfel', 'Birne', 'Kirsche']);
    expect(document.querySelector('.is-selected')?.textContent).toBe('Apfel');
    expect(document.querySelector('.prompt-instruction-command')?.textContent).toBe('↵');
  });

  it('filtert bei Eingabe, blättert mit Pfeiltasten und wählt mit Eingabe', async () => {
    const keymap = new Keymap({ isMac: false });
    const modal = new FruitModal({ document, keymap });
    await modal.open();

    press(keymap, 'ArrowUp');
    expect(document.querySelector('.is-selected')?.textContent).toBe('Kirsche');
    modal.inputEl.value = 'e';
    modal.inputEl.dispatchEvent(new Event('input'));
    await Promise.resolve();
    expect(texts()).toEqual(['Apfel', 'Birne', 'Kirsche']);
    modal.inputEl.value = 'ir';
    modal.inputEl.dispatchEvent(new Event('input'));
    await Promise.resolve();
    expect(texts()).toEqual(['Birne', 'Kirsche']);
    press(keymap, 'ArrowDown');
    const enter = press(keymap, 'Enter', { ctrlKey: true });

    expect(enter.defaultPrevented).toBe(true);
    expect(modal.chosen).toEqual([['Kirsche', true]]);
    expect(modal.isOpen).toBe(false);
    expect(document.querySelector('.modal-container')).toBeNull();
  });

  it('zeigt einen Hinweis ohne Treffer und schließt mit Escape', async () => {
    const keymap = new Keymap({ isMac: false });
    const modal = new FruitModal({ document, keymap });
    modal.emptyStateText = 'Kein Obst.';
    await modal.open();
    modal.inputEl.value = 'xyz';
    modal.inputEl.dispatchEvent(new Event('input'));
    await Promise.resolve();
    expect(document.querySelector('.suggestion-empty')?.textContent).toBe('Kein Obst.');

    press(keymap, 'Enter');
    expect(modal.chosen).toEqual([]);
    press(keymap, 'Escape');
    expect(modal.isOpen).toBe(false);
  });

  it('begrenzt die Zahl der Vorschläge und wählt per Mausklick', async () => {
    const keymap = new Keymap({ isMac: false });
    const modal = new FruitModal({ document, keymap });
    modal.limit = 2;
    await modal.open();
    expect(texts()).toEqual(['Apfel', 'Birne']);
    document.querySelectorAll<HTMLElement>('.suggestion-item')[1]?.click();
    expect(modal.chosen).toEqual([['Birne', false]]);
  });

  it('sperrt die Kürzel der App, solange er offen ist', async () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    commands.register({ id: 'a', name: 'A', hotkeys: [{ modifiers: ['Mod'], key: 'P' }], run });
    const keymap = new Keymap({ commands, isMac: false });
    const modal = new FruitModal({ document, keymap });
    await modal.open();
    press(keymap, 'p', { ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
    modal.close();
    press(keymap, 'p', { ctrlKey: true });
    expect(run).toHaveBeenCalledOnce();
  });

  it('übernimmt nur die Antwort auf die letzte Anfrage', async () => {
    const keymap = new Keymap({ isMac: false });
    const pending: ((values: string[]) => void)[] = [];
    class SlowModal extends FruitModal {
      protected override getSuggestions(): Promise<readonly string[]> {
        return new Promise((resolve) => pending.push(resolve));
      }
    }
    const modal = new SlowModal({ document, keymap });
    const first = modal.open();
    modal.inputEl.dispatchEvent(new Event('input'));
    pending[1]?.(['neu']);
    pending[0]?.(['alt']);
    await first;
    await Promise.resolve();
    expect(texts()).toEqual(['neu']);
  });
});

describe('SuggestPopover', () => {
  it('zeigt Vorschläge am Anker, wählt mit Eingabe und schließt mit Escape', () => {
    const keymap = new Keymap({ isMac: false });
    const chosen: string[] = [];
    const onClose = vi.fn();
    const popover = new SuggestPopover<string>({
      document,
      keymap,
      render: (value, el) => (el.textContent = value),
      choose: (value) => chosen.push(value),
      onClose,
    });
    const anchor = { left: 10, top: 20, bottom: 40, width: 100 };

    popover.show(['eins', 'zwei'], anchor);
    expect(document.querySelector('.suggestion-container > .suggestion')?.children).toHaveLength(2);
    expect(popover.containerEl.style.top).toBe('44px');
    press(keymap, 'ArrowDown');
    press(keymap, 'Enter');
    expect(chosen).toEqual(['zwei']);

    press(keymap, 'Escape');
    expect(popover.isOpen).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
    expect(keymap.activeScope).toBe(keymap.rootScope);
  });

  it('schließt, wenn es nichts vorzuschlagen gibt', () => {
    const keymap = new Keymap({ isMac: false });
    const popover = new SuggestPopover<string>({
      document,
      keymap,
      render: () => undefined,
      choose: () => undefined,
    });
    popover.show(['a'], { left: 0, top: 0, bottom: 0, width: 0 });
    popover.show([], { left: 0, top: 0, bottom: 0, width: 0 });
    expect(popover.isOpen).toBe(false);
    expect(document.querySelector('.suggestion-container')).toBeNull();
  });
});

describe('renderResults', () => {
  it('zeigt den Text ohne Hervorhebung, wenn es kein Suchergebnis gibt', () => {
    const el = document.createElement('div');
    renderResults(el, 'Notiz', null);
    expect(el.innerHTML).toBe('Notiz');
  });
});

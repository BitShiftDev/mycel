// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SuggestionList } from './suggestion-list';

afterEach(() => document.body.replaceChildren());

function setup(select?: (index: number, event?: MouseEvent | KeyboardEvent) => void) {
  const containerEl = document.body.appendChild(document.createElement('div'));
  const choose = vi.fn();
  const list = new SuggestionList<string>({
    containerEl,
    render: (value, el) => void (el.textContent = value),
    choose,
    ...(select ? { select } : {}),
  });
  list.setSuggestions(['a', 'b', 'c']);
  return { list, choose };
}

describe('SuggestionList', () => {
  it('zeigt die Elemente und zählt beim Auswählen im Kreis', () => {
    const { list } = setup();
    expect(list.elements.map((el) => el.textContent)).toEqual(['a', 'b', 'c']);
    list.moveUp();
    expect(list.selectedIndex).toBe(2);
    list.moveDown();
    expect(list.selectedIndex).toBe(0);
    list.setSelectedWrapped(-2);
    expect(list.selectedIndex).toBe(1);
    list.setSuggestions([]);
    expect(() => list.setSelectedWrapped(5)).not.toThrow();
  });

  it('überlässt das Auswählen per Tasten und Maus einem eigenen select', () => {
    const select = vi.fn();
    const { list, choose } = setup(select);
    const key = new KeyboardEvent('keydown', { key: 'ArrowUp' });
    list.moveUp(key);
    expect(select).toHaveBeenLastCalledWith(-1, key);
    list.elements[1]!.dispatchEvent(new MouseEvent('mousemove'));
    expect(select.mock.lastCall?.[0]).toBe(1);
    list.elements[2]!.click();
    expect(select.mock.lastCall?.[0]).toBe(2);
    expect(choose).toHaveBeenCalled();
  });

  it('setzt Überschriften zwischen Gruppen, ohne dass sie sich auswählen lassen', () => {
    const containerEl = document.body.appendChild(document.createElement('div'));
    const list = new SuggestionList<string>({
      containerEl,
      render: (value, el) => void (el.textContent = value),
      choose: vi.fn(),
      group: (value) => (value.startsWith('n') ? null : value.slice(0, 1)),
    });
    list.setSuggestions(['a1', 'a2', 'b1', 'n1']);
    expect([...containerEl.children].map((el) => el.textContent)).toEqual([
      'a',
      'a1',
      'a2',
      'b',
      'b1',
      'n1',
    ]);
    expect(list.elements.map((el) => el.textContent)).toEqual(['a1', 'a2', 'b1', 'n1']);
    list.moveUp();
    expect(list.selectedValue).toBe('n1');
  });
});

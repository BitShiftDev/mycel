import { describe, expect, it } from 'vitest';
import { buildTagTree, hasTag } from './tag-tree';

describe('buildTagTree', () => {
  it('verschachtelt Tags und zählt Notizen einmal je Tag', () => {
    const tree = buildTagTree([
      ['#projekt/alpha', '#projekt/alpha', '#idee'],
      ['#Projekt/beta'],
      ['#projekt'],
    ]);
    expect(tree).toEqual([
      { tag: '#idee', name: 'idee', count: 1, children: [] },
      {
        tag: '#projekt',
        name: 'projekt',
        count: 3,
        children: [
          { tag: '#projekt/alpha', name: 'alpha', count: 1, children: [] },
          { tag: '#projekt/beta', name: 'beta', count: 1, children: [] },
        ],
      },
    ]);
  });

  it('sortiert natürlich', () => {
    const names = buildTagTree([['#v10'], ['#v2'], ['#B'], ['#a']]).map((node) => node.name);
    expect(names).toEqual(['a', 'B', 'v2', 'v10']);
  });
});

describe('hasTag', () => {
  it('findet den Tag selbst und verschachtelte, ohne Rücksicht auf Schreibweise', () => {
    expect(hasTag(['#Projekt/Alpha'], '#projekt')).toBe(true);
    expect(hasTag(['#projekt'], '#projekt')).toBe(true);
    expect(hasTag(['#projekte'], '#projekt')).toBe(false);
    expect(hasTag(['#projekt'], '#projekt/alpha')).toBe(false);
  });
});

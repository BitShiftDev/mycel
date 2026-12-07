import { describe, expect, it } from 'vitest';
import {
  groupColorRoles,
  isColorValue,
  roleNamesFromSheets,
  type RuleLike,
} from './color-role-list';

const style = (...names: string[]) => names;

describe('roleNamesFromSheets', () => {
  it('liest Eigenschaften `--…` aus Regeln an body, auch in verschachtelten Regeln', () => {
    const rules: RuleLike[] = [
      { selectorText: 'body', style: style('--background-primary', 'color') },
      { selectorText: 'body.theme-dark', style: style('--color-base-00') },
      { cssRules: [{ selectorText: ':root', style: style('--accent-h') }] },
      { selectorText: '.button', style: style('--local') },
    ];
    expect(roleNamesFromSheets([{ cssRules: rules }])).toEqual([
      '--background-primary',
      '--color-base-00',
      '--accent-h',
    ]);
  });

  it('führt jeden Namen nur einmal auf und überspringt gesperrte Stylesheets', () => {
    const locked = () => {
      throw new DOMException('gesperrt', 'SecurityError');
    };
    const rules: RuleLike[] = [{ selectorText: 'body', style: style('--text-normal') }];
    expect(roleNamesFromSheets([{ cssRules: rules }, { cssRules: rules }, locked])).toEqual([
      '--text-normal',
    ]);
  });
});

describe('groupColorRoles', () => {
  it('sortiert nach Präfix in fester Reihenfolge und lässt leere Gruppen weg', () => {
    const groups = groupColorRoles([
      '--text-normal',
      '--color-base-00',
      '--background-primary',
      '--mycel-focus-ring-color',
      '--background-secondary',
      '--exotisch',
    ]);
    expect(groups.map((group) => group.id)).toEqual([
      'background',
      'text',
      'mycel',
      'palette',
      'other',
    ]);
    expect(groups[0]?.roles).toEqual(['--background-primary', '--background-secondary']);
    expect(groups.at(-1)?.roles).toEqual(['--exotisch']);
  });
});

describe('isColorValue', () => {
  it('verlangt einen nichtleeren Wert, den der Browser als Farbe kennt', () => {
    const supports = (value: string) => value.startsWith('#') || value.startsWith('color-mix');
    expect(isColorValue('#fff', supports)).toBe(true);
    expect(isColorValue('color-mix(in oklab, red, blue)', supports)).toBe(true);
    expect(isColorValue('6px', supports)).toBe(false);
    expect(isColorValue('', supports)).toBe(false);
  });
});

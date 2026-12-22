import { colorThemesFromJson } from '@mycel/core';
import { describe, expect, it } from 'vitest';
import { contrastRatio, needsLightText } from './accent-color';
import { PRESET_THEMES } from './preset-themes';

describe('Mitgelieferte Farbthemes', () => {
  it('haben eindeutige IDs und gültige Farben', () => {
    const plain = PRESET_THEMES.map(({ desc: _desc, ...theme }) => theme);
    expect(colorThemesFromJson({ themes: plain })).toEqual(plain);
  });

  const cases = PRESET_THEMES.flatMap((theme) =>
    (['light', 'dark'] as const).map((scheme) => [theme.name, scheme, theme[scheme]] as const),
  );
  it.each(cases)('%s (%s) ist überall lesbar', (_name, _scheme, colors) => {
    const onAccent = needsLightText(colors.accent!) ? '#ffffff' : '#000000';
    const pairs = [
      ...(['text', 'muted', 'faint', 'link'] as const).flatMap((key) => [
        [key, colors[key]!, colors.background!] as const,
        [`${key} auf Rahmen`, colors[key]!, colors.frame!] as const,
      ]),
      ...(['navText', 'navMuted'] as const).flatMap((key) => [
        [key, colors[key]!, colors.navBackground!] as const,
        [`${key} auf Knopf`, colors[key]!, colors.navRaised!] as const,
      ]),
      ['Akzent', onAccent, colors.accent!] as const,
      ...(colors.highlight ? [['Textmarker', colors.text!, colors.highlight] as const] : []),
    ];
    const tooLow = pairs.filter(([, text, surface]) => contrastRatio(text, surface)! < 4.5);
    expect(tooLow).toEqual([]);
  });
});

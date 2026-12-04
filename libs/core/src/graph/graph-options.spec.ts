import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRAPH_OPTIONS,
  forcesFromOptions,
  graphOptionsFromJson,
  localGraphOptionsFromJson,
} from './graph-options';

describe('graphOptionsFromJson', () => {
  it('nimmt bei leerer Datei die Voreinstellungen', () => {
    expect(graphOptionsFromJson({})).toEqual(DEFAULT_GRAPH_OPTIONS);
  });

  it('liest die Felder von graph.json und begrenzt Zahlen auf ihren Bereich', () => {
    const options = graphOptionsFromJson({
      search: 'path:Projekte',
      showTags: true,
      showArrow: 'ja',
      repelStrength: 50,
      linkDistance: 10,
      centerStrength: 0.25,
      nodeSizeMultiplier: Number.NaN,
      colorGroups: [
        { query: 'tag:#idee', color: { a: 1, rgb: 0x3366cc } },
        { query: 'kaputt', color: { rgb: 'blau' } },
        { query: 'ohne Deckkraft', color: { rgb: 255 } },
      ],
      'collapse-forces': false,
    });
    expect(options).toMatchObject({
      search: 'path:Projekte',
      showTags: true,
      showArrow: false,
      repelStrength: 20,
      linkDistance: 30,
      centerStrength: 0.25,
      nodeSizeMultiplier: 1,
      'collapse-forces': false,
    });
    expect(options.colorGroups).toEqual([
      { query: 'tag:#idee', color: { a: 1, rgb: 0x3366cc } },
      { query: 'ohne Deckkraft', color: { a: 1, rgb: 255 } },
    ]);
    expect(forcesFromOptions(options)).toEqual({
      centerStrength: 0.25,
      repelStrength: 20,
      linkStrength: 1,
      linkDistance: 30,
    });
  });

  it('liest die lokalen Felder mit ganzen Schritten', () => {
    expect(localGraphOptionsFromJson({ localJumps: 2.6, localInterlinks: true })).toMatchObject({
      localJumps: 3,
      localBacklinks: true,
      localForelinks: true,
      localInterlinks: true,
    });
    expect(localGraphOptionsFromJson({ localJumps: 9 }).localJumps).toBe(5);
  });
});

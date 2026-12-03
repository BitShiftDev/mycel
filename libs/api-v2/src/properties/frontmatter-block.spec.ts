// @vitest-environment jsdom
import { EditorState, Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  findFrontmatterBlock,
  frontmatterProperties,
  propertiesDisplay,
} from './frontmatter-block';

const doc = (text: string) => Text.of(text.split('\n'));

describe('findFrontmatterBlock', () => {
  it('findet einen geschlossenen Block und liest sein YAML', () => {
    const text = '---\nstatus: offen\nseiten: 3\n---\nText';
    expect(findFrontmatterBlock(doc(text))).toEqual({
      to: text.indexOf('\nText'),
      data: { status: 'offen', seiten: 3 },
    });
  });

  it('liest einen leeren Block als keine Eigenschaften', () => {
    expect(findFrontmatterBlock(doc('---\n---\n'))).toEqual({ to: 7, data: {} });
  });

  it('kennzeichnet kaputtes YAML und übergeht offene Blöcke', () => {
    expect(findFrontmatterBlock(doc('---\n: [\n---'))?.data).toBeNull();
    expect(findFrontmatterBlock(doc('---\n- a\n---'))?.data).toBeNull();
    expect(findFrontmatterBlock(doc('---\na: 1\n'))).toBeNull();
    expect(findFrontmatterBlock(doc('Text\n---\na: 1\n---'))).toBeNull();
  });
});

describe('frontmatterProperties', () => {
  function decorations(text: string, display: 'visible' | 'hidden' | 'source' = 'visible') {
    const el = document.createElement('div');
    const { extension, field } = frontmatterProperties(el);
    const state = EditorState.create({
      doc: text,
      extensions: [propertiesDisplay.of(display), extension],
    });
    const ranges: [number, number][] = [];
    state.field(field).decorations.between(0, state.doc.length, (from, to) => {
      ranges.push([from, to]);
    });
    return { state, field, ranges };
  }

  it('ersetzt einen gültigen Block, außer das YAML soll sichtbar bleiben', () => {
    expect(decorations('---\na: 1\n---\nText').ranges).toEqual([[0, 12]]);
    expect(decorations('---\na: 1\n---\nText', 'hidden').ranges).toEqual([[0, 12]]);
    expect(decorations('---\na: 1\n---\nText', 'source').ranges).toEqual([]);
    expect(decorations('---\n: [\n---\nText').ranges).toEqual([]);
  });

  it('rechnet nur neu, wenn eine Änderung den Block berührt', () => {
    const { state, field } = decorations('---\na: 1\n---\nText');
    const after = state.update({ changes: { from: 16, insert: '!' } }).state;
    expect(after.field(field).block).toBe(state.field(field).block);
    const edited = state.update({ changes: { from: 7, to: 8, insert: '2' } }).state;
    expect(edited.field(field).block?.data).toEqual({ a: 2 });
  });
});

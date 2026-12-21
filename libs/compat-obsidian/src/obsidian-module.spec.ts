// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { createObsidianModule } from './obsidian-module';

/**
 * Laufzeit-Exporte aus `obsidian.d.ts`, die Mycel bewusst noch nicht hat. Wer hier etwas ergänzt,
 * nimmt es aus dieser Liste; ein neuer Export in den Typen fällt so beim Update auf.
 */
const NOT_YET = new Set([
  // Werte und Ergebnisse von Bases für eigene Bases-Ansichten (`registerBasesView` meldet `false`).
  'BasesEntry',
  'BasesEntryGroup',
  'BasesQueryResult',
  'BasesViewConfig',
  'BooleanValue',
  'DateValue',
  'DurationValue',
  'FileValue',
  'HTMLValue',
  'IconValue',
  'ImageValue',
  'LinkValue',
  'ListValue',
  'NotNullValue',
  'NullValue',
  'NumberValue',
  'ObjectValue',
  'PrimitiveValue',
  'QueryController',
  'RegExpValue',
  'RelativeDateValue',
  'RenderContext',
  'StringValue',
  'TagValue',
  'UrlValue',
  'Value',
  // Nur in der mobilen App.
  'CapacitorAdapter',
  'WorkspaceMobileDrawer',
]);

function declaredRuntimeExports(): string[] {
  const path = createRequire(import.meta.url).resolve('obsidian/obsidian.d.ts');
  const source = readFileSync(path, 'utf8');
  const names = source.matchAll(
    /^export (?:declare )?(?:abstract )?(?:function|class|const|enum|let|var) ([A-Za-z_$][\w$]*)/gm,
  );
  return [...new Set(Array.from(names, (match) => match[1] as string))].sort();
}

describe('createObsidianModule', () => {
  const module = createObsidianModule() as Record<string, unknown>;

  it('has every runtime export of obsidian.d.ts except the documented gaps', () => {
    const missing = declaredRuntimeExports().filter((name) => module[name] === undefined);
    expect(missing.filter((name) => !NOT_YET.has(name))).toEqual([]);
    // Was inzwischen da ist, gehört nicht mehr auf die Liste.
    expect([...NOT_YET].filter((name) => module[name] !== undefined)).toEqual([]);
  });

  it('converts HTML and strips headings like the types describe', () => {
    const htmlToMarkdown = module['htmlToMarkdown'] as (html: string) => string;
    expect(htmlToMarkdown('<p><b>fett</b> und <a href="https://x.org">Link</a></p>')).toBe(
      '**fett** und [Link](https://x.org)',
    );
    const stripHeading = module['stripHeading'] as (heading: string) => string;
    const stripHeadingForLink = module['stripHeadingForLink'] as (heading: string) => string;
    expect(stripHeading('foo!"#$%&()*+,.:;<=>?@^`{|}~\\/[]\\\r\nbar')).toBe('foo bar');
    expect(stripHeadingForLink('foo:#|^\\\r\n%%[[]]bar')).toBe('foo bar');
  });

  it('splits property ids and reads blobs', async () => {
    const parsePropertyId = module['parsePropertyId'] as (id: string) => unknown;
    expect(parsePropertyId('file.name')).toEqual({ type: 'file', name: 'name' });
    expect(parsePropertyId('formula.preis')).toEqual({ type: 'formula', name: 'preis' });
    expect(parsePropertyId('status')).toEqual({ type: 'note', name: 'status' });
    const getBlobArrayBuffer = module['getBlobArrayBuffer'] as (blob: Blob) => Promise<ArrayBuffer>;
    const buffer = await getBlobArrayBuffer(new Blob([new Uint8Array([1, 2, 3])]));
    expect([...new Uint8Array(buffer)]).toEqual([1, 2, 3]);
  });

  it('lets plugins check for external files', () => {
    const TFile = module['TFile'] as new () => object;
    const TExternalFile = module['TExternalFile'] as new () => object;
    expect(new TExternalFile()).toBeInstanceOf(TFile);
    expect(new TFile()).not.toBeInstanceOf(TExternalFile);
  });
});

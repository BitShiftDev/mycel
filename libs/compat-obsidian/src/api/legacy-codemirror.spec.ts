import { describe, expect, it } from 'vitest';
import {
  createLegacyCodeMirror,
  installLegacyCodeMirror,
  StringStream,
  type LegacyCodeMirrorAdapter,
  type LegacyMode,
} from './legacy-codemirror';

describe('legacy CodeMirror', () => {
  it('stores modes like Dataview defines them and hands them out again', () => {
    const codeMirror = createLegacyCodeMirror();
    const words: LegacyMode = {
      token(stream) {
        if (stream.eatSpace()) return null;
        stream.eatWhile(/\w/);
        return 'keyword';
      },
    };
    codeMirror.defineMode('dataview', () => words);
    codeMirror.defineMIME('text/x-dataview', 'dataview');

    const mode = codeMirror.getMode({}, 'text/x-dataview');
    expect(mode.name).toBe('dataview');
    const stream = new codeMirror.StringStream('LIST FROM');
    expect(mode.token(stream, codeMirror.startState(mode))).toBe('keyword');
    expect(stream.current()).toBe('LIST');
    expect(codeMirror.getMode({}, 'unbekannt').name).toBe('null');
    expect(Object.keys(codeMirror.modes)).toContain('dataview');
  });

  it('finds languages by name, alias, MIME type and extension', () => {
    const codeMirror = createLegacyCodeMirror();
    expect(codeMirror.findModeByName('bash')?.mode).toBe('shell');
    expect(codeMirror.findModeByMIME('text/x-python')?.name).toBe('Python');
    expect(codeMirror.findModeByExtension('TS')?.name).toBe('TypeScript');
  });
});

describe('StringStream', () => {
  it('reads like the CodeMirror 5 interface describes', () => {
    const stream = new StringStream('  foo(bar)');
    expect(stream.sol()).toBe(true);
    expect(stream.eatSpace()).toBe(true);
    stream.start = stream.pos;
    expect(stream.match('FOO', true, true)).toBe(true);
    expect(stream.current()).toBe('foo');
    expect((stream.match(/^\(\w+\)/) as RegExpMatchArray)[0]).toBe('(bar)');
    expect(stream.eol()).toBe(true);
    stream.backUp(1);
    expect(stream.next()).toBe(')');
    expect(stream.indentation()).toBe(2);
  });
});

describe('Helfer von CodeMirror 5', () => {
  it('nimmt Helfer an und legt den Adapter für den Vim-Modus an', () => {
    const win = {} as Window & {
      CodeMirror?: ReturnType<typeof createLegacyCodeMirror>;
      CodeMirrorAdapter?: LegacyCodeMirrorAdapter;
    };
    installLegacyCodeMirror(win);
    win.CodeMirror?.registerHelper('hint', 'tp', 42);
    expect(win.CodeMirror?.helpers['hint']?.['tp']).toBe(42);
    expect((win.CodeMirror as unknown as { hint: Record<string, unknown> }).hint['tp']).toBe(42);
    expect(win.CodeMirrorAdapter?.commands).toEqual({});
    expect(() => win.CodeMirrorAdapter?.Vim.defineAction('x', () => {})).not.toThrow();
    expect(win.CodeMirrorAdapter?.Vim.handleKey({}, 'j')).toBe(false);
  });
});

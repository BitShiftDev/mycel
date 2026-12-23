import { describe, expect, it } from 'vitest';
import { run, stateOf } from './marked-text.testing';
import {
  embedChange,
  formatChange,
  inlineFormats,
  linkChange,
  wikiLinkChange,
  type InlineFormat,
} from './toggle-format';

const toggle = (marked: string, format: InlineFormat = 'bold') =>
  run(marked, (state) => formatChange(state, format));

describe('formatChange', () => {
  it('setzt die Zeichen um die Auswahl und nimmt sie wieder weg', () => {
    expect(toggle('ein ‹Wort› hier')).toBe('ein **‹Wort›** hier');
    expect(toggle('ein **‹Wort›** hier')).toBe('ein ‹Wort› hier');
    expect(toggle('ein ‹**Wort**› hier')).toBe('ein ‹Wort› hier');
    expect(toggle('‹Wort›', 'highlight')).toBe('==‹Wort›==');
  });

  it('lässt Leerraum am Rand der Auswahl draußen', () => {
    expect(toggle('ein‹ Wort ›hier')).toMatch(/^ein.? ?\*\*‹?Wort›?\*\* ?.?hier$/);
  });

  it('nimmt ohne Auswahl das Wort am Cursor', () => {
    expect(toggle('ein Wo|rt hier')).toBe('ein **Wo|rt** hier');
    expect(toggle('ein **Wo|rt** hier')).toBe('ein Wo|rt hier');
    expect(toggle('ein _Wo|rt_ hier', 'italic')).toBe('ein Wo|rt hier');
  });

  it('setzt ein leeres Paar, verlässt es nach dem Tippen und nimmt es leer zurück', () => {
    expect(toggle('ein | hier')).toBe('ein **|** hier');
    expect(toggle('ein **|** hier')).toBe('ein | hier');
    expect(toggle('ein **Wort|** hier')).toBe('ein **Wort**| hier');
  });

  it('unterscheidet fett und kursiv', () => {
    expect(toggle('**‹Wort›**', 'italic')).toBe('***‹Wort›***');
    expect(toggle('***‹Wort›***', 'italic')).toBe('**‹Wort›**');
    expect(toggle('***‹Wort›***', 'bold')).toBe('*‹Wort›*');
  });

  it('kennt Durchgestrichenes, Code und Formeln', () => {
    expect(toggle('ein ‹Wort› hier', 'strikethrough')).toBe('ein ~~‹Wort›~~ hier');
    expect(toggle('ein ~~Wo|rt~~ hier', 'strikethrough')).toBe('ein Wo|rt hier');
    expect(toggle('ein ‹Wort› hier', 'code')).toBe('ein `‹Wort›` hier');
    expect(toggle('ein `zwei Wör|ter` hier', 'code')).toBe('ein zwei Wör|ter hier');
    expect(toggle('ein ``a`b c|d`` hier', 'code')).toBe('ein a`b c|d hier');
    expect(toggle('mit ‹x^2›', 'math')).toBe('mit $‹x^2›$');
    expect(toggle('mit $x^2 + y|^2$', 'math')).toBe('mit x^2 + y|^2');
    expect(toggle('mit |', 'math')).toBe('mit $|$');
  });

  it('nimmt mitten in einer längeren Stelle die ganze Auszeichnung weg', () => {
    expect(toggle('**zwei Wör|ter** hier')).toBe('zwei Wör|ter hier');
    expect(toggle('**‹zwei› Wörter** hier')).toBe('‹zwei› Wörter hier');
  });

  it('zeichnet über mehrere Zeilen jede einzeln aus, ohne Listenzeichen und Leerzeilen', () => {
    const list = '‹- [ ] eins\n\n> 1. zwei\n# drei›';
    const bold = toggle(list);
    expect(bold.replace(/[‹›]/g, '')).toBe('- [ ] **eins**\n\n> 1. **zwei**\n# **drei**');
    expect(toggle(bold).replace(/[‹›]/g, '')).toBe(list.replace(/[‹›]/g, ''));
  });
});

describe('inlineFormats', () => {
  const formats = (marked: string) => [...inlineFormats(stateOf(marked))];

  it('nennt, was am Cursor oder für die ganze Auswahl gilt', () => {
    expect(formats('ein ***Wo|rt***')).toEqual(['bold', 'italic']);
    expect(formats('ein **zwei Wör|ter**')).toEqual(['bold']);
    expect(formats('ein **Wort**| hier')).toEqual([]);
    expect(formats('‹**eins**\n- **zwei**›')).toEqual(['bold']);
    expect(formats('‹**eins** zwei›')).toEqual([]);
    expect(formats('~~==Wo|rt==~~')).toEqual(['strikethrough', 'highlight']);
    expect(formats('eins\n|\nzwei')).toEqual([]);
  });
});

describe('Links einfügen', () => {
  it('stellt den Cursor dorthin, wo noch etwas fehlt', () => {
    expect(run('ein ‹Wort›', linkChange)).toBe('ein [Wort](|)');
    expect(run('ein |', linkChange)).toBe('ein [|]()');
    expect(run('‹https://mycel.app/a›', linkChange)).toBe('[|](https://mycel.app/a)');
    expect(run('siehe |', wikiLinkChange)).toBe('siehe [[|]]');
    expect(run('siehe ‹Mathe›', wikiLinkChange)).toBe('siehe [[Mathe|]]');
    expect(run('|', embedChange)).toBe('![[|]]');
  });
});

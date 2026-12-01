import { describe, expect, it } from 'vitest';
import { MycelNode, mycelParser } from './mycel-syntax';

const OWN_NODES = new Set<string>(Object.values(MycelNode));

/** Liste der eigenen Knoten als `Name:Text`, in Dokumentreihenfolge. */
function ownNodes(text: string): string[] {
  const result: string[] = [];
  mycelParser.parse(text).iterate({
    enter(node) {
      if (OWN_NODES.has(node.name)) result.push(`${node.name}:${text.slice(node.from, node.to)}`);
    },
  });
  return result;
}

/** Name des obersten Blocks, um zu prüfen, was CommonMark aus dem Text gemacht hätte. */
function topLevelBlocks(text: string): string[] {
  const names: string[] = [];
  const cursor = mycelParser.parse(text).cursor();
  if (cursor.firstChild()) {
    do names.push(cursor.name);
    while (cursor.nextSibling());
  }
  return names;
}

describe('Wiki-Links', () => {
  it('erkennt Ziel, Trennzeichen und Alias', () => {
    expect(ownNodes('Siehe [[Notiz|anderer Text]].')).toEqual([
      'WikiLink:[[Notiz|anderer Text]]',
      'WikiLinkMark:[[',
      'WikiLinkTarget:Notiz',
      'WikiLinkSeparator:|',
      'WikiLinkAlias:anderer Text',
      'WikiLinkMark:]]',
    ]);
  });

  it('behält Abschnitt und Block im Ziel', () => {
    expect(ownNodes('[[Notiz#Überschrift]] und [[Notiz#^abc123]]')).toContain(
      'WikiLinkTarget:Notiz#^abc123',
    );
    expect(ownNodes('[[Notiz#Überschrift]]')).toContain('WikiLinkTarget:Notiz#Überschrift');
  });

  it('erkennt Einbettungen mit Ausrufezeichen', () => {
    expect(ownNodes('![[Bild.png|300]]').slice(0, 2)).toEqual([
      'Embed:![[Bild.png|300]]',
      'WikiLinkMark:![[',
    ]);
  });

  it('ignoriert leere, offene und mehrzeilige Klammern', () => {
    expect(ownNodes('[[]] und [[offen')).toEqual([]);
    expect(ownNodes('[[Zeile\nzwei]]')).toEqual([]);
  });

  it('lässt gewöhnliche Markdown-Links in Ruhe', () => {
    const tree = mycelParser.parse('[Text](ziel.md)');
    let names = '';
    tree.iterate({ enter: (node) => void (names += `${node.name} `) });
    expect(names).toContain('Link');
    expect(names).not.toContain('WikiLink');
  });
});

describe('Hervorhebung', () => {
  it('erkennt ==Text== mit Markierungen', () => {
    expect(ownNodes('ein ==wichtiger== Satz')).toEqual([
      'Highlight:==wichtiger==',
      'HighlightMark:==',
      'HighlightMark:==',
    ]);
  });

  it('ignoriert === und Gleichheitszeichen mit Leerraum', () => {
    expect(ownNodes('a === b')).toEqual([]);
    expect(ownNodes('x == y == z')).toEqual([]);
  });
});

describe('Kommentare', () => {
  it('erkennt %%Text%% auch über Zeilen eines Absatzes', () => {
    expect(ownNodes('vor %%geheim\nnoch%% nach')[0]).toBe('HiddenComment:%%geheim\nnoch%%');
  });

  it('wertet Markup im Kommentar nicht aus', () => {
    expect(ownNodes('%%[[Link]] und #tag%%')).toEqual([
      'HiddenComment:%%[[Link]] und #tag%%',
      'HiddenCommentMark:%%',
      'HiddenCommentMark:%%',
    ]);
  });

  it('ignoriert offene Kommentare', () => {
    expect(ownNodes('nur %% eins')).toEqual([]);
  });
});

describe('Tags', () => {
  it('erkennt Tags mit Unter-Tags und Umlauten', () => {
    expect(ownNodes('#projekt/mycel und #Übersicht.')).toEqual([
      'Hashtag:#projekt/mycel',
      'HashtagMark:#',
      'Hashtag:#Übersicht',
      'HashtagMark:#',
    ]);
  });

  it('verlangt Leerraum davor und mehr als Ziffern', () => {
    expect(ownNodes('Seite#anker und #123 und # leer')).toEqual([]);
    expect(ownNodes('#2026-ziele')).toEqual(['Hashtag:#2026-ziele', 'HashtagMark:#']);
  });

  it('verwechselt Überschriften nicht mit Tags', () => {
    expect(ownNodes('# Titel')).toEqual([]);
  });
});

describe('Frontmatter', () => {
  it('liest YAML am Dateianfang statt Trennlinie und Überschrift', () => {
    const text = '---\ntitel: Plan\ntags: [a]\n---\n# Inhalt';
    expect(topLevelBlocks(text)).toEqual(['Frontmatter', 'ATXHeading1']);
    expect(ownNodes(text)).toEqual([
      'Frontmatter:---\ntitel: Plan\ntags: [a]\n---',
      'FrontmatterMark:---',
      'FrontmatterContent:titel: Plan\ntags: [a]',
      'FrontmatterMark:---',
    ]);
  });

  it('gilt nur am Dateianfang', () => {
    expect(topLevelBlocks('Text\n\n---\na: b\n---')).not.toContain('Frontmatter');
  });

  it('reicht ohne Abschluss bis zum Dateiende', () => {
    expect(ownNodes('---\na: b')).toEqual([
      'Frontmatter:---\na: b',
      'FrontmatterMark:---',
      'FrontmatterContent:a: b',
    ]);
  });

  it('erlaubt leere Frontmatter', () => {
    expect(ownNodes('---\n---\nText')).toEqual([
      'Frontmatter:---\n---',
      'FrontmatterMark:---',
      'FrontmatterMark:---',
    ]);
  });
});

describe('Fußnoten', () => {
  it('erkennt Verweise mit Kennung', () => {
    expect(ownNodes('Text[^1] und [^lang-id].')).toEqual([
      'FootnoteReference:[^1]',
      'FootnoteMark:[^',
      'FootnoteLabel:1',
      'FootnoteMark:]',
      'FootnoteReference:[^lang-id]',
      'FootnoteMark:[^',
      'FootnoteLabel:lang-id',
      'FootnoteMark:]',
    ]);
  });

  it('ignoriert leere Kennungen und Leerraum', () => {
    expect(ownNodes('[^] und [^a b]')).toEqual([]);
  });

  it('erkennt Inline-Fußnoten mit verschachtelten Klammern', () => {
    expect(ownNodes('Satz^[siehe [[Notiz]]] Ende')).toEqual([
      'InlineFootnote:^[siehe [[Notiz]]]',
      'FootnoteMark:^[',
      'InlineFootnoteContent:siehe [[Notiz]]',
      'FootnoteMark:]',
    ]);
  });

  it('lässt offene Inline-Fußnoten als Text stehen', () => {
    expect(ownNodes('^[offen')).toEqual([]);
  });
});

describe('Aufgaben', () => {
  function markers(text: string): string[] {
    const result: string[] = [];
    mycelParser.parse(text).iterate({
      enter(node) {
        if (node.name === 'TaskMarker') result.push(text.slice(node.from, node.to));
      },
    });
    return result;
  }

  it('erkennen beliebige Statuszeichen', () => {
    expect(markers('- [ ] a\n- [x] b\n- [/] c\n- [!] d')).toEqual(['[ ]', '[x]', '[/]', '[!]']);
  });

  it('brauchen einen Listenpunkt und Leerraum nach der Klammer', () => {
    expect(markers('[/] kein Punkt\n\n- [ab] zwei Zeichen\n- [x]ohne')).toEqual([]);
  });
});

describe('GFM', () => {
  it('bleibt mit Tabellen, Aufgaben und Durchstreichen erhalten', () => {
    let names = '';
    mycelParser
      .parse('- [x] erledigt ~~alt~~\n\n| a | b |\n| - | - |\n| 1 | 2 |')
      .iterate({ enter: (node) => void (names += `${node.name} `) });
    expect(names).toContain('TaskMarker');
    expect(names).toContain('Strikethrough');
    expect(names).toContain('Table');
  });
});

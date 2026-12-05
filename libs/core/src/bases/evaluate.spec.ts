import { beforeAll, describe, expect, it } from 'vitest';
import { note, setupBases } from './testing/fixture';
import { BasesError } from './values';

let bases: Awaited<ReturnType<typeof setupBases>>;

beforeAll(async () => {
  bases = await setupBases({
    'Bücher/Dune.md': note(
      {
        price: 12.5,
        age: 5,
        author: '[[Herbert]]',
        start: '2026-11-30',
        status: 'done',
        'fällig am': '2026-12-08',
        authors: ['[[Herbert]]', 'Anderson'],
        constructor: 'kein Sonderfall',
        tasks: ['[[Eins]]', '[[Zwei]]'],
      },
      { links: ['Herbert'], tags: ['#buch/scifi'] },
    ),
    'Herbert.md': note({ born: 1920 }),
    'Eins.md': note({ hours: 2 }),
    'Zwei.md': note({ hours: 3 }),
  });
});

const dune = 'Bücher/Dune.md';

describe('Ausdrücke in Bases', () => {
  it.each([
    ['1 + 2 * 3', '7'],
    ['(1 + 2) * 3', '9'],
    ['7 % 4', '3'],
    ['-age + 10', '5'],
    ['0.1 + 0.2', '0.3'],
    ['.5 * 2', '1'],
    ['(price / age).toFixed(2)', '2.50'],
    ['(2.3333).round(2)', '2.33'],
    ['if(price, price.toFixed(1) + " Euro", "")', '12.5 Euro'],
    ['if(missing, "ja")', ''],
    ['status == "done" && age > 3', 'true'],
    ['status != "done" || !price', 'false'],
    ['note.price + note["age"]', '17.5'],
    ['`', ''],
  ])('%s', (source, expected) => {
    if (source === '`') {
      expect(bases.formula(source, dune)).toBeInstanceOf(BasesError);
      return;
    }
    expect(bases.text(source, dune)).toBe(expected);
  });

  it('liest Eigenschaften mit Umlauten, Leerzeichen und heiklen Namen', () => {
    expect(bases.text('note["fällig am"]', dune)).toBe('2026-12-08');
    expect(bases.text('constructor', dune)).toBe('kein Sonderfall');
    expect(bases.text('toString', dune)).toBe('');
    expect(bases.text('file.properties.PRICE', dune)).toBe('12.5');
  });

  it.each([
    ['"hallo".contains("all")', 'true'],
    ['"hallo".containsAny("x", "o")', 'true'],
    ['"hallo".containsAll("h", "x")', 'false'],
    ['"hello world".title()', 'Hello World'],
    ['"a:b:c:d".replace(/:/, "-")', 'a-b:c:d'],
    ['"a:b:c:d".replace(/:/g, "-")', 'a-b-c-d'],
    ['"a:b".replace(":", "-")', 'a-b'],
    ['"John Smith".replace(/(\\w+) (\\w+)/, "$2, $1")', 'Smith, John'],
    ['"a,b,c,d".split(/,/, 3)', 'a, b, c'],
    ['"hello".slice(1, 4)', 'ell'],
    ['"hello".length', '5'],
    ['/abc/.matches("xabcx")', 'true'],
    ['[1, 2, 3, 4].filter(value > 2)', '3, 4'],
    ['[1, 2, 3].map(value + index)', '1, 3, 5'],
    ['[1, 2, 3].reduce(acc + value, 0)', '6'],
    ['[3, 1, 2].sort()', '1, 2, 3'],
    ['[1, 2, 2, 3].unique()', '1, 2, 3'],
    ['[1, [2, [3]]].flat().length', '3'],
    ['[1, 2, 3].contains(2)', 'true'],
    ['[1, 2, 3].join(";")', '1;2;3'],
    ['list("x").length', '1'],
    ['list(authors)[1]', 'Anderson'],
    ['{"a": 1, "b": 2}.keys()', 'a, b'],
    ['{"a": 1}.a', '1'],
    ['max(1, 5, 3) - min(1, 5, 3)', '4'],
    ['number("3.4") + 1', '4.4'],
    ['(1).isTruthy()', 'true'],
    ['"x".isType("string")', 'true'],
    ['escapeHTML("<a>")', '&lt;a&gt;'],
    ['random()', '0.5'],
  ])('%s', (source, expected) => {
    expect(bases.text(source, dune)).toBe(expected);
  });

  it.each([
    ['today()', '2026-12-05'],
    ['now()', '2026-12-05 12:00'],
    ['start + "2w"', '2026-12-14'],
    ['date("2024-12-01") + "1M" + "4h" + "3m"', '2025-01-01 04:03'],
    ['date("2026-01-31") + "1 month"', '2026-02-28'],
    ['today() - start', '5 Tage'],
    ['(today() - start).days', '5'],
    ['now() + (duration("1d") * 2)', '2026-12-07 12:00'],
    ['start < now()', 'true'],
    ['start == "2026-11-30"', 'true'],
    ['file.mtime > now() - "1 week"', 'true'],
    ['now().date().format("YYYY-MM-DD HH:mm:ss")', '2026-12-05 00:00:00'],
    ['now().time()', '12:00:00'],
    ['start.month', '11'],
    ['start.relative()', 'vor 5 Tagen'],
    ['today().relative()', 'heute'],
    ['date("2026-02-30")', ''],
  ])('%s', (source, expected) => {
    if (expected === '') {
      expect(bases.formula(source, dune)).toBeInstanceOf(BasesError);
      return;
    }
    expect(bases.text(source, dune)).toBe(expected);
  });

  it.each([
    ['file.name', 'Dune.md'],
    ['file.basename', 'Dune'],
    ['file.ext', 'md'],
    ['file.folder', 'Bücher'],
    ['file.hasTag("buch")', 'true'],
    ['file.hasTag("scifi")', 'false'],
    ['file.tags.contains("buch/scifi")', 'true'],
    ['file.tags', '#buch/scifi'],
    ['file.inFolder("Bücher")', 'true'],
    ['file.inFolder("Büch")', 'false'],
    ['file.hasProperty("PRICE")', 'true'],
    ['file.hasLink("Herbert")', 'true'],
    ['file.hasLink("Eins")', 'false'],
    ['author == link("Herbert")', 'true'],
    ['author == file("Herbert")', 'true'],
    ['authors.contains(file("Herbert.md"))', 'true'],
    ['author.asFile().properties.born', '1920'],
    ['tasks.map(value.asFile().properties.hours).reduce(acc + value, 0)', '5'],
    ['link("https://example.org", "Seite")', 'Seite'],
    ['file.asLink("Buch")', 'Buch'],
  ])('%s', (source, expected) => {
    expect(bases.text(source, dune)).toBe(expected);
  });

  it('findet Backlinks und `this`', () => {
    expect(bases.text('file.backlinks.length', 'Herbert.md')).toBe('1');
    expect(bases.text('this.file.name', 'Herbert.md', dune)).toBe('Dune.md');
    expect(bases.text('this.price', 'Herbert.md', dune)).toBe('12.5');
    expect(bases.text('file.hasLink(this.file)', dune, 'Herbert.md')).toBe('true');
    expect(bases.text('author == this', dune, 'Herbert.md')).toBe('true');
  });

  it('bleibt bei fehlenden Eigenschaften leer, statt zu scheitern', () => {
    expect(bases.text('missing.toFixed(2)', dune)).toBe('');
    expect(bases.text('missing + 1', dune)).toBe('');
    expect(bases.text('"x" + missing', dune)).toBe('x');
    expect(bases.text('missing.contains("a")', dune)).toBe('false');
    expect(bases.text('missing.isEmpty()', dune)).toBe('true');
    expect(bases.text('missing > 1', dune)).toBe('false');
    expect(bases.text('missing.map(value).length', dune)).toBe('0');
  });

  it.each([
    'unbekannt()',
    '"a".unbekannt()',
    '"a" * 2',
    'file.unbekannt',
    '1 +',
    '"offen',
    '"x".repeat(1000000000)',
    `${'('.repeat(500)}1${')'.repeat(500)}`,
    `${'!'.repeat(500)}1`,
  ])('meldet %s als Fehlerwert', (source) => {
    expect(bases.formula(source, dune)).toBeInstanceOf(BasesError);
  });

  it('führt keinen JavaScript-Code aus', () => {
    expect(bases.text('constructor.constructor', dune)).toBe('');
    expect(bases.text('file.properties.__proto__', dune)).toBe('');
    expect(bases.formula('"a".constructor("x")', dune)).toBeInstanceOf(BasesError);
    expect(bases.formula('hasOwnProperty("x")', dune)).toBeInstanceOf(BasesError);
  });
});

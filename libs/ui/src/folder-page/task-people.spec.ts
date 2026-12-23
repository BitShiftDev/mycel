import { taskText, type OpenTask } from './open-tasks';
import {
  countPeople,
  matchesFilter,
  parseFilter,
  peopleIn,
  personOf,
  storeFilter,
  textParts,
  togglePerson,
} from './task-people';

const names = (line: string) => peopleIn(line).map(({ name }) => name);
const task = (text: string) => ({ text, people: peopleIn(text) }) as unknown as OpenTask;

describe('peopleIn', () => {
  it('erkennt Namen hinter @, auch als Link', () => {
    expect(names('- [ ] Angebot senden @Anna bis 24.12.2026')).toEqual(['Anna']);
    expect(names('- [ ] @jörg.müller und (@Anna-Lena): Server prüfen')).toEqual([
      'jörg.müller',
      'Anna-Lena',
    ]);
    expect(names('- [ ] Texte @[[Personen/Anna Berger|Anna]], [[@Ben Ott]]')).toEqual([
      'Anna Berger',
      'Ben Ott',
    ]);
    expect(names('- [ ] @Anna fragt @anna.')).toEqual(['Anna']);
  });

  it('übergeht Adressen, Pakete, Zitate, Code und Angaben anderer Programme', () => {
    expect(names('- [ ] Mail an info@firma.de')).toEqual([]);
    expect(names('- [ ] @angular/core aktualisieren')).toEqual([]);
    expect(names('- [ ] Quelle [@meier2020] lesen')).toEqual([]);
    expect(names('- [ ] `@Override` ergänzen @due(2026-12-24)')).toEqual([]);
  });
});

describe('togglePerson', () => {
  const anna = personOf('Anna');
  const berger = personOf('Anna Berger');

  it('trägt am Ende ein, aber vor Angaben, die dort stehen müssen', () => {
    expect(togglePerson('- [ ] Senden', anna)).toBe('- [ ] Senden @Anna');
    expect(togglePerson('- [ ] Senden 📅 2026-12-24', berger)).toBe(
      '- [ ] Senden @[[Anna Berger]] 📅 2026-12-24',
    );
    expect(togglePerson('- [ ] Senden ^t1\n  mehr', anna)).toBe('- [ ] Senden @Anna ^t1\n  mehr');
    expect(togglePerson('- [ ] Senden @Ben', anna)).toBe('- [ ] Senden @Ben @Anna');
  });

  it('trägt aus und lässt andere stehen', () => {
    expect(togglePerson('- [ ] Senden @anna bis 24.12.2026', anna)).toBe(
      '- [ ] Senden bis 24.12.2026',
    );
    expect(togglePerson('- [ ] Senden @[[Anna Berger|Anna]] @Anna', berger)).toBe(
      '- [ ] Senden @Anna',
    );
    expect(togglePerson('- [ ] `@Anna` ersetzen @Anna', anna)).toBe('- [ ] `@Anna` ersetzen');
  });
});

describe('Auswahl der Person', () => {
  it('zählt je Person und filtert', () => {
    const tasks = [task('a @Ben @Anna'), task('b @anna'), task('c')];
    expect(countPeople(tasks).map(({ person, count }) => [person.name, count])).toEqual([
      ['Anna', 2],
      ['Ben', 1],
    ]);
    const shown = (value: string) =>
      tasks.filter((each) => matchesFilter(each, parseFilter(value))).map(({ text }) => text);
    expect(shown('')).toHaveLength(3);
    expect(shown('@Anna')).toEqual(['a @Ben @Anna', 'b @anna']);
    expect(shown('nobody')).toEqual(['c']);
  });

  it('übersteht das Speichern', () => {
    for (const filter of [null, 'nobody', personOf('nobody'), personOf('Anna Berger')] as const) {
      expect(parseFilter(storeFilter(filter))).toEqual(filter);
    }
    expect(parseFilter({ alt: true })).toBeNull();
  });
});

describe('textParts', () => {
  it('hebt Zuständige hervor', () => {
    const { text, people } = task('Mit @Ben klären (@Anna)');
    expect(textParts(text, people)).toEqual([
      { text: 'Mit ', isPerson: false },
      { text: '@Ben', isPerson: true },
      { text: ' klären (', isPerson: false },
      { text: '@Anna', isPerson: true },
      { text: ')', isPerson: false },
    ]);
  });

  it('zeigt Personen aus einem Ordner nur mit Namen und hebt auch den Anzeigetext hervor', () => {
    const shown = (item: string) =>
      textParts(taskText(item), peopleIn(item)).map(({ text, isPerson }) =>
        isPerson ? `[${text}]` : text,
      );
    expect(shown('- [ ] Senden @[[Personen/Anna Berger]] bis morgen')).toEqual([
      'Senden ',
      '[@Anna Berger]',
      ' bis morgen',
    ]);
    expect(shown('- [ ] @[[Personen/Anna Berger|Anna]]: Texte')).toEqual(['[@Anna]', ': Texte']);
    expect(shown('- [ ] Mit [[@Ben Ott|Ben]]')).toEqual(['Mit ', '[@Ben]']);
    expect(shown('- [ ] `@[[a/b]]` und [[Personen/Anna Berger]]')).toEqual([
      '@a/b und Personen/Anna Berger',
    ]);
  });
});

import { loadLanguage, PROFILE_TEMPLATES, useProfile, type Profile } from '@mycel/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { groupKey, assignmentFor } from '../calendar/subject-rules';
import { readSubject } from '../calendar/subjects';
import {
  assignInLessonNote,
  createLessonNote,
  parseLessonNote,
  setLessonDates,
} from './lesson-note';
import { buildLessonPlan } from './lesson-plan';
import type { MaterialKind } from './material-kinds';
import { isMaterialFolder, readMaterialName, topicOf, type MaterialFile } from './material-name';
import { newNotePlace } from './new-note-name';

afterEach(() => loadLanguage('de'));

const { study, work, blank } = PROFILE_TEMPLATES;

const sites: Profile = {
  ...work,
  id: 'baustellen',
  terms: {
    area: ['Baustelle', 'Baustellen'],
    meeting: ['Begehung', 'Begehungen'],
    deadline: ['Abnahme', 'Abnahmen'],
    script: 'Bauplan',
    notes: 'Bericht',
    summary: 'Überblick',
    exercise: 'Mangel',
  },
};
/** Dasselbe Profil, nachdem jemand fast alles umbenannt hat. */
const renamed: Profile = {
  ...sites,
  terms: {
    ...sites.terms,
    meeting: ['Rundgang', 'Rundgänge'],
    deadline: ['Letzte Übergabe', 'Letzte Übergaben'],
    script: 'Zeichnung',
    notes: 'Vermerk',
  },
};

function file(path: string): MaterialFile {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dot = name.lastIndexOf('.');
  return { path, basename: name.slice(0, dot), extension: name.slice(dot + 1), folders: parts };
}

const assign = (text: string, kind: MaterialKind, link: string) =>
  assignInLessonNote(text, { number: 1, kind }, link, () => false);
const setExam = (text: string, exam = '2027-02-11') => setLessonDates(text, { rows: [], exam });

describe('Notiz mit Terminen und eigenen Begriffen', () => {
  const written = () =>
    (['script', 'notes', 'summary', 'exercise'] as const).reduce(
      (text, kind) => assign(text, kind, `${kind} 1`),
      setExam(createLessonNote([])),
    );
  const content = {
    exam: '2027-02-11',
    rows: [
      {
        number: 1,
        date: null,
        topic: '',
        links: {
          script: ['script 1'],
          notes: ['notes 1'],
          summary: ['summary 1'],
          exercise: ['exercise 1'],
        },
      },
    ],
  };

  it('schreibt die Begriffe des Profils und liest sie wieder', async () => {
    for (const language of ['de', 'en'] as const) {
      await loadLanguage(language);
      await useProfile(sites);
      const text = written();
      expect(text).toMatch(/^---\nabnahme: 2027-02-11\n---\n/);
      expect(text).toContain('| Bauplan | Bericht | Überblick | Mangel |');
      expect(parseLessonNote(text)).toEqual(content);
    }
  });

  it('erkennt sie nach dem Umbenennen und schreibt mit den alten Wörtern weiter', async () => {
    await useProfile(sites);
    const text = written();
    const short = assign(setExam(createLessonNote([])), 'notes', 'A');

    await useProfile(renamed, [sites]);
    expect(parseLessonNote(text)).toEqual(content);
    expect(setExam(text, '2027-03-01')).toBe(text.replace('2027-02-11', '2027-03-01'));
    expect(assign(short, 'script', 'B')).toContain('| Bericht | Bauplan |');
    const fresh = assign(setExam(createLessonNote([])), 'notes', 'A');
    expect(fresh).toContain('letzte-übergabe: 2027-02-11');
    expect(fresh).toContain('| Vermerk |');
    expect(parseLessonNote(fresh)).toMatchObject({
      exam: '2027-02-11',
      rows: [{ links: { notes: ['A'] } }],
    });
  });

  it('erkennt auch, was aus einem anderen oder gelöschten Profil stammt', async () => {
    await useProfile(sites);
    const text = written();
    for (const profile of [study, work]) {
      await useProfile(profile, [sites]);
      expect(parseLessonNote(text)).toEqual(content);
      expect(setExam(createLessonNote([]))).toContain(profile === study ? 'klausur:' : 'frist:');
    }
    await useProfile(work);
    expect(parseLessonNote(text)).toMatchObject({ exam: null, rows: [{ links: { notes: [] } }] });
  });

  it('entscheidet nach der ganzen Tabelle, wenn ein Wort die Bedeutung wechselt', async () => {
    const swapped: Profile = {
      ...sites,
      terms: { ...sites.terms, script: 'Bericht', notes: 'Notat', summary: 'Kurzfassung' },
    };
    await useProfile(sites);
    const before = written();
    await useProfile(swapped, [sites]);
    expect(parseLessonNote(before)).toEqual(content);
    const after = written();
    expect(after).toContain('| Bericht | Notat | Kurzfassung | Mangel |');
    expect(parseLessonNote(after)).toEqual(content);
  });

  it('liest, was „Leer“ geschrieben hat, in jeder Sprache und nach dem Wechsel', async () => {
    const texts: string[] = [];
    for (const [language, exam, columns] of [
      ['de', 'stichtag', 'Material | Notizen | Zusammenfassung | Aufgabe'],
      ['en', 'deadline', 'Material | Notes | Summary | Task'],
    ] as const) {
      await loadLanguage(language);
      await useProfile(blank);
      const text = written();
      expect(text).toContain(`${exam}: 2027-02-11`);
      expect(text).toContain(`| ${columns} |`);
      texts.push(text);
    }
    for (const language of ['de', 'en'] as const) {
      await loadLanguage(language);
      for (const profile of [blank, study, work, { ...blank, id: 'verein', terms: {} }]) {
        await useProfile(profile, [blank]);
        for (const text of texts) expect(parseLessonNote(text)).toEqual(content);
      }
    }
  });

  it('gibt Tabellen aus der Zeit vor „Leer“ keine neue Bedeutung', async () => {
    const text =
      '| Termin | Thema | Notizen | Material |\n| --- | --- | --- | --- |\n| 1 | A | | [[M]] |\n';
    for (const profile of [study, work]) {
      await useProfile(profile);
      expect(parseLessonNote(text).rows[0]!.links.script).toEqual([]);
    }
  });

  it('liest auch Begriffe mit einem Unterstrich', async () => {
    await useProfile({ ...sites, terms: { notes: 'Mess_Wert' } });
    const text = assign(assign(createLessonNote([]), 'notes', 'A'), 'notes', 'B');
    expect(parseLessonNote(text).rows[0]!.links.notes).toEqual(['A', 'B']);
  });

  it('nimmt für alles ohne eigenen Begriff das Wort der Vorlage', async () => {
    await useProfile({ ...sites, terms: { notes: 'Bericht' } });
    const text = assign(assign(setExam(createLessonNote([])), 'notes', 'A'), 'script', 'B');
    expect(text).toContain('frist: 2027-02-11');
    expect(text).toContain('| Bericht | Präsentation |');
  });
});

describe('Eigene Spalten', () => {
  const invoice = 'own:c1' as const;
  const billed: Profile = { ...work, id: 'baustellen', columns: { c1: 'Rechnung', c2: 'Foto' } };
  const table = [
    '---',
    'frist: 2027-02-11',
    '---',
    '# Termine',
    '',
    'Text davor',
    '',
    '| Termin | Rechnung | Datum | Ort | Protokoll |',
    '| --- | :-: | --- | --- | --- |',
    '| 1 | [[R 1.pdf]], [[R 2.pdf\\|zwei]] | 04.09.2026 | A \\| B | [[P 1]] |',
    '| 2 | offen | | C | |',
    '',
    'Text danach',
  ].join('\n');
  const isLink = (wanted: string) => (link: string) => link === wanted;

  it('liest „Rechnung“ und schreibt die Tabelle ohne Verlust', async () => {
    await useProfile(billed);
    const { rows } = parseLessonNote(table);
    expect(rows.map(({ links }) => links[invoice])).toEqual([['R 1.pdf', 'R 2.pdf'], []]);
    expect(rows[0]!.links.notes).toEqual(['P 1']);
    expect(rows[0]!.links).not.toHaveProperty(['own:c2']);

    const added = assignInLessonNote(
      table,
      { number: 2, kind: invoice },
      'R 3.pdf',
      isLink('R 3.pdf'),
    );
    expect(added).toBe(
      table
        .replace('| 2 | offen |', '| 2 | offen, [[R 3.pdf]] |')
        .replace('| | C | |', '|  | C |  |'),
    );
    expect(parseLessonNote(added).rows[1]!.links[invoice]).toEqual(['R 3.pdf']);
    // Zurücknehmen und in eine andere Spalte legen räumt auch die eigene auf.
    const removed = assignInLessonNote(added, null, '', isLink('R 3.pdf'));
    expect(removed).toBe(table.replace('| | C | |', '|  | C |  |'));
    const moved = assignInLessonNote(
      added,
      { number: 1, kind: 'notes' },
      'R 3.pdf',
      isLink('R 3.pdf'),
    );
    expect(parseLessonNote(moved).rows.map(({ links }) => [links[invoice], links.notes])).toEqual([
      [
        ['R 1.pdf', 'R 2.pdf'],
        ['P 1', 'R 3.pdf'],
      ],
      [[], []],
    ]);
    expect(setLessonDates(added, { rows: [{ number: 2, date: '2026-09-11' }], exam: null })).toBe(
      added.replace('[[R 3.pdf]] |  |', '[[R 3.pdf]] | 11.09.2026 |'),
    );
  });

  it('legt eine fehlende Spalte mit ihrem Namen an, in jeder Sprache', async () => {
    for (const language of ['de', 'en'] as const) {
      await loadLanguage(language);
      await useProfile(billed);
      const text = assign(assign(createLessonNote([]), invoice, 'A'), 'own:c2', 'B');
      expect(text).toContain('| Rechnung | Foto |');
      expect(parseLessonNote(text).rows[0]!.links).toMatchObject({
        [invoice]: ['A'],
        'own:c2': ['B'],
      });
    }
  });

  it('erkennt sie nach dem Umbenennen und in anderen Profilen', async () => {
    const text = '| Termin | Rechnungen |\n| --- | --- |\n| 1 | [[A]] |\n';
    const read = () => parseLessonNote(text).rows[0]!.links;
    await useProfile({ ...billed, columns: { c1: 'Beleg' } }, [billed]);
    expect(read()).toMatchObject({ [invoice]: ['A'] });
    expect(assign(text, invoice, 'B')).toContain('| 1 | [[A]], [[B]] |');
    await useProfile(study, [billed]);
    expect(read()).toMatchObject({ [invoice]: ['A'] });
    // Ein anderes Profil hat für denselben Namen einen anderen Schlüssel.
    await useProfile({ ...sites, id: 'neu', columns: { x: 'Rechnung' } }, [billed]);
    expect(read()).toMatchObject({ 'own:x': ['A'] });
    await useProfile(study);
    expect(Object.keys(read())).toEqual(['script', 'notes', 'summary', 'exercise']);
  });

  it('geht im Zweifel nach der Bedeutung, die das Wort heute hat', async () => {
    const text = '| Termin | Rechnung |\n| --- | --- |\n| 1 | [[A]] |\n';
    await useProfile({ ...work, id: 'baustellen', terms: { notes: 'Rechnung' } }, [billed]);
    expect(parseLessonNote(text).rows[0]!.links.notes).toEqual(['A']);
    expect(readMaterialName(file('Rechnung 3.md')).kind).toBe('notes');
  });

  it('erkennt sie an Dateinamen und Ordnern, solange das Profil sie hat', async () => {
    await useProfile({ ...billed, columns: { c1: 'Beleg' } }, [billed]);
    for (const path of ['Beleg 3 Keller.pdf', 'Rechnung 3.pdf', 'Rechnungen/Keller 3.pdf']) {
      expect(readMaterialName(file(path)), path).toMatchObject({ kind: invoice, number: 3 });
    }
    expect(readMaterialName(file('Protokoll 3.md')).kind).toBe('notes');
    expect(topicOf('Beleg 3 Keller', 'Rathaus')).toBe('Keller');
    expect(isMaterialFolder('Belege')).toBe(true);
    for (const path of ['Foto 3.pdf', 'Fotos/3.pdf']) {
      expect(readMaterialName(file(path)).kind, path).toBeNull();
    }
    await useProfile(study, [billed]);
    expect(readMaterialName(file('Rechnung 3.pdf')).kind).toBeNull();
    // Eine frühere Fassung ohne brauchbaren Namen sagt nichts.
    await useProfile(billed, [{ ...billed, columns: { c1: '' } }]);
    expect(readMaterialName(file('Keller.pdf')).kind).toBeNull();
  });

  it('ordnet Dateien darin Terminen zu und zählt, was fehlt', async () => {
    const plan = () =>
      buildLessonPlan({
        folderName: 'Rathaus',
        files: ['Scan.pdf', 'Rechnung 2.pdf', 'Protokoll 1.md'].map(file),
        note: parseLessonNote(
          '| Termin | Datum | Rechnung |\n| --- | --- | --- |\n| 1 | 2026-09-04 | [[Scan.pdf]] |\n| 3 | 2026-09-05 | |\n',
        ),
        resolve: (link) => link,
        today: '2026-11-10',
      })!;
    await useProfile(billed);
    const { lessons, usedKinds, missing, others } = plan();
    expect(lessons.map(({ files }) => files[invoice]?.map(({ path }) => path) ?? [])).toEqual([
      ['Scan.pdf'],
      ['Rechnung 2.pdf'],
      [],
    ]);
    expect([...usedKinds]).toEqual(['notes', invoice]);
    expect(missing).toBe(3);
    expect(others).toEqual([]);
    // Ohne die Spalte im Profil verschwindet nichts, die Dateien stehen wieder für sich.
    await useProfile(work, [billed]);
    expect(plan().others.map(({ path }) => path)).toEqual(['Rechnung 2.pdf', 'Scan.pdf']);
  });

  it('bleiben ausgeblendet lesbar, und ihre Dateien stehen unter den weiteren', async () => {
    const hidden = { [invoice]: true, exercise: true } as const;
    await useProfile({ ...billed, hidden });
    expect(parseLessonNote(table).rows[0]!.links[invoice]).toEqual(['R 1.pdf', 'R 2.pdf']);
    // Umordnen räumt den Eintrag auch dort heraus.
    const notes = { number: 1, kind: 'notes' } as const;
    const moved = assignInLessonNote(table, notes, 'R 2.pdf', isLink('R 2.pdf'));
    expect(parseLessonNote(moved).rows[0]!.links).toMatchObject({
      [invoice]: ['R 1.pdf'],
      notes: ['P 1', 'R 2.pdf'],
    });

    const note = [
      '| Termin | Datum | Rechnung | Protokoll |',
      '| --- | --- | --- | --- |',
      '| 1 | 2026-09-04 | [[Belege/R 1.pdf]] | [[P 1.md]] |',
      '| 2 | 2026-09-05 | | |',
    ].join('\n');
    const { lessons, others, unplaced, usedKinds, expected, missing } = buildLessonPlan({
      folderName: 'Rathaus',
      files: ['Belege/R 1.pdf', 'P 1.md', 'Aufgaben/Blatt 2.pdf', 'Aufgaben/Lose.pdf'].map(file),
      note: parseLessonNote(note),
      resolve: (link) => link,
      today: '2026-11-10',
    })!;
    expect(others.map(({ path }) => path)).toEqual([
      'Aufgaben/Blatt 2.pdf',
      'Aufgaben/Lose.pdf',
      'Belege/R 1.pdf',
    ]);
    // Zum selben Termin gehören sie weiter, etwa auf der Karte.
    expect(lessons[0]!.files[invoice]).toHaveLength(1);
    expect(unplaced).toEqual([]);
    expect([[...usedKinds], expected, missing]).toEqual([['notes'], 2, 1]);
  });
});

describe('Dateinamen mit eigenen Begriffen', () => {
  const cases: readonly (readonly [string, MaterialKind | null, number | null])[] = [
    ['Bericht 3 Keller.md', 'notes', 3],
    ['Berichte/Keller.md', 'notes', null],
    ['Tagesbericht 4.md', 'notes', 4],
    ['Aufgabenbericht 5.md', 'notes', 5],
    ['Zusammenfassung Bericht 3.md', 'summary', 3],
    ['Ueberblick 2.md', 'summary', 2],
    ['Mängel/Fenster.md', 'exercise', null],
    ['Rathaus_04_Bauplan.pdf', 'script', 4],
    ['Rathaus 7 Bericht.md', 'notes', 7],
    ['3. Begehung 12.11.2026.md', 'notes', 3],
    ['Rathaus 3. Begehung.pdf', 'script', 3],
    ['Begehungen/Begehung 6.md', 'notes', 6],
    ['Besprechung 3 Budget.md', 'notes', 3],
    ['Berichtsheft.md', null, null],
  ];

  it('erkennt sie, auch nach dem Umbenennen', async () => {
    for (const [profile, others] of [
      [sites, []],
      [renamed, [sites]],
    ] as const) {
      await useProfile(profile, others);
      for (const [path, kind, number] of cases) {
        expect(readMaterialName(file(path)), path).toMatchObject({ kind, number });
      }
      expect(topicOf('Begehung 3 Keller', 'Rathaus')).toBe('Keller');
      expect(topicOf('Rathaus_04_Bauplan', 'Rathaus')).toBe('');
      expect(isMaterialFolder('Begehungen')).toBe(true);
    }
    expect(readMaterialName(file('Rundgänge/Vermerk 3.md'))).toMatchObject({
      kind: 'notes',
      number: 3,
    });
  });

  it('kennt in „Leer“ dessen Wörter und die üblichen', async () => {
    for (const language of ['de', 'en'] as const) {
      await loadLanguage(language);
      await useProfile(blank);
      for (const [path, kind, number] of [
        ['Notizen 3 Garten.md', 'notes', 3],
        ['Material 4.pdf', 'script', 4],
        ['Skript 5.pdf', 'script', 5],
        ['Treffen 6 Garten.md', 'notes', 6],
        ['Protokoll 7 Garten.md', 'notes', 7],
        ['Garten.md', null, null],
      ] as const) {
        expect(readMaterialName(file(path)), path).toMatchObject({ kind, number });
      }
      expect(topicOf('Treffen 6 Garten', 'Verein')).toBe('Garten');
    }
  });

  it('liest in anderen Profilen nur, was Mycel selbst so nennt', async () => {
    await useProfile(study, [sites]);
    expect(readMaterialName(file('Bericht 3 Keller.md'))).toMatchObject({
      kind: 'notes',
      number: 3,
    });
    expect(topicOf('Bericht 3 Keller', 'Rathaus')).toBe('Keller');
    for (const path of ['Tagesbericht.md', 'Berichte/Keller.md', 'Begehung Keller.md']) {
      expect(readMaterialName(file(path)).kind, path).toBeNull();
    }
    expect(topicOf('Vorlesung 5 Berichte', 'Rathaus')).toBe('Berichte');
  });

  it('kommt mit Sonderzeichen in Begriffen zurecht', async () => {
    await useProfile({
      ...sites,
      terms: { notes: 'Info (kurz)', script: 'C++ Plan', summary: ' ' },
    });
    expect(readMaterialName(file('C++ Plan 2.pdf'))).toMatchObject({ kind: 'script', number: 2 });
    expect(readMaterialName(file('Rathaus.md')).kind).toBeNull();
    const text = assign(createLessonNote([]), 'notes', 'A');
    expect(parseLessonNote(text).rows[0]!.links.notes).toEqual(['A']);
  });

  it('benennt neue Notizen danach und führt vorhandene Namen fort', async () => {
    const note = '| Termin | Thema |\n| --- | --- |\n| 1 | Start |\n| 2 | Keller |\n';
    const nameAmong = (paths: readonly string[]) => {
      const plan = buildLessonPlan({
        folderName: 'Rathaus',
        files: paths.map(file),
        note: parseLessonNote(note),
        resolve: () => null,
        today: '2026-11-10',
      })!;
      return newNotePlace(plan, plan.lessons[1]!, 'notes', []).name;
    };
    await useProfile(sites);
    expect(nameAmong([])).toBe('Bericht 2 Keller');
    expect(nameAmong(['Protokoll 1 Start.md'])).toBe('Protokoll 2 Keller');
    await useProfile(renamed, [sites]);
    expect(nameAmong([])).toBe('Vermerk 2 Keller');
    expect(nameAmong(['Bericht 1 Start.md'])).toBe('Bericht 2 Keller');
    await useProfile(study, [sites]);
    expect(nameAmong(['Bericht 1 Start.md'])).toBe('Bericht 2 Keller');
  });
});

describe('Kalendertitel mit eigenen Begriffen', () => {
  const read = (title: string, description = '') => {
    const { subject, kind } = readSubject({ title, description });
    return [subject, kind];
  };

  it('trennt sie von der Baustelle, auch nach dem Umbenennen', async () => {
    for (const [profile, others] of [
      [sites, []],
      [renamed, [sites]],
    ] as const) {
      await useProfile(profile, others);
      expect(read('Begehung Rathaus')).toEqual(['Rathaus', 'lesson']);
      expect(read('Rathaus (Begehungen)')).toEqual(['Rathaus', 'lesson']);
      expect(read('Abnahme: Rathaus')).toEqual(['Rathaus', 'exam']);
      expect(read('Rathaus Teilabnahme')).toEqual(['Rathaus', 'exam']);
      expect(read('Rathaus', 'Herr Kran\nAbnahme')).toEqual(['Rathaus', 'exam']);
      expect(read('Besprechung zum Rathaus')).toEqual(['Rathaus', 'lesson']);
      expect(read('Rathaus Abgabe')).toEqual(['Rathaus', 'submission']);
    }
    expect(read('Rundgänge Rathaus')).toEqual(['Rathaus', 'lesson']);
    expect(read('Rathaus – letzte Übergabe')).toEqual(['Rathaus', 'exam']);
  });

  it('kennt in „Leer“ dessen Wörter', async () => {
    await useProfile(blank);
    expect(read('Treffen Verein')).toEqual(['Verein', 'lesson']);
    expect(read('Verein: Stichtag')).toEqual(['Verein', 'exam']);
  });

  it('gibt dem eigenen Begriff den Vorrang vor der üblichen Bedeutung', async () => {
    await useProfile({
      ...study,
      id: 'pruefstelle',
      terms: { meeting: ['Prüfung', 'Prüfungen'], deadline: ['Abgabe', 'Abgaben'] },
    });
    expect(read('Prüfung Aufzug', 'Prüfung')).toEqual(['Aufzug', 'lesson']);
    expect(read('Aufzug Abgabe')).toEqual(['Aufzug', 'exam']);
  });

  it('behält Zuordnungen, wenn ein Profil dazukommt oder umbenannt wird', async () => {
    const events = ['Begehung Rathaus', 'Rundgang Rathaus'].map((title) => ({
      title,
      description: '',
    }));
    for (const event of events) {
      await useProfile(work);
      const assignments = new Map([[groupKey(event), 'Rathaus']]);
      await useProfile(sites);
      expect(assignmentFor(assignments, event)).toBe('Rathaus');
      await useProfile(renamed, [sites]);
      expect(assignmentFor(assignments, event)).toBe('Rathaus');
    }
  });
});

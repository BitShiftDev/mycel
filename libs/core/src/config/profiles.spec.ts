import { loadLanguage, PROFILE_TEMPLATES } from '@mycel/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { formerToJson, profilesFromJson, termProblems, type OwnProfile } from './profiles';
import { checkProfile, profileFromFile, profileToFile, profileToJson } from './profile-draft';

const { study, work, blank } = PROFILE_TEMPLATES;

const sites = {
  name: 'Baustellen',
  template: 'work',
  terms: {
    area: ['Baustelle', 'Baustellen'],
    meeting: ['Begehung', 'Begehungen'],
    deadline: ['Abnahme', 'Abnahmen'],
  },
  features: { allEventsToday: false },
};

afterEach(() => loadLanguage('de'));

describe('profilesFromJson', () => {
  /** Die Schlüssel mit Fehlern eines einzelnen Profils. */
  const problemsOf = (value: unknown, id = 'eigenes') =>
    profilesFromJson({ profiles: { [id]: value } }).rejected.flatMap(({ problems }) =>
      problems.map(({ field }) => field),
    );

  it('ergänzt ein eigenes Profil aus seiner Vorlage', () => {
    const { own, rejected } = profilesFromJson({ profiles: { baustellen: sites } });
    expect(rejected).toEqual([]);
    expect(own).toEqual([
      {
        name: 'Baustellen',
        profile: {
          ...work,
          id: 'baustellen',
          terms: sites.terms,
          features: { ...work.features, allEventsToday: false },
        },
      },
    ]);
  });

  it('nimmt schon Name und Vorlage und übergeht, was eine neuere Version dazuschreibt', () => {
    const { own } = profilesFromJson({
      profiles: {
        a: { name: ' Verein ', template: 'blank', recognizesMeetings: true, views: ['x'] },
        b: { name: 'B', template: 'study', terms: { room: 'Raum' }, features: { rooms: 'x' } },
      },
    });
    expect(own).toEqual([
      { name: 'Verein', profile: { ...blank, id: 'a', terms: {}, recognizesMeetings: true } },
      { name: 'B', profile: { ...study, id: 'b', terms: {} } },
    ]);
  });

  it('kommt mit einer leeren oder kaputten Datei zurecht', () => {
    const nothing = { own: [], rejected: [], former: [] };
    expect(profilesFromJson({})).toEqual(nothing);
    expect(profilesFromJson({ profiles: [], former: 'x' })).toEqual(nothing);
    expect(profilesFromJson({ profiles: null, former: { a: null, b: {} } })).toEqual(nothing);
  });

  it('lehnt Einträge ohne Namen oder Vorlage und die Kennungen der Vorlagen ab', () => {
    expect(problemsOf('x')).toEqual(['id']);
    expect(problemsOf({})).toEqual(['name', 'template']);
    expect(problemsOf({ name: ' ', template: 'home' })).toEqual(['name', 'template']);
    for (const id of ['study', 'work', 'blank']) expect(problemsOf(sites, id)).toEqual(['id']);
  });

  it('lehnt Schalter ab, die weder an noch aus sind', () => {
    const features = { assignees: 'nein', studyPlan: true };
    expect(problemsOf({ ...sites, features, recognizesMeetings: 1 })).toEqual([
      'assignees',
      'recognizesMeetings',
    ]);
  });

  it('nennt Namen und Gründe eines abgelehnten Profils', () => {
    const terms = { ...sites.terms, notes: 'Bau/Bericht' };
    expect(
      profilesFromJson({ profiles: { a: { ...sites, terms }, b: {}, c: sites } }),
    ).toMatchObject({
      own: [{ profile: { id: 'c' } }],
      rejected: [
        {
          id: 'a',
          name: 'Baustellen',
          draft: { name: 'Baustellen', profile: { id: 'a', terms } },
          problems: [{ field: 'notes', message: '„/“ ist in Begriffen nicht erlaubt.' }],
        },
        { id: 'b', name: 'b', draft: null },
      ],
    });
  });

  it('lehnt Begriffe in falscher Form ab', () => {
    const terms = { area: 'Baustelle', meeting: ['Begehung'], deadline: ['a', 'b', 'c'], notes: 3 };
    expect(problemsOf({ ...sites, terms })).toEqual(['area', 'meeting', 'deadline', 'notes']);
  });
});

describe('profileToJson', () => {
  const own = (json: object): OwnProfile => profilesFromJson({ profiles: { a: json } }).own[0]!;

  it('schreibt nur, was von der Vorlage abweicht', async () => {
    expect(profileToJson(own(sites))).toEqual(sites);
    const same = {
      name: 'A',
      template: 'work',
      terms: { area: ['Projekt', 'Projekte'], notes: 'Protokoll', script: 'Plan' },
      features: { assignees: true },
      recognizesMeetings: true,
    };
    expect(profileToJson(own(same))).toEqual({
      name: 'A',
      template: 'work',
      terms: { script: 'Plan' },
    });
    // In einer anderen Sprache ist es ein eigenes Wort.
    await loadLanguage('en');
    expect(profileToJson(own(same))['terms']).toEqual(same.terms);
  });

  it('behält, was eine neuere Version dazugeschrieben hat, und nimmt Altes zurück', () => {
    const stored = {
      ...sites,
      terms: { ...sites.terms, room: 'Raum' },
      features: { allEventsToday: false, rooms: true },
      recognizesMeetings: false,
      views: ['x'],
    };
    const next = { name: 'B', profile: { ...work, id: 'a', terms: {} } };
    expect(profileToJson(next, stored)).toEqual({
      name: 'B',
      template: 'work',
      terms: { room: 'Raum' },
      features: { rooms: true },
      views: ['x'],
    });
  });
});

describe('eigene Spalten', () => {
  const columns = { c1: 'Rechnung', c2: 'Foto' };
  const read = (json: object) => profilesFromJson({ profiles: { a: json } });
  const problemsOf = (json: object) =>
    read({ ...sites, ...json }).rejected.flatMap(({ problems }) =>
      problems.map(({ field }) => field),
    );

  it('kommen aus der Datei und stehen danach wieder darin', () => {
    const [own] = read({ ...sites, columns }).own;
    expect(own!.profile.columns).toEqual(columns);
    expect(profileToJson(own!)).toEqual({ ...sites, columns });
    expect(checkProfile(own!)).toMatchObject({ problems: [], profile: { columns } });
    // Der Entwurf gilt, nicht der bisherige Eintrag.
    const { columns: _, ...without } = own!.profile;
    expect(profileToJson({ name: 'A', profile: without }, { columns })).not.toHaveProperty(
      'columns',
    );
    expect(read({ ...sites, columns: {} }).own[0]!.profile).not.toHaveProperty('columns');
  });

  it('brauchen einen eigenen Namen, der in Dateinamen geht', () => {
    expect(problemsOf({ columns })).toEqual([]);
    expect(problemsOf({ columns: { c1: ' ', c2: 3, c3: 'a|b' } })).toEqual([
      'columns.c1',
      'columns.c2',
      'columns.c3',
    ]);
    expect(problemsOf({ columns: { c1: 'Rechnung', c2: 'Rechnungen' } })).toEqual(['columns.c2']);
    for (const name of ['Protokoll', 'Minutes', 'Datum', 'Topic']) {
      expect(problemsOf({ columns: { c1: name } }), name).toEqual(['columns.c1']);
    }
    expect(problemsOf({ columns, terms: { notes: 'Rechnung' } })).toEqual(['columns.c1']);
  });

  it('lassen sich ausblenden, auch die vier festen Arten', () => {
    const hidden = { exercise: true, 'own:c1': true } as const;
    const [own] = read({ ...sites, columns, hidden: { ...hidden, notes: false } }).own;
    expect(own!.profile.hidden).toEqual(hidden);
    expect(profileToJson(own!)).toEqual({ ...sites, columns, hidden });
    expect(checkProfile(own!).profile.hidden).toEqual(hidden);
    // Wer alles wieder einblendet, hat keinen Abschnitt mehr.
    const shown = { ...own!, profile: { ...own!.profile, hidden: {} } };
    expect(profileToJson(shown, { hidden })).not.toHaveProperty('hidden');
    expect(read({ ...sites, hidden: {} }).own[0]!.profile).not.toHaveProperty('hidden');
    expect(problemsOf({ hidden: { notes: 'ja' } })).toEqual(['hidden.notes']);
  });

  it('stehen auch in früheren Fassungen', () => {
    const profile = { ...work, id: 'a', terms: {}, columns };
    const former = { k1: formerToJson(profile) };
    expect(former.k1).toMatchObject({ profile: 'a', columns });
    expect(profilesFromJson({ former }).former).toEqual([profile]);
  });
});

describe('checkProfile', () => {
  it('prüft einen Entwurf so, wie Mycel ihn nach dem Speichern liest', () => {
    const terms = { notes: ' Bericht ', script: 'Tags/Alt' };
    const checked = checkProfile({ name: ' ', profile: { ...work, id: 'a', terms } });
    expect(checked.profile.terms).toEqual({ notes: 'Bericht', script: 'Tags/Alt' });
    expect(checked.problems.map(({ field }) => field)).toEqual(['name', 'script']);
  });
});

describe('profileFromFile', () => {
  it('liest ein weitergegebenes Profil mit neuer Kennung und behält, was es nicht kennt', () => {
    const entry = { ...sites, views: ['x'] };
    const imported = profileFromFile(profileToFile(entry))!;
    expect(imported.profile.id).toMatch(/^p[0-9a-f]{8}$/);
    expect(profileFromFile(profileToFile(entry))!.profile.id).not.toBe(imported.profile.id);
    expect(profileToJson(imported, imported.entry)).toEqual(entry);
  });

  it('lässt unpassende Begriffe zum Berichtigen stehen', () => {
    const imported = profileFromFile(profileToFile({ ...sites, terms: { notes: 'a/b' } }))!;
    expect(imported.profile.terms).toEqual({ notes: 'a/b' });
    expect(checkProfile(imported).problems.map(({ field }) => field)).toEqual(['notes']);
  });

  it('erkennt Dateien ohne Profil', () => {
    const others = ['', '{', 'null', '[]', '"work"', '{}', '{"name":"A","template":"home"}'];
    // Auch `.mycel/profile.json` selbst ist keine Datei zum Weitergeben.
    others.push(JSON.stringify({ profile: 'work', profiles: { a: sites } }));
    for (const text of others) expect(profileFromFile(text), text).toBeNull();
  });
});

describe('termProblems', () => {
  const fields = (...args: Parameters<typeof termProblems>) =>
    termProblems(...args).map(({ field }) => field);

  it('nimmt gewöhnliche Begriffe an', () => {
    expect(
      termProblems('work', {
        area: ['Baustelle', 'Baustellen'],
        deadline: ['Letzte Abnahme', 'Letzte Abnahmen'],
        script: 'C++ Plan (kurz)',
        notes: 'Bericht',
        exercise: 'Mangel',
      }),
    ).toEqual([]);
    expect(termProblems('study', { meeting: ['Treffen', 'Treffen'] })).toEqual([]);
  });

  it('lehnt leere und solche ab, die in Dateinamen nicht gehen', () => {
    for (const word of ['', '?', '–', 'a|b', 'a/b', 'a\nb', '.bericht', 'Con', 'a#b', '[[a']) {
      expect(fields('work', { notes: word }), word).toEqual(['notes']);
      expect(fields('work', { area: ['Baustelle', word] }), word).toEqual(['area']);
    }
    expect(termProblems('work', { notes: 'a\nb' })[0]!.message).toContain('„\\n“');
  });

  it('lehnt denselben Begriff für zwei Spalten ab, auch in der Mehrzahl', () => {
    expect(fields('work', { script: 'Bericht', notes: 'bericht' })).toEqual(['notes']);
    expect(fields('work', { script: 'Berichte', notes: 'Bericht' })).toEqual(['notes']);
    expect(fields('work', { script: 'Thema' })).toEqual(['script']);
  });

  it('vergleicht mit dem, was die Vorlage in jeder Sprache behält', () => {
    expect(fields('work', { script: 'Protokoll' })).toEqual(['script']);
    expect(fields('work', { script: 'Minutes' })).toEqual(['script']);
    expect(fields('study', { script: 'Protokoll' })).toEqual([]);
    // Getauscht geht: Die Vorlage behält davon nichts.
    expect(fields('work', { script: 'Protokoll', notes: 'Präsentation' })).toEqual([]);
  });

  it('lehnt einen Stichtag ab, dessen Eigenschaft schon etwas anderes bedeutet', () => {
    expect(termProblems('work', { deadline: ['Tags', 'Tags'] })).toEqual([
      {
        field: 'deadline',
        message: 'Die Eigenschaft „tags“, die daraus entsteht, ist schon vergeben.',
      },
    ]);
    expect(fields('work', { area: ['Tag', 'Tage'] })).toEqual([]);
  });
});

describe('frühere Fassungen', () => {
  it('kommen aus der Datei zurück, die neueste zuerst', () => {
    const first = { ...work, id: 'baustellen', terms: { notes: 'Bericht' } };
    const second = { ...work, id: 'baustellen', terms: { notes: 'Vermerk' } };
    const former = { k1: formerToJson(first), k2: formerToJson(second), k3: formerToJson(blank) };
    expect(former.k1).toEqual({
      profile: 'baustellen',
      template: 'work',
      terms: { notes: 'Bericht' },
    });
    expect(profilesFromJson({ former: JSON.parse(JSON.stringify(former)) }).former).toEqual([
      blank,
      second,
      first,
    ]);
  });

  it('behalten jeden brauchbaren Begriff und geben Vorlagen keine eigenen', () => {
    const terms = { area: ['Bau'], notes: 'Tags/Alt', summary: 7 };
    expect(
      profilesFromJson({
        former: {
          a: { profile: 'x', template: 'study', terms },
          b: { profile: 'work', template: 'work', terms },
          c: { profile: 'work', template: 'study', terms },
          d: { profile: 'x', template: 'home', terms },
        },
      }).former,
    ).toEqual([work, { ...study, id: 'x', terms: { notes: 'Tags/Alt' } }]);
  });
});

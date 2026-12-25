// @vitest-environment jsdom
import {
  profileFromFile,
  profilesFromJson,
  profileToFile,
  profileToJson,
  type ImportedProfile,
  type OwnProfile,
} from '@mycel/core';
import { loadProfileEditorTexts, PROFILE_TEMPLATES } from '@mycel/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileSettingTab, type ProfileControl } from './profile-tab';

const { study, work, blank } = PROFILE_TEMPLATES;

const sites: OwnProfile = {
  name: 'Baustellen',
  profile: {
    ...work,
    id: 'sites',
    terms: { area: ['Baustelle', 'Baustellen'], notes: 'Bericht' },
  },
};

let tab: ProfileSettingTab;
let profiles: Record<string, unknown>;
let changed: (() => void) | null;
let resume: (() => void) | null;
let saved: OwnProfile[];
let templates: OwnProfile[];
let fails: boolean;
/** Gibt dem Tab die Datei, die jemand im Dialog gewählt hat. */
let readFile: ((imported: ImportedProfile) => void) | null;

const control = {
  current: 'sites',
  stored: () => profilesFromJson({ profiles }),
  templates: () => templates,
  entry: (id) => profiles[id],
  templateEntry: (id) => `Vorlage ${id}`,
  onChange: (listener) => {
    changed = listener;
    return () => (changed = null);
  },
  choose: vi.fn(async () => undefined),
  save: vi.fn(async (own: OwnProfile, _isNew: boolean, onSaved: () => void, _source?: unknown) => {
    if (fails) return;
    saved.push(own);
    onSaved();
  }),
  remove: vi.fn(async () => undefined),
  saveTemplate: vi.fn(async () => undefined),
  removeTemplate: vi.fn(async () => {
    templates = [];
    changed!();
  }),
  exportFile: vi.fn(),
  importFile: vi.fn((onRead: (imported: ImportedProfile) => void) => {
    readFile = onRead;
  }),
  offerDraft: vi.fn((_name: string, run: () => void) => {
    resume = run;
  }),
  show: vi.fn(() => tab.display()),
} satisfies ProfileControl;

beforeEach(async () => {
  vi.clearAllMocks();
  profiles = { sites: profileToJson(sites) };
  templates = [];
  [changed, resume, readFile, saved, fails] = [null, null, null, [], false];
  tab = new ProfileSettingTab(
    document.createElement('div'),
    control,
    await loadProfileEditorTexts(),
  );
  document.body.replaceChildren(tab.containerEl);
  tab.display();
});

afterEach(() => tab.hide());

const labelOf = (el: Element) => el.getAttribute('aria-label') ?? el.textContent;
const labels = () => [...tab.containerEl.querySelectorAll('button')].map(labelOf);

function click(label: string): void {
  const found = [...tab.containerEl.querySelectorAll<HTMLElement>('button, [role="switch"]')].find(
    (el) => labelOf(el) === label,
  );
  if (!found) throw new Error(`„${label}“ fehlt.`);
  found.click();
}

function input(label: string): HTMLInputElement {
  const found = tab.containerEl.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!found) throw new Error(`Feld „${label}“ fehlt.`);
  return found;
}

function enter(label: string, value: string): void {
  input(label).value = value;
  input(label).dispatchEvent(new Event('input'));
}

const leave = (label: string, to: HTMLElement | null = null) =>
  input(label).dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }));

const problems = () =>
  [...tab.containerEl.querySelectorAll<HTMLElement>('.setting-item-error')]
    .filter(({ hidden }) => !hidden)
    .map(({ textContent }) => textContent);

const text = () => tab.containerEl.textContent;

describe('Liste der Profile', () => {
  it('zeigt Vorlagen und eigene und wählt ein anderes', () => {
    expect(labels()).toEqual([
      'Profil Studium verwenden',
      'Profil Arbeit verwenden',
      'Profil Leer verwenden',
      'Neues Profil',
      'Profil aus Datei importieren',
      'Profil Baustellen bearbeiten',
      'Profil Baustellen duplizieren',
      'Profil Baustellen als Vorlage sichern',
      'Profil Baustellen als Datei exportieren',
      'Profil Baustellen löschen',
    ]);
    expect(text()).toContain('Vorlage „Arbeit“. Wird gerade verwendet');
    click('Profil Studium verwenden');
    expect(control.choose).toHaveBeenCalledWith('study');
    click('Profil Baustellen als Vorlage sichern');
    expect(control.saveTemplate).toHaveBeenCalledWith('sites', 'Baustellen');
    click('Profil Baustellen als Datei exportieren');
    expect(control.exportFile).toHaveBeenCalledWith('sites', 'Baustellen');
    click('Profil Baustellen löschen');
    expect(control.remove).toHaveBeenCalledWith('sites', 'Baustellen');
  });

  it('sagt, was an einem Profil nicht geht, und lässt es berichtigen', () => {
    profiles = {
      a: { name: '<b>Bau</b>', template: 'work', terms: { notes: 'a/b' } },
      b: { name: 'Fremd', template: 'home' },
    };
    changed!();
    const [first] = tab.containerEl.querySelectorAll('.mycel-profile-rejected li');
    expect(first!.textContent).toBe('notes „/“ ist in Begriffen nicht erlaubt.');
    expect(labels().slice(5)).toEqual([
      'Profil <b>Bau</b> bearbeiten',
      'Profil <b>Bau</b> löschen',
      'Profil Fremd löschen',
    ]);
    click('Profil <b>Bau</b> bearbeiten');
    expect(input('Notizen').value).toBe('a/b');
    enter('Notizen', 'Bericht');
    click('Übernehmen');
    expect(saved[0]!.profile).toMatchObject({ id: 'a', terms: { notes: 'Bericht' } });
  });

  it('folgt Änderungen von außen, aber nicht mitten im Bearbeiten', () => {
    click('Profil Baustellen bearbeiten');
    profiles = {};
    changed!();
    expect(input('Name des Profils').value).toBe('Baustellen');
    click('Zurück zu den Profilen');
    expect(labels()).toHaveLength(5);
    expect(control.offerDraft).not.toHaveBeenCalled();
  });
});

describe('Editor für Profile', () => {
  it('legt eines aus einer Vorlage an und fragt zuerst nach ihr', () => {
    click('Neues Profil');
    click('Vorlage Leer auswählen');
    expect(document.activeElement).toBe(input('Name des Profils'));
    expect(input('Bereich, Mehrzahl').placeholder).toBe('Bereiche');
    enter('Name des Profils', ' Verein ');
    enter('Treffen, Einzahl', 'Probe');
    enter('Treffen, Mehrzahl', 'Proben');
    // Das Wort der Vorlage ist keine Abweichung.
    enter('Notizen', 'Notizen');
    click('Zuständige');
    click('Weitere Wörter erkennen');
    click('Übernehmen');
    const [{ name, profile }] = saved as [OwnProfile];
    expect(name).toBe('Verein');
    expect(profile).toEqual({
      ...blank,
      id: expect.stringMatching(/^p[0-9a-f]{8}$/),
      terms: { meeting: ['Probe', 'Proben'] },
      features: { ...blank.features, assignees: true },
      recognizesMeetings: true,
    });
    expect(control.save).toHaveBeenCalledWith(
      expect.anything(),
      true,
      expect.anything(),
      undefined,
    );
    expect(control.offerDraft).not.toHaveBeenCalled();
  });

  it('beginnt mit einer gesicherten Vorlage, die sich dort auch löschen lässt', () => {
    click('Neues Profil');
    expect(text()).not.toContain('Eigene Vorlagen');
    click('Zurück zu den Profilen');
    templates = [sites];
    click('Neues Profil');
    expect(text()).toContain('Eigene Vorlagen');
    click('Vorlage Baustellen auswählen');
    // Im Vault gibt es schon eines mit diesem Namen.
    expect(input('Name des Profils').value).toBe('Baustellen 2');
    expect(input('Notizen').value).toBe('Bericht');
    click('Übernehmen');
    expect(saved[0]!.profile).toMatchObject({ template: 'work', terms: sites.profile.terms });
    expect(saved[0]!.profile.id).not.toBe('sites');
    expect(control.save).toHaveBeenCalledWith(saved[0], true, expect.anything(), 'Vorlage sites');

    click('Neues Profil');
    click('Vorlage Baustellen löschen');
    expect(control.removeTemplate).toHaveBeenCalledWith('sites', 'Baustellen');
    expect(labels()).toEqual([
      'Zurück zu den Profilen',
      'Vorlage Studium auswählen',
      'Vorlage Arbeit auswählen',
      'Vorlage Leer auswählen',
    ]);
    expect(labelOf(document.activeElement!)).toBe('Vorlage Studium auswählen');
  });

  it('zeigt ein Profil aus einer Datei und speichert auch, was es daran nicht kennt', () => {
    const entry = { ...profileToJson(sites), views: ['x'] };
    click('Profil aus Datei importieren');
    readFile!(profileFromFile(profileToFile(entry))!);
    expect(document.activeElement).toBe(input('Name des Profils'));
    // Im Vault gibt es schon eines mit diesem Namen.
    expect(input('Name des Profils').value).toBe('Baustellen 2');
    expect(input('Notizen').value).toBe('Bericht');
    expect(saved).toEqual([]);

    // Auch ein zurückgeholter Entwurf weiß noch, aus welcher Datei er kommt.
    enter('Name des Profils', 'Bau');
    click('Zurück zu den Profilen');
    resume!();
    click('Übernehmen');
    expect(saved[0]).toMatchObject({ name: 'Bau', profile: { terms: sites.profile.terms } });
    expect(control.save).toHaveBeenCalledWith(saved[0], true, expect.anything(), entry);
  });

  it('öffnet nichts mehr, wenn der Dialog vor dem Lesen der Datei zugeht', () => {
    click('Profil aus Datei importieren');
    tab.hide();
    readFile!(profileFromFile(profileToFile(profileToJson(sites)))!);
    expect(tab.containerEl.childElementCount).toBe(0);
  });

  it('meldet Fehler erst nach dem Verlassen der Zeile und speichert sie nicht', () => {
    click('Profil Baustellen bearbeiten');
    enter('Treffen, Einzahl', 'Begehung');
    leave('Treffen, Einzahl', input('Treffen, Mehrzahl'));
    expect(problems()).toEqual([]);
    leave('Treffen, Mehrzahl');
    expect(problems()).toEqual(['Der Begriff braucht Einzahl und Mehrzahl.']);
    expect(input('Treffen, Mehrzahl').getAttribute('aria-invalid')).toBe('true');
    click('Übernehmen');
    expect(document.activeElement).toBe(input('Treffen, Mehrzahl'));
    expect(saved).toEqual([]);

    enter('Treffen, Mehrzahl', 'Begehungen');
    expect(problems()).toEqual([]);
    enter('Name des Profils', '');
    enter('Material', 'Berichte');
    click('Übernehmen');
    expect(problems()).toEqual([
      'Der Name fehlt.',
      '„Bericht“ passt in „Termine“ schon zu einer anderen Spalte.',
    ]);
  });

  it('sagt, was an eigenen Spalten nicht geht', () => {
    profiles = { a: { name: 'A', template: 'work', columns: { c1: 'Rechnung', c2: 'x/y' } } };
    changed!();
    click('Profil A bearbeiten');
    enter('Notizen', 'Rechnung');
    click('Übernehmen');
    expect(problems()).toEqual([
      '„Rechnung“ passt in „Termine“ schon zu einer anderen Spalte.',
      '„/“ ist in Begriffen nicht erlaubt.',
    ]);
    expect(document.activeElement).toBe(input('Eigene Spalte 1'));
    enter('Notizen', '');
    expect(problems()).toEqual(['„/“ ist in Begriffen nicht erlaubt.']);
    click('Übernehmen');
    expect(document.activeElement).toBe(input('Eigene Spalte 2'));
    expect(saved).toEqual([]);
  });

  it('fügt Spalten hinzu, benennt sie um und entfernt sie wieder', () => {
    profiles = { a: { name: 'A', template: 'work', columns: { c1: 'Rechnung' } } };
    changed!();
    click('Profil A bearbeiten');
    enter('Eigene Spalte 1', 'Beleg');
    click('Spalte hinzufügen');
    expect(document.activeElement).toBe(input('Eigene Spalte 2'));
    // Gemeldet wird ein leerer Name erst, wenn jemand die Zeile verlässt.
    expect(problems()).toEqual([]);
    enter('Eigene Spalte 2', 'Foto');
    click('Übernehmen');
    const { columns } = saved[0]!.profile;
    expect(Object.values(columns!)).toEqual(['Beleg', 'Foto']);
    expect(Object.keys(columns!)).toEqual(['c1', expect.stringMatching(/^c[0-9a-f]{8}$/)]);

    click('Profil A bearbeiten');
    click('Spalte hinzufügen');
    click('Eigene Spalte 1 entfernen');
    expect(labelOf(document.activeElement!)).toBe('Spalte hinzufügen');
    // Die nächste rückt nach.
    enter('Eigene Spalte 1', 'Foto');
    click('Eigene Spalte 1 entfernen');
    click('Übernehmen');
    expect(saved[1]!.profile).not.toHaveProperty('columns');
  });

  it('blendet Spalten aus und wieder ein', () => {
    const columns = { c1: 'Rechnung' };
    profiles = { a: { name: 'A', template: 'work', columns, hidden: { summary: true } } };
    changed!();
    click('Profil A bearbeiten');
    const shows = (name: string) =>
      tab.containerEl
        .querySelector(`[aria-label="Spalte anzeigen: ${name}"]`)!
        .getAttribute('aria-checked');
    expect(['Zusammenfassung', 'Notizen', 'Eigene Spalte 1'].map(shows)).toEqual([
      'false',
      'true',
      'true',
    ]);
    // Hin und zurück ist keine Änderung.
    for (const name of ['Zusammenfassung', 'Notizen', 'Zusammenfassung', 'Notizen']) {
      click(`Spalte anzeigen: ${name}`);
    }
    click('Zurück zu den Profilen');
    expect(control.offerDraft).not.toHaveBeenCalled();

    click('Profil A bearbeiten');
    click('Spalte anzeigen: Zusammenfassung');
    expect(text()).not.toContain('Ausgeblendet.');
    click('Spalte anzeigen: Eigene Spalte 1');
    expect(text()).toContain('Ausgeblendet. Dateien darin stehen unter „Weitere Dateien“.');
    click('Zurück zu den Profilen');
    resume!();
    click('Übernehmen');
    expect(saved[0]!.profile).toMatchObject({ columns, hidden: { 'own:c1': true } });
    expect(saved[0]!.profile.hidden).not.toHaveProperty('summary');

    // Mit der Spalte geht auch, dass sie ausgeblendet war.
    profiles = { a: { name: 'A', template: 'work', columns, hidden: { 'own:c1': true } } };
    changed!();
    click('Profil A bearbeiten');
    click('Eigene Spalte 1 entfernen');
    click('Übernehmen');
    expect(saved[1]!.profile).not.toHaveProperty('hidden');
  });

  it('zeigt die Eigenschaft, die aus dem Stichtag entsteht', () => {
    click('Profil Baustellen bearbeiten');
    expect(text()).toContain('Steht in „Termine“ als Eigenschaft „frist“.');
    enter('Stichtag, Einzahl', 'Letzte Abnahme');
    expect(text()).toContain('als Eigenschaft „letzte-abnahme“.');
  });

  it('dupliziert mit eigenem Namen und eigener Kennung', () => {
    profiles = { sites: { ...profileToJson(sites), columns: { c1: 'Rechnung' }, views: ['x'] } };
    changed!();
    click('Profil Baustellen duplizieren');
    expect(input('Name des Profils').value).toBe('Baustellen (Kopie)');
    click('Übernehmen');
    expect(saved[0]).toMatchObject({
      name: 'Baustellen (Kopie)',
      profile: { terms: sites.profile.terms, template: 'work', columns: { c1: 'Rechnung' } },
    });
    expect(saved[0]!.profile.id).not.toBe('sites');
    expect(control.save).toHaveBeenCalledWith(saved[0], true, expect.anything(), profiles['sites']);
  });

  it('behält die Eingaben, wenn das Speichern scheitert', async () => {
    fails = true;
    click('Profil Baustellen bearbeiten');
    enter('Notizen', 'Vermerk');
    click('Übernehmen');
    await Promise.resolve();
    expect(input('Notizen').value).toBe('Vermerk');
  });

  it('bietet einen verworfenen Entwurf wieder an, auch nach dem Schließen', () => {
    click('Profil Baustellen bearbeiten');
    enter('Notizen', 'Vermerk');
    click('Zurück zu den Profilen');
    expect(control.offerDraft).toHaveBeenCalledWith('Baustellen', expect.anything());
    resume!();
    expect(input('Notizen').value).toBe('Vermerk');

    tab.hide();
    expect(control.offerDraft).toHaveBeenCalledTimes(2);
    resume!();
    expect(control.show).toHaveBeenCalledOnce();
    expect(input('Notizen').value).toBe('Vermerk');
    click('Übernehmen');
    expect(saved[0]!.profile.terms).toMatchObject({ notes: 'Vermerk' });
  });

  it('zeigt Begriffe der Vorlage als Platzhalter', () => {
    profiles = { a: { name: 'A', template: 'study' } };
    changed!();
    click('Profil A bearbeiten');
    expect(input('Bereich, Einzahl').placeholder).toBe('Fach');
    expect(input('Notizen').placeholder).toBe('Mitschrift');
    click('Übernehmen');
    expect(saved[0]!.profile).toEqual({ ...study, id: 'a', terms: {} });
  });
});

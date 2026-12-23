import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MemoryVaultAdapter, Vault, VaultConfig } from '@mycel/api-v2';
import { localDay } from '../folder-page/folder-content';
import { VaultSession } from '../session/vault-session';
import { FlashcardsPane } from './flashcards-pane';
import { shuffled } from './quiz';
import { StudyLibrary } from './study-library';

const card = (question: string) =>
  `> [!question] ${question}\n> > [!success]- Antwort\n> > Antwort zu ${question}\n`;

const FILES = {
  'Uni/IT/Klausur/Lernen/Karteikarten/Karteikarten IT Termin 01.md': [card('A?'), card('B?')].join(
    '\n',
  ),
  'Uni/IT/Klausur/Lernen/Karteikarten/Karteikarten IT Termin 01.csv': 'A?,x\nB?,y',
  'Uni/PM/Klausur/Karteikarten V1.csv': 'C?,"1. c\n2. d"',
  'Uni/PM/Klausur/Karteikarten V1 (Konflikt, Laptop, 2026-12-01).csv': 'C?,c',
  'Uni/PM/_Archiv/Karteikarten alt.md': card('Alt?'),
};

async function setup(progress: object = {}) {
  const adapter = new MemoryVaultAdapter({
    ...FILES,
    '.mycel/flashcards.json': JSON.stringify(progress),
  });
  const vault = new Vault(adapter, { name: 'Test' });
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const session = {
    vault: signal(vault),
    workbench: signal({ config, document, markdownRenderer: null }),
    workspace: signal(null),
    treeVersion: signal(0),
    metadataVersion: signal(0),
    error: signal<string | null>(null),
  };
  TestBed.configureTestingModule({ providers: [{ provide: VaultSession, useValue: session }] });
  const fixture = TestBed.createComponent(FlashcardsPane);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  await vi.waitFor(() => expect(el.querySelector('.mycel-flashcards-module')).not.toBeNull());
  const texts = (selector: string) =>
    [...el.querySelectorAll(selector)].map((each) => each.textContent.replace(/\s+/g, ' ').trim());
  const click = async (label: string) => {
    const buttons = [...el.querySelectorAll('button')];
    buttons
      .find((button) => (button.ariaLabel ?? button.textContent).trim().startsWith(label))!
      .click();
    await fixture.whenStable();
  };
  const key = async (name: string) => {
    const target = el.querySelector('.mycel-flashcards-stage')!;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    await fixture.whenStable();
  };
  const saved = async () => JSON.parse(await adapter.read('.mycel/flashcards.json')) as object;
  return { el, texts, click, key, saved, fixture };
}

describe('Karteikarten', () => {
  afterEach(() => document.body.replaceChildren());

  it('zeigt die Stapel je Fach, ohne Export und Archiv doppelt zu zählen', async () => {
    const { texts } = await setup({ 'A?': { box: 5, due: '2999-01-01' } });
    expect(texts('.mycel-flashcards-module h2')).toEqual(['IT', 'PM']);
    expect(texts('.mycel-flashcards-deck')).toEqual([
      'Termin 012 Karten, 1 neu',
      'V11 Karte, 1 neu',
    ]);
  });

  it('fragt mit der Tastatur ab, merkt sich das Fach und nimmt zurück', async () => {
    const { el, texts, click, key, saved } = await setup();
    await click('V1 abfragen');
    expect(texts('.mycel-flashcard-question')).toEqual(['C?']);
    // Erst aufdecken, dann antworten.
    await key('ArrowRight');
    expect(texts('.mycel-flashcards-bar span')).toEqual(['0 von 1']);
    await key(' ');
    expect(texts('.mycel-flashcard-answer')).toEqual(['1. c 2. d']);
    await key('ArrowRight');
    await vi.waitFor(() => expect(texts('.mod-summary p')).toEqual(['1 von 1 Karte gewusst.']));
    expect(await saved()).toMatchObject({ 'C?': { box: 2 } });
    await key('z');
    await vi.waitFor(() => expect(el.querySelector('.mycel-flashcard-answer')).not.toBeNull());
    expect(await saved()).toEqual({});
    await key('ArrowLeft');
    await vi.waitFor(() => expect(texts('.mod-summary p')).toEqual(['0 von 1 Karte gewusst.']));
    expect(await saved()).toEqual({ 'C?': { box: 1, due: localDay() } });
    await click('Nicht gewusste wiederholen');
    expect(texts('.mycel-flashcard-question')).toEqual(['C?']);
    await key('Escape');
    expect(el.querySelector('.mycel-flashcards-module')).not.toBeNull();
  });

  it('beginnt eine angeforderte Runde nur mit fälligen und begrenzt neuen Karten', async () => {
    const { texts, fixture } = await setup({ 'A?': { box: 3, due: '2999-01-01' } });
    const library = TestBed.inject(StudyLibrary);
    library.request.set({ paths: Object.keys(FILES), mode: 'due', newLimit: 1 });
    await fixture.whenStable();
    await vi.waitFor(() => expect(texts('.mycel-flashcards-bar span')).toEqual(['0 von 1']));
    expect(library.request()).toBeNull();
  });
});

it('mischt, ohne etwas zu verlieren', () => {
  const items = [1, 2, 3, 4];
  expect(shuffled(items, () => 0)).toEqual([2, 3, 4, 1]);
  expect(items).toEqual([1, 2, 3, 4]);
});

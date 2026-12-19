import type { SpellcheckState } from '@mycel/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chromiumState, fakeControl, systemState } from './fake-control.testing';
import { SpellcheckService } from './spellcheck-service';
import { SpellcheckTabView } from './spellcheck-tab';

let containerEl: HTMLElement;

beforeEach(() => {
  containerEl = document.createElement('div');
  document.body.append(containerEl);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

async function open(state: SpellcheckState = chromiumState()) {
  const main = fakeControl(state);
  const service = new SpellcheckService(main.control, vi.fn());
  const view = new SpellcheckTabView(containerEl, service);
  await service.start();
  view.show();
  await vi.waitFor(() => expect(containerEl.querySelector('.checkbox-container')).not.toBeNull());
  return { main, service, view };
}

/** Bis alle ausstehenden Antworten verarbeitet sind. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function mainToggle(): HTMLElement {
  const el = containerEl.querySelector<HTMLElement>('.checkbox-container');
  if (!el) throw new Error('Schalter fehlt');
  return el;
}

function languageRow(code: string): HTMLElement {
  const el = containerEl.querySelector<HTMLElement>(`[data-language="${code}"]`);
  if (!el) throw new Error(`Sprache ${code} fehlt`);
  return el;
}

function emptyMessage(): HTMLElement {
  const el = [...containerEl.querySelectorAll<HTMLElement>('.setting-item-description')].find(
    (entry) => entry.textContent === 'Keine Sprache gefunden.',
  );
  if (!el) throw new Error('Meldung „Keine Sprache gefunden“ fehlt');
  return el;
}

function button(text: string, within: ParentNode = containerEl): HTMLButtonElement {
  const found = [...within.querySelectorAll<HTMLButtonElement>('button')].find(
    (el) => el.textContent === text,
  );
  if (!found) throw new Error(`Knopf „${text}“ fehlt`);
  return found;
}

function input(label: string): HTMLInputElement {
  const el = containerEl.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!el) throw new Error(`Feld „${label}“ fehlt`);
  return el;
}

function type(el: HTMLInputElement, text: string): void {
  el.value = text;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('SpellcheckTabView: Schalter', () => {
  it('zeigt den Zustand und schaltet sofort', async () => {
    const { main, service } = await open(chromiumState({ enabled: true }));
    expect(mainToggle().classList.contains('is-enabled')).toBe(true);
    mainToggle().click();
    await vi.waitFor(() => expect(main.control.setEnabled).toHaveBeenCalledWith(false));
    await settle();
    expect(service.state?.enabled).toBe(false);
    expect(mainToggle().classList.contains('is-enabled')).toBe(false);
    expect(mainToggle().getAttribute('aria-checked')).toBe('false');
  });

  it('folgt Änderungen aus dem Main-Prozess, ohne neu zu zeichnen', async () => {
    const { main } = await open();
    const toggle = mainToggle();
    main.emit({ enabled: false });
    expect(mainToggle()).toBe(toggle);
    expect(toggle.classList.contains('is-enabled')).toBe(false);
  });

  it('nennt Fehler des Main-Prozesses in Klartext und stellt den Schalter zurück', async () => {
    const { main } = await open();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(main.control.setEnabled).mockRejectedValue(
      new Error(
        "Error invoking remote method 'mycel:spellcheck:set-enabled': Error: Angabe zum Einschalten fehlt.",
      ),
    );
    mainToggle().click();
    await vi.waitFor(() => expect(containerEl.textContent).toContain('Das hat nicht geklappt'));
    expect(containerEl.textContent).toContain('Angabe zum Einschalten fehlt.');
    expect(containerEl.textContent).not.toContain('Error invoking');
    expect(mainToggle().classList.contains('is-enabled')).toBe(true);
  });
});

describe('SpellcheckTabView: Sprachen (Chromium)', () => {
  it('sagt den Download in einem Satz und zeigt die aktiven Sprachen', async () => {
    await open();
    expect(containerEl.textContent).toContain('vom Server von Google');
    expect(containerEl.textContent).toContain('danach prüft es offline');
    expect(containerEl.textContent).toContain(
      'Zusätzliche Sprachen laden erst, wenn du sie einschaltest',
    );
    expect(containerEl.textContent).toContain('Aktive Sprachen');
  });

  it('listet alle verfügbaren Sprachen mit deutschem Namen, alphabetisch', async () => {
    await open();
    const rows = [...containerEl.querySelectorAll<HTMLElement>('[data-language]')];
    expect(rows.map((row) => row.dataset['language'])).toEqual(['de-DE', 'en-US', 'fr-FR']);
    expect(languageRow('de-DE').textContent).toMatch(/Deutsch/);
  });

  it('stellt beim Öffnen die aktiven Sprachen nach oben', async () => {
    await open(chromiumState({ languages: ['fr-FR'], dictionaries: { 'fr-FR': 'ready' } }));
    const rows = [...containerEl.querySelectorAll<HTMLElement>('[data-language]')];
    expect(rows.map((row) => row.dataset['language'])).toEqual(['fr-FR', 'de-DE', 'en-US']);
  });

  it('zeigt den Zustand des Wörterbuchs in Klartext, bei inaktiven Sprachen den Code', async () => {
    const { main } = await open(
      chromiumState({
        languages: ['de-DE', 'fr-FR'],
        dictionaries: { 'de-DE': 'ready', 'fr-FR': 'loading' },
      }),
    );
    expect(languageRow('de-DE').textContent).toContain('Bereit');
    expect(languageRow('fr-FR').textContent).toContain('Wörterbuch wird geladen');
    expect(languageRow('en-US').textContent).toContain('en-US');
    main.emit({ dictionaries: { 'de-DE': 'ready', 'fr-FR': 'failed' } });
    expect(languageRow('fr-FR').textContent).toContain('Download fehlgeschlagen');
  });

  it('wiederholt einen gescheiterten Download mit derselben Liste', async () => {
    const { main } = await open(
      chromiumState({
        languages: ['de-DE', 'fr-FR'],
        dictionaries: { 'de-DE': 'ready', 'fr-FR': 'failed' },
      }),
    );
    const retry = button('Erneut versuchen', languageRow('fr-FR'));
    expect(retry.hidden).toBe(false);
    expect(button('Erneut versuchen', languageRow('de-DE')).hidden).toBe(true);
    retry.click();
    await vi.waitFor(() =>
      expect(main.control.setLanguages).toHaveBeenCalledWith(['de-DE', 'fr-FR']),
    );
  });

  it('schaltet eine Sprache ein und hängt sie hinten an', async () => {
    const { main, service } = await open();
    languageRow('en-US').querySelector<HTMLElement>('.checkbox-container')?.click();
    await vi.waitFor(() =>
      expect(main.control.setLanguages).toHaveBeenCalledWith(['de-DE', 'en-US']),
    );
    await settle();
    expect(service.state?.languages).toEqual(['de-DE', 'en-US']);
    expect(
      languageRow('en-US').querySelector('.checkbox-container')?.classList.contains('is-enabled'),
    ).toBe(true);
    expect(containerEl.textContent).toContain('Deutsch (Deutschland), Englisch');
  });

  it('lässt die letzte aktive Sprache an und sagt warum', async () => {
    const { main } = await open();
    const toggle = languageRow('de-DE').querySelector<HTMLElement>('.checkbox-container');
    toggle?.click();
    expect(main.control.setLanguages).not.toHaveBeenCalled();
    expect(containerEl.textContent).toContain('Mindestens eine Sprache bleibt aktiv.');
    expect(toggle?.classList.contains('is-enabled')).toBe(true);
  });

  it('filtert die Liste nach Name und Code und meldet, wenn nichts passt', async () => {
    await open();
    type(input('Sprache suchen'), 'franz');
    expect(languageRow('fr-FR').hidden).toBe(false);
    expect(languageRow('de-DE').hidden).toBe(true);
    expect(languageRow('en-US').hidden).toBe(true);
    type(input('Sprache suchen'), 'en-us');
    expect(languageRow('en-US').hidden).toBe(false);
    expect(emptyMessage().hidden).toBe(true);
    type(input('Sprache suchen'), 'klingonisch');
    expect(emptyMessage().hidden).toBe(false);
    type(input('Sprache suchen'), '');
    expect(languageRow('de-DE').hidden).toBe(false);
  });

  it('behält die Suche, wenn sich der Zustand ändert', async () => {
    const { main } = await open();
    const search = input('Sprache suchen');
    type(search, 'franz');
    main.emit({ enabled: false });
    expect(input('Sprache suchen')).toBe(search);
    expect(search.value).toBe('franz');
    expect(languageRow('de-DE').hidden).toBe(true);
  });

  it('nennt Fehler beim Setzen der Sprachen und stellt den Schalter zurück', async () => {
    const { main } = await open();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(main.control.setLanguages).mockRejectedValue(
      new Error('Für eine der gewählten Sprachen gibt es kein Wörterbuch.'),
    );
    const toggle = languageRow('fr-FR').querySelector<HTMLElement>('.checkbox-container');
    toggle?.click();
    await vi.waitFor(() => expect(containerEl.textContent).toContain('kein Wörterbuch'));
    expect(toggle?.classList.contains('is-enabled')).toBe(false);
  });
});

describe('SpellcheckTabView: macOS', () => {
  it('zeigt statt der Sprachwahl einen Satz, dass das System die Sprache erkennt', async () => {
    await open(systemState());
    expect(containerEl.querySelector('[data-language]')).toBeNull();
    expect(containerEl.textContent).toContain('Das System erkennt die Sprache selbst');
    expect(containerEl.textContent).not.toContain('Server von Google');
    expect(input('Neues Wort')).toBeTruthy();
  });
});

describe('SpellcheckTabView: eigene Wörter', () => {
  it('fügt ein Wort hinzu, leert das Feld und zeigt es in der Liste', async () => {
    const { main } = await open();
    expect(containerEl.textContent).toContain('Noch keine eigenen Wörter.');
    const field = input('Neues Wort');
    type(field, '  Mycel ');
    button('Hinzufügen').click();
    await vi.waitFor(() => expect(main.control.addWord).toHaveBeenCalledWith('Mycel'));
    await vi.waitFor(() => expect(field.value).toBe(''));
    expect(containerEl.textContent).toContain('Mycel');
    expect(containerEl.textContent).not.toContain('Noch keine eigenen Wörter.');
  });

  it('übernimmt mit Eingabe', async () => {
    const { main } = await open();
    const field = input('Neues Wort');
    type(field, 'Pilzmyzel');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(main.control.addWord).toHaveBeenCalledWith('Pilzmyzel'));
  });

  it('zeigt unter dem Feld, warum eine Eingabe nicht geht, und löscht es beim Weitertippen', async () => {
    const { main } = await open();
    type(input('Neues Wort'), 'zwei Wörter');
    button('Hinzufügen').click();
    expect(containerEl.textContent).toContain('kein Leerzeichen');
    expect(main.control.addWord).not.toHaveBeenCalled();
    type(input('Neues Wort'), 'zwei');
    expect(containerEl.textContent).not.toContain('kein Leerzeichen');
    type(input('Neues Wort'), '');
    button('Hinzufügen').click();
    expect(containerEl.textContent).toContain('Gib ein Wort ein.');
  });

  it('sagt, wenn das Wort schon im Wörterbuch steht', async () => {
    const { main } = await open(chromiumState({ words: ['Mycel'] }));
    type(input('Neues Wort'), 'Mycel');
    button('Hinzufügen').click();
    expect(containerEl.textContent).toContain('„Mycel“ steht schon im Wörterbuch.');
    expect(main.control.addWord).not.toHaveBeenCalled();
  });

  it('entfernt sofort und bietet „Rückgängig“ an', async () => {
    const { main, service } = await open(chromiumState({ words: ['Mycel', 'Pilz'] }));
    button(
      'Entfernen',
      containerEl.querySelector('.mycel-spellcheck-words') ?? containerEl,
    ).click();
    await vi.waitFor(() => expect(main.control.removeWord).toHaveBeenCalledWith('Mycel'));
    await settle();
    expect(service.state?.words).toEqual(['Pilz']);
    const notice = document.querySelector('.notice');
    expect(notice?.textContent).toContain('„Mycel“ ist aus dem Wörterbuch entfernt.');
    notice?.querySelector<HTMLButtonElement>('.notice-action')?.click();
    await vi.waitFor(() => expect(main.control.addWord).toHaveBeenCalledWith('Mycel'));
    await settle();
    expect(service.state?.words).toContain('Mycel');
  });

  it('zeichnet nur die Liste neu, nicht das Eingabefeld', async () => {
    const { main } = await open();
    const field = input('Neues Wort');
    type(field, 'halb');
    main.emit({ words: ['Mycel'] });
    expect(input('Neues Wort')).toBe(field);
    expect(field.value).toBe('halb');
  });
});

describe('SpellcheckTabView: Lebenslauf', () => {
  it('räumt beim Schließen auf und meldet sich vom Dienst ab', async () => {
    const { service, view, main } = await open();
    view.hide();
    expect(containerEl.childElementCount).toBe(0);
    const render = vi.spyOn(containerEl, 'replaceChildren');
    main.emit({ enabled: false });
    expect(render).not.toHaveBeenCalled();
    expect(service.state?.enabled).toBe(false);
  });

  it('zeichnet beim erneuten Öffnen aus dem bekannten Stand', async () => {
    const { view } = await open();
    view.hide();
    view.show();
    expect(containerEl.querySelector('.checkbox-container')).not.toBeNull();
    expect(languageRow('de-DE')).toBeTruthy();
  });

  it('sagt in Klartext, wenn der Stand nicht zu lesen ist, und versucht es erneut', async () => {
    const main = fakeControl();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(main.control.status).mockRejectedValueOnce(new Error('Keine Verbindung.'));
    const view = new SpellcheckTabView(containerEl, new SpellcheckService(main.control, vi.fn()));
    view.show();
    await vi.waitFor(() =>
      expect(containerEl.textContent).toContain('Der Stand ließ sich nicht lesen'),
    );
    button('Erneut versuchen').click();
    await vi.waitFor(() => expect(containerEl.querySelector('.checkbox-container')).not.toBeNull());
  });
});

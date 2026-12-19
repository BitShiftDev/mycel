import { SPELLCHECK_CHANNELS, type ContextMenuParamsLike } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { forwardContextMenu, type ContextMenuContents } from './spellcheck-context-menu';

function fakeContents(type = 'window') {
  let listener: ((event: unknown, params: ContextMenuParamsLike) => void) | undefined;
  const send = vi.fn();
  let destroyed = false;
  const contents: ContextMenuContents = {
    getType: () => type,
    isDestroyed: () => destroyed,
    send,
    on: (_event, handler) => void (listener = handler),
  };
  return {
    contents,
    send,
    emit: (params: ContextMenuParamsLike) => listener?.({}, params),
    registered: () => listener !== undefined,
    destroy: () => void (destroyed = true),
  };
}

describe('forwardContextMenu', () => {
  it('reicht einen Fehler mit Vorschlägen an den Renderer des Fensters', () => {
    const fake = fakeContents();
    forwardContextMenu(fake.contents, { isSpellcheckEnabled: () => true });
    fake.emit({
      misspelledWord: 'Tesstwort',
      dictionarySuggestions: ['Testwort'],
      isEditable: true,
    });
    expect(fake.send).toHaveBeenCalledWith(SPELLCHECK_CHANNELS.contextMenu, {
      misspelledWord: 'Tesstwort',
      suggestions: ['Testwort'],
      editable: true,
      spellcheckEnabled: true,
    });
  });

  it('meldet den Schalter der Sitzung, nicht den der Parameter', () => {
    const fake = fakeContents();
    forwardContextMenu(fake.contents, { isSpellcheckEnabled: () => false });
    fake.emit({ misspelledWord: '', isEditable: true });
    expect(fake.send.mock.calls[0]?.[1]).toMatchObject({ spellcheckEnabled: false });
  });

  it('schweigt ohne Fehler und ohne bearbeitbares Feld', () => {
    const fake = fakeContents();
    forwardContextMenu(fake.contents, { isSpellcheckEnabled: () => true });
    fake.emit({ misspelledWord: '', isEditable: false });
    expect(fake.send).not.toHaveBeenCalled();
  });

  it('meldet nichts mehr an ein zerstörtes Fenster', () => {
    const fake = fakeContents();
    forwardContextMenu(fake.contents, { isSpellcheckEnabled: () => true });
    fake.destroy();
    fake.emit({ misspelledWord: '', isEditable: true });
    expect(fake.send).not.toHaveBeenCalled();
  });

  it('meldet einen Rechtsklick im Popout an das Hauptfenster, wo die App läuft', () => {
    const popout = fakeContents();
    const host = fakeContents();
    forwardContextMenu(popout.contents, {
      isSpellcheckEnabled: () => true,
      host: () => host.contents,
    });
    popout.emit({ misspelledWord: 'Tesstwort', dictionarySuggestions: [], isEditable: true });
    expect(popout.send).not.toHaveBeenCalled();
    expect(host.send).toHaveBeenCalledOnce();
  });

  it('fällt auf das Fenster des Rechtsklicks zurück, wenn es kein Hauptfenster gibt', () => {
    const fake = fakeContents();
    forwardContextMenu(fake.contents, { isSpellcheckEnabled: () => true, host: () => null });
    fake.emit({ misspelledWord: '', isEditable: true });
    expect(fake.send).toHaveBeenCalledOnce();
  });

  it('lauscht nur an Fenstern, nicht an DevTools oder webview', () => {
    for (const type of ['remote', 'webview', 'backgroundPage', 'offscreen']) {
      const fake = fakeContents(type);
      forwardContextMenu(fake.contents, { isSpellcheckEnabled: () => true });
      expect(fake.registered(), type).toBe(false);
    }
  });
});

import type { SpellContextMenuRequest, SpellcheckState } from '@mycel/core';
import { vi } from 'vitest';
import type { SpellcheckControl } from './spellcheck-bridge';

/** Zustand wie unter Linux: Chromium mit drei Sprachen, Deutsch aktiv. */
export function chromiumState(patch: Partial<SpellcheckState> = {}): SpellcheckState {
  return {
    mode: 'chromium',
    enabled: true,
    languages: ['de-DE'],
    available: ['en-US', 'de-DE', 'fr-FR'],
    dictionaries: { 'de-DE': 'ready' },
    words: [],
    ...patch,
  };
}

/** Zustand wie unter macOS: das System prüft, Sprachen gibt es nicht zu wählen. */
export function systemState(patch: Partial<SpellcheckState> = {}): SpellcheckState {
  return {
    mode: 'system',
    enabled: true,
    languages: [],
    available: [],
    dictionaries: {},
    words: [],
    ...patch,
  };
}

/**
 * Nachgebauter Main-Prozess: Er hält den Zustand, antwortet wie `SpellcheckSettings` (Wörter
 * sortiert, mindestens eine Sprache) und meldet `emit` an alle Abonnenten.
 */
export function fakeControl(initial: SpellcheckState = chromiumState()) {
  let state = initial;
  const listeners = new Set<(next: SpellcheckState) => void>();
  let menuListener: ((request: SpellContextMenuRequest) => void) | undefined;
  const unsubscribe = vi.fn();
  const unsubscribeMenu = vi.fn();
  const set = (patch: Partial<SpellcheckState>): SpellcheckState =>
    (state = { ...state, ...patch });
  const control: SpellcheckControl = {
    status: vi.fn(async () => state),
    setEnabled: vi.fn(async (enabled: boolean) => set({ enabled })),
    setLanguages: vi.fn(async (languages: readonly string[]) => {
      if (languages.length === 0) throw new Error('Mindestens eine Sprache muss aktiv bleiben.');
      return set({
        languages: [...languages],
        dictionaries: Object.fromEntries(
          languages.map((language) => [language, state.dictionaries[language] ?? 'loading']),
        ),
      });
    }),
    addWord: vi.fn(async (word: string) => set({ words: [...state.words, word].sort() })),
    removeWord: vi.fn(async (word: string) =>
      set({ words: state.words.filter((entry) => entry !== word) }),
    ),
    onChanged: vi.fn((listener: (next: SpellcheckState) => void) => {
      listeners.add(listener);
      return () => {
        unsubscribe();
        listeners.delete(listener);
      };
    }),
    onContextMenu: vi.fn((listener: (request: SpellContextMenuRequest) => void) => {
      menuListener = listener;
      return unsubscribeMenu;
    }),
  };
  return {
    control,
    unsubscribe,
    unsubscribeMenu,
    /** Ein Rechtsklick, den der Main-Prozess weiterreicht. */
    emitContextMenu: (request: SpellContextMenuRequest) => menuListener?.(request),
    get state() {
      return state;
    },
    /** Eine Änderung ohne Aufruf des Renderers, etwa ein fertig geladenes Wörterbuch. */
    emit(patch: Partial<SpellcheckState>) {
      const next = set(patch);
      for (const listener of [...listeners]) listener(next);
    },
  };
}

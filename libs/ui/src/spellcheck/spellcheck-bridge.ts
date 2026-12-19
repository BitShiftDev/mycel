import { InjectionToken } from '@angular/core';
import type { SpellContextMenuRequest, SpellcheckState, Unsubscribe } from '@mycel/core';

/**
 * Schalter, Sprachen und eigene Wörter der Rechtschreibprüfung im Main-Prozess. Jeder Aufruf
 * liefert den neuen Stand; der Renderer nennt nie Adressen oder Pfade, nur Sprachcodes aus
 * {@link SpellcheckState.available} und Wörter.
 */
export interface SpellcheckControl {
  status(): Promise<SpellcheckState>;
  setEnabled(enabled: boolean): Promise<SpellcheckState>;
  /** Dieselbe Liste noch einmal zu senden wiederholt den Download eines gescheiterten Wörterbuchs. */
  setLanguages(languages: readonly string[]): Promise<SpellcheckState>;
  addWord(word: string): Promise<SpellcheckState>;
  removeWord(word: string): Promise<SpellcheckState>;
  /** Stand, der sich ohne Aufruf ändert, etwa wenn ein Wörterbuch fertig geladen ist. */
  onChanged(listener: (state: SpellcheckState) => void): Unsubscribe;
  /** Ein Rechtsklick in einem Fenster, der einen Fehler trifft oder in ein Eingabefeld fällt. */
  onContextMenu(listener: (request: SpellContextMenuRequest) => void): Unsubscribe;
}

/**
 * Zugang zur Rechtschreibprüfung im Main-Prozess (Bauplan 9.1). Die Renderer-App stellt ihn aus
 * `ipcRenderer` bereit; `libs/ui` kennt `electron` nicht (Schichtgrenzen).
 */
export interface SpellcheckBridge {
  /**
   * Die Verbindung selbst. Lädt erst beim Aufruf nach, weil das Startbundle keinen Platz dafür hat:
   * Im Startbundle steht nur dieser eine Einstieg (Bauplan 9.1, Schritt 4).
   */
  control(): Promise<SpellcheckControl>;
}

/** `null`, wenn die App nicht in Electron läuft, etwa im Browser oder in Unit-Tests. */
export const SPELLCHECK_BRIDGE = new InjectionToken<SpellcheckBridge | null>('SPELLCHECK_BRIDGE', {
  factory: () => null,
});

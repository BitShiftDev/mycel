import { setSpellcheckEverywhere } from '@mycel/api-v2';
import type { SpellcheckState, Unsubscribe } from '@mycel/core';
import type { SpellcheckControl } from './spellcheck-bridge';

/**
 * Der eine Ort, der den Zustand der Rechtschreibprüfung hält (Bauplan 9.1, Schritt 4): Schalter,
 * Sprachen und eigene Wörter aus dem Main-Prozess. Jede Antwort und jede Meldung `changed` landet
 * hier, und der Schalter wird von hier an alle offenen Editoren verteilt (`@mycel/markdown`
 * kennt sie), statt dass jeder Editor selbst fragt. Einstellungs-Tab, Befehl und Menü reden nur
 * mit diesem Dienst.
 */
export class SpellcheckService {
  private current: SpellcheckState | null = null;
  private readonly listeners = new Set<(state: SpellcheckState) => void>();
  private unsubscribe: Unsubscribe | null = null;
  private disposed = false;

  constructor(
    private readonly control: SpellcheckControl,
    private readonly applyEnabled: (enabled: boolean) => void = setSpellcheckEverywhere,
  ) {}

  /** Der letzte bekannte Stand; `null`, bis die erste Antwort da ist. */
  get state(): SpellcheckState | null {
    return this.current;
  }

  /**
   * Hört auf Änderungen aus dem Main-Prozess und liest den Stand. Erst abonnieren, dann lesen,
   * damit keine Meldung zwischen beiden verloren geht.
   */
  async start(): Promise<SpellcheckState> {
    if (!this.disposed) this.unsubscribe ??= this.control.onChanged((state) => this.accept(state));
    return this.refresh();
  }

  /** Liest den Stand neu, etwa wenn der Einstellungs-Tab aufgeht. */
  refresh(): Promise<SpellcheckState> {
    return this.control.status().then((state) => this.accept(state));
  }

  /** Meldet jede Änderung des Stands; liefert die Abmeldung. */
  onChange(listener: (state: SpellcheckState) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  setEnabled(enabled: boolean): Promise<SpellcheckState> {
    return this.control.setEnabled(enabled).then((state) => this.accept(state));
  }

  /** Schaltet um und liefert den neuen Zustand von „eingeschaltet“. */
  async toggle(): Promise<boolean> {
    const current = this.current ?? (await this.refresh());
    return (await this.setEnabled(!current.enabled)).enabled;
  }

  setLanguages(languages: readonly string[]): Promise<SpellcheckState> {
    return this.control.setLanguages(languages).then((state) => this.accept(state));
  }

  addWord(word: string): Promise<SpellcheckState> {
    return this.control.addWord(word).then((state) => this.accept(state));
  }

  removeWord(word: string): Promise<SpellcheckState> {
    return this.control.removeWord(word).then((state) => this.accept(state));
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.listeners.clear();
  }

  private accept(state: SpellcheckState): SpellcheckState {
    if (this.disposed) return state;
    this.current = state;
    this.applyEnabled(state.enabled);
    for (const listener of [...this.listeners]) {
      try {
        listener(state);
      } catch (error) {
        console.error('Fehler beim Anzeigen der Rechtschreibung:', error);
      }
    }
    return state;
  }
}

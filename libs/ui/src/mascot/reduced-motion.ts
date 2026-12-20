import { DOCUMENT, inject, Service, signal } from '@angular/core';

/**
 * Ob das System um wenig Bewegung bittet, als Signal, das Änderungen folgt. Animierte SVGs als
 * `<img>` erreicht die Einstellung nicht sicher (mit emulierter Einstellung in Electron liefen
 * sie weiter, Bauplan 9.1, Punkt 8); wer animierte Bilder zeigt, wählt deshalb selbst das stehende.
 */
@Service()
export class ReducedMotion {
  private readonly reduced = this.watch();
  readonly active = this.reduced.asReadonly();

  private watch() {
    const query = inject(DOCUMENT).defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    const reduced = signal(query?.matches ?? false);
    // Ein Dienst der Wurzel lebt so lange wie das Fenster; abmelden ist nicht nötig.
    query?.addEventListener('change', (event: MediaQueryListEvent) => reduced.set(event.matches));
    return reduced;
  }
}

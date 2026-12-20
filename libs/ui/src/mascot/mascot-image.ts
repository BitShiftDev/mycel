import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import {
  setMascotPose,
  type MascotPose,
  type MascotScale,
  type MascotVariant,
} from '@mycel/api-v2';
import { ReducedMotion } from './reduced-motion';

/**
 * Myko in Angular-Vorlagen: `<img [myMascot]="'staunt'" [scale]="2" />`. Gegenstück zu
 * `createMascot` aus API v2 für reines DOM, mit denselben Dateien, Größen und der Klasse
 * `mycel-mascot`, die der Schalter „Myko anzeigen“ ausblendet. Anders als dort folgt das Bild
 * einer geänderten Einstellung zur Bewegung sofort.
 *
 * Adresse und Größe setzt `setMascotPose` direkt am Element statt über Host-Bindungen: Eine
 * Bindung an `src` brächte Angulars URL-Sanitizer ins Startbundle (rund 4 kB), und die Adresse
 * kommt ohnehin nur aus der festen Liste der Posen.
 */
@Directive({
  selector: 'img[myMascot]',
  host: {
    class: 'mycel-mascot',
    // Schmuck: Was Myko zeigt, sagt der Text daneben.
    alt: '',
    draggable: 'false',
  },
})
export class MascotImage {
  private readonly host = inject<ElementRef<HTMLImageElement>>(ElementRef);
  private readonly reducedMotion = inject(ReducedMotion);

  readonly myMascot = input.required<MascotPose>();
  readonly scale = input<MascotScale>(2);
  /** `large` für große Flächen wie die Startseite, ab `scale` 2. */
  readonly variant = input<MascotVariant>('small');
  /** `false` für Banner und Hinweise: Bewegung am Rand lenkt von der Arbeit ab. */
  readonly animate = input(true);

  constructor() {
    effect(() =>
      setMascotPose(this.host.nativeElement, {
        pose: this.myMascot(),
        scale: this.scale(),
        variant: this.variant(),
        animate: this.animate() && !this.reducedMotion.active(),
      }),
    );
  }
}

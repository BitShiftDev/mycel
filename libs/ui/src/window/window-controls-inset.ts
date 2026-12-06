import { afterNextRender, DestroyRef, Directive, effect, ElementRef, inject } from '@angular/core';
import { controlsPadding } from './controls-padding';
import { WindowChrome } from './window-chrome';

/**
 * Rückt eine Tab-Leiste ein, die oben am Fensterrand liegt, damit die Fensterknöpfe (rechts) bzw.
 * die Ampelknöpfe (links, macOS) keinen Tab verdecken (Bauplan 9.1, Punkt 4). Der Abstand steht in
 * den Variablen `--window-controls-start` und `--window-controls-end` am Element, die Styles der
 * Leiste lesen sie.
 *
 * Welche Leiste am Rand liegt, hängt von Teilungen und Seitenleisten ab. Statt das aus dem Layout
 * abzuleiten, misst die Direktive ihre Lage und beobachtet ihre Größe: Jede Änderung, die eine
 * Leiste an den Rand bringt oder davon wegnimmt, ändert auch ihre Größe.
 */
@Directive({ selector: '[myWindowControlsInset]' })
export class WindowControlsInset {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly chrome = inject(WindowChrome);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refit = () => this.fit();

  constructor() {
    effect(() => {
      this.chrome.insets();
      this.fit();
    });
    afterNextRender(() => {
      // Der Beobachter gehört zum Fenster des Elements: In Popouts läuft der des Hauptfensters
      // nicht zuverlässig.
      const win = this.el.ownerDocument.defaultView;
      if (!win) return;
      const observer = new win.ResizeObserver(this.refit);
      observer.observe(this.el);
      win.addEventListener('resize', this.refit);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
        win.removeEventListener('resize', this.refit);
      });
    });
  }

  private fit(): void {
    const win = this.el.ownerDocument.defaultView;
    if (!win) return;
    const padding = controlsPadding(
      this.el.getBoundingClientRect(),
      win.innerWidth,
      this.chrome.insets(),
    );
    this.el.style.setProperty('--window-controls-start', `${padding.start}px`);
    this.el.style.setProperty('--window-controls-end', `${padding.end}px`);
  }
}

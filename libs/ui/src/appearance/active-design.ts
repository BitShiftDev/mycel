import { effect, inject, Service, signal } from '@angular/core';
import { VaultSession } from '../session/vault-session';

/**
 * Ob gerade die neue Oberfläche gilt, als Signal für Komponenten, die es nur dort gibt. Mit einem
 * Community-Theme gilt immer die klassische (`Appearance.usesNewDesign`).
 */
@Service()
export class ActiveDesign {
  private readonly session = inject(VaultSession);
  private readonly state = signal(false);
  readonly isNew = this.state.asReadonly();

  constructor() {
    effect((onCleanup) => {
      const appearance = this.session.workbench()?.appearance;
      if (!appearance) return;
      const update = () => this.state.set(appearance.usesNewDesign);
      update();
      const subscription = appearance.onCssChange(update);
      onCleanup(() => subscription.dispose());
    });
  }
}

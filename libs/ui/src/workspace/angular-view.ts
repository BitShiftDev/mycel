import {
  ApplicationRef,
  createComponent,
  type ComponentRef,
  type EnvironmentInjector,
  type Type,
} from '@angular/core';
import { BaseView, type WorkspaceLeaf } from '@mycel/api-v2';

/**
 * Eigene View mit Angular-Inhalt: hängt eine Komponente per `createComponent(…, { hostElement })`
 * in `.view-content` (Bauplan 4.1, Regel 4). Für das Layout ist sie eine View wie jede andere;
 * das DOM rundherum bleibt reines DOM aus API v2.
 */
export abstract class AngularView<C> extends BaseView {
  private componentRef: ComponentRef<C> | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly component: Type<C>,
    private readonly injector: EnvironmentInjector,
  ) {
    super(leaf);
  }

  /** Die Komponente, solange die View offen ist. */
  protected get instance(): C | null {
    return this.componentRef?.instance ?? null;
  }

  protected override async onOpen(): Promise<void> {
    const ref = createComponent(this.component, {
      environmentInjector: this.injector,
      hostElement: this.contentEl,
    });
    this.injector.get(ApplicationRef).attachView(ref.hostView);
    this.componentRef = ref;
  }

  protected override async onClose(): Promise<void> {
    this.componentRef?.destroy();
    this.componentRef = null;
  }
}

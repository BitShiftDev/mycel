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
  private closed = false;

  /**
   * `component` als Klasse oder als `{ load }`, das sie erst beim Öffnen per `import()` holt;
   * große Ansichten wie der Graph landen so nicht im Startbundle.
   */
  constructor(
    leaf: WorkspaceLeaf,
    private readonly component: Type<C> | { readonly load: () => Promise<Type<C>> },
    private readonly injector: EnvironmentInjector,
  ) {
    super(leaf);
  }

  /** Die Komponente, solange die View offen ist. */
  protected get instance(): C | null {
    return this.componentRef?.instance ?? null;
  }

  protected override async onOpen(): Promise<void> {
    const component = 'load' in this.component ? await this.component.load() : this.component;
    // Während des Nachladens geschlossen: nichts mehr anlegen.
    if (this.closed) return;
    const ref = createComponent(component, {
      environmentInjector: this.injector,
      hostElement: this.contentEl,
    });
    this.injector.get(ApplicationRef).attachView(ref.hostView);
    this.componentRef = ref;
    this.onComponentCreated(ref);
  }

  /** Nach dem Erzeugen der Komponente, etwa um Eingaben per `setInput` zu setzen. */
  protected onComponentCreated(_ref: ComponentRef<C>): void {
    // Für Unterklassen.
  }

  protected override async onClose(): Promise<void> {
    this.closed = true;
    this.componentRef?.destroy();
    this.componentRef = null;
  }
}

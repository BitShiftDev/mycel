import { Compartment, type Extension } from '@codemirror/state';
import { ViewPlugin } from '@codemirror/view';

/** Ein Modul mit Editor-Erweiterungen, das erst beim ersten Gebrauch lädt. */
export class LazyEditorModule<Module> {
  private loaded: Module | null = null;
  private loading: Promise<Module> | null = null;

  constructor(private readonly importModule: () => Promise<Module>) {}

  load(): Promise<Module> {
    this.loading ??= this.importModule().then((module) => (this.loaded = module));
    return this.loading;
  }

  /**
   * Eine Erweiterung aus dem Modul, ohne es ins Startbundle zu ziehen (Bauplan 5, P4): Ist der
   * Chunk geladen, steht sie sofort da, sonst kommt sie nach dem Laden dazu und bis dahin steht der
   * Quelltext im Text.
   */
  extension(create: (module: Module) => Extension): Extension {
    if (this.loaded) return create(this.loaded);
    const slot = new Compartment();
    return [
      slot.of([]),
      ViewPlugin.define((view) => {
        let destroyed = false;
        this.load().then(
          (module) => {
            if (!destroyed) view.dispatch({ effects: slot.reconfigure(create(module)) });
          },
          (error: unknown) => console.error('Teil des Editors nicht geladen:', error),
        );
        return {
          destroy: () => {
            destroyed = true;
          },
        };
      }),
    ];
  }
}

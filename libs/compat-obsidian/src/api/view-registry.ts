import type { Disposable, Workbench } from '@mycel/api-v2';
import { Events } from './events';
import { notSupported } from './not-supported';

/** Anmeldungen von View-Typen aus Plugins, für `app.viewRegistry.unregisterView`. */
const registrations = new WeakMap<Workbench, Map<string, Disposable>>();

/** Merkt sich die Anmeldung eines View-Typs; nur für `Plugin.registerView`. */
export function rememberPluginView(workbench: Workbench, type: string, view: Disposable): void {
  const known = registrations.get(workbench) ?? new Map<string, Disposable>();
  registrations.set(workbench, known);
  known.set(type, view);
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.viewRegistry`. Plugins fragen damit vor allem, welche
 * View-Typen und Dateiendungen es gibt. Angemeldet wird weiter über `Plugin.registerView`.
 * `extensions-updated` meldet geänderte Dateiendungen.
 */
export class ViewRegistryShim extends Events {
  constructor(private readonly workbench: Workbench) {
    super();
    workbench.views.onExtensionsChange(() => this.trigger('extensions-updated'));
  }

  /** View-Typen mit ihrer Fabrik; selbst Views bauen können Plugins darüber noch nicht. */
  get viewByType(): Record<string, (leaf: unknown) => unknown> {
    return Object.fromEntries(
      this.workbench.views
        .types()
        .map((type) => [type, () => notSupported(`app.viewRegistry.viewByType["${type}"]`)]),
    );
  }

  /**
   * View-Typen nach Endung. Zuweisen ordnet die Endung neu zu, `undefined` löst sie: So übernimmt
   * das Diagrams-Plugin `svg` und gibt es beim Entladen zurück.
   */
  get typeByExtension(): Record<string, string | undefined> {
    const { views } = this.workbench;
    const assign = (extension: string | symbol, type: string | undefined) => {
      if (typeof extension !== 'string') return false;
      if (views.typeForExtension(extension) === (type ?? null)) return true;
      views.unregisterExtensions([extension]);
      if (type) views.registerExtensions([extension], type);
      return true;
    };
    return new Proxy<Record<string, string | undefined>>(
      Object.fromEntries(views.extensionEntries()),
      {
        set: (target, extension, type: string | undefined) =>
          Reflect.set(target, extension, type) && assign(extension, type),
        deleteProperty: (target, extension) =>
          Reflect.deleteProperty(target, extension) && assign(extension, undefined),
      },
    );
  }

  getTypeByExtension(extension: string): string | undefined {
    return this.workbench.views.typeForExtension(extension) ?? undefined;
  }

  isExtensionRegistered(extension: string): boolean {
    return this.workbench.views.typeForExtension(extension) !== null;
  }

  /**
   * Plugins wie Media Extended nehmen Endungen weg, um sie selbst zu öffnen, und geben sie beim
   * Entladen zurück.
   */
  registerExtensions(extensions: string[], type: string): void {
    this.workbench.views.registerExtensions(extensions, type);
  }

  unregisterExtensions(extensions: string[]): void {
    this.workbench.views.unregisterExtensions(extensions);
  }

  /** Meldet den View-Typ eines Plugins ab; Typen von Mycel bleiben. */
  unregisterView(type: string): void {
    const known = registrations.get(this.workbench);
    known?.get(type)?.dispose();
    known?.delete(type);
  }

  getViewCreatorByType(type: string): ((leaf: unknown) => unknown) | undefined {
    return this.viewByType[type];
  }
}

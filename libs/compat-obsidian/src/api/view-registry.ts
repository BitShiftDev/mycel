import type { Workbench } from '@mycel/api-v2';
import { notSupported } from './not-supported';

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.viewRegistry`. Plugins fragen damit vor allem, welche
 * View-Typen und Dateiendungen es gibt. Angemeldet wird weiter über `Plugin.registerView`.
 */
export class ViewRegistryShim {
  constructor(private readonly workbench: Workbench) {}

  /** View-Typen mit ihrer Fabrik; selbst Views bauen können Plugins darüber noch nicht. */
  get viewByType(): Record<string, (leaf: unknown) => unknown> {
    return Object.fromEntries(
      this.workbench.views
        .types()
        .map((type) => [type, () => notSupported(`app.viewRegistry.viewByType["${type}"]`)]),
    );
  }

  get typeByExtension(): Record<string, string> {
    return Object.fromEntries(this.workbench.views.extensionEntries());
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

  getViewCreatorByType(type: string): ((leaf: unknown) => unknown) | undefined {
    return this.viewByType[type];
  }
}

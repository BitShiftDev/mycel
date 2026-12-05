import type { TFile } from '../vault/files';

type EmbedCreator = (...args: unknown[]) => unknown;

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.embedRegistry`, die Einbettungen je Dateiendung.
 * Plugins melden dort eigene an oder wickeln vorhandene ein. Mycel nimmt das an, zeichnet
 * Einbettungen aber noch selbst; auch die eingebauten (`md`, `canvas`) fehlen als Einträge.
 */
export class EmbedRegistryShim {
  readonly embedByExtension: Record<string, EmbedCreator> = {};

  registerExtension(extension: string, creator: EmbedCreator): void {
    this.embedByExtension[extension.toLowerCase()] = creator;
  }

  registerExtensions(extensions: string[], creator: EmbedCreator): void {
    for (const extension of extensions) this.registerExtension(extension, creator);
  }

  unregisterExtension(extension: string): void {
    delete this.embedByExtension[extension.toLowerCase()];
  }

  unregisterExtensions(extensions: string[]): void {
    for (const extension of extensions) this.unregisterExtension(extension);
  }

  isExtensionRegistered(extension: string): boolean {
    return extension.toLowerCase() in this.embedByExtension;
  }

  getEmbedCreator(file: TFile): EmbedCreator | null {
    return this.embedByExtension[file.extension.toLowerCase()] ?? null;
  }
}

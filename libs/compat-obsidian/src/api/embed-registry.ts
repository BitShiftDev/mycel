import { createMarkdownEmbed } from '../editor/markdown-embed';
import type { TFile } from '../vault/files';

type EmbedCreator = (...args: never[]) => unknown;

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.embedRegistry`, die Einbettungen je Dateiendung.
 * Plugins melden dort eigene an oder wickeln vorhandene ein. Mycel nimmt das an, zeichnet
 * Einbettungen aber noch selbst. Von den eingebauten gibt es nur `md`, über deren Editor Kanban
 * und Thino ihre eigenen Eingabefelder bauen (siehe {@link createMarkdownEmbed}); `canvas` und
 * die Medienarten fehlen.
 */
export class EmbedRegistryShim {
  readonly embedByExtension: Record<string, EmbedCreator> = { md: createMarkdownEmbed };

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

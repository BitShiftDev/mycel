import { InjectionToken } from '@angular/core';
import type { MetadataParser } from '@mycel/core';

/**
 * Parser für den Metadaten-Index. Die Renderer-App stellt ihn als Web Worker bereit
 * (Bauplan 5, P2); `libs/ui` kennt weder Worker noch Grammatik (Schichtgrenzen).
 */
export const METADATA_PARSER = new InjectionToken<MetadataParser>('METADATA_PARSER');

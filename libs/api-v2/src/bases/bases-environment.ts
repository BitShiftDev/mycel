import type { MetadataCache, Vault } from '@mycel/core';
import type { BasesEnvironment } from '@mycel/core/bases';
import moment from 'moment';
import type { Properties } from '../properties/properties';

export interface BasesEnvironmentOptions {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  /** Festgelegte Typen der Eigenschaften; ohne sie zählt nur die Schreibweise. */
  readonly properties?: () => Properties | null | undefined;
}

/**
 * Verbindet die Abfragen aus `@mycel/core` mit Vault, Index, Eigenschaftstypen und Moment.js für
 * `date.format()` (Bauplan 5, P5).
 */
export function createBasesEnvironment(options: BasesEnvironmentOptions): BasesEnvironment {
  return {
    vault: options.vault,
    metadataCache: options.metadataCache,
    propertyType: (name) => options.properties?.()?.assignedType(name) ?? null,
    now: () => new Date(),
    random: () => Math.random(),
    formatDate: (date, format) => moment(date).format(format),
  };
}

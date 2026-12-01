import { InjectionToken } from '@angular/core';
import type { SearchBackend } from '@mycel/core';

/**
 * Wo die Volltextsuche läuft. Die Renderer-App stellt sie im Index-Worker bereit (Bauplan 5,
 * P2); ohne dieses Token bleibt die Suche aus.
 */
export const SEARCH_BACKEND = new InjectionToken<SearchBackend>('SEARCH_BACKEND');

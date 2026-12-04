import { InjectionToken } from '@angular/core';
import type { GraphLayout } from '@mycel/core';

/**
 * Erzeugt das Layout für eine Graph-Ansicht. Die Renderer-App startet dafür je Ansicht einen
 * eigenen Worker (Bauplan 5, P4: Layout im Worker), damit das Rechnen weder den UI-Thread noch
 * Index und Suche aufhält. Ohne dieses Token zeigt der Graph einen Hinweis statt eines Bildes.
 */
export const GRAPH_LAYOUT_FACTORY = new InjectionToken<() => GraphLayout>('GRAPH_LAYOUT_FACTORY');

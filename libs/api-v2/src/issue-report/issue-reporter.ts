import type { IssueKind, IssueReportSection } from '@mycel/core';

/** Womit „Fehler melden“ öffnet; ohne Angaben ein Fehlerbericht ohne Bezug. */
export interface IssueReportRequest {
  readonly kind?: IssueKind;
  /** Bei „Plugin läuft nicht“: das Plugin, um das es geht. */
  readonly pluginId?: string;
  /** Die Meldung, an der man auf „Fehler melden“ geklickt hat. */
  readonly message?: string;
}

/** Öffnet den Dialog „Fehler melden“ (Bauplan 9.2, Zeile 5); stellt die App bereit. */
export interface IssueReporter {
  open(request?: IssueReportRequest): void;
}

/**
 * Ein Beitrag zum Fehlerbericht, etwa die aktivierten Community-Plugins. Wird bei jedem Öffnen neu
 * gefragt, damit der Bericht den aktuellen Stand zeigt.
 */
export interface IssueReportSource {
  readonly id: string;
  collect(): IssueReportSection;
}

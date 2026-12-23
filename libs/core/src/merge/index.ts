/**
 * @mycel/core/merge: Fassungen zusammenführen und nebeneinander zeigen.
 *
 * Ein eigener Einstieg, damit nicht im Startbundle der App landet, was nur der Sync und die
 * Konfliktansicht brauchen.
 */
export { mergeJson, type JsonMergeResult } from './merge-json';
export { restoreLineEndings } from './restore-line-endings';
export { sideBySide, takeChange, type SideChange, type SideRow } from './side-by-side';

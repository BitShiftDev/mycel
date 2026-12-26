import moment from 'moment';
// Sprachdatei für die Oberfläche von Mycel. Sie schreibt sich beim Import in dieselbe Instanz, die
// Plugins als `window.moment` und `require('obsidian').moment` bekommen, und liegt deshalb hier im
// Renderer statt in einer Bibliothek: Dort stellte schon der Import der Bibliothek in Tests die
// Sprache um.
import 'moment/locale/de';

/**
 * Stellt Moment auf die Sprache der Oberfläche (`lang` am Dokument), wie Plugins es erwarten:
 * Calendar, Natural Language Dates und Periodic Notes lesen `moment.locale()` für Wochentage,
 * Monatsnamen und den ersten Tag der Woche (Bauplan 6.2, Stufe 2). Ohne Sprachdatei bleibt Moment
 * bei Englisch. Gibt die Sprache zurück, die gilt.
 */
export function applyMomentLocale(document: Document): string {
  const lang = document.documentElement.lang.trim().toLowerCase();
  return moment.locale(lang || 'en');
}

/**
 * Legt die Sprache unter `language` in `localStorage` ab, wo Plugins aus der Zeit vor `getLanguage()`
 * sie lesen. Calendar hält Mycel sonst für englisch und stellt Moment für die ganze App um. Bei
 * Englisch fehlt der Schlüssel.
 */
export function publishLanguage(document: Document, storage: Storage): void {
  const lang = document.documentElement.lang.trim().toLowerCase();
  if (lang && lang !== 'en') storage.setItem('language', lang);
  else storage.removeItem('language');
}

import type moment from 'moment';

/** Was Variablen in Vorlagen einsetzen (Bauplan 5, P4: Vorlagen, tägliche Notizen). */
export interface TemplateContext {
  /** Name der Notiz ohne Endung, für `{{title}}`. */
  readonly title: string;
  /**
   * Bezugszeitpunkt für `{{date}}` und `{{time}}`: jetzt beim Einfügen einer Vorlage, der Tag
   * der Notiz bei täglichen Notizen.
   */
  readonly date: moment.Moment;
  /** Format von `{{date}}` ohne eigenes Format (Moment-Syntax). */
  readonly dateFormat: string;
  /** Format von `{{time}}` ohne eigenes Format (Moment-Syntax). */
  readonly timeFormat: string;
}

/**
 * `{{name}}`, `{{name:Format}}` und mit Verschiebung `{{date+1d}}`, `{{date-2w:Format}}`.
 * Einheiten wie bei Moment: y, Q, M, w, d, h, m, s. Groß- und Kleinschreibung der Namen zählt
 * nicht, die der Einheit schon (M Monat, m Minute).
 */
const VARIABLE =
  /\{\{\s*(title|date|time|yesterday|tomorrow)\s*(?:([+-])\s*(\d+)\s*([yQMwdhms]))?\s*(?::([^}]*))?\}\}/gi;

type ShiftUnit = 'y' | 'Q' | 'M' | 'w' | 'd' | 'h' | 'm' | 's';

/**
 * Setzt die Variablen einer Vorlage ein: `{{title}}`, `{{date}}`, `{{time}}`, je mit eigenem
 * Format nach Doppelpunkt, dazu `{{yesterday}}` und `{{tomorrow}}` und Verschiebungen wie
 * `{{date+1d}}`, wie sie Vorlagen für tägliche Notizen verbreitet nutzen. Unbekannte Platzhalter
 * bleiben stehen, damit Vorlagen anderer Plugins (etwa `<% %>` oder `{{query}}`) heil bleiben.
 */
export function expandTemplate(text: string, context: TemplateContext): string {
  return text.replace(
    VARIABLE,
    (
      match,
      rawName: string,
      sign: string | undefined,
      amount: string | undefined,
      unit: ShiftUnit | undefined,
      rawFormat: string | undefined,
    ) => {
      const name = rawName.toLowerCase();
      if (name === 'title') return sign || rawFormat !== undefined ? match : context.title;
      const date = context.date.clone();
      if (name === 'yesterday') date.subtract(1, 'd');
      if (name === 'tomorrow') date.add(1, 'd');
      if (sign && amount && unit) date.add((sign === '-' ? -1 : 1) * Number(amount), unit);
      const format =
        rawFormat?.trim() || (name === 'time' ? context.timeFormat : context.dateFormat);
      return date.format(format);
    },
  );
}

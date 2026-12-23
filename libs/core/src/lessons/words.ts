/** Kleinschreibung ohne Umlaute, damit „Uebungsblatt“ und „Übungsblatt“ gleich sind. */
export function fold(text: string): string {
  // check:texts Daten: Umlaute, die gleich wie ihre Umschreibung gelten.
  return text
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss');
}

/** Gleich bis auf die Endung: „Spore“ und „Sporen“, aber nicht „Mengen“ und „Mengenrechnung“. */
export function isSameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 5 && short.length / long.length >= 0.6 && long.startsWith(short);
}

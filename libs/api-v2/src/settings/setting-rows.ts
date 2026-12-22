/** Eine Zeile aus einem Einstellungs-Tab, wie sie die Suche braucht. */
export interface SettingRowText {
  readonly name: string;
  readonly desc: string;
  /** Text, der nur beim Finden zählt, etwa die Auswahl einer Liste. */
  readonly extra: string;
}

const textOf = (row: Element, selector: string) =>
  [...row.querySelectorAll(selector)].map((el) => el.textContent?.trim() ?? '').join(' ');

/** Liest die Zeilen eines Tabs aus seinem DOM; Mycels Tabs und die der Plugins sind gleich gebaut. */
export function readSettingRows(containerEl: HTMLElement): SettingRowText[] {
  return [...containerEl.querySelectorAll('.setting-item')]
    .map((row) => ({
      name: textOf(row, '.setting-item-name'),
      desc: textOf(row, '.setting-item-description'),
      extra: textOf(row, 'option'),
    }))
    .filter(({ name }) => name !== '');
}

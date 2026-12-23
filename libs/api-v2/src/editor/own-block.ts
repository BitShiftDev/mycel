import type { Text } from '@codemirror/state';

/**
 * Wo und wie ein eigener Block, etwa eine Tabelle, an der Stelle `pos` in den Text kommt: auf der
 * leeren Zeile dort, sonst unter der Zeile, jeweils mit Leerzeilen zum Text ringsum. Hinter
 * `insert` beginnt die nächste Zeile.
 */
export function ownBlock(
  doc: Text,
  pos: number,
  text: string,
): { readonly from: number; readonly insert: string } {
  const line = doc.lineAt(pos);
  const isWritten = (number: number) =>
    number >= 1 && number <= doc.lines && doc.line(number).text.trim() !== '';
  if (line.text.trim() === '') {
    return { from: line.from, insert: `${isWritten(line.number - 1) ? '\n' : ''}${text}\n` };
  }
  return { from: line.to, insert: `\n\n${text}\n${isWritten(line.number + 1) ? '\n' : ''}` };
}

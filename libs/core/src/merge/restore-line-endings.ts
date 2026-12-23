import { diffLines, normalizeLineEndings } from './line-diff';

/**
 * Gibt `text` die Zeilenenden von `original` zurück. Unveränderte Zeilen behalten genau ihres, neue
 * bekommen das häufigste. Der Editor kennt nur `\n`; sonst gälte in Git jede Zeile als geändert.
 */
export function restoreLineEndings(text: string, original: string): string {
  if (!original.includes('\r')) return text;
  const endings: string[] = original.match(/\r\n?|\n/g) ?? [];
  const count = (ending: string) => endings.filter((each) => each === ending).length;
  const usual = ['\r\n', '\n', '\r'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const lines = normalizeLineEndings(text).split('\n');
  if (endings.every((ending) => ending === usual)) return lines.join(usual);

  const before = normalizeLineEndings(original).split('\n');
  const kept: (string | undefined)[] = [];
  let position = 0;
  for (const hunk of diffLines(before, lines)) {
    for (; position < hunk.from; position++) kept.push(endings[position]);
    for (let index = 0; index < hunk.lines.length; index++) kept.push(undefined);
    position = hunk.to;
  }
  for (; position < before.length; position++) kept.push(endings[position]);
  return lines
    .map((line, index) => (index < lines.length - 1 ? line + (kept[index] ?? usual) : line))
    .join('');
}

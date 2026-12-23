/** Aufgabe mit Statuszeichen am Zeilenanfang: `- [ ] `, `  1. [x] `. */
const TASK_LINE = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([^\]\n])\]/;

/** Die Stelle des Statuszeichens in einer Zeile und das Zeichen, das ein Klick dort setzt. */
export function taskToggle(
  line: string,
): { readonly column: number; readonly mark: string } | null {
  const match = TASK_LINE.exec(line);
  if (!match) return null;
  // Offen wird erledigt, alles andere wieder offen.
  return { column: match[1]?.length ?? 0, mark: match[2] === ' ' ? 'x' : ' ' };
}

/** Schaltet die Aufgabe in der Zeile `line` (ab 0) eines Texts um; ohne Aufgabe bleibt er gleich. */
export function toggleTaskInText(text: string, line: number): string {
  const lines = text.split('\n');
  const current = lines[line];
  const toggle = current === undefined ? null : taskToggle(current);
  if (current === undefined || !toggle) return text;
  lines[line] = current.slice(0, toggle.column) + toggle.mark + current.slice(toggle.column + 1);
  return lines.join('\n');
}

/** Hakt die Aufgabe in der Zeile `line` (ab 0) ab, auch eine begonnene (`[/]`). */
export function completeTaskInText(text: string, line: number): string {
  const lines = text.split('\n');
  const current = lines[line];
  const task = current === undefined ? null : taskToggle(current);
  if (current === undefined || !task) return text;
  lines[line] = `${current.slice(0, task.column)}x${current.slice(task.column + 1)}`;
  return lines.join('\n');
}

import { diffLines } from '../text/line-diff';

/** Eine Stelle, an der sich zwei Fassungen unterscheiden; eine Seite kann leer sein. */
export interface SideChange {
  readonly kind: 'change';
  /** Nummer der Stelle, für {@link takeChange}. */
  readonly index: number;
  readonly mine: readonly string[];
  readonly theirs: readonly string[];
}

/** Ein Abschnitt der Gegenüberstellung zweier Fassungen. */
export type SideRow =
  | SideChange
  | { readonly kind: 'same'; readonly lines: readonly string[] }
  /** Ausgelassene Zeilen, die in beiden Fassungen gleich sind. */
  | { readonly kind: 'gap'; readonly count: number };

type Section = Exclude<SideRow, { kind: 'gap' }>;

/** Abwechselnd gleiche und verschiedene Abschnitte. */
function sections(mine: string, theirs: string): Section[] {
  const result: { kind: 'same' | 'change'; same: string[]; mine: string[]; theirs: string[] }[] =
    [];
  for (const { kind, text } of diffLines(mine, theirs)) {
    const type = kind === 'same' ? 'same' : 'change';
    let last = result.at(-1);
    if (last?.kind !== type) {
      last = { kind: type, same: [], mine: [], theirs: [] };
      result.push(last);
    }
    (kind === 'same' ? last.same : kind === 'removed' ? last.mine : last.theirs).push(text);
  }
  let index = 0;
  return result.map((section) =>
    section.kind === 'same'
      ? { kind: 'same', lines: section.same }
      : { kind: 'change', index: index++, mine: section.mine, theirs: section.theirs },
  );
}

/** Stellt zwei Fassungen gegenüber; um jede Stelle bleiben `context` gleiche Zeilen stehen. */
export function sideBySide(mine: string, theirs: string, context = 3): SideRow[] {
  const all = sections(mine, theirs);
  return all.flatMap((section, position): SideRow[] => {
    if (section.kind === 'change') return [section];
    const { lines } = section;
    const before = position === 0 ? 0 : context;
    const after = position === all.length - 1 ? 0 : context;
    const count = lines.length - before - after;
    // Eine einzelne Zeile auszulassen spart nichts.
    if (count <= 1) return [section];
    return [
      ...(before > 0 ? [{ kind: 'same' as const, lines: lines.slice(0, before) }] : []),
      { kind: 'gap', count },
      ...(after > 0 ? [{ kind: 'same' as const, lines: lines.slice(-after) }] : []),
    ];
  });
}

/**
 * Übernimmt eine Stelle aus der anderen Fassung in die eigene: `replace` ersetzt die eigenen
 * Zeilen, `append` setzt die anderen darunter. Zeilenenden bleiben wie in der eigenen Fassung.
 */
export function takeChange(
  mine: string,
  theirs: string,
  index: number,
  how: 'replace' | 'append',
): string {
  const lines = sections(mine, theirs).flatMap((section) => {
    if (section.kind === 'same') return section.lines;
    if (section.index !== index) return section.mine;
    return how === 'replace' ? section.theirs : [...section.mine, ...section.theirs];
  });
  return lines.join(mine.includes('\r\n') ? '\r\n' : '\n');
}

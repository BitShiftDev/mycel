import type { ToolbarPosition } from '@mycel/api-v2/editor-tools';

/** Schlüssel in `localStorage`: Die Leiste gehört zum Gerät und gilt dort für alle Vaults. */
export const TOOLBAR_STORAGE_KEY = 'mycel.format-toolbar';

/** ID eines Trenners; anders als Knöpfe darf er mehrmals vorkommen. */
export const SEPARATOR = 'separator';

export const TOOLBAR_POSITIONS: readonly ToolbarPosition[] = ['top', 'bottom', 'floating'];

/** Ein Knopf oder Trenner an seinem Platz; ausgeblendete Knöpfe behalten ihn. */
export interface ToolbarEntry {
  readonly id: string;
  readonly isHidden: boolean;
}

export interface ToolbarSettings {
  readonly isEnabled: boolean;
  readonly position: ToolbarPosition;
  readonly entries: readonly ToolbarEntry[];
}

const shown = (id: string): ToolbarEntry => ({ id, isHidden: false });

/** Vorlage „Alles“, zugleich die Vorgabe: jeder Knopf in der ursprünglichen Reihenfolge. */
export const ALL_ENTRIES: readonly ToolbarEntry[] = [
  'editor:toggle-bold',
  'editor:toggle-italics',
  'editor:toggle-strikethrough',
  'editor:toggle-highlight',
  'editor:toggle-code',
  SEPARATOR,
  'heading',
  'editor:toggle-bullet-list',
  'editor:toggle-numbered-list',
  'editor:toggle-task-list',
  'editor:toggle-blockquote',
  SEPARATOR,
  'link',
  'image',
  'editor:insert-table',
  'formula',
  'editor:insert-horizontal-rule',
].map(shown);

const SLIM: ReadonlySet<string> = new Set([
  SEPARATOR,
  'editor:toggle-bold',
  'editor:toggle-italics',
  'editor:toggle-highlight',
  'heading',
  'editor:toggle-bullet-list',
  'editor:toggle-task-list',
  'link',
]);

/** Vorlage „Schlank“: nur, was man beim Mitschreiben ständig braucht. */
export const SLIM_ENTRIES: readonly ToolbarEntry[] = ALL_ENTRIES.map(({ id }) => ({
  id,
  isHidden: !SLIM.has(id),
}));

export const DEFAULT_TOOLBAR: ToolbarSettings = {
  isEnabled: true,
  position: 'top',
  entries: ALL_ENTRIES,
};

const KNOWN: ReadonlySet<string> = new Set(ALL_ENTRIES.map(({ id }) => id));

export function isSameEntries(a: readonly ToolbarEntry[], b: readonly ToolbarEntry[]): boolean {
  return (
    a.length === b.length &&
    a.every(({ id, isHidden }, index) => id === b[index]?.id && isHidden === b[index].isHidden)
  );
}

/** Setzt einen Eintrag an eine andere Stelle; `to` zählt ohne ihn. */
export function moveEntry(
  entries: readonly ToolbarEntry[],
  from: number,
  to: number,
): readonly ToolbarEntry[] {
  const entry = entries[from];
  if (!entry || to === from || to < 0 || to >= entries.length) return entries;
  const rest = entries.filter((_, index) => index !== from);
  return [...rest.slice(0, to), entry, ...rest.slice(to)];
}

/** Was in der Leiste steht: ohne Ausgeblendetes und ohne Trenner, die nichts mehr trennen. */
export function visibleIds(entries: readonly ToolbarEntry[]): string[] {
  const ids = entries.filter(({ isHidden }) => !isHidden).map(({ id }) => id);
  return ids.filter(
    (id, index) =>
      id !== SEPARATOR ||
      (index > 0 &&
        ids[index - 1] !== SEPARATOR &&
        ids.slice(index).some((next) => next !== SEPARATOR)),
  );
}

/**
 * Liest die gespeicherten Einträge. Unbekannte und doppelte Knöpfe fallen weg; Knöpfe, die es beim
 * Speichern noch nicht gab, stehen ausgeblendet am Ende, damit eine eigene Leiste bleibt, wie sie ist.
 */
function parseEntries(value: unknown): readonly ToolbarEntry[] {
  if (!Array.isArray(value)) return ALL_ENTRIES;
  const seen = new Set<string>();
  const entries: ToolbarEntry[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { id, hidden } = item as { id?: unknown; hidden?: unknown };
    if (typeof id !== 'string' || !KNOWN.has(id) || (id !== SEPARATOR && seen.has(id))) continue;
    seen.add(id);
    entries.push({ id, isHidden: hidden === true && id !== SEPARATOR });
  }
  const added = ALL_ENTRIES.filter(({ id }) => id !== SEPARATOR && !seen.has(id));
  return [...entries, ...added.map(({ id }) => ({ id, isHidden: true }))];
}

function parse(raw: string | null): ToolbarSettings {
  let data: unknown = null;
  try {
    data = JSON.parse(raw ?? 'null');
  } catch {
    // Unlesbar gilt wie nicht gespeichert.
  }
  if (typeof data !== 'object' || data === null) return DEFAULT_TOOLBAR;
  const { enabled, position, entries } = data as Record<string, unknown>;
  return {
    isEnabled: enabled !== false,
    position: TOOLBAR_POSITIONS.find((each) => each === position) ?? DEFAULT_TOOLBAR.position,
    entries: parseEntries(entries),
  };
}

/** Nur Abweichungen; was der Nutzer nicht angefasst hat, folgt künftigen Vorgaben. */
function serialize({ isEnabled, position, entries }: ToolbarSettings): string | null {
  const data = {
    ...(isEnabled ? {} : { enabled: false }),
    ...(position === DEFAULT_TOOLBAR.position ? {} : { position }),
    ...(isSameEntries(entries, ALL_ENTRIES)
      ? {}
      : { entries: entries.map(({ id, isHidden }) => (isHidden ? { id, hidden: true } : { id })) }),
  };
  return Object.keys(data).length === 0 ? null : JSON.stringify(data);
}

/** Die Einstellungen der Leiste auf diesem Gerät. */
export class ToolbarSettingsStore {
  private current: ToolbarSettings;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
  ) {
    let raw: string | null = null;
    try {
      raw = storage?.getItem(TOOLBAR_STORAGE_KEY) ?? null;
    } catch {
      // Ohne Speicher gilt die Vorgabe.
    }
    this.current = parse(raw);
  }

  get settings(): ToolbarSettings {
    return this.current;
  }

  update(change: Partial<ToolbarSettings>): void {
    this.current = { ...this.current, ...change };
    try {
      const raw = serialize(this.current);
      if (raw === null) this.storage?.removeItem(TOOLBAR_STORAGE_KEY);
      else this.storage?.setItem(TOOLBAR_STORAGE_KEY, raw);
    } catch (error) {
      // Voller oder gesperrter Speicher: Die Änderung gilt dann nur bis zum Neustart.
      console.error('Formatierungsleiste konnte nicht gespeichert werden:', error);
    }
    for (const listener of [...this.listeners]) listener();
  }

  /** @returns Meldet den Zuhörer wieder ab. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

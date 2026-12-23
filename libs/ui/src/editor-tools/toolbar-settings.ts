import type { SnippetText, ToolbarPosition } from '@mycel/api-v2/editor-tools';

/** Schlüssel in `localStorage`: Die Leiste gehört zum Gerät und gilt dort für alle Vaults. */
export const TOOLBAR_STORAGE_KEY = 'mycel.format-toolbar';

/** ID eines Trenners; anders als Knöpfe darf er mehrmals vorkommen. */
export const SEPARATOR = 'separator';

export const TOOLBAR_POSITIONS: readonly ToolbarPosition[] = ['top', 'bottom', 'floating'];

/** Baustein mit Namen und Icon, so wie ihn der Nutzer angelegt hat. */
export interface Snippet extends SnippetText {
  readonly name: string;
  readonly icon: string;
}

/** Befehl, den der Nutzer in die Leiste gelegt hat. */
export interface ChosenCommand {
  /** Name beim Hinzufügen; er steht in der Liste, wenn es den Befehl im offenen Vault nicht gibt. */
  readonly name: string;
  /** Nur, wenn es ein anderes sein soll als das des Befehls. */
  readonly icon?: string;
}

/**
 * Ein Knopf oder Trenner an seinem Platz; ausgeblendete Knöpfe behalten ihn. Eigene Knöpfe haben
 * `command` oder `snippet`, bei beiden ist `id` die ID eines Befehls.
 */
export interface ToolbarEntry {
  readonly id: string;
  readonly isHidden: boolean;
  readonly command?: ChosenCommand;
  readonly snippet?: Snippet;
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

/** Jeder Baustein ist auch ein Befehl, mit eigenem Tastenkürzel und in der Befehlspalette. */
const SNIPPET_PREFIX = 'mycel-snippet:';

/** Die ID ist einmalig: Ein neuer Baustein soll nicht das Kürzel eines gelöschten erben. */
export function snippetEntry(snippet: Snippet): ToolbarEntry {
  return { id: `${SNIPPET_PREFIX}${crypto.randomUUID()}`, isHidden: false, snippet };
}

export function isOwnEntry({ command, snippet }: ToolbarEntry): boolean {
  return command !== undefined || snippet !== undefined;
}

/** Eine Vorlage für die mitgelieferten Knöpfe; eigene gehen nicht verloren, sondern ans Ende. */
export function withOwnEntries(
  preset: readonly ToolbarEntry[],
  current: readonly ToolbarEntry[],
): readonly ToolbarEntry[] {
  return [...preset, ...current.filter(isOwnEntry)];
}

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
export function visibleEntries(entries: readonly ToolbarEntry[]): ToolbarEntry[] {
  const shownEntries = entries.filter(({ isHidden }) => !isHidden);
  return shownEntries.filter(
    ({ id }, index) =>
      id !== SEPARATOR ||
      (index > 0 &&
        shownEntries[index - 1]?.id !== SEPARATOR &&
        shownEntries.slice(index).some((next) => next.id !== SEPARATOR)),
  );
}

const isText = (value: unknown): value is string => typeof value === 'string';

/** Der eigene Teil eines gespeicherten Knopfs; `null`, wenn er fehlt oder unvollständig ist. */
function parseOwn(id: string, item: object): Pick<ToolbarEntry, 'command' | 'snippet'> | null {
  const { command, snippet } = item as Record<string, Record<string, unknown> | null | undefined>;
  if (id.startsWith(SNIPPET_PREFIX)) {
    const { name, icon, before, after } = snippet ?? {};
    if (!isText(name) || !isText(icon) || !isText(before) || !isText(after)) return null;
    return { snippet: { name, icon, before, after } };
  }
  const { name, icon } = command ?? {};
  return isText(name) ? { command: { name, ...(isText(icon) ? { icon } : {}) } } : null;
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
    if (!isText(id) || (id !== SEPARATOR && seen.has(id))) continue;
    const own = KNOWN.has(id) ? {} : parseOwn(id, item);
    if (!own) continue;
    seen.add(id);
    entries.push({ id, isHidden: hidden === true && id !== SEPARATOR, ...own });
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
      : {
          entries: entries.map(({ isHidden, ...entry }) =>
            isHidden ? { ...entry, hidden: true } : entry,
          ),
        }),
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

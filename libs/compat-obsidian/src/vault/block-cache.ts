import { extractMetadata, type Loc, type Pos, type SectionCache } from '@mycel/api-v2';
import type { TFile } from './files';
import type { Vault } from './vault';

/** Stelle im Text wie in mdast: Zeile und Spalte ab 1, `offset` ab 0. */
export interface BlockPoint {
  readonly line: number;
  readonly column: number;
  readonly offset: number;
}

export interface BlockPosition {
  readonly start: BlockPoint;
  readonly end: BlockPoint;
}

/** Der Teil eines Knotens aus mdast, den Plugins an einem Block lesen. */
export interface BlockNode {
  /** Wie `SectionCache.type`; Punkte einer Liste stehen einzeln als `listItem` da. */
  readonly type: Exclude<SectionCache['type'], 'list'> | 'listItem';
  /** Block-ID ohne `^`; fehlt, wenn der Block keine hat. */
  readonly id?: string;
  /** Ebene einer Überschrift. */
  readonly depth?: number;
  readonly position: BlockPosition;
  /** Bei Überschriften ihr Text, bei Zitaten der Inhalt hinter dem ersten `>`. */
  readonly children?: readonly {
    readonly type: 'text' | 'paragraph';
    readonly value?: string;
    readonly position: BlockPosition;
  }[];
}

/** Ein Block, auf den ein Link zeigen kann, mit dem Text für eine Auswahlliste. */
export interface Block {
  /** Quelltext ohne Block-ID; Überschriften mit ihren Rauten. */
  readonly display: string;
  readonly node: BlockNode;
}

const BLOCK_ID = /(?:^|\s)\^[\w-]+\s*$/;

const point = ({ line, col, offset }: Loc): BlockPoint => ({
  line: line + 1,
  column: col + 1,
  offset,
});

const range = ({ start, end }: Pos): BlockPosition => ({ start: point(start), end: point(end) });

/** Bereich in einer Zeile ab `offset`, wenn davor in derselben Zeile `position` beginnt. */
function inner(position: BlockPosition, offset: number, end = position.end): BlockPosition {
  const { start } = position;
  return { start: { ...start, column: start.column + offset - start.offset, offset }, end };
}

/** Alle Blöcke einer Notiz in der Reihenfolge im Text. */
export function blocksOf(text: string): Block[] {
  const cache = extractMetadata(text);
  const display = ({ start, end }: Pos) =>
    text.slice(start.offset, end.offset).replace(BLOCK_ID, '').trim();
  const headings = new Map(cache.headings?.map((item) => [item.position.start.offset, item]));
  const blocks: Block[] = [];
  for (const { type, id, position } of cache.sections ?? []) {
    // Die Punkte einer Liste kommen einzeln dazu.
    if (type === 'list') continue;
    const node = { type, ...(id === undefined ? {} : { id }), position: range(position) };
    const source = text.slice(position.start.offset, position.end.offset);
    const heading = headings.get(position.start.offset);
    if (type === 'heading' && heading) {
      const from = position.start.offset + Math.max(0, source.indexOf(heading.heading));
      const child = { type: 'text' as const, value: heading.heading };
      blocks.push({
        display: display(position),
        node: {
          ...node,
          depth: heading.level,
          children: [{ ...child, position: inner(node.position, from) }],
        },
      });
    } else if (type === 'blockquote') {
      const from = position.start.offset + (/^\s*>[ \t]?/.exec(source)?.[0].length ?? 0);
      blocks.push({
        display: display(position),
        node: {
          ...node,
          children: [{ type: 'paragraph', position: inner(node.position, from) }],
        },
      });
    } else {
      blocks.push({ display: display(position), node });
    }
  }
  for (const { id, position } of cache.listItems ?? []) {
    blocks.push({
      display: display(position),
      node: {
        type: 'listItem',
        ...(id === undefined ? {} : { id }),
        position: range(position),
      },
    });
  }
  // Eine Block-ID in einer eigenen Zeile gehört zum Block davor und ist selbst keiner.
  return blocks
    .filter((block) => block.display !== '')
    .sort((a, b) => a.node.position.start.offset - b.node.position.start.offset);
}

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.metadataCache.blockCache`, die Blöcke einer Notiz.
 * Excalidraw bietet damit Abschnitte und Absätze zum Einbetten an und schneidet sie aus. Gelesen
 * wird immer der aktuelle Text, nicht der Index, damit Stellen und Text zusammenpassen.
 */
export class BlockCache {
  readonly #vault: Vault;

  constructor(vault: Vault) {
    this.#vault = vault;
  }

  /** `task` könnte die Abfrage abbrechen; sie ist dafür zu kurz und läuft immer durch. */
  async getForFile(_task: unknown, file: TFile): Promise<{ blocks: Block[] }> {
    return { blocks: blocksOf(await this.#vault.cachedRead(file)) };
  }
}

import {
  parsePropertyReference,
  propertyLabel,
  summaryLabel,
  valueToText,
  type BaseDefinition,
  type BaseGroup,
  type BaseResult,
  type BaseRow,
  type BaseSort,
  type BaseSummaryResult,
} from '@mycel/core/bases';
import { t } from '@mycel/i18n';
import { fileLink, fileTitle, renderValue, type CellContext } from './base-cell';

export interface BaseTableOptions extends CellContext {
  readonly base: BaseDefinition;
  readonly result: BaseResult;
  /** Zeilen, die die Suche übrig lässt; `result.rows` ohne Suche. */
  readonly rows: readonly BaseRow[];
  readonly sort: readonly BaseSort[];
  readonly groupBy: BaseSort | null;
  /** Höchstzahl gezeichneter Zeilen. */
  readonly limit: number;
  /** Schlüssel zugeklappter Gruppen. */
  readonly collapsed: ReadonlySet<string>;
}

/** Ob eine Spalte die Datei selbst benennt; solche Zellen sind Verweise auf die Datei. */
export function namesFile(column: string): boolean {
  const { type, name } = parsePropertyReference(column);
  return type === 'file' && (name === 'name' || name === 'basename' || name === 'path');
}

/** Der Text einer Zelle, wie er zu sehen ist; für die Suche in den Ergebnissen. */
export function cellText(row: BaseRow, column: string, context: CellContext): string {
  if (column === 'file.name') return fileTitle(row.file);
  return valueToText(row.value(column), context.env);
}

function element<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function headerCell(document: Document, column: string, options: BaseTableOptions): HTMLElement {
  const cell = element(document, 'th', 'bases-td');
  cell.scope = 'col';
  cell.dataset['property'] = column;
  const label = propertyLabel(options.base, column);
  const sort = options.sort.find((entry) => entry.property === column);
  const button = element(document, 'button', 'bases-table-header');
  button.type = 'button';
  button.append(element(document, 'span', 'bases-table-header-name', label));
  if (sort) {
    cell.setAttribute('aria-sort', sort.direction === 'ASC' ? 'ascending' : 'descending');
    const icon = options.icons?.createElement(
      document,
      sort.direction === 'ASC' ? 'arrow-up' : 'arrow-down',
    );
    const mark = element(document, 'span', 'bases-table-header-sort');
    mark.append(icon ?? (sort.direction === 'ASC' ? '↑' : '↓'));
    button.append(mark);
  }
  button.title =
    sort?.direction === 'ASC'
      ? t('bases.sortDescending', { column: label })
      : sort
        ? t('bases.removeSort', { column: label })
        : t('bases.sortBy', { column: label });
  cell.append(button);
  return cell;
}

function bodyRow(document: Document, row: BaseRow, options: BaseTableOptions): HTMLElement {
  const tr = element(document, 'tr', 'bases-tr');
  tr.dataset['path'] = row.file.path;
  for (const column of options.result.columns) {
    const cell = element(document, 'td', 'bases-td');
    cell.dataset['property'] = column;
    const value = row.value(column);
    if (typeof value === 'number') cell.classList.add('mod-number');
    if (namesFile(column)) {
      const text = column === 'file.name' ? fileTitle(row.file) : valueToText(value, options.env);
      cell.append(fileLink(document, row.file.path, text));
    } else {
      renderValue(cell, value, options);
    }
    tr.append(cell);
  }
  return tr;
}

function summaryRow(
  document: Document,
  summaries: ReadonlyMap<string, BaseSummaryResult>,
  options: BaseTableOptions,
): HTMLElement {
  const tr = element(document, 'tr', 'bases-tr bases-summary-row');
  for (const column of options.result.columns) {
    const cell = element(document, 'td', 'bases-td');
    const summary = summaries.get(column);
    if (summary) {
      cell.append(element(document, 'span', 'bases-summary-name', summaryLabel(summary.name)));
      const value = element(document, 'span', 'bases-summary-value');
      renderValue(value, summary.value, options);
      cell.append(value);
    }
    tr.append(cell);
  }
  return tr;
}

/** Schlüssel einer Gruppe, unter dem sie zugeklappt bleibt. */
export function groupKey(group: BaseGroup, context: CellContext): string {
  return group.key === null ? '' : `=${valueToText(group.key, context.env)}`;
}

function groupHeading(
  document: Document,
  group: BaseGroup,
  count: number,
  collapsed: boolean,
  options: BaseTableOptions,
): HTMLElement {
  const tr = element(document, 'tr', 'bases-tr bases-group-heading');
  const cell = element(document, 'th', 'bases-td');
  cell.colSpan = options.result.columns.length;
  cell.scope = 'colgroup';
  const button = element(document, 'button', 'bases-group-toggle');
  button.type = 'button';
  button.dataset['group'] = groupKey(group, options);
  button.setAttribute('aria-expanded', String(!collapsed));
  const icon = options.icons?.createElement(document, collapsed ? 'chevron-right' : 'chevron-down');
  if (icon) button.append(icon);
  const label = propertyLabel(options.base, options.groupBy!.property);
  const text =
    group.key === null
      ? t('bases.without', { column: label })
      : `${label}: ${valueToText(group.key, options.env)}`;
  button.append(
    element(document, 'span', 'bases-group-name', text),
    element(document, 'span', 'bases-group-count', String(count)),
  );
  cell.append(button);
  tr.append(cell);
  return tr;
}

/**
 * Die Tabellenansicht als `<table>`: Kopfzeile mit Sortierknöpfen, Zeilen (nach Gruppen) und
 * Zusammenfassungen. Bei Gruppen stehen deren Zusammenfassungen oben in der Gruppe, wie in der
 * öffentlichen Hilfe beschrieben.
 * @returns die Tabelle und wie viele Zeilen aus Platzgründen fehlen.
 */
export function renderTable(
  document: Document,
  options: BaseTableOptions,
): { table: HTMLTableElement; hidden: number } {
  const { result } = options;
  const table = element(document, 'table', 'bases-table');
  const head = element(document, 'thead', 'bases-thead');
  const headRow = element(document, 'tr', 'bases-tr');
  headRow.append(...result.columns.map((column) => headerCell(document, column, options)));
  head.append(headRow);
  table.append(head);

  let budget = options.limit;
  let hidden = 0;
  const addRows = (body: HTMLElement, rows: readonly BaseRow[]) => {
    const shown = rows.slice(0, budget);
    budget -= shown.length;
    hidden += rows.length - shown.length;
    body.append(...shown.map((row) => bodyRow(document, row, options)));
  };

  if (!result.groups) {
    const body = element(document, 'tbody', 'bases-tbody');
    addRows(body, options.rows);
    table.append(body);
  } else {
    const visible = new Set(options.rows);
    for (const group of result.groups) {
      const rows = group.rows.filter((row) => visible.has(row));
      // Die Suche blendet auch leer gewordene Gruppen aus.
      if (rows.length === 0 && options.rows.length < result.rows.length) continue;
      const collapsed = options.collapsed.has(groupKey(group, options));
      const body = element(document, 'tbody', 'bases-tbody bases-group');
      body.append(groupHeading(document, group, rows.length, collapsed, options));
      if (!collapsed) {
        if (group.summaries.size > 0) body.append(summaryRow(document, group.summaries, options));
        addRows(body, rows);
      }
      table.append(body);
    }
  }
  if (result.summaries.size > 0) {
    const foot = element(document, 'tfoot', 'bases-tfoot');
    foot.append(summaryRow(document, result.summaries, options));
    table.append(foot);
  }
  return { table, hidden };
}

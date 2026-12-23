import { t } from '@mycel/i18n';
import type { Menu } from '../menu/menu';
import { columnCount, rowCount, type TableAlign, type TableModel } from './table-model';

/** Zeilen oder Spalten, auf die ein Menü wirkt; aufsteigend und nie leer. */
export interface TableTarget {
  readonly kind: 'row' | 'column';
  readonly items: readonly number[];
}

/** Was die Menüs auslösen; jede Aktion ist eine Änderung am Text im Editor. */
export interface TableMenuActions {
  insert(kind: 'row' | 'column', at: number, count: number): void;
  duplicate(target: TableTarget): void;
  move(target: TableTarget, delta: -1 | 1): void;
  align(target: TableTarget, align: TableAlign): void;
  sort(column: number, descending: boolean): void;
  clear(target: TableTarget): void;
  remove(target: TableTarget): void;
  copy(format: 'markdown' | 'tabs'): void;
  editSource(): void;
  removeTable(): void;
  copyRange(format: 'markdown' | 'tabs'): void;
  clearRange(): void;
}

const ALIGNMENTS = [
  { align: 'left', label: 'table.alignLeft', icon: 'text-align-start' },
  { align: 'center', label: 'table.alignCenter', icon: 'text-align-center' },
  { align: 'right', label: 'table.alignRight', icon: 'text-align-end' },
] as const;

/** Lassen sich alle um eine Stelle verschieben? Die Kopfzeile bleibt oben, der Rand ist Schluss. */
export function canMove(model: TableModel, target: TableTarget, delta: -1 | 1): boolean {
  const min = target.kind === 'row' ? 1 : 0;
  const last = (target.kind === 'row' ? rowCount(model) : columnCount(model)) - 1;
  return target.items[0]! + delta >= min && target.items.at(-1)! + delta <= last;
}

/** Menü für Zeilen oder Spalten; bei mehreren steht oben, worauf es wirkt. */
export function fillTargetMenu(
  menu: Menu,
  model: TableModel,
  target: TableTarget,
  actions: TableMenuActions,
): void {
  const { kind, items } = target;
  const count = items.length;
  const isRow = kind === 'row';
  if (count > 1) {
    menu.addItem({
      title: t(isRow ? 'table.rowsSelected' : 'table.columnsSelected', { count }),
      label: true,
      onClick: () => undefined,
    });
  }
  menu
    .addItem({
      title: t(isRow ? 'table.insertAbove' : 'table.insertLeft'),
      icon: 'plus',
      onClick: () => actions.insert(kind, items[0]!, count),
    })
    .addItem({
      title: t(isRow ? 'table.insertBelow' : 'table.insertRight'),
      icon: 'plus',
      onClick: () => actions.insert(kind, items.at(-1)! + 1, count),
    })
    .addItem({
      title: t('table.duplicate'),
      icon: 'copy-plus',
      onClick: () => actions.duplicate(target),
    })
    .addSeparator();
  if (!isRow) {
    for (const { align, label, icon } of ALIGNMENTS) {
      const checked = items.every((column) => model.align[column] === align);
      menu.addItem({
        title: t(label),
        icon,
        checked,
        onClick: () => actions.align(target, checked ? null : align),
      });
    }
    menu.addSeparator();
    if (count === 1) {
      const disabled = rowCount(model) < 3;
      menu
        .addItem({
          title: t('table.sortAscending'),
          icon: 'arrow-down-narrow-wide',
          disabled,
          onClick: () => actions.sort(items[0]!, false),
        })
        .addItem({
          title: t('table.sortDescending'),
          icon: 'arrow-down-wide-narrow',
          disabled,
          onClick: () => actions.sort(items[0]!, true),
        })
        .addSeparator();
    }
  }
  menu
    .addItem({
      title: t(isRow ? 'panes.moveUp' : 'table.moveLeft'),
      icon: isRow ? 'arrow-up' : 'arrow-left',
      disabled: !canMove(model, target, -1),
      onClick: () => actions.move(target, -1),
    })
    .addItem({
      title: t(isRow ? 'panes.moveDown' : 'table.moveRight'),
      icon: isRow ? 'arrow-down' : 'arrow-right',
      disabled: !canMove(model, target, 1),
      onClick: () => actions.move(target, 1),
    })
    .addSeparator();
  if (isRow) {
    menu.addItem({
      title: t('table.clear'),
      icon: 'eraser',
      onClick: () => actions.clear(target),
    });
  }
  menu.addItem({
    title: removeLabel(model, target),
    icon: 'trash-2',
    warning: true,
    onClick: () => actions.remove(target),
  });
}

function removeLabel(model: TableModel, { kind, items }: TableTarget): string {
  const count = items.length;
  if (kind === 'column' && count === columnCount(model)) return t('table.deleteTable');
  if (count === 1) return t('common.delete');
  return t(kind === 'row' ? 'table.deleteRows' : 'table.deleteColumns', { count });
}

function addCopyItems(menu: Menu, copy: TableMenuActions['copy']): Menu {
  return menu
    .addItem({
      title: t('table.copyMarkdown'),
      icon: 'copy',
      onClick: () => copy('markdown'),
    })
    .addItem({
      title: t('table.copyForSpreadsheet'),
      icon: 'file-spreadsheet',
      onClick: () => copy('tabs'),
    })
    .addSeparator();
}

/** Einträge für ein markiertes Rechteck; die für seine Zeilen und Spalten kommen danach. */
export function fillRangeMenu(
  menu: Menu,
  count: number,
  editable: boolean,
  actions: TableMenuActions,
): void {
  menu.addItem({
    title: t('table.cellsSelected', { count }),
    label: true,
    onClick: () => undefined,
  });
  addCopyItems(menu, actions.copyRange);
  if (!editable) return;
  menu
    .addItem({
      title: t('table.clear'),
      icon: 'eraser',
      onClick: () => actions.clearRange(),
    })
    .addSeparator();
}

/** Menü an der Ecke, für die Tabelle als Ganzes. */
export function fillTableMenu(menu: Menu, actions: TableMenuActions): void {
  addCopyItems(menu, actions.copy)
    .addItem({
      title: t('table.source'),
      icon: 'code-xml',
      onClick: () => actions.editSource(),
    })
    .addSeparator()
    .addItem({
      title: t('table.deleteTable'),
      icon: 'trash-2',
      warning: true,
      onClick: () => actions.removeTable(),
    });
}

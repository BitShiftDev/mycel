import type { Extension } from '@codemirror/state';
import { LazyEditorModule } from '../editor/lazy-extension';
import type { IconRegistry } from '../icons/icon-registry';
import type { CellContext } from './table-cell-contents';

const tableEditorModule = new LazyEditorModule(() => import('./table-editor'));

/** Lädt den Tabellen-Editor beim ersten Gebrauch; er gehört nicht ins Startbundle. */
export function loadTableEditor(): Promise<typeof import('./table-editor')> {
  return tableEditorModule.load();
}

/** Tabellen-Editor für einen Editor; bis er geladen ist, steht der Quelltext der Tabelle da. */
export function lazyTableEditor(icons?: IconRegistry, content?: CellContext): Extension {
  return tableEditorModule.extension((module) => module.tableEditor(icons, content));
}

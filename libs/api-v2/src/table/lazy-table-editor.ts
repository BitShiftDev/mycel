import { Compartment, type Extension } from '@codemirror/state';
import { ViewPlugin } from '@codemirror/view';
import type { IconRegistry } from '../icons/icon-registry';
import type { CellContext } from './table-cell-contents';

type TableModule = typeof import('./table-editor');

let loaded: TableModule | null = null;
let loading: Promise<TableModule> | null = null;

/** Lädt den Tabellen-Editor beim ersten Gebrauch; er gehört nicht ins Startbundle. */
export function loadTableEditor(): Promise<TableModule> {
  loading ??= import('./table-editor').then((module) => (loaded = module));
  return loading;
}

/**
 * Tabellen-Editor für einen Editor, ohne ihn ins Startbundle zu ziehen (Bauplan 5, P4): Ist der
 * Chunk geladen, steht die Erweiterung sofort da, sonst kommt sie nach dem Laden dazu und der
 * Quelltext der Tabelle steht bis dahin im Text.
 */
export function lazyTableEditor(icons?: IconRegistry, content?: CellContext): Extension {
  if (loaded) return loaded.tableEditor(icons, content);
  const slot = new Compartment();
  return [
    slot.of([]),
    ViewPlugin.define((view) => {
      let destroyed = false;
      loadTableEditor().then(
        (module) => {
          if (!destroyed)
            view.dispatch({ effects: slot.reconfigure(module.tableEditor(icons, content)) });
        },
        (error: unknown) => console.error('Tabellen-Editor konnte nicht geladen werden:', error),
      );
      return {
        destroy: () => {
          destroyed = true;
        },
      };
    }),
  ];
}

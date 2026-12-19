import {
  SPELLCHECK_CHANNELS,
  type SpellContextMenuRequest,
  type SpellcheckState,
} from '@mycel/core';
import type { SpellcheckControl } from '@mycel/ui';

/** Der Teil von Electrons `ipcRenderer`, den die Verwaltung braucht. */
export interface IpcRendererLike {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): unknown;
  removeListener(channel: string, listener: (event: unknown, ...args: unknown[]) => void): unknown;
}

/**
 * Schalter, Sprachen und Wörter der Rechtschreibprüfung über `ipcRenderer`. Liegt in einer eigenen
 * Datei, die nur per `import()` kommt: Das Startbundle hat keinen Platz (Bauplan 9.1, Schritt 4).
 */
export function createElectronSpellcheckControl(ipcRenderer: IpcRendererLike): SpellcheckControl {
  const ask = async (channel: string, ...args: unknown[]): Promise<SpellcheckState> =>
    (await ipcRenderer.invoke(channel, ...args)) as SpellcheckState;
  return {
    status: () => ask(SPELLCHECK_CHANNELS.status),
    setEnabled: (enabled) => ask(SPELLCHECK_CHANNELS.setEnabled, enabled),
    setLanguages: (languages) => ask(SPELLCHECK_CHANNELS.setLanguages, [...languages]),
    addWord: (word) => ask(SPELLCHECK_CHANNELS.addWord, word),
    removeWord: (word) => ask(SPELLCHECK_CHANNELS.removeWord, word),
    onChanged(listener) {
      const handler = (_event: unknown, state: unknown) => listener(state as SpellcheckState);
      ipcRenderer.on(SPELLCHECK_CHANNELS.changed, handler);
      return () => void ipcRenderer.removeListener(SPELLCHECK_CHANNELS.changed, handler);
    },
    onContextMenu(listener) {
      const handler = (_event: unknown, request: unknown) =>
        listener(request as SpellContextMenuRequest);
      ipcRenderer.on(SPELLCHECK_CHANNELS.contextMenu, handler);
      return () => void ipcRenderer.removeListener(SPELLCHECK_CHANNELS.contextMenu, handler);
    },
  };
}

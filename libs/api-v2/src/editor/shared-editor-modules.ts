import * as codemirrorCommands from '@codemirror/commands';
import * as codemirrorLanguage from '@codemirror/language';
import * as codemirrorSearch from '@codemirror/search';
import * as codemirrorState from '@codemirror/state';
import * as codemirrorView from '@codemirror/view';
import * as lezerCommon from '@lezer/common';
import * as lezerHighlight from '@lezer/highlight';

/**
 * Die eine Instanz je `@codemirror/*`- und `@lezer/*`-Paket, die auch der Editor nutzt. Der
 * Plugin-Loader gibt genau diese Objekte an das `require` der Plugins weiter; ein zweites
 * Exemplar ließe ihre Editor-Erweiterungen still scheitern (Bauplan 3 und 4.1, Regel 7).
 *
 * `@codemirror/state` und `@codemirror/view` sind in `package.json` auf die Versionen gepinnt,
 * die das Paket `obsidian` als Peer-Abhängigkeit nennt.
 */
export const SHARED_EDITOR_MODULES: ReadonlyMap<string, unknown> = new Map<string, unknown>([
  ['@codemirror/commands', codemirrorCommands],
  ['@codemirror/language', codemirrorLanguage],
  ['@codemirror/search', codemirrorSearch],
  ['@codemirror/state', codemirrorState],
  ['@codemirror/view', codemirrorView],
  ['@lezer/common', lezerCommon],
  ['@lezer/highlight', lezerHighlight],
]);

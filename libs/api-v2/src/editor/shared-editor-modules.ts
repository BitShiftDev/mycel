import * as codemirrorAutocomplete from '@codemirror/autocomplete';
import * as codemirrorCommands from '@codemirror/commands';
import * as codemirrorLanguage from '@codemirror/language';
import * as codemirrorLint from '@codemirror/lint';
import * as codemirrorSearch from '@codemirror/search';
import * as codemirrorState from '@codemirror/state';
import * as codemirrorView from '@codemirror/view';
import * as lezerCommon from '@lezer/common';
import * as lezerHighlight from '@lezer/highlight';
import * as lezerLr from '@lezer/lr';
import { tokenClassNodeProp } from '@mycel/markdown';

/**
 * Die eine Instanz je `@codemirror/*`- und `@lezer/*`-Paket, die auch der Editor nutzt. Der
 * Plugin-Loader gibt genau diese Objekte an das `require` der Plugins weiter; ein zweites
 * Exemplar ließe ihre Editor-Erweiterungen still scheitern (Bauplan 3 und 4.1, Regel 7).
 *
 * `@codemirror/state` und `@codemirror/view` sind in `package.json` auf die Versionen gepinnt,
 * die das Paket `obsidian` als Peer-Abhängigkeit nennt. `autocomplete`, `lint` und `@lezer/lr`
 * stecken ohnehin im Editor (über `@codemirror/lang-markdown`); Plugins wie Excalidraw und Latex
 * Suite verlangen sie direkt.
 */
export const SHARED_EDITOR_MODULES: ReadonlyMap<string, unknown> = new Map<string, unknown>([
  ['@codemirror/autocomplete', codemirrorAutocomplete],
  ['@codemirror/commands', codemirrorCommands],
  // Obsidians Fassung exportiert zusätzlich `tokenClassNodeProp`; ohne den Namen stürzen die
  // Editor-Erweiterungen von Dataview und Code Styler beim ersten Durchlauf ab.
  ['@codemirror/language', { ...codemirrorLanguage, tokenClassNodeProp }],
  ['@codemirror/lint', codemirrorLint],
  ['@codemirror/search', codemirrorSearch],
  ['@codemirror/state', codemirrorState],
  ['@codemirror/view', codemirrorView],
  ['@lezer/common', lezerCommon],
  ['@lezer/highlight', lezerHighlight],
  ['@lezer/lr', lezerLr],
]);

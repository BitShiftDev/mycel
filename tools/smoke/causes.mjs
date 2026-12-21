// Fehlerursachen im Smoke-Test: ordnet jede Meldung eines Plugins einer Ursache zu, damit der
// Bericht über tausende Plugins zeigt, woran es liegt (fehlende API, Internet, externe Programme,
// View ohne Zustand …) und nicht nur, dass etwas scheitert. Reine Funktionen, ohne Electron testbar.
//
// Die Regeln sind Heuristiken über den Wortlaut der Meldungen. Sie entscheiden je Meldung, die
// erste passende gewinnt; ein Plugin hat danach alle Ursachen seiner Meldungen und eine
// Hauptursache, die nach {@link CAUSES} die wichtigste ist.

/**
 * Ursachen in der Reihenfolge, in der sie als Hauptursache zählen. Zuerst, was Mycel beheben
 * kann, dann, was an der Testumgebung liegt, zuletzt, was sich nicht zuordnen lässt.
 */
export const CAUSES = /** @type {const} */ ({
  'api-fehlt': {
    label: 'Fehlende öffentliche API',
    hint: 'Name aus `obsidian.d.ts`, den Mycel nicht oder nicht vollständig bereitstellt.',
  },
  interna: {
    label: 'Fehlende Interna',
    hint: 'Undokumentierte Teile von `app` (`app.plugins`, `viewRegistry`, `setting` …), die nicht in `obsidian.d.ts` stehen.',
  },
  codemirror5: {
    label: 'CodeMirror 5 (veraltet)',
    hint: '`registerCodeMirror` und der Editor vor Version 0.13; Mycel hat nur CodeMirror 6.',
  },
  node: {
    label: 'Node oder Electron',
    hint: 'Fehlende Module, `require` im Worker, globale Node-Namen, `electron`.',
  },
  abweichung: {
    label: 'Mycel verhält sich anders',
    hint: 'Mycel lehnt etwas bewusst ab oder reagiert anders als erwartet (eingefrorene Objekte, Tabs, Ordner).',
  },
  extern: {
    label: 'Externes Programm, Konto oder Dienst',
    hint: 'Programm nicht installiert, nicht angemeldet, API-Schlüssel oder Server fehlt.',
  },
  netzwerk: {
    label: 'Internet',
    hint: 'Abruf aus dem Netz scheiterte. Im Container ist das Internet gesperrt; mit Netz bestehen diese Plugins wahrscheinlich.',
  },
  'view-zustand': {
    label: 'View ohne Zustand',
    hint: 'Fehler erst beim Öffnen der View mit leerem Zustand (`setViewState({ type })`), wie es kein Plugin selbst tut.',
  },
  zeit: {
    label: 'Zeitüberschreitung',
    hint: 'Start, Laden oder Views dauerten länger als das Zeitlimit.',
  },
  sonstige: {
    label: 'Laufzeitfehler ohne erkannte Ursache',
    hint: 'Fehler im Plugin, die keine Regel erkennt; oft Folgefehler einer Lücke, die nur der Stacktrace zeigt.',
  },
});

/** @typedef {keyof typeof CAUSES} Cause */

/** Ursachen, die an der Testumgebung liegen und nicht an Mycel. */
export const ENVIRONMENT_CAUSES = /** @type {readonly Cause[]} */ (['netzwerk', 'extern']);

const NETWORK =
  /net::ERR_|WebSocket connection|check your (?:internet )?connection|Failed to fetch|NetworkError|ERR_TUNNEL|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|getaddrinfo|socket hang up|fetch failed|server responded with a status of|Request failed, status \d+|status code \d{3}|CORS|tunneling socket/i;

const EXTERNAL =
  /command not found|not found in PATH|spawn \S+ ENOENT|ENOENT[^\n]*spawn|is not installed|not installed|not logged in|please log ?in|sign in|api[ _-]?key|access token|unauthori[sz]ed|\b401\b|\b403\b|ACP connection|daemon|Zotero|Could not get file \S+ from repository|no such host|connect to (?:the )?server|Ollama|LM Studio|localhost:\d+|127\.0\.0\.1/i;

const CODEMIRROR5 =
  /registerCodeMirror|CodeMirror is not defined|\.cm\.(?:on|off|getDoc|refresh)\b/;

const NODE_MODULE = /verlangt Modul "|Cannot find module|require is not defined|electron/;
/** Eigenschaften von `electron`, an denen Plugins scheitern, wenn `require('electron')` fehlt. */
const ELECTRON_MEMBER =
  /\(reading '(?:remote|BrowserWindow|nativeImage|createFromDataURL|getCurrentWindow|getCurrentWebContents|webContents|ipcRenderer|safeStorage|webFrame|webUtils)'\)/;
const NODE_GLOBALS = new Set([
  'require',
  'module',
  'process',
  'Buffer',
  'global',
  '__dirname',
  'setImmediate',
]);

/**
 * Eigene Meldungen von Mycel, wenn es etwas bewusst anders macht, und Fehler, die aus der eigenen
 * Implementierung kommen: `#private`-Felder brechen Plugins, die Methoden auf fremde Objekte
 * übertragen; eingefrorene Objekte brechen Plugins, die Methoden überschreiben.
 */
const DEVIATION =
  /Cannot (?:read|write) private member|kann nicht von Plugins erzeugt werden|ist dem Workspace unbekannt|object is not extensible|Cannot (?:define|redefine|assign to read only) property|Cannot add property|Ordner "[^"]+" fehlt|mycel:vault:call|wird von Mycel bewusst nicht/;

/**
 * Undokumentierte Teile der App, an denen Plugins hängen, auch wenn der Aufruf nicht über `app`
 * läuft (`const { plugins } = this.app`).
 */
const INTERNAL_OBJECT =
  /^(?:plugins|internalPlugins|viewRegistry|embedRegistry|dragManager|setting|commands|hotkeyManager|customCss|foldManager|statusBar|mobileToolbar)$/;
/** Meldungen von Plugins, die selbst merken, dass ihr Eingriff in Interna nicht greift. */
const INTERNAL_HINT =
  /API surface probably changed|failed to (?:hook|patch)|could not (?:find|patch) (?:the )?(?:internal|private)/i;

const GENERIC_TYPE_ERROR =
  /Cannot read properties of (?:undefined|null)|Cannot set properties of (?:undefined|null)|is not iterable|is (?:undefined|null)\b|Cannot convert undefined or null|Tab zeigt "/;

/**
 * @typedef {{ names: ReadonlySet<string>, appMembers: ReadonlySet<string> }} PublicApi
 *   `names`: alle Namen aus `obsidian.d.ts`; `appMembers`: Eigenschaften der Klasse `App`
 */

/** Ohne Typdefinitionen gilt jeder Name als unbekannt; die Ursachen werden dann gröber. */
export const NO_API = /** @type {PublicApi} */ ({ names: new Set(), appMembers: new Set() });

/**
 * Ob der Aufruf `chain` (`this.app.plugins.on`) Interna braucht: einen Teil von `app`, der nicht
 * in `obsidian.d.ts` steht, oder eine Methode, die es dort nirgends gibt.
 * @param {string[]} chain
 * @param {PublicApi} api
 */
function isInternalCall(chain, api) {
  const name = chain.at(-1) ?? '';
  const appAt = chain.indexOf('app');
  if (appAt >= 0) {
    const member = chain[appAt + 1];
    if (member !== undefined && member !== name && !api.appMembers.has(member)) return true;
    return !api.names.has(name);
  }
  if (chain.slice(0, -1).some((part) => INTERNAL_OBJECT.test(part))) return !api.names.has(name);
  // Minifizierte Interna enden oft auf `_` (`getVimGlobalState_`).
  return name.endsWith('_') && !api.names.has(name);
}

/**
 * Ursache einer einzelnen Meldung.
 * @param {string} message erste Zeile genügt, mehr schadet nicht
 * @param {string} phase `laden`, `notiz`, `views` oder `entladen`
 * @param {PublicApi} api
 * @returns {Cause}
 */
export function causeOfMessage(message, phase, api) {
  const line = message.split('\n').find((part) => part.trim() !== '') ?? '';
  if (/Zeitüberschreitung nach \d+ ms/.test(line)) return 'zeit';
  if (/wird von Mycel noch nicht unterstützt/.test(line)) return 'api-fehlt';
  if (CODEMIRROR5.test(line)) return 'codemirror5';
  if (DEVIATION.test(line)) return 'abweichung';

  const global = /ReferenceError: ([\w$]+) is not defined/.exec(line)?.[1];
  if (global && NODE_GLOBALS.has(global)) return 'node';
  if (NODE_MODULE.test(line) || ELECTRON_MEMBER.test(line)) return 'node';
  if (global && api.names.has(global)) return 'api-fehlt';
  if (INTERNAL_HINT.test(line)) return 'interna';

  // `(0 , x.requestUrl) is not a function`: so ruft esbuild einen Import aus `obsidian` auf.
  const imported = /\(0\s*,\s*[\w$]+\.([\w$]+)\) is not a (?:function|constructor)/.exec(line)?.[1];
  if (imported && api.names.has(imported)) return 'api-fehlt';
  const call = /([\w$.]+) is not a (?:function|constructor)/.exec(line)?.[1];
  if (call && !imported) {
    const chain = call.split('.');
    const name = chain.at(-1) ?? '';
    if (isInternalCall(chain, api)) return 'interna';
    // `this.app.workspace.getLeavesOfType`: öffentlicher Name an einem Objekt der API.
    if (api.names.has(name) && chain.some((part) => part === 'app' || api.appMembers.has(part))) {
      return 'api-fehlt';
    }
  }

  if (EXTERNAL.test(line)) return 'extern';
  if (NETWORK.test(line)) return 'netzwerk';
  if (phase === 'views' && GENERIC_TYPE_ERROR.test(line)) return 'view-zustand';
  return 'sonstige';
}

/**
 * Ursachen eines Plugins: alle, die in seinen Meldungen vorkommen, und die Hauptursache.
 * @param {{
 *   timedOut?: boolean,
 *   loadError: string | null,
 *   views: readonly { ok: boolean, error?: string }[],
 *   pluginErrors: readonly { phase: string, message: string }[],
 * }} plugin
 * @param {PublicApi} api
 * @returns {{ main: Cause | null, all: Cause[] }}
 */
export function pluginCauses(plugin, api) {
  /** @type {Set<Cause>} */
  const found = new Set();
  if (plugin.timedOut) found.add('zeit');
  if (plugin.loadError) found.add(causeOfMessage(plugin.loadError, 'laden', api));
  for (const view of plugin.views) {
    if (!view.ok && view.error) found.add(causeOfMessage(view.error, 'views', api));
  }
  for (const error of plugin.pluginErrors) {
    found.add(causeOfMessage(error.message, error.phase, api));
  }
  const all = /** @type {Cause[]} */ (Object.keys(CAUSES)).filter((cause) => found.has(cause));
  // Wer nicht fertig wurde, hat womöglich nur die ersten Meldungen hinterlassen.
  return { main: plugin.timedOut ? 'zeit' : (all[0] ?? null), all };
}

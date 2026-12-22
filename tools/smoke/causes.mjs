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
  einrichtung: {
    label: 'Einrichtung, Dateien oder anderes Plugin',
    hint: 'Das Plugin braucht ein anderes Plugin (meist Dataview), Dateien außerhalb des Releases oder eine Einrichtung, die der Test-Vault nicht hat.',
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
export const ENVIRONMENT_CAUSES = /** @type {readonly Cause[]} */ ([
  'netzwerk',
  'extern',
  'einrichtung',
]);

const NETWORK =
  /net::ERR_|Internetverbindung|internet connection|WebSocket connection|check your (?:internet )?connection|Failed to fetch|NetworkError|ERR_TUNNEL|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|getaddrinfo|socket hang up|fetch failed|server responded with a status of|Request failed, status \d+|status code \d{3}|CORS|tunneling socket/i;

const EXTERNAL =
  /command not found|Command failed:|PythonShell|Jupyter|executable was not found|not connected to|api token|token (?:has not been set|required)|not found in PATH|spawn \S+ ENOENT|ENOENT[^\n]*spawn|is not installed|not installed|not logged in|please log ?in|sign in|api[ _-]?key|access token|unauthori[sz]ed|\b401\b|\b403\b|ACP connection|daemon|Zotero|Could not get file \S+ from repository|no such host|connect to (?:the )?server|Ollama|LM Studio|localhost:\d+|127\.0\.0\.1/i;

const CODEMIRROR5 =
  /registerCodeMirror|CodeMirror is not (?:defined|a function)|\.cm\.(?:on|off|getDoc|refresh)\b/;

const NODE_MODULE =
  /verlangt Modul "|Cannot find module|require is not defined|electron|remote module isn't available/i;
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
  /Cannot (?:read|write) private member|which has only a getter|Config merge conflict|"[^"]+" existiert bereits|kann nicht von Plugins erzeugt werden|ist dem Workspace unbekannt|object is not extensible|Cannot (?:define|redefine|assign to read only) property|Cannot add property|Ordner "[^"]+" fehlt|mycel:vault:call|wird von Mycel bewusst nicht/;

/**
 * Undokumentierte Teile der App, an denen Plugins hängen, auch wenn der Aufruf nicht über `app`
 * läuft (`const { plugins } = this.app`).
 */
const INTERNAL_OBJECT =
  /^(?:plugins|internalPlugins|viewRegistry|embedRegistry|dragManager|setting|commands|hotkeyManager|customCss|foldManager|statusBar|mobileToolbar)$/;
/** Objekte der API, deren undokumentierte Methoden Plugins aufrufen. */
const INTERNAL_HOLDER = /^(?:view|leaf|adapter|fileManager|metadataCache)$/;
/** Meldungen von Plugins, die selbst merken, dass ihr Eingriff in Interna nicht greift. */
const INTERNAL_HINT =
  /API surface probably changed|failed to (?:hook|patch)|could not (?:find|patch) (?:the )?(?:internal|private)/i;

/**
 * Das Plugin braucht etwas, das der Test-Vault nicht hat: ein anderes Plugin, Dateien neben
 * `main.js`, die nicht im Release liegen (Mycels eigenes `ENOENT: "…" fehlt.`), Dateien außerhalb
 * des Vaults (Node-Meldung `ENOENT: no such file`) oder eine erste Einrichtung.
 */
const SETUP =
  /dataview (?:is not avaliable|is not available|plugin is not enabled|API)|Could not access Dataview|plugin not found|requires? the \S+ plugin|ENOENT: "[^"]+" fehlt|ENOENT: no such file or directory|Failed to read file|can't access directory|No active \w+ selected|not ready yet|not initialized|Cannot find the file .+ to use as the/i;

/** `path.join(adapter.basePath, …)`, wenn `basePath` fehlt. */
const PATH_UNDEFINED =
  /The "(?:path|from|to)" argument must be of type string\. Received undefined/;

/** Fehlende Icons: Plugins nutzen die Namen des Icon-Sets, das Obsidian mitbringt. */
const ICON_MISSING = /icon (?:"[^"]+" )?not found|'[\w-]+' icon not found/i;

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
  // `workspace.foo()` ohne `app` davor: meist `const { workspace } = this.app`.
  const start = appAt >= 0 ? appAt + 1 : api.appMembers.has(chain[0] ?? '') ? 0 : -1;
  if (start >= 0) {
    const member = chain[start];
    if (member !== undefined && member !== name && !api.appMembers.has(member)) return true;
    return !api.names.has(name);
  }
  // Methoden von Views und Tabs, die `obsidian.d.ts` nicht kennt (`leaf.isVisible`).
  if (chain.slice(0, -1).some((part) => INTERNAL_HOLDER.test(part))) return !api.names.has(name);
  if (chain.slice(0, -1).some((part) => INTERNAL_OBJECT.test(part))) return !api.names.has(name);
  // Minifizierte Interna enden oft auf `_` (`getVimGlobalState_`).
  return name.endsWith('_') && !api.names.has(name);
}

/**
 * Zeilen, die `new Function` vor den Plugin-Code setzt (`evaluate-common-js.ts`); um so viel sind
 * Zeilennummern im Stacktrace verschoben.
 */
const FUNCTION_HEADER_LINES = 2;

/**
 * Der Ausdruck, der bei `Cannot read properties of undefined (reading 'x')` undefiniert war, aus
 * der ersten Fundstelle im Plugin-Code (`plugin:<id>/main.js:Zeile:Spalte`). Die Spalte zeigt auf
 * `x`; davor steht `objekt.x` oder `objekt?.x`. Gibt die Kette ohne `?` zurück, etwa
 * `app.workspace.rightSidebarToggleButtonEl`, oder `null`, wenn sie sich nicht lesen lässt
 * (Klammern, Indexzugriffe, keine Fundstelle).
 * @param {string} message mit Stacktrace
 * @param {string} source `main.js` des Plugins
 */
export function undefinedReceiver(message, source) {
  const frame = /plugin:[^/\s)]+\/main\.js:(\d+):(\d+)/.exec(message);
  if (!frame) return null;
  const text = source.split('\n')[Number(frame[1]) - 1 - FUNCTION_HEADER_LINES];
  if (text === undefined) return null;
  let dot = Number(frame[2]) - 2;
  if (text[dot] !== '.') return null;
  if (text[dot - 1] === '?') dot--;
  const chain = /((?:[\w$]+\??\.)*[\w$]+)$/.exec(text.slice(Math.max(0, dot - 300), dot))?.[1];
  return chain ? chain.replace(/\?\./g, '.') : null;
}

/** Teile von `electron`, die als undefinierter Ausdruck auftauchen, wenn `require('electron')` fehlt. */
const ELECTRON_OBJECT =
  /^(?:remote|globalShortcut|BrowserWindow|nativeImage|ipcRenderer|webContents|safeStorage|webFrame|webUtils|clipboard|shell|dialog)$/;

/**
 * Ursache, wenn der Ausdruck `chain` undefiniert war: ein Teil der App, den `obsidian.d.ts` nicht
 * kennt (Interna), einer, den es kennt und Mycel nicht liefert (fehlende API), ein Export des
 * Moduls `obsidian` (`De.BasesQueryResult`) oder ein Teil von `electron`.
 * @param {string[]} chain
 * @param {PublicApi} api
 * @returns {Cause | null}
 */
function causeOfUndefined(chain, api) {
  if (chain.some((part) => ELECTRON_OBJECT.test(part))) return 'node';
  // `workspace.activeLeaf` ohne `app` davor: meist `const { workspace } = this.app`.
  const appAt = chain.indexOf('app');
  const start = appAt >= 0 ? appAt + 1 : api.appMembers.has(chain[0] ?? '') ? 0 : -1;
  if (start >= 0 && chain.length > start) {
    const member = /** @type {string} */ (chain[start]);
    if (!api.appMembers.has(member)) return 'interna';
    return chain.slice(start + 1).every((part) => api.names.has(part)) ? 'api-fehlt' : 'interna';
  }
  const last = chain.at(-1) ?? '';
  // `this.app` undefiniert: ein Objekt der App ohne Rückverweis `app` (etwa `app.commands`), an
  // dem ein Plugin eine Methode ersetzt hat.
  if (last === 'app' && chain.length > 1) return 'interna';
  if (chain.length === 2 && /^[A-Z]/.test(last) && api.names.has(last)) return 'api-fehlt';
  // `this.plugins` ist meist ein eigenes Feld des Plugins, `b.plugins` eher `app.plugins`.
  if (chain.some((part, i) => i > 0 && chain[0] !== 'this' && INTERNAL_OBJECT.test(part))) {
    return 'interna';
  }
  return null;
}

/**
 * Ursache einer einzelnen Meldung.
 * @param {string} message erste Zeile genügt, mehr schadet nicht
 * @param {string} phase `laden`, `notiz`, `views` oder `entladen`
 * @param {PublicApi} api
 * @param {string | null} [source] `main.js` des Plugins; damit lassen sich Zugriffe auf
 *   undefinierte Interna an der Fundstelle erkennen
 * @returns {Cause}
 */
export function causeOfMessage(message, phase, api, source = null) {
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

  if (PATH_UNDEFINED.test(line) && source?.includes('.basePath')) return 'interna';
  if (ICON_MISSING.test(line)) return 'api-fehlt';
  if (SETUP.test(line)) return 'einrichtung';
  if (EXTERNAL.test(line)) return 'extern';
  if (NETWORK.test(line)) return 'netzwerk';
  if (source && /Cannot (?:read|set) properties of (?:undefined|null)/.test(line)) {
    const receiver = undefinedReceiver(message, source);
    const cause = receiver ? causeOfUndefined(receiver.split('.'), api) : null;
    if (cause) return cause;
  }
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
 *   errors?: readonly { phase: string, message: string }[],
 * }} plugin
 * @param {PublicApi} api
 * @param {string | null} [source] `main.js` des Plugins, siehe {@link causeOfMessage}
 * @returns {{ main: Cause | null, all: Cause[] }}
 */
export function pluginCauses(plugin, api, source = null) {
  /** @type {Set<Cause>} */
  const found = new Set();
  if (plugin.timedOut) found.add('zeit');
  if (plugin.loadError) {
    // Der Ladefehler selbst hat keinen Stacktrace; die Konsole meldet ihn mit.
    const loadError = plugin.loadError;
    const logged = plugin.errors?.find((error) =>
      error.message.includes(loadError.split('\n')[0] ?? ''),
    );
    found.add(causeOfMessage(logged?.message ?? loadError, 'laden', api, source));
  }
  for (const view of plugin.views) {
    if (!view.ok && view.error) found.add(causeOfMessage(view.error, 'views', api, source));
  }
  for (const error of plugin.pluginErrors) {
    found.add(causeOfMessage(error.message, error.phase, api, source));
  }
  const all = /** @type {Cause[]} */ (Object.keys(CAUSES)).filter((cause) => found.has(cause));
  // Wer nicht fertig wurde, hat womöglich nur die ersten Meldungen hinterlassen.
  return { main: plugin.timedOut ? 'zeit' : (all[0] ?? null), all };
}

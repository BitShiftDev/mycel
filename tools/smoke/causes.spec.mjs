/** Fehlerursachen im Smoke-Test: Zuordnung einzelner Meldungen und die Hauptursache je Plugin. */
import { describe, expect, it } from 'vitest';
import { causeOfMessage, NO_API, pluginCauses, undefinedReceiver } from './causes.mjs';

/** Ausschnitt aus `obsidian.d.ts`, so wie `publicApi()` in `run.mjs` ihn liefert. */
const api = {
  names: new Set([
    'requestUrl',
    'getLeavesOfType',
    'trigger',
    'on',
    'moment',
    'registerBasesView',
    'BasesQueryResult',
  ]),
  appMembers: new Set(['vault', 'workspace', 'metadataCache', 'fileManager']),
};

/**
 * Fehler mit Fundstelle in Zeile `line` des Plugin-Codes; die Spalte zeigt auf `property`.
 * `new Function` verschiebt die Zeilen um zwei.
 * @param {string} code @param {string} property @param {string} [kind]
 */
function located(code, property, kind = 'read') {
  const column = code.indexOf(`.${property}`) + 2;
  const verb = kind === 'read' ? 'reading' : 'setting';
  return {
    source: `// Kopf\n${code}\n`,
    message:
      `TypeError: Cannot ${kind} properties of undefined (${verb} '${property}')\n` +
      `    at eval (plugin:demo/main.js:4:${column})`,
  };
}

describe('causeOfMessage', () => {
  it.each([
    [
      'NotSupportedError: "Plugin.registerBasesView" wird von Mycel noch nicht unterstützt.',
      'api-fehlt',
    ],
    ['TypeError: (0 , rt.requestUrl) is not a function', 'api-fehlt'],
    ['TypeError: this.app.workspace.getLeavesOfType is not a function', 'api-fehlt'],
    ['ReferenceError: moment is not defined', 'api-fehlt'],
    ['onload() warf: TypeError: this.app.plugins.on is not a function', 'interna'],
    ['onload() warf: TypeError: this.app.viewRegistry.trigger is not a function', 'interna'],
    ['onload() warf: TypeError: this.app.vault.setConfig is not a function', 'interna'],
    ['onload() warf: TypeError: plugins.getPluginFolder is not a function', 'interna'],
    ['TypeError: e.getVimGlobalState_ is not a function', 'interna'],
    ['failed to hook file explorer. the API surface probably changed in an update.', 'interna'],
    ['onload() warf: TypeError: this.registerCodeMirror is not a function', 'codemirror5'],
    ['Plugin "a" verlangt Modul "sqlite3": Plugins müssen …', 'node'],
    ['ReferenceError: require is not defined', 'node'],
    ["TypeError: Cannot read properties of undefined (reading 'createFromDataURL')", 'node'],
    [
      'Error: MarkdownView kann nicht von Plugins erzeugt werden; Mycel öffnet sie für Notizen.',
      'abweichung',
    ],
    ['TypeError: Cannot define property canSplit, object is not extensible', 'abweichung'],
    [
      'TypeError: Cannot write private member #t to an object whose class did not declare it',
      'abweichung',
    ],
    ['[AcpClient] Command not found: claude-agent-acp', 'extern'],
    ['ERROR Dt: Not logged in', 'extern'],
    ['Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED', 'netzwerk'],
    ["WebSocket connection to 'wss://example.org/' failed", 'netzwerk'],
    ['Smoke-Test brach ab: Zeitüberschreitung nach 60000 ms', 'zeit'],
    [
      'onload() warf: TypeError: workspace.unregisterObsidianProtocolHandler is not a function',
      'interna',
    ],
    ['CodeMirror plugin crashed: TypeError: leaf.isVisible is not a function', 'interna'],
    ["Obsidian 'brain-cog' icon not found.", 'api-fehlt'],
    ['TypeError: Cannot set property keys of #<c$1> which has only a getter', 'abweichung'],
    ['Error: "Stashpad" existiert bereits.', 'abweichung'],
    ['onload() warf: Error: dataview is not avaliable!', 'einrichtung'],
    ['Error: ENOENT: ".obsidian/plugins/x/custom.css" fehlt.', 'einrichtung'],
    ['ERROR Error: Local database is not ready yet.', 'einrichtung'],
    ['Error: Cannot find the file "Home.md" to use as the homepage.', 'einrichtung'],
    ['Xournal++ Error:Command failed: xournalpp --version', 'extern'],
    ['Error: Quip API token has not been set', 'extern'],
    ['Das Modell konnte nicht heruntergeladen werden. Prüfe deine Internetverbindung.', 'netzwerk'],
    ["Error: Electron's remote module isn't available in this version of Obsidian", 'node'],
  ])('%s → %s', (message, cause) => {
    expect(causeOfMessage(message, 'laden', api)).toBe(cause);
  });

  it('blames the empty view state only for generic errors while opening views', () => {
    const message = "TypeError: Cannot read properties of undefined (reading 'split')";
    expect(causeOfMessage(message, 'views', api)).toBe('view-zustand');
    expect(causeOfMessage(message, 'laden', api)).toBe('sonstige');
  });

  it('reads only the first line of a message', () => {
    expect(causeOfMessage('Error: kaputt\n    at net::ERR_X (a.js:1:1)', 'laden', api)).toBe(
      'sonstige',
    );
  });

  it('cannot tell public names from internals without the type definitions', () => {
    expect(
      causeOfMessage('TypeError: (0 , rt.requestUrl) is not a function', 'laden', NO_API),
    ).toBe('sonstige');
    expect(
      causeOfMessage('TypeError: this.app.plugins.on is not a function', 'laden', NO_API),
    ).toBe('interna');
  });
});

describe('undefinedReceiver', () => {
  it('reads the undefined expression before the property at the first plugin frame', () => {
    const { source, message } = located(
      'let t=app.workspace.rightSidebarToggleButtonEl.cloneNode(!0);',
      'cloneNode',
    );
    expect(undefinedReceiver(message, source)).toBe('app.workspace.rightSidebarToggleButtonEl');
  });

  it('drops optional chaining and gives up on calls, indices and missing frames', () => {
    expect(
      undefinedReceiver(located('x=a?.b?.c.d', 'd').message, located('x=a?.b?.c.d', 'd').source),
    ).toBe('a.b.c');
    const call = located('x=f().d', 'd');
    expect(undefinedReceiver(call.message, call.source)).toBeNull();
    expect(undefinedReceiver('TypeError: kaputt', 'x')).toBeNull();
  });
});

describe('causeOfMessage with the plugin source', () => {
  it.each([
    ['let t=app.workspace.rightSidebarToggleButtonEl.cloneNode(!0);', 'cloneNode', 'interna'],
    ['return b.setting.settingTabs.filter(s=>s)', 'filter', 'interna'],
    ['let n=ge.app.vault.fileMap.size', 'size', 'interna'],
    ['this.app.workspace.getLeavesOfType.trigger', 'trigger', 'api-fehlt'],
    ['class X extends De.BasesQueryResult.prototype{}', 'prototype', 'api-fehlt'],
    ['n.remote.app.getPath("home")', 'getPath', 'node'],
    ['wrapper(){return this.app.commands.x}', 'commands', 'interna'],
    ['return r.contentEl.classList', 'classList', 'sonstige'],
  ])('%s → %s', (code, property, cause) => {
    const { source, message } = located(code, property);
    expect(causeOfMessage(message, 'laden', api, source)).toBe(cause);
    expect(causeOfMessage(message, 'laden', api)).toBe('sonstige');
  });
});

it('blames a missing vault path only if the plugin reads adapter.basePath', () => {
  const message = 'TypeError: The "path" argument must be of type string. Received undefined';
  expect(
    causeOfMessage(message, 'laden', api, 'path.join(this.app.vault.adapter.basePath, x)'),
  ).toBe('interna');
  expect(causeOfMessage(message, 'laden', api, 'path.join(dir, x)')).toBe('sonstige');
});

describe('pluginCauses', () => {
  const plugin = {
    loadError: null,
    views: [],
    pluginErrors: [],
  };

  it('collects every cause and picks the main one by the order of CAUSES', () => {
    expect(
      pluginCauses(
        {
          ...plugin,
          views: [{ ok: false, error: "TypeError: Cannot read properties of null (reading 'x')" }],
          pluginErrors: [
            {
              phase: 'laden',
              message: 'Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED',
            },
            { phase: 'notiz', message: 'TypeError: this.app.plugins.on is not a function' },
          ],
        },
        api,
      ),
    ).toEqual({ main: 'interna', all: ['interna', 'netzwerk', 'view-zustand'] });
  });

  it('names the timeout as main cause even if other messages came first', () => {
    expect(
      pluginCauses(
        {
          ...plugin,
          timedOut: true,
          pluginErrors: [{ phase: 'laden', message: 'ReferenceError: require is not defined' }],
        },
        api,
      ),
    ).toEqual({ main: 'zeit', all: ['node', 'zeit'] });
  });

  it('has no cause without messages', () => {
    expect(pluginCauses(plugin, api)).toEqual({ main: null, all: [] });
  });
});

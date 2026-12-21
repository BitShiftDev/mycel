/** Fehlerursachen im Smoke-Test: Zuordnung einzelner Meldungen und die Hauptursache je Plugin. */
import { describe, expect, it } from 'vitest';
import { causeOfMessage, NO_API, pluginCauses } from './causes.mjs';

/** Ausschnitt aus `obsidian.d.ts`, so wie `publicApi()` in `run.mjs` ihn liefert. */
const api = {
  names: new Set(['requestUrl', 'getLeavesOfType', 'trigger', 'on', 'moment', 'registerBasesView']),
  appMembers: new Set(['vault', 'workspace', 'metadataCache', 'fileManager']),
};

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

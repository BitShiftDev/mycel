// Daten für Views, die ein Plugin nie leer öffnet: Ein Diff braucht seine Datei, eine Trefferliste
// ihre Tags. Ohne sie misst der Smoke-Test einen Aufruf, den es im Plugin gar nicht gibt.
//
// Regeln für einen Eintrag, damit der Test nicht beliebig nachgiebig wird:
// - Er steht nur hier, wenn das Plugin die View selbst immer mit Daten öffnet und sie ohne Daten
//   scheitert oder leer bleibt. Alle anderen Views öffnet der Test weiter ohne Zustand.
// - `state` hat genau die Felder, die das Plugin an `setViewState` übergibt, mit Werten, die zum
//   Test-Vault passen. Was sich nicht als JSON ausdrücken lässt (Callbacks, Objekte der laufenden
//   App), fehlt und steht im Kommentar.
// - `source` nennt die Stelle in `main.js`, `version` die Fassung, in der sie gelesen wurde. Der
//   Bericht zeigt beides, damit auffällt, wenn ein Update die Daten veralten lässt.
import { SMOKE_NOTES } from './vault.mjs';

/**
 * @typedef {{ commit: string | null }} VaultFacts
 *   `commit`: Hash des Commits im Test-Vault, siehe `createSmokeVault()`
 * @typedef {{
 *   version: string,
 *   source: string,
 *   state: (vault: VaultFacts) => Record<string, unknown>,
 * }} ViewStateEntry
 * @typedef {{ version: string, source: string, state: Record<string, unknown> }} GivenState
 */

const NOTE = 'Zweite Notiz.md';
const NOTE_TEXT = SMOKE_NOTES[NOTE];
/** Die letzte Zeile der Notiz, an der die Diffs von Copilot etwas ändern, und alles davor. */
const LAST_LINE = NOTE_TEXT.trimEnd().split('\n').at(-1) ?? '';
const HEAD = NOTE_TEXT.slice(0, NOTE_TEXT.lastIndexOf(LAST_LINE));
const OTHER_LINE = 'Eine andere letzte Zeile.';

/** @type {Record<string, Record<string, ViewStateEntry>>} Plugin-ID → View-Typ → Daten */
export const VIEW_STATES = {
  copilot: {
    // `resultCallback` fehlt: eine Funktion, die das Plugin beim Schließen nur aufruft, wenn es sie gibt.
    'obsidian-copilot-apply-view': {
      version: '4.2.0',
      source: '`setViewState` mit `state:{changes:…,path:…,simple:…,resultCallback:…}`',
      state: () => ({
        // Aufbau wie `diffTrimmedLines` mit `newlineIsToken` aus dem Paket `diff`.
        changes: [
          {
            count: HEAD.split(/(\n)/).filter(Boolean).length,
            added: false,
            removed: false,
            value: HEAD,
          },
          { count: 1, added: false, removed: true, value: LAST_LINE },
          { count: 1, added: true, removed: false, value: OTHER_LINE },
          { count: 1, added: false, removed: false, value: '\n' },
        ],
        path: NOTE,
        simple: false,
      }),
    },
    // `chatBackend` fehlt: die laufende Sitzung des Chats. Die View zeigt den Plan auch ohne sie.
    'copilot-plan-preview-view': {
      version: '4.2.0',
      source: 'Aufruf mit `{proposalId:…,planMarkdown:…,title:…,chatBackend:…}`',
      state: () => ({
        proposalId: 'smoke-plan',
        planMarkdown: '# Plan\n\n1. [[Start]] lesen\n2. [[Zweite Notiz]] ergänzen\n',
        title: 'Plan',
      }),
    },
    'copilot-turn-diff-view': {
      version: '4.2.0',
      source: '`setViewState` mit `{...e,turnId:n}`, `e` aus `{path:…,status:…,before:…,after:…}`',
      state: () => ({
        path: NOTE,
        status: 'modified',
        before: `${HEAD}${OTHER_LINE}\n`,
        after: NOTE_TEXT,
        additions: 1,
        deletions: 1,
        turnId: 'smoke-turn',
      }),
    },
  },
  'obsidian-git': {
    'git-read-only-file-view': {
      version: '2.45.0',
      source: '`openFileAtCommit(e,n)`, aufgerufen mit `diff.path` und `diff.hash`',
      state: ({ commit }) => ({ file: NOTE, ref: commit }),
    },
    // Beide Diffs öffnet `openDiff`; welcher es wird, entscheidet die Einstellung `diffStyle`.
    // `bRef` bleibt `undefined`: verglichen wird mit der Datei im Vault.
    'diff-view': {
      version: '2.45.0',
      source: '`openDiff({aFile,bFile,aRef,bRef})`, aufgerufen mit `aFile:change.path,aRef:""`',
      state: () => ({ aFile: NOTE, bFile: NOTE, aRef: '' }),
    },
    'split-diff-view': {
      version: '2.45.0',
      source: '`openDiff({aFile,bFile,aRef,bRef})`, aufgerufen mit `aFile:change.path,aRef:""`',
      state: () => ({ aFile: NOTE, bFile: NOTE, aRef: '' }),
    },
  },
  'obsidian-tagfolder': {
    'tagfolder-view-list': {
      version: '0.18.24',
      source: '`openListView(tagSrc)`',
      state: () => ({ tags: ['smoke'], title: 'smoke' }),
    },
    'tagfolder-view-scroll': {
      version: '0.18.24',
      source: '`openScrollView(leaf, title, tagPath, files)`',
      state: () => ({
        files: [{ path: 'Start.md' }, { path: 'Ordner/Dritte Notiz.md' }],
        title: '',
        tagPath: 'smoke',
      }),
    },
  },
  // Beide Views lesen ihren Teil unter dem eigenen Namen: `WA(…)` macht aus dem View-Typ den Schlüssel.
  terminal: {
    'terminal:terminal': {
      version: '3.30.1',
      source: '`kc(e,t,i)` mit `{cwd:…,focus:…,profile:t,…}`, Profil `linuxIntegratedDefault`',
      state: () => ({
        'terminal:terminal': {
          cwd: null,
          focus: false,
          profile: {
            args: [],
            environment: [],
            executable: '/bin/sh',
            followTheme: true,
            name: '',
            platforms: { linux: true },
            pythonExecutable: 'python3',
            restoreHistory: false,
            rightClickAction: 'copyPaste',
            successExitCodes: ['0', 'SIGINT', 'SIGTERM'],
            terminalOptions: { documentOverride: null },
            type: 'integrated',
            win32Backend: 'conpty',
          },
          profileSourceId: null,
          serial: null,
          userTitle: '',
        },
      }),
    },
    // So öffnet das Plugin sein Changelog. Der echte Text ist 80 KB lang; auch er hat keine Bilder.
    'terminal:documentation': {
      version: '3.30.1',
      source: '`changelog(e,t)` mit `{data:…,displayTextI18nKey:…,iconI18nKey:…}`',
      state: () => ({
        'terminal:documentation': {
          data: '# Changelog\n\n## 3.30.1\n\n- Eine Änderung\n',
          displayTextI18nKey: 'translation:generic.documentations.changelog',
          iconI18nKey: 'asset:generic.documentations.changelog-icon',
        },
      }),
    },
  },
};

/**
 * Die Daten, mit denen das Plugin `pluginId` seine View `viewType` öffnet, oder `null`, wenn der
 * Test sie ohne Zustand öffnet.
 * @param {string} pluginId
 * @param {string} viewType
 * @param {VaultFacts} vault
 * @returns {GivenState | null}
 */
export function givenViewState(pluginId, viewType, vault) {
  if (!Object.hasOwn(VIEW_STATES, pluginId)) return null;
  const views = /** @type {Record<string, ViewStateEntry>} */ (VIEW_STATES[pluginId]);
  if (!Object.hasOwn(views, viewType)) return null;
  const { version, source, state } = /** @type {ViewStateEntry} */ (views[viewType]);
  return { version, source, state: state(vault) };
}

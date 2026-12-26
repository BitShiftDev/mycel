// Test-Vault für den Smoke-Test (Bauplan 10, Schritt 2): ein paar Notizen mit dem Markdown-Dialekt
// aus Bauplan 7, damit Post-Processor, Editor-Erweiterungen und Index der Plugins etwas zu tun
// haben, und genau ein aktiviertes Plugin.
import { execFile } from 'node:child_process';
import { appendFile, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { commandNotes } from './command-notes.mjs';

/** Notizen des Test-Vaults, Vault-relativer Pfad → Inhalt. */
export const SMOKE_NOTES = {
  'Start.md': `---
aliases: [Anfang]
tags: [smoke]
cssclasses: [smoke-test]
---
# Start

Ein Absatz mit [[Zweite Notiz]], [[Zweite Notiz#Abschnitt|Alias]], #tag/unter-tag und ==Hervorhebung==.
%%Ein Kommentar%%

- [ ] Offene Aufgabe 📅 2026-12-24
- [x] Erledigte Aufgabe
  - Unterpunkt

> [!note] Hinweis
> Inhalt eines Callouts.

| Spalte | Wert |
| --- | --- |
| a | 1 |

\`\`\`js
console.log('Codeblock');
\`\`\`

![[Zweite Notiz#Abschnitt]]

Absatz mit Fußnote[^1] und Block-ID. ^block-1

[^1]: Text der Fußnote.
`,
  'Zweite Notiz.md': `# Zweite Notiz

## Abschnitt

Zurück zu [[Start]] und zum Block [[Start#^block-1]].
`,
  'Ordner/Dritte Notiz.md': `---
status: offen
---
Eine Notiz im Ordner mit #smoke.
`,
  '2026-12-03.md': '# 3. Dezember 2026\n',
  // Homepage öffnet beim Start ohne weitere Einrichtung diese Notiz und meldet sonst einen Fehler.
  'Home.md': '# Home\n\nWeiter zu [[Start]].\n',
};

/**
 * Plugins, deren Vault ein Git-Repository ist. Nur sie, damit alle anderen denselben schlichten
 * Vault bekommen.
 */
const NEEDS_REPOSITORY = new Set(['obsidian-git']);

/** Wie die Korpus-Analyse: nur Namen ohne Pfadanteile als Ordner (Manifeste kommen aus dem Netz). */
const SAFE_ID = /^[\w.-]+$/;

/**
 * Liest das Manifest eines Plugin-Ordners. Wirft mit Klartext, wenn das Plugin so nicht testbar
 * ist; der Grund landet im Bericht als „übersprungen“.
 * @param {string} pluginDir
 * @returns {Promise<{ id: string, name: string, version: string, minAppVersion?: string }>}
 */
export async function readPluginManifest(pluginDir) {
  const text = await readFile(path.join(pluginDir, 'manifest.json'), 'utf8').catch(() => null);
  if (text === null) throw new Error('manifest.json fehlt (`npm run corpus` lädt es nach).');
  /** @type {unknown} */
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new Error('manifest.json ist kein gültiges JSON.');
  }
  const { id, name, version } = /** @type {Record<string, unknown>} */ (manifest ?? {});
  if (typeof id !== 'string' || !SAFE_ID.test(id)) throw new Error('manifest.json: ungültige id.');
  if (typeof name !== 'string' || typeof version !== 'string') {
    throw new Error('manifest.json: name oder version fehlt.');
  }
  return /** @type {{ id: string, name: string, version: string }} */ (manifest);
}

/**
 * Legt den Test-Vault unter `root` an. Mit `plugin` wird es nach `.obsidian/plugins/<id>/`
 * kopiert und in `community-plugins.json` aktiviert; ohne entsteht die Grundlinie ohne Plugin.
 * @param {string} root
 * @param {{ dir: string, id: string } | null} plugin
 * @param {{ newDesign?: boolean, deep?: boolean }} [options] `newDesign` schaltet die neue Oberfläche
 *   ein; die Wahl steht immer fest, sonst läge die Frage nach der neuen Oberfläche über dem Fenster.
 *   `deep` legt die Notizen aus `command-notes.mjs` dazu; die Quote misst ohne sie weiter dasselbe
 * @returns {Promise<{ commit: string | null }>} Hash des Commits, falls der Vault ein Repository ist
 */
export async function createSmokeVault(root, plugin, { newDesign = false, deep = false } = {}) {
  const own = deep && plugin ? commandNotes(plugin.id)?.files : undefined;
  for (const [file, content] of Object.entries({ ...SMOKE_NOTES, ...own })) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  const configDir = path.join(root, '.obsidian');
  await mkdir(configDir, { recursive: true });
  // Obsidian legt app.json in jedem Vault an; Plugins wie Make.md lesen sie ungeprüft.
  await writeFile(path.join(configDir, 'app.json'), '{}\n');
  const ownDir = path.join(root, '.mycel');
  await mkdir(ownDir, { recursive: true });
  const appearance = { mycelDesign: newDesign ? 'mycel' : 'classic' };
  await writeFile(path.join(ownDir, 'appearance.json'), `${JSON.stringify(appearance)}\n`);
  if (!plugin) return { commit: null };

  const target = path.join(configDir, 'plugins', plugin.id);
  await mkdir(target, { recursive: true });
  for (const file of ['manifest.json', 'main.js', 'styles.css']) {
    await copyFile(path.join(plugin.dir, file), path.join(target, file)).catch((error) => {
      // Nur styles.css ist freiwillig.
      if (file !== 'styles.css' || error?.code !== 'ENOENT') throw error;
    });
  }
  await writeFile(path.join(configDir, 'community-plugins.json'), JSON.stringify([plugin.id]));
  return { commit: NEEDS_REPOSITORY.has(plugin.id) ? await createRepository(root) : null };
}

/**
 * Macht aus dem Vault ein Repository mit einem Commit und einer danach geänderten Notiz, damit
 * Verlauf und Diff etwas zu zeigen haben. Die Git-Konfiguration des Rechners bleibt außen vor:
 * Signaturen, Hooks oder ein anderer Standardbranch sollen das Ergebnis nicht ändern.
 * @param {string} root
 * @returns {Promise<string>} Hash des Commits
 */
async function createRepository(root) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')),
  );
  /** @param {...string} args */
  const git = async (...args) => {
    const { stdout } = await promisify(execFile)('git', args, {
      cwd: root,
      // `/dev/null` versteht Git auch unter Windows.
      env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
    });
    return stdout.trim();
  };
  await git('init', '--quiet', '--initial-branch=main');
  // Im Repository selbst, damit auch Commits des Plugins im Tiefentest einen Autor haben.
  await git('config', 'user.name', 'Smoke-Test');
  await git('config', 'user.email', 'smoke@example.invalid');
  await git('add', '--', ...Object.keys(SMOKE_NOTES));
  await git('commit', '--quiet', '--message', 'Notizen anlegen');
  await appendFile(path.join(root, 'Zweite Notiz.md'), '\nNach dem Commit ergänzt.\n');
  return git('rev-parse', 'HEAD');
}

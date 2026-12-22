// Test-Vault für den Smoke-Test (Bauplan 10, Schritt 2): ein paar Notizen mit dem Markdown-Dialekt
// aus Bauplan 7, damit Post-Processor, Editor-Erweiterungen und Index der Plugins etwas zu tun
// haben, und genau ein aktiviertes Plugin.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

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
};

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
 * @param {{ newDesign?: boolean }} [options] `newDesign` schaltet die neue Oberfläche ein; die Wahl
 *   steht immer fest, sonst läge die Frage nach der neuen Oberfläche über dem Fenster
 */
export async function createSmokeVault(root, plugin, { newDesign = false } = {}) {
  for (const [file, content] of Object.entries(SMOKE_NOTES)) {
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
  if (!plugin) return;

  const target = path.join(configDir, 'plugins', plugin.id);
  await mkdir(target, { recursive: true });
  for (const file of ['manifest.json', 'main.js', 'styles.css']) {
    await copyFile(path.join(plugin.dir, file), path.join(target, file)).catch((error) => {
      // Nur styles.css ist freiwillig.
      if (file !== 'styles.css' || error?.code !== 'ENOENT') throw error;
    });
  }
  await writeFile(path.join(configDir, 'community-plugins.json'), JSON.stringify([plugin.id]));
}

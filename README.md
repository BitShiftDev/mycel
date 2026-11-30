# Mycel

Desktop-App für Markdown-Vaults, die bestehende Obsidian-Vaults unverändert öffnet und Community-Plugins
über eine eigene Kompatibilitätsschicht ausführt. Eigener Code, eigener Name; „kompatibel mit
Obsidian-Plugins“ ist die einzige zulässige Erwähnung der Marke.

Der vollständige Plan steht in [`Bauplan Eigene Wissens-App mit Obsidian-Plugin-Kompatibilität.md`](Bauplan%20Eigene%20Wissens-App%20mit%20Obsidian-Plugin-Kompatibilität.md).
Wer mitarbeitet, liest zuerst [CONTRIBUTING.md](CONTRIBUTING.md) (Clean-Room-Regel).

## Struktur

```text
apps/
  desktop-main/       Electron-Main-Prozess, gebündelt mit esbuild
  desktop-renderer/   Angular-App (zoneless): Shell und eigene Views
libs/
  core/               Vault, MetadataCache, Workspace-Modell (ohne Angular)
  markdown/           Lezer-Grammatik, Leseansicht-Renderer
  api-v2/             eigene Plugin-API
  compat-obsidian/    Kompatibilitätsschicht und Plugin-Loader
  worker/             Indexer, Suche, Graph-Layout
  ui/                 Angular-Komponenten und Services
  icons/              eigenes Icon-Set (SVG)
tools/                Build-, Dev- und Prüfskripte
```

Bibliotheken werden über `@mycel/<name>` importiert (Pfade in `tsconfig.json`).

## Schichtgrenzen

`npm run check:boundaries` prüft, wer was importieren darf:

| Projekt | darf importieren | Angular | electron | Node |
| --- | --- | --- | --- | --- |
| `core` | – | nein | nein | nein |
| `markdown` | core | nein | nein | nein |
| `api-v2` | core, markdown | nein | nein | nein |
| `compat-obsidian` | api-v2 | nein | nein | nein |
| `worker` | core, markdown | nein | nein | ja |
| `ui` | core, api-v2 | ja | nein | nein |
| `desktop-main` | core | nein | ja | ja |

`compat-obsidian` erreicht `electron` und Node-Module für Plugins nur zur Laufzeit über das native
`require`, nie per Import.

## Befehle

Voraussetzung: Node ≥ 22.22.

| Befehl | Wirkung |
| --- | --- |
| `npm run dev` | Angular-Dev-Server und Main-Prozess im Watch-Modus, dann Electron |
| `npm run build` | Renderer nach `dist/desktop-renderer`, Main nach `dist/desktop-main` |
| `npm run electron` | den letzten Build in Electron starten |
| `npm test` | Vitest für die Bibliotheken, `ng test` für den Renderer |
| `npm run typecheck` | Typprüfung von Main-Prozess und Bibliotheken |
| `npm run check` | Schichtgrenzen, Typprüfung und alle Tests |

Electron lädt sein Binary beim ersten `npm run dev` oder `npm run electron` nach.

## Lizenz

[Mozilla Public License 2.0](LICENSE). Wer Dateien von Mycel ändert und weitergibt, muss diese
Änderungen unter derselben Lizenz veröffentlichen. Plugins, Themes und andere eigenständige Dateien
dürfen unter jeder Lizenz stehen.

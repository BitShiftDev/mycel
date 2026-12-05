# Mycel

**Mycel** ist eine freie Desktop-App für Notizen in Markdown. Sie öffnet bestehende Obsidian-Vaults
unverändert und führt Community-Plugins über eine eigene Kompatibilitätsschicht aus: kompatibel mit
Obsidian-Plugins, aber mit eigenem Code, eigenem Namen und quelloffen.

Der Name kommt vom Myzel, dem Pilzgeflecht, das unter der Erde alles verbindet, so wie Links die
Notizen.

> [!WARNING]
> Mycel befindet sich in einem sehr frühen Stadium. Es gibt noch keine nutzbare Version und keine
> fertigen Downloads.

## Ziele

- **Dateien sind die Wahrheit.** Notizen bleiben normale Markdown-Dateien in einem Ordner. Index und
  Suche sind nur ein Cache, der sich jederzeit neu aufbauen lässt.
- **Bestehende Vaults öffnen.** Markdown, Wiki-Links, Frontmatter, [JSON Canvas](https://jsoncanvas.org/),
  `.base`-Dateien und der Ordner `.obsidian/` werden gelesen, ohne etwas umzuschreiben.
- **Plugins weiterverwenden.** Community-Plugins sollen ohne Anpassung laufen. Ziel für Version 1.0:
  85 % der 100 meistgenutzten Plugins, die 20 wichtigsten einzeln geprüft.
- **Sicherer mit Plugins umgehen.** Plugins sind standardmäßig aus. Vor der Installation zeigt Mycel,
  worauf ein Plugin zugreift (Dateisystem, Netzwerk, Prozesse).
- **Offen bleiben.** Quelloffen, ohne Konto und ohne Abhängigkeit von fremden Servern.

## Geplanter Funktionsumfang

Die Reihenfolge folgt dem, was Plugins zuerst voraussetzen:

1. Vault öffnen, Editor mit Live Preview, Tabs und Splits, Dateibaum
2. Leseansicht, Wiki-Links und Embeds, Backlinks, Tags, Volltextsuche, Befehlspalette
3. Themes und CSS-Snippets
4. Properties, Daily Notes, Vorlagen, Gliederung, Graph-Ansicht, Canvas, PDF, Mathe, Diagramme
5. Bases (Datenbank-Ansichten) und weitere Komfortfunktionen
6. CLI, Sync, Veröffentlichen, Mobile

## Aus dem Quelltext starten

Voraussetzung: [Node.js](https://nodejs.org/) 22.22 oder neuer.

```bash
git clone <repository-url> mycel
cd mycel
npm install
npm run dev
```

`npm run dev` startet die App im Entwicklungsmodus. Beim ersten Start lädt Electron sein Binary nach.

Unter Linux baut dieser Befehl ein AppImage nach `release/`:

```bash
npm run package
```

## Mitmachen

Beiträge sind willkommen. Bitte vorher [CONTRIBUTING.md](CONTRIBUTING.md) lesen: Mycel folgt einer
strengen Clean-Room-Regel und enthält keinen Code aus Obsidian.

## Lizenz

[Mozilla Public License 2.0](LICENSE). Wer Dateien von Mycel ändert und weitergibt, muss diese
Änderungen unter derselben Lizenz veröffentlichen. Plugins, Themes und andere eigenständige Dateien
dürfen unter jeder Lizenz stehen.

Mycel ist ein unabhängiges Projekt und steht in keiner Verbindung zu Obsidian. „Obsidian“ ist eine
Marke ihrer jeweiligen Inhaber und wird hier nur beschreibend verwendet.

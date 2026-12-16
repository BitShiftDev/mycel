<p align="center">
  <img src="build/icon.png" alt="" width="112" height="112">
</p>

<h1 align="center">Mycel</h1>

<p align="center">
  Freie Desktop-App für Notizen in Markdown, kompatibel mit Obsidian-Plugins.<br>
  Eigener Code, eigener Name, quelloffen unter der MPL 2.0.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dunkel.png">
    <img src="docs/images/editor-hell.png" alt="Mycel mit einer Notiz in der Live Preview: links der Dateibaum, in der Mitte Eigenschaften, Überschriften und eine bearbeitbare Tabelle, rechts die Gliederung der Notiz.">
  </picture>
</p>

**Mycel** öffnet bestehende Obsidian-Vaults unverändert und führt Community-Plugins über eine eigene
Kompatibilitätsschicht aus. Notizen bleiben normale Markdown-Dateien in einem Ordner; Mycel braucht
kein Konto und keinen fremden Server.

Der Name kommt vom Myzel, dem Pilzgeflecht, das unter der Erde alles verbindet, so wie Links die
Notizen.

> [!WARNING]
> Mycel hat noch keine veröffentlichte Version; als Nächstes folgt die öffentliche Beta. Wer es
> vorher ausprobieren will, baut es [aus dem Quelltext](#aus-dem-quelltext-starten).

## Was Mycel heute kann

### Schreiben

Der Editor zeigt Markdown in einer Live Preview: Überschriften, Links, Tags, Listen, Aufgaben,
Callouts, Formeln und Diagramme erscheinen formatiert, der Quelltext kommt zurück, sobald der
Cursor darin steht.
Tabellen lassen sich direkt in den Zellen bearbeiten, mit sichtbaren Griffen für Zeilen und Spalten.
Eigenschaften aus dem Frontmatter stehen als Formular über der Notiz. Gespeichert wird automatisch.

Dazu kommen Tabs und Teilungen, eigene Fenster, Dateibaum mit Umbenennen und Verschieben per
Ziehen (Links ziehen mit), Volltextsuche, Backlinks, Gliederung, Tags, Lesezeichen, tägliche
Notizen, Vorlagen und Dateiwiederherstellung.

### Lesen

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/leseansicht-dunkel.png">
  <img src="docs/images/leseansicht-hell.png" alt="Leseansicht einer Notiz mit Mermaid-Diagramm, nummerierter Liste und Callout; rechts die Backlinks mit Textstelle.">
</picture>

Die Leseansicht rendert Callouts, Fußnoten, Formeln (MathJax), Diagramme (Mermaid), farbigen Code
und eingebettete Notizen, Bilder und PDFs. Die Backlinks zeigen, wo eine Notiz erwähnt wird, mit
der Textstelle dazu.

### Verknüpfen und ordnen

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/graph-dunkel.png">
        <img src="docs/images/graph-hell.png" alt="Graph-Ansicht: Notizen als Kreise, nach Ordnern eingefärbt, mit Linien für Links.">
      </picture>
      <p><b>Graph.</b> Alle Notizen und ihre Links, gezeichnet mit WebGL, Farbgruppen und Filter
      über die Suche. Der lokale Graph in der Seitenleiste folgt der offenen Notiz.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/canvas-dunkel.png">
        <img src="docs/images/canvas-hell.png" alt="Canvas mit Textkarten, Notizkarten, einer Gruppe und beschrifteten Verbindungen.">
      </picture>
      <p><b>Canvas.</b> Karten mit Text, Notizen, Bildern und Weblinks auf einer freien Fläche,
      im offenen Format <a href="https://jsoncanvas.org/">JSON Canvas</a>.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/bases-dunkel.png">
        <img src="docs/images/bases-hell.png" alt="Bases-Tabelle mit fünf Notizen, ihren Eigenschaften, einer Formelspalte und einem Mittelwert.">
      </picture>
      <p><b>Bases.</b> <code>.base</code>-Dateien zeigen Notizen als Tabelle, mit Filtern,
      Formeln, Sortierung, Gruppen und Zusammenfassungen.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/befehlspalette-dunkel.png">
        <img src="docs/images/befehlspalette-hell.png" alt="Befehlspalette mit unscharfer Suche nach „öffnen“ und den Tastenkürzeln der Treffer.">
      </picture>
      <p><b>Befehlspalette.</b> Jede Funktion ist ein Befehl, auffindbar mit unscharfer Suche und
      mit <kbd>/</kbd> direkt im Editor.</p>
    </td>
  </tr>
</table>

### Plugins und Themes

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/plugins-vertrauen.png" alt="Dialog „Community-Plugins aktivieren?“ mit dem Plugin Erntekalender und dem Hinweis, dass es das Netzwerk nutzt.">
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/plugins-einstellungen-dunkel.png">
        <img src="docs/images/plugins-einstellungen-hell.png" alt="Einstellungen, Tab Community-Plugins: eingeschränkter Modus, installierte Plugins mit Schalter und Ergebnis der Code-Analyse.">
      </picture>
    </td>
  </tr>
</table>

Community-Plugins laufen unverändert aus `.obsidian/plugins/`. Ein Vault darf sie erst laden,
wenn du ihm vertraust; die Entscheidung liegt außerhalb des Vaults, damit sich ein fremder Vault
nicht selbst freigibt. Vorher zeigt Mycel, worauf ein Plugin zugreift (Dateisystem, Netzwerk,
Prozesse, dynamischer Code).

Neue Plugins installierst du unter Einstellungen → Community-Plugins aus dem neuesten Release
eines GitHub-Repos: `owner/repo` oder die Adresse eingeben, prüfen, installieren. Dafür und für
„Nach Updates suchen“ fragt Mycel die öffentliche API von GitHub an, ohne Anmeldung und nur auf
deinen Klick. Ein kuratiertes Verzeichnis gibt es noch nicht; Plugins prüft niemand für Mycel.

Von sich aus fragt Mycel nur einen fremden Server an: Beim Start sieht es höchstens einmal am Tag
in der öffentlichen Liste der Releases auf GitHub nach, ob es eine neue Version gibt, ohne
Anmeldung und ohne Angaben über dich oder deinen Vault. Gibt es eine, erscheint ein Hinweis mit
Link zur Seite des Release; heruntergeladen wird nichts. Abschalten lässt sich das unter
Einstellungen → Über Mycel.

Themes und CSS-Snippets aus `.obsidian/themes/` und `.obsidian/snippets/` wirken wie gewohnt.
Alle Farben der Oberfläche laufen über dieselben CSS-Variablen; eine Vorschauseite zeigt jede
Farbrolle mit ihrem aktuellen Wert.

## Ziele

- **Dateien sind die Wahrheit.** Notizen bleiben normale Markdown-Dateien in einem Ordner. Index und
  Suche sind nur ein Cache, der sich jederzeit neu aufbauen lässt.
- **Bestehende Vaults öffnen.** Markdown, Wiki-Links, Frontmatter, JSON Canvas, `.base`-Dateien und
  der Ordner `.obsidian/` werden gelesen, ohne etwas umzuschreiben. Eigene Einstellungen legt Mycel
  in `.mycel/` ab, damit beide Apps denselben Vault nutzen können.
- **Plugins weiterverwenden.** Community-Plugins sollen ohne Anpassung laufen. Ziel für Version 1.0:
  85 % der 100 meistgenutzten Plugins, die 20 wichtigsten einzeln geprüft.
- **Sicherer mit Plugins umgehen.** Plugins sind standardmäßig aus, und Mycel zeigt vorher, worauf
  sie zugreifen.
- **Angenehmer bedienen.** Kompatibel heißt nicht nachgebaut: Fest sind nur die Klassen und
  CSS-Variablen, die Themes und Plugins nutzen. Wichtiges ist sichtbar statt versteckt, harmlose
  Aktionen lassen sich rückgängig machen statt vorher abzufragen, alles ist per Tastatur erreichbar.
- **Offen bleiben.** Quelloffen, ohne Konto und ohne Abhängigkeit von fremden Servern.

## Stand

Mycel misst seine Kompatibilität mit einem automatischen Test über die 100 meistgeladenen
Community-Plugins: Jedes Plugin startet in einem eigenen Test-Vault, öffnet seine Ansichten und wird
wieder entladen. Stand Dezember 2026 bestehen **91 von 100**, von den 20 wichtigsten 18.

| Phase | Inhalt | Stand |
| --- | --- | --- |
| P0 | Fundament, Plugin-Loader, Korpus-Analyse der Top-100-Plugins | fertig |
| P1 | Editor mit Live Preview, Workspace mit Tabs und Teilungen, Dateibaum | fertig |
| P2 | Wiki-Links, Metadaten-Index, Backlinks, Volltextsuche, Befehlspalette, Leseansicht | fertig |
| P3 | Öffentliche Plugin-API, Einstellungen, Themes und CSS-Snippets | fertig |
| P4 | Eigenschaften, tägliche Notizen, Vorlagen, Graph, Canvas, PDF, Mathe, Diagramme | fertig |
| Gate | **alltagstauglich:** Fensterrahmen, Bedienung, Dateiverwaltung, Feinschliff | fertig |
| P5 | Kompatibilität mit internen Schnittstellen, Bases, Handtest der Top 20 | läuft |
| P6 | Sync, Veröffentlichen, CLI, Mobile | später |

Als Nächstes folgt die öffentliche Beta. Version 1.0 ist erreicht, wenn 85 % der 100
meistgeladenen Plugins den Test bestehen und die 20 wichtigsten von Hand geprüft sind.

## Aus dem Quelltext starten

Voraussetzung: [Node.js](https://nodejs.org/) 22.22 oder neuer. Im geklonten Repository:

```bash
npm install
npm run dev
```

`npm run dev` startet die App im Entwicklungsmodus. Beim ersten Start lädt Electron sein Binary nach.

Ein Paket für das eigene System (AppImage unter Linux, Installer unter Windows, DMG unter macOS)
entsteht mit:

```bash
npm run package
```

Es landet in `release/`. Gebaut wird immer für das System, auf dem der Befehl läuft.

## Technik

Electron mit Angular im Renderer (ohne zone.js, mit Signals), CodeMirror 6 als Editor, eine eigene
Lezer-Grammatik für den Markdown-Dialekt, PixiJS für den Graphen, PDF.js, MathJax und Mermaid. Kern,
Markdown, die eigene Plugin-API und die Kompatibilitätsschicht sind reines TypeScript ohne
Angular. Aufbau und Schichtgrenzen beschreibt [CONTRIBUTING.md](CONTRIBUTING.md#aufbau).

Icons und App-Icon sind eigene Zeichnungen ([Icon-Set](libs/icons/README.md),
[App-Icon](build/README.md)).

## Mitmachen

Die Kompatibilitätsschicht ist eine eigene Implementierung. Grundlage sind nur öffentliche Quellen:
die MIT-lizenzierten Typdefinitionen `obsidian.d.ts`, die öffentliche Entwicklerdokumentation,
offene Quelltexte von Community-Plugins im Rahmen ihrer Lizenz und Verhalten, das sich über die
öffentliche Plugin-API beobachten lässt.

Beiträge sind willkommen. Bitte vorher [CONTRIBUTING.md](CONTRIBUTING.md) lesen: Mycel folgt einer
strengen Clean-Room-Regel und enthält keinen Code aus Obsidian.

## Lizenz

[Mozilla Public License 2.0](LICENSE). Wer Dateien von Mycel ändert und weitergibt, muss diese
Änderungen unter derselben Lizenz veröffentlichen. Plugins, Themes und andere eigenständige Dateien
dürfen unter jeder Lizenz stehen.

Mycel ist ein unabhängiges Projekt und steht in keiner Verbindung zu Obsidian. „Obsidian“ ist eine
Marke ihrer jeweiligen Inhaber und wird hier nur beschreibend verwendet.

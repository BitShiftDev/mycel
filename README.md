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
Notizen. Myko, das Maskottchen, steht auf genau so einem Geflecht; in der App zeigt er sich, wo
sonst eine leere Fläche wäre.

<p align="center">
  <img src="build/mascot/myko-gross-winkt.svg" alt="Myko, ein kleiner Pilz in Pixelgrafik, steht auf seinem Geflecht und winkt." width="96" height="92">
</p>

> [!WARNING]
> Mycel ist in der **Beta** (Version 0.1.0-beta.1). Es schreibt in deine Notizen und benennt
> Dateien um, auch wenn Links mitziehen. Mach vor dem ersten Öffnen eines Vaults ein Backup, siehe
> [Installieren](#installieren) und [Was Mycel in deinem Vault schreibt](#was-mycel-in-deinem-vault-schreibt).
> Solange es noch keinen veröffentlichten Release gibt, baust du es
> [aus dem Quelltext](#aus-dem-quelltext-starten).

## Was Mycel heute kann

### Schreiben

Der Editor zeigt Markdown in einer Live Preview: Überschriften, Links, Tags, Listen, Aufgaben,
Callouts, Formeln und Diagramme erscheinen formatiert, der Quelltext kommt zurück, sobald der
Cursor darin steht.
Tabellen lassen sich direkt in den Zellen bearbeiten, mit sichtbaren Griffen für Zeilen und Spalten.
Eigenschaften aus dem Frontmatter stehen als Formular über der Notiz. Gespeichert wird automatisch.
Die Rechtschreibprüfung markiert Fehler im Text, schlägt im Kontextmenü Korrekturen vor und
übergeht Code, Links, Formeln und Frontmatter; Sprachen und eigene Wörter stehen unter
Einstellungen → Rechtschreibung.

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

Von sich aus verbindet sich Mycel nur in zwei Fällen mit einem fremden Server:

- **Neue Versionen:** Beim Start sieht es höchstens einmal am Tag in der öffentlichen Liste der
  Releases auf GitHub nach, ob es eine neue Version gibt, ohne Anmeldung und ohne Angaben über dich
  oder deinen Vault. Gibt es eine, erscheint ein Hinweis mit Link zur Seite des Release;
  heruntergeladen wird nichts. Abschalten lässt sich das unter Einstellungen → Über Mycel.
- **Wörterbuch der Rechtschreibprüfung (Windows und Linux):** Die Prüfung nutzt die von Chromium.
  Chromium lädt das Wörterbuch einer Sprache einmalig vom Server von Google, beim ersten Start für
  die Sprache des Systems, danach für jede Sprache, die du einschaltest; danach prüft es offline.
  Mycel selbst sendet keinen Text, und die Wörter, die du dem eigenen Wörterbuch hinzufügst,
  bleiben im Profil der App. Der erste Download geschieht schon beim ersten Start, bevor du etwas
  einstellen kannst; die Prüfung lässt sich unter Einstellungen → Rechtschreibung ausschalten.
  Unter macOS prüft das System, dort lädt Mycel nichts.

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

Die Beta ist die erste Version zum Herunterladen. Version 1.0 ist erreicht, wenn 85 % der 100
meistgeladenen Plugins den Test bestehen und die 20 wichtigsten von Hand geprüft sind.

## Installieren

Die Pakete stehen auf der [Seite der Releases](https://github.com/BitShiftDev/mycel/releases).
Nimm die Datei für dein System:

| System | Datei | Hinweis |
| --- | --- | --- |
| Windows (x64) | `Mycel-Setup-<Version>-x64.exe` | Installation je Nutzer, ohne Administratorrechte; den Ordner wählst du selbst. |
| macOS (Apple Silicon, Intel) | `Mycel-<Version>-arm64.dmg`, `Mycel-<Version>-x64.dmg` | Die App aus dem Image nach „Programme“ ziehen. |
| Linux (x64, arm64) | `Mycel-<Version>-x86_64.AppImage`, `Mycel-<Version>-arm64.AppImage` | Ausführbar machen (`chmod +x`) und starten. Fehlt `libfuse2`, installiere es oder starte mit `--appimage-extract-and-run`. |

Die Pakete sind in der Beta **nicht signiert** und daher beim ersten Start mit einer Warnung
versehen:

- **Windows:** SmartScreen meldet „Der PC wurde durch Windows geschützt“. Klicke auf „Weitere
  Informationen“ und dann auf „Trotzdem ausführen“.
- **macOS:** Gatekeeper lehnt das erste Öffnen ab. Öffne Systemeinstellungen → Datenschutz &
  Sicherheit und wähle bei Mycel „Dennoch öffnen“.
- **Linux:** Es gibt keine Warnung.

Wer der Datei nicht blind traut, vergleicht die Prüfsumme mit `SHA256SUMS.txt` aus demselben
Release:

```bash
sha256sum --check --ignore-missing SHA256SUMS.txt
```

Unter macOS heißt der Befehl `shasum -a 256 --check --ignore-missing SHA256SUMS.txt`, unter Windows
gibt `Get-FileHash <Datei>` in PowerShell die Summe zum Vergleichen aus.

Dass eine Datei wirklich aus dem Build dieses Repositorys stammt, belegt ein signierter
Herkunftsnachweis. Mit der [GitHub CLI](https://cli.github.com/) prüfst du ihn so:

```bash
gh attestation verify <Datei> --repo BitShiftDev/mycel
```

Neben den Paketen liegt eine Liste aller mitgelieferten npm-Pakete im Format CycloneDX
(`Mycel-<Version>-sbom.cdx.json`).

Beim ersten Start wählst du einen Ordner als Vault oder legst einen neuen an.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/startseite-erststart-dunkel.png">
        <img src="docs/images/startseite-erststart-hell.png" alt="Startseite beim ersten Start: Myko, ein kleiner Pixel-Pilz, winkt über dem Namen; darunter zwei große Karten „Vault öffnen …“ und „Neuen Vault anlegen …“, darunter vier Stichpunkte, was Mycel ausmacht.">
      </picture>
      <p><b>Erster Start.</b> Myko, das Maskottchen, winkt. Zwei Karten sagen, was der Klick tut;
      darunter steht in einer Leiste, was Mycel ausmacht.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/startseite-vaults-dunkel.png">
        <img src="docs/images/startseite-vaults-hell.png" alt="Startseite mit Myko neben der Liste „Zuletzt geöffnet“: der jüngste Vault als große Karte, darunter drei weitere; bei einem steht, dass der Ordner nicht gefunden wurde, mit dem Knopf „Entfernen“.">
      </picture>
      <p><b>Zuletzt geöffnet.</b> Jeder Vault zeigt Pfad und die Zeit des letzten Öffnens. Ein
      fehlender Ordner steht ausgegraut mit Hinweis und „Entfernen“ da.</p>
    </td>
  </tr>
</table>

Danach öffnet Mycel beim Start den zuletzt benutzten Vault, dessen Ordner noch da ist. Fehlt der
jüngste, geht der nächste aus der Liste auf, statt mit einer Fehlermeldung zu scheitern. Sind alle
Ordner weg (etwa weil ein Laufwerk nicht eingehängt ist), bleibt die Startseite stehen, und jede
Karte sagt „Ordner nicht gefunden“; kommt der Ordner wieder, zeigt die Liste es, sobald das Fenster
den Fokus bekommt. Einträge entfernst du mit einem Klick (oder mit <kbd>Entf</kbd>) aus der Liste,
„Rückgängig“ setzt sie an ihren Platz zurück; die Ordner selbst bleiben unberührt.

### Was Mycel in deinem Vault schreibt

- **Notizen und Dateien:** Mycel speichert Änderungen im Editor automatisch (2 Sekunden nach der
  letzten Eingabe) und beim Schließen. Benennst du Dateien um oder verschiebst sie, passt Mycel die
  Links in anderen Notizen an, solange `alwaysUpdateLinks` in `.obsidian/app.json` nicht `false` ist.
  Gelöscht wird in den Papierkorb des Systems.
- **`.mycel/`:** Alle eigenen Einstellungen und Zustände von Mycel (Darstellung, Layout,
  Lesezeichen, Arbeitsbereiche, Herkunft installierter Plugins). Der Ordner lässt sich löschen,
  ohne dass Notizen verloren gehen.
- **`.obsidian/`:** Mycel liest ihn, schreibt aber nur `community-plugins.json`, die `data.json`
  der Plugins und die Plugin-Ordner, die du in Mycel installierst, aktualisierst oder entfernst.
  Benutzt du denselben Vault weiter mit Obsidian, behält es seine Einstellungen.
- **Snapshots der Dateiwiederherstellung** liegen nicht im Vault, sondern im Profil der App.
- **Rechtschreibprüfung:** Schalter und Sprachen stehen in `spellcheck.json` im Profil, nicht im
  Vault und nicht in `.mycel/`; sie gelten für jeden Vault auf diesem Rechner. Chromium legt dort
  auch die Wörterbücher und dein eigenes Wörterbuch ab.

**Mach vor dem ersten Öffnen eines wichtigen Vaults ein Backup** (Ordner kopieren oder in ein
Versionsverwaltungssystem legen). Das gilt für jede neue Software, die Dateien umschreibt, und in
einer Beta besonders. Plugins laufen mit vollem Zugriff auf deinen Rechner; Mycel fragt deshalb
vorher, ob du einem Vault traust.

### Bekannte Einschränkungen

- **Nur deutsche Oberfläche.** Weitere Sprachen gibt es noch nicht.
- **Nicht alle Plugins laufen.** Im Test mit den 100 meistgeladenen Community-Plugins bestehen
  91. Nicht bestanden haben Copilot, Git, TagFolder, Terminal, make.md, Hover Editor, Nutstore
  Sync, Agent Client und Media Extended: Bei den ersten vier öffnen einzelne Ansichten nicht, wenn
  der Test sie ohne den Zustand startet, den das Plugin selbst mitgibt (ob sie im Alltag laufen, ist
  noch nicht von Hand geprüft); bei den übrigen fehlt Mycel etwas, das sie voraussetzen. „Fehler melden“ nimmt fehlende
  Funktionen eines Plugins in den Bericht auf.
- **Bases:** `.base`-Dateien lassen sich lesen, filtern und als Tabelle ansehen. Zellen bearbeiten,
  Karten- und Listenansicht und die Plugin-Schnittstelle für Bases fehlen.
- **Rechtschreibprüfung:** Sie prüft nur die Schreibweise, keine Grammatik. Chromium markiert
  Fehler im Absatz, in dem der Cursor steht, und in jedem weiteren, den du betrittst, nicht sofort
  im ganzen Dokument. „Für diese Sitzung ignorieren“ gibt es nicht, nur „Zum Wörterbuch
  hinzufügen“ (mit „Rückgängig“). Das Kontextmenü mit Vorschlägen gibt es im Editor der Notizen,
  noch nicht in Canvas-Karten, Tabellenzellen, Eigenschaften-Feldern und der Leseansicht. Block-IDs
  (`^abc123`) und der Typ im Kopf eines Callouts (`[!tip]`) werden mitgeprüft. Unter Windows und
  macOS ist die Funktion noch nicht ausprobiert.
- **Sehr große Vaults** (mehrere tausend Notizen) sind noch nicht ausgemessen. Meldet, wo es hakt.
- **Kein Sync, keine Mobile-App, kein Veröffentlichen.** Das kommt später oder gar nicht.
- **Keine automatischen Updates.** Mycel weist auf neue Versionen hin, lädt aber nichts selbst.
- **Plugins aus einem Verzeichnis** gibt es nicht; installiert wird aus dem neuesten Release eines
  GitHub-Repos. Plugins ohne Release lassen sich nicht so installieren.
- **`obsidian://`-Links** öffnen Mycel nicht. Datums- und Wochentagsnamen erscheinen
  englisch, solange die Sprachdateien von Moment fehlen.
- **Unter Linux ohne Schlüsselbund** speichert Mycel keine Geheimnisse für Plugins (`safeStorage`
  braucht dort einen Schlüsselbunddienst) und sagt es einmal.

Fehler und Wünsche meldest du in der App (Befehl „Fehler melden …“, auch unter Einstellungen →
Über Mycel). Der Bericht entsteht lokal, du siehst ihn vorher und bearbeitest ihn; Mycel sendet
nichts selbst.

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

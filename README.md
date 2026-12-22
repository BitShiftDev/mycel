<p align="center">
  <img src="build/icon.png" alt="" width="112" height="112">
</p>

<h1 align="center">Mycel</h1>

<p align="center">
  Freie Desktop-App für Notizen in Markdown, kompatibel mit Obsidian-Plugins.<br>
  Eigener Code, eigener Name, quelloffen unter der MPL 2.0.
</p>

<p align="center">
  <a href="https://github.com/BitShiftDev/mycel/releases">Herunterladen</a> ·
  <a href="#was-mycel-kann">Was Mycel kann</a> ·
  <a href="#installieren">Installieren</a> ·
  <a href="#bekannte-einschränkungen">Einschränkungen</a> ·
  <a href="#mitmachen">Mitmachen</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dunkel.png">
    <img src="docs/images/editor-hell.png" alt="Mycel mit einer Notiz in der Live Preview: links der Dateibaum, in der Mitte Eigenschaften mit verlinkten Pilzarten, Überschriften und eine bearbeitbare Tabelle, rechts die Gliederung der Notiz.">
  </picture>
</p>

**Mycel** öffnet bestehende Obsidian-Vaults unverändert und führt Community-Plugins über eine eigene
Kompatibilitätsschicht aus. Notizen bleiben normale Markdown-Dateien in einem Ordner; Mycel braucht
kein Konto und keinen fremden Server.

<table>
  <tr>
    <td width="25%" align="center"><b>Reines Markdown</b><br>Die Dateien bleiben deine, in einem Ordner deiner Wahl.</td>
    <td width="25%" align="center"><b>Plugins weiter nutzen</b><br>Alle 100 meistgeladenen Community-Plugins laden, 84 bestehen den Test auch ohne Internet.</td>
    <td width="25%" align="center"><b>Graph und Canvas eingebaut</b><br>Dazu Bases, PDF, Formeln und Diagramme.</td>
    <td width="25%" align="center"><b>Läuft lokal</b><br>Ohne Konto, ohne Cloud, auch ohne Netz.</td>
  </tr>
</table>

> [!WARNING]
> Mycel ist in der **Beta** (Version 0.1.0-beta.1). Es schreibt in deine Notizen und benennt
> Dateien um, auch wenn Links mitziehen. Mach vor dem ersten Öffnen eines Vaults ein Backup, siehe
> [Installieren](#installieren) und [Was Mycel in deinem Vault schreibt](#was-mycel-in-deinem-vault-schreibt).

Der Name kommt vom Myzel, dem Pilzgeflecht, das unter der Erde alles verbindet, so wie Links die
Notizen. Myko, das Maskottchen, steht auf genau so einem Geflecht; in der App zeigt er sich, wo
sonst eine leere Fläche wäre, und sagt, wie es weitergeht.

<p align="center">
  <img src="build/mascot/myko-gross-winkt.svg" alt="Myko, ein kleiner Pilz in Pixelgrafik, steht auf seinem Geflecht und winkt." width="96" height="92">
</p>

## Was Mycel kann

### Schreiben

Der Editor zeigt Markdown in einer **Live Preview**: Überschriften, Links, Tags, Listen, Aufgaben,
Callouts, Formeln, Diagramme und eingebettete Bilder erscheinen formatiert, der Quelltext kommt
zurück, sobald der Cursor darin steht. Umbrochene Listenpunkte rücken sauber ein.

- **Tabellen** bearbeitest du direkt in den Zellen, mit sichtbaren Griffen für Zeilen und Spalten
  und Knöpfen zum Ergänzen.
- **Eigenschaften** aus dem Frontmatter stehen als Formular über der Notiz; Links darin lassen sich
  anklicken.
- **Rechtschreibprüfung** mit Vorschlägen im Kontextmenü. Code, Links, Formeln und Frontmatter
  bleiben ungeprüft; Sprachen und eigene Wörter stehen unter Einstellungen → Rechtschreibung.
- **Gespeichert wird automatisch**, beim Beenden noch einmal, und eine Notiz, die sich nicht
  speichern lässt, meldet sich mit „Erneut versuchen“.
- Dazu tägliche Notizen, Vorlagen, Wortzähler, Fußnoten, Dateiwiederherstellung und Note Composer.

### Lesen

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/leseansicht-dunkel.png">
  <img src="docs/images/leseansicht-hell.png" alt="Leseansicht einer Notiz mit Mermaid-Diagramm, nummerierter Liste und Callout; rechts die Backlinks mit Textstelle.">
</picture>

Die Leseansicht (<kbd>Strg</kbd>+<kbd>E</kbd>) rendert Callouts, Fußnoten, Formeln (MathJax),
Diagramme (Mermaid), farbigen Code und eingebettete Notizen, Bilder und PDFs. Die Backlinks
zeigen, wo eine Notiz erwähnt wird, mit der Textstelle dazu.

### Finden

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/suche-dunkel.png">
        <img src="docs/images/suche-hell.png" alt="Volltextsuche in der linken Seitenleiste mit der Abfrage „Myzel path:Wissen“: zehn Treffer in sechs Dateien, jeweils mit markierter Textstelle.">
      </picture>
      <p><b>Volltextsuche</b> (<kbd>Strg</kbd>+<kbd>Umschalt</kbd>+<kbd>F</kbd>) mit Operatoren
      wie <code>path:</code>, <code>tag:</code>, <code>line:</code> und <code>task:</code>; jeder
      Treffer zeigt seine Textstelle.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/befehlspalette-dunkel.png">
        <img src="docs/images/befehlspalette-hell.png" alt="Befehlspalette mit unscharfer Suche nach „öffnen“ und den Tastenkürzeln der Treffer.">
      </picture>
      <p><b>Befehlspalette</b> (<kbd>Strg</kbd>+<kbd>P</kbd>): Jede Funktion ist ein Befehl,
      auffindbar mit unscharfer Suche und mit <kbd>/</kbd> direkt im Editor. Dateien öffnet der
      Quick Switcher (<kbd>Strg</kbd>+<kbd>O</kbd>).</p>
    </td>
  </tr>
</table>

### Verknüpfen und ordnen

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/graph-dunkel.png">
        <img src="docs/images/graph-hell.png" alt="Graph-Ansicht: Notizen als Kreise, nach Ordnern eingefärbt, mit Linien für Links.">
      </picture>
      <p><b>Graph</b> (<kbd>Strg</kbd>+<kbd>G</kbd>). Alle Notizen und ihre Links, gezeichnet mit
      WebGL, Farbgruppen und Filter über die Suche. Der lokale Graph in der Seitenleiste folgt der
      offenen Notiz.</p>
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
      <p><b>Und außerdem:</b></p>
      <ul>
        <li>Wiki-Links, Backlinks und ausgehende Links</li>
        <li>Tags, auch verschachtelt, und alle Eigenschaften des Vaults</li>
        <li>Gliederung mit Filter, Lesezeichen mit Gruppen</li>
        <li>PDF-Ansicht mit Seitenlinks (<code>[[Datei.pdf#page=3]]</code>)</li>
        <li>Tabs, Teilungen und eigene Fenster; <kbd>Strg</kbd>+<kbd>Tab</kbd> wechselt</li>
        <li>Arbeitsbereiche zum Speichern ganzer Layouts</li>
        <li>Dateien ohne eigene Ansicht öffnet das Standardprogramm des Systems</li>
      </ul>
    </td>
  </tr>
</table>

### Angenehmer bedienen

Kompatibel heißt nicht nachgebaut. Fest sind nur die Klassen und CSS-Variablen, die Themes und
Plugins nutzen; die Bedienung darf besser werden.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/umbenennen-dunkel.png">
        <img src="docs/images/umbenennen-hell.png" alt="Die Notiz „Myzel“ ist im Dateibaum in „Pilzgeflecht“ umbenannt; der Link im Text heißt jetzt auch so. Oben rechts der Hinweis „Links in 7 Notizen angepasst“ mit dem Knopf „Rückgängig“.">
      </picture>
      <p><b>Rückgängig statt Rückfrage.</b> Umbenennen, Verschieben und Löschen geschehen sofort,
      Links in anderen Notizen ziehen mit, und ein Hinweis bietet „Rückgängig“ an. Gefragt wird
      nur, wenn sich etwas wirklich nicht zurücknehmen lässt.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/neuer-tab-dunkel.png">
        <img src="docs/images/neuer-tab-hell.png" alt="Leerer Tab mit Myko und den Einstiegen „Neue Notiz“, „Datei suchen …“ mit Strg+O, „Befehle durchsuchen …“ mit Strg+P und „Tab schließen“.">
      </picture>
      <p><b>Sichtbar statt versteckt.</b> Ein leerer Tab zeigt die Wege weiter samt Tastenkürzel,
      statt nur „Keine Datei geöffnet“. Griffe in Tabellen, Knöpfe im Canvas und Werkzeuge im Graph
      stehen da, wo man sie braucht.</p>
    </td>
  </tr>
</table>

- **Fehler in Klartext** mit dem nächsten Schritt: Nimmt der Papierkorb eine Datei nicht an, sagt
  Mycel das und wie du sie trotzdem loswirst, statt eine technische Meldung zu zeigen.
- **Alles per Tastatur**, mit sichtbarem Fokus; Kontraste nach WCAG AA; „Bewegung reduzieren“ des
  Systems gilt in der ganzen App.
- **Fensterrahmen ohne Systemleiste:** Die Tab-Leiste ist zugleich die Titelleiste.
- **Dateiname folgt der Überschrift**, wenn du willst (Einstellungen → Dateibaum): Ändert sich die
  erste Überschrift `# Titel`, heißt die Datei danach genauso, Links ziehen mit.
- **Aufgeräumter Dateibaum:** Er zeigt nur Formate, mit denen Mycel etwas anfangen kann; welche
  weiteren er zeigt, stellst du je Format ein.

### Plugins und Themes

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/plugins-vertrauen.png" alt="Dialog „Community-Plugins aktivieren?“ mit dem Plugin Erntekalender und dem Hinweis, dass es das Netzwerk nutzt.">
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/plugins-einstellungen-dunkel.png">
        <img src="docs/images/plugins-einstellungen-hell.png" alt="Einstellungen, Tab Community-Plugins: eingeschränkter Modus, Feld zum Installieren aus GitHub, installierte Plugins mit Schalter und Ergebnis der Code-Analyse.">
      </picture>
    </td>
  </tr>
</table>

Community-Plugins laufen unverändert aus `.obsidian/plugins/`. Ein Vault darf sie erst laden,
wenn du ihm vertraust; die Entscheidung liegt außerhalb des Vaults, damit sich ein fremder Vault
nicht selbst freigibt. Vorher zeigt Mycel, worauf ein Plugin zugreift (Dateisystem, Netzwerk,
Prozesse, dynamischer Code).

Neue Plugins installierst du unter Einstellungen → Community-Plugins aus dem neuesten Release
eines GitHub-Repos: `owner/repo` oder die Adresse eingeben, prüfen, installieren. Updates findet
„Nach Updates suchen“, Deinstallieren lässt sich rückgängig machen. Ein kuratiertes Verzeichnis
gibt es noch nicht; Plugins prüft niemand für Mycel.

Themes und CSS-Snippets aus `.obsidian/themes/` und `.obsidian/snippets/` wirken wie gewohnt.
Alle Farben der Oberfläche laufen über dieselben CSS-Variablen; eine Vorschauseite zeigt jede
Farbrolle mit ihrem aktuellen Wert.

### Wann Mycel ins Netz geht

Notizen, Suche und Index bleiben auf deinem Rechner. Mycel sendet nichts über dich oder deinen
Vault. Verbindungen gibt es nur in diesen Fällen:

| Anlass | Ziel | Wann | Abschalten |
| --- | --- | --- | --- |
| Hinweis auf neue Versionen | öffentliche Release-Liste auf GitHub, bei einer neuen Version auch deren Update-Datei | beim Start, höchstens einmal am Tag | Einstellungen → Über Mycel |
| Wörterbuch der Rechtschreibprüfung (Windows, Linux) | Server von Google, über Chromium | einmal je Sprache, die erste schon beim ersten Start | Einstellungen → Rechtschreibung |
| Plugin installieren oder nach Updates suchen | öffentliche API von GitHub | nur auf deinen Klick | – |
| Community-Plugins | was das Plugin selbst anfragt | wenn du dem Vault vertraust | eingeschränkter Modus |

Der Hinweis auf neue Versionen kommt ohne Anmeldung aus und verlinkt nur die Seite des Release; ein
Paket lädt Mycel nicht. Die kleine Update-Datei nennt Version und Prüfsummen und ist mit einem
Schlüssel signiert, der nicht auf GitHub liegt. Stimmt die Signatur nicht, weist Mycel nicht auf die
Version hin und sagt das unter „Über Mycel“. Die Rechtschreibprüfung ist die von Chromium: Nach dem Download prüft es
offline, Mycel selbst sendet keinen Text, und deine eigenen Wörter bleiben im Profil der App.
Unter macOS prüft das System, dort lädt Mycel nichts.

## Installieren

Die Pakete stehen auf der [Seite der Releases](https://github.com/BitShiftDev/mycel/releases).
Nimm die Datei für dein System:

| System | Datei | Hinweis |
| --- | --- | --- |
| Windows (x64) | `Mycel-Setup-<Version>-x64.exe` | Installation je Nutzer, ohne Administratorrechte; den Ordner wählst du selbst. |
| macOS (Apple Silicon, Intel) | `Mycel-<Version>-arm64.dmg`, `Mycel-<Version>-x64.dmg` | Die App aus dem Image nach „Programme“ ziehen. |
| Linux (x64, arm64) | `Mycel-<Version>-x86_64.AppImage`, `Mycel-<Version>-arm64.AppImage` | Ausführbar machen (`chmod +x`) und starten. Fehlt `libfuse2`, installiere es oder starte mit `--appimage-extract-and-run`. |

Die Pakete haben in der Beta **kein Zertifikat von Microsoft oder Apple**. Beim ersten Start
erscheint deshalb eine Warnung:

- **Windows:** SmartScreen meldet „Der PC wurde durch Windows geschützt“. Klicke auf „Weitere
  Informationen“ und dann auf „Trotzdem ausführen“.
- **macOS:** Gatekeeper lehnt das erste Öffnen ab. Öffne Systemeinstellungen → Datenschutz &
  Sicherheit und wähle bei Mycel „Dennoch öffnen“.
- **Linux:** Es gibt keine Warnung.

<details>
<summary><b>Download prüfen:</b> Prüfsumme, Herkunftsnachweis und Paketliste</summary>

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

</details>

### Der erste Start

Beim ersten Start wählst du einen Ordner als Vault oder legst einen neuen an.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/startseite-erststart-dunkel.png">
        <img src="docs/images/startseite-erststart-hell.png" alt="Startseite beim ersten Start: Myko, ein kleiner Pixel-Pilz, winkt über dem Namen; darunter zwei große Karten „Vault öffnen …“ und „Neuen Vault anlegen …“, darunter vier Stichpunkte, was Mycel ausmacht.">
      </picture>
      <p><b>Erster Start.</b> Myko winkt. Zwei Karten sagen, was der Klick tut; darunter steht in
      einer Leiste, was Mycel ausmacht.</p>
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

| Ort | Was Mycel dort schreibt |
| --- | --- |
| Notizen und Dateien | Änderungen im Editor, automatisch 2 Sekunden nach der letzten Eingabe und beim Schließen. Beim Umbenennen und Verschieben passt Mycel Links in anderen Notizen an, solange `alwaysUpdateLinks` in `.obsidian/app.json` nicht `false` ist. Gelöscht wird in den Papierkorb des Systems. |
| `.mycel/` | Alle eigenen Einstellungen und Zustände (Darstellung, Tastenkürzel, Layout, Lesezeichen, Arbeitsbereiche, Herkunft installierter Plugins). Der Ordner lässt sich löschen, ohne dass Notizen verloren gehen. |
| `.obsidian/` | Nur `community-plugins.json`, die `data.json` der Plugins und die Plugin-Ordner, die du in Mycel installierst, aktualisierst oder entfernst. Benutzt du denselben Vault weiter mit Obsidian, behält es seine Einstellungen. |
| Profil der App (nicht im Vault) | Snapshots der Dateiwiederherstellung, die Liste der zuletzt geöffneten Vaults, das Vertrauen in Plugins je Vault, verschlüsselte Geheimnisse von Plugins, der Stand der Versionsabfrage und die Rechtschreibprüfung samt Wörterbüchern und eigenen Wörtern. Diese Einstellungen gelten für jeden Vault auf diesem Rechner. |

**Mach vor dem ersten Öffnen eines wichtigen Vaults ein Backup** (Ordner kopieren oder in ein
Versionsverwaltungssystem legen). Das gilt für jede neue Software, die Dateien umschreibt, und in
einer Beta besonders. Plugins laufen mit vollem Zugriff auf deinen Rechner; Mycel fragt deshalb
vorher, ob du einem Vault traust.

### Bekannte Einschränkungen

- **Nur deutsche Oberfläche.** Weitere Sprachen gibt es noch nicht.
- **Nicht alle Plugins laufen.** Die 100 meistgeladenen Community-Plugins laden alle. Im Testlauf
  ohne Internet bestehen 84. Weitere 12 scheitern nur daran, dass der Testumgebung etwas fehlt:
  Internet, ein Zusatzprogramm (Agent Client, Media Extended) oder eine Einrichtung (LiveSync,
  Homepage). Bei Copilot, Git, TagFolder und Terminal öffnen einzelne Ansichten nicht, wenn der
  Test sie ohne den Zustand startet, den das Plugin selbst mitgibt. Von Hand geprüft ist das alles
  noch nicht. „Fehler melden“ nimmt fehlende Funktionen eines Plugins in den Bericht auf.
- **Bases:** `.base`-Dateien lassen sich lesen, filtern und als Tabelle ansehen. Zellen bearbeiten,
  Karten- und Listenansicht und die Plugin-Schnittstelle für Bases fehlen.
- **Rechtschreibprüfung:** Sie prüft nur die Schreibweise, keine Grammatik. Chromium markiert
  Fehler im Absatz, in dem der Cursor steht, und in jedem weiteren, den du betrittst, nicht sofort
  im ganzen Dokument. „Für diese Sitzung ignorieren“ gibt es nicht, nur „Zum Wörterbuch
  hinzufügen“ (mit „Rückgängig“). Das Kontextmenü mit Vorschlägen gibt es im Editor der Notizen,
  noch nicht in Canvas-Karten, Tabellenzellen, Eigenschaften-Feldern und der Leseansicht. Block-IDs
  (`^abc123`) und der Typ im Kopf eines Callouts (`[!tip]`) werden mitgeprüft. Unter Windows und
  macOS ist die Funktion noch nicht ausprobiert.
- **Große Vaults:** Mit 10.000 Notizen ist ein Vault nach rund einer Sekunde bedienbar. Der Index
  für Backlinks, Suche und Graph baut sich danach im Hintergrund auf (gemessen etwa 20 Sekunden);
  bis dahin fehlen dort Treffer, und die Suche sagt das. Gemessen ist das nur unter Linux.
- **Kein Sync, keine Mobile-App, kein Veröffentlichen.** Das kommt später oder gar nicht.
- **Keine automatischen Updates.** Mycel weist auf neue Versionen hin und prüft ihre Signatur, lädt
  und installiert sie aber nicht selbst.
- **Plugins aus einem Verzeichnis** gibt es nicht; installiert wird aus dem neuesten Release eines
  GitHub-Repos. Plugins ohne Release lassen sich nicht so installieren.
- **`obsidian://`-Links** öffnen Mycel nicht.
- **Unter Linux ohne Schlüsselbund** speichert Mycel keine Geheimnisse für Plugins (`safeStorage`
  braucht dort einen Schlüsselbunddienst) und sagt es einmal.

Fehler und Wünsche meldest du in der App (Befehl „Fehler melden …“, auch unter Einstellungen →
Über Mycel). Der Bericht entsteht lokal, du siehst ihn vorher und bearbeitest ihn; Mycel sendet
nichts selbst: Es legt den Bericht in die Zwischenablage und öffnet das passende Formular für ein
Issue auf GitHub. Sicherheitslücken meldest du
bitte privat, siehe [SECURITY.md](SECURITY.md).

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
- **Angenehmer bedienen.** Wichtiges ist sichtbar statt versteckt, harmlose Aktionen lassen sich
  rückgängig machen statt vorher abzufragen, alles ist per Tastatur erreichbar.
- **Offen bleiben.** Quelloffen, ohne Konto und ohne Abhängigkeit von fremden Servern.

## Stand

Mycel misst seine Kompatibilität mit einem automatischen Test über die 100 meistgeladenen
Community-Plugins: Jedes Plugin startet in einem eigenen Test-Vault, öffnet seine Ansichten und wird
wieder entladen. Stand Dezember 2026 laden alle 100. Ohne Internet bestehen **84**, 12 weitere
scheitern nur an der Testumgebung (Internet, Zusatzprogramm, Einrichtung), 4 an einzelnen Ansichten.

| Phase | Inhalt | Stand |
| --- | --- | --- |
| P0 | Fundament, Plugin-Loader, Korpus-Analyse der Top-100-Plugins | ✅ fertig |
| P1 | Editor mit Live Preview, Workspace mit Tabs und Teilungen, Dateibaum | ✅ fertig |
| P2 | Wiki-Links, Metadaten-Index, Backlinks, Volltextsuche, Befehlspalette, Leseansicht | ✅ fertig |
| P3 | Öffentliche Plugin-API, Einstellungen, Themes und CSS-Snippets | ✅ fertig |
| P4 | Eigenschaften, tägliche Notizen, Vorlagen, Graph, Canvas, PDF, Mathe, Diagramme | ✅ fertig |
| Gate | **alltagstauglich:** Fensterrahmen, Bedienung, Dateiverwaltung, Feinschliff | ✅ fertig |
| P5 | Kompatibilität mit internen Schnittstellen, Bases, Handtest der Top 20 | 🔨 läuft |
| P6 | Sync, Veröffentlichen, CLI, Mobile | ⏳ später |

Die Beta ist die erste Version zum Herunterladen. Version 1.0 ist erreicht, wenn 85 % der 100
meistgeladenen Plugins den Test bestehen und die 20 wichtigsten von Hand geprüft sind. Was sich
zwischen den Versionen ändert, steht im [CHANGELOG](CHANGELOG.md).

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
Lezer-Grammatik für den Markdown-Dialekt, PixiJS für den Graphen, PDF.js, MathJax und Mermaid.
Kern, Markdown, die eigene Plugin-API und die Kompatibilitätsschicht sind reines TypeScript ohne
Angular. Jede eigene Funktion ist ein internes Plugin auf der eigenen API; Community-Plugins sehen
nur die Kompatibilitätsschicht darüber.

```mermaid
flowchart TB
  plugins["Community-Plugins"] --> compat["compat-obsidian<br>Modul obsidian, Plugin-Loader"]
  compat --> api["api-v2<br>eigene Plugin-API, Views, Editor"]
  ui["ui<br>Angular-Oberfläche, interne Plugins"] --> api
  api --> markdown["markdown<br>Grammatik, Live Preview, Leseansicht"]
  api --> core["core<br>Vault, Index, Layout, Suche"]
  markdown --> core
  worker["worker<br>Index, Suche, Graph-Layout"] --> core
  main["desktop-main<br>Electron, Dateisystem"] --> core
```

Aufbau und Schichtgrenzen beschreibt [CONTRIBUTING.md](CONTRIBUTING.md#aufbau). Icons, App-Icon
und Myko sind eigene Zeichnungen ([Icon-Set](libs/icons/README.md), [App-Icon](build/README.md),
[Maskottchen](docs/maskottchen/README.md)).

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

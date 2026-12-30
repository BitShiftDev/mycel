<p align="center">
  <img src="build/icon.png" alt="" width="112" height="112">
</p>

<h1 align="center">Mycel</h1>

<p align="center">
  <b>Die quelloffene Notizen-App, die deinen Obsidian-Vault öffnet.</b><br>
  Lokal, ohne Konto, mit eingebauten Funktionen für Studium und Arbeit.
</p>

<p align="center">
  <a href="https://github.com/BitShiftDev/mycel/releases/latest"><b>Mycel herunterladen</b></a> ·
  <a href="https://bitshiftdev.de/#mycel">Kleine Demo im Browser</a> ·
  <a href="https://bitshiftdev.de/mycel">Website</a> ·
  <a href="ROADMAP.de.md">Roadmap</a>
</p>

<p align="center">
  Windows, macOS, Linux und Android · Deutsch und Englisch · MPL 2.0<br>
  <a href="README.md">English</a> · <b>Deutsch</b>
</p>

<p align="center">
  <a href="#kurz-gezeigt">Kurz gezeigt</a> ·
  <a href="#was-mycel-kann">Was Mycel kann</a> ·
  <a href="#installieren">Installieren</a> ·
  <a href="#bekannte-einschränkungen">Einschränkungen</a> ·
  <a href="#stand">Stand</a> ·
  <a href="#mitmachen">Mitmachen</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dunkel.png">
    <img src="docs/images/editor-hell.png" alt="Mycel mit einer Notiz in der Live Preview: links die dunkelgrüne Navigation mit Suche, Heute, Kalender, Eingang, Karte und Dateibaum, in der Mitte Eigenschaften mit verlinkten Pilzarten und eine bearbeitbare Tabelle, rechts das Umfeld mit kleiner Karte, Gliederung und Erwähnungen.">
  </picture>
</p>

**Mycel** ist für alle, die ihre Notizen als Markdown-Dateien behalten und Termine, Unterlagen und
Aufgaben am selben Ort haben wollen. Es öffnet bestehende Obsidian-Vaults unverändert und führt viele
Community-Plugins über eine eigene Kompatibilitätsschicht aus. Im **Studium** ordnet es Skripte,
Mitschriften und Klausuren nach Fach, bei der **Arbeit** Präsentationen, Protokolle und Fristen nach
Projekt. Was davon gilt, wählst du beim ersten Start; danach richten sich
[Begriffe und Ansichten](#für-studium-und-arbeit).

<table>
  <tr>
    <td width="25%" align="center"><b>Reines Markdown</b><br>Die Dateien bleiben deine, in einem Ordner deiner Wahl.</td>
    <td width="25%" align="center"><b>Plugins weiter nutzen</b><br>Alle 100 meistgeladenen Community-Plugins laden, 88 bestehen den Test auch ohne Internet.</td>
    <td width="25%" align="center"><b>Graph und Canvas eingebaut</b><br>Dazu Bases, PDF, Formeln und Diagramme.</td>
    <td width="25%" align="center"><b>Läuft lokal</b><br>Ohne Konto, ohne Cloud, auch ohne Netz.</td>
  </tr>
</table>

> [!IMPORTANT]
> Die aktuelle Version ist **0.1.0**. Mycel schreibt in deine Notizen und benennt Dateien um, auch
> wenn Links mitziehen. Mach vor dem ersten Öffnen eines Vaults ein Backup, siehe
> [Installieren](#installieren) und [Was Mycel in deinem Vault schreibt](#was-mycel-in-deinem-vault-schreibt).

Der Name kommt vom Myzel, dem Pilzgeflecht, das unter der Erde alles verbindet, so wie Links die
Notizen. Myko, das Maskottchen, steht auf genau so einem Geflecht; in der App zeigt er sich, wo
sonst eine leere Fläche wäre, und sagt, wie es weitergeht.

<p align="center">
  <img src="build/mascot/myko-gross-winkt.svg" alt="Myko, ein kleiner Pilz in Pixelgrafik, steht auf seinem Geflecht und winkt." width="96" height="92">
</p>

## Kurz gezeigt

**Vorhandenen Vault öffnen.** Er sieht zuerst klassisch aus. Mit einem Klick wechselst du zur neuen
Oberfläche mit „Heute“ und dem Umfeld der Notiz; zurück geht es jederzeit in den Einstellungen.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/vault-oeffnen-dunkel.gif">
  <img src="docs/images/vault-oeffnen-hell.gif" alt="Auf der Startseite öffnet „Vault öffnen …“ einen vorhandenen Vault. Er erscheint klassisch, mit dem Angebot, die neue Oberfläche anzusehen. Danach zeigt „Heute“ Termin und offene Aufgaben, und eine Notiz öffnet sich mit Eigenschaften, kleiner Karte und Erwähnungen.">
</picture>

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/tabelle-bearbeiten-dunkel.gif">
        <img src="docs/images/tabelle-bearbeiten-hell.gif" alt="In einer Tabelle wird ein fehlendes Gewicht eingetragen, eine Zeile angehängt und ausgefüllt, am Griff nach oben gezogen und die Tabelle über das Menü der Spalte nach Gewicht sortiert.">
      </picture>
      <p><b>Tabellen direkt bearbeiten:</b> in die Zelle tippen, Zeilen anhängen, am Griff ziehen und
      nach einer Spalte sortieren. In der Datei bleibt es eine Markdown-Tabelle.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/formatierungsleiste-dunkel.gif">
        <img src="docs/images/formatierungsleiste-hell.gif" alt="Über die Formatierungsleiste wird ein Satz fett, eine Zeile zur Überschrift und drei Zeilen werden zu Aufgaben; die erste wird abgehakt.">
      </picture>
      <p><b>Formatieren ohne Markdown-Kenntnisse:</b> Fett, Überschriften und Aufgaben per Klick.
      Knöpfe und Position der Leiste legst du selbst fest.</p>
    </td>
  </tr>
</table>

## Was Mycel kann

### Den Überblick behalten

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/heute-dunkel.png">
        <img src="docs/images/heute-hell.png" alt="Startansicht „Heute“: oben die Vorlesung des Tages mit den Knöpfen „Mitschrift beginnen“ und „Ordner öffnen“, darunter ein Feld für Gedanken, offene Aufgaben, die nächste Klausur in 37 Tagen und zuletzt bearbeitete Dateien.">
      </picture>
      <p><b>Heute</b> ist die Startansicht: die nächste Vorlesung, Klausuren mit den Tagen bis dahin,
      was der Lernplan heute vorsieht, offene Aufgaben nach Fälligkeit und was du zuletzt
      bearbeitet hast.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/fach-dunkel.png">
        <img src="docs/images/fach-hell.png" alt="Seite des Fachs Pilzkunde: je Termin eine Zeile mit Skript, Mitschrift, Zusammenfassung und Übung; was fehlt, lässt sich mit „Anlegen“ ergänzen. Rechts stehen offene Aufgaben.">
      </picture>
      <p><b>Ordner haben eine Seite.</b> Gehören Dateien zu Terminen, steht jeder Termin in einer
      Zeile, und man sieht, was fehlt. Datum und Thema stehen lesbar in der Notiz „Termine“.</p>
    </td>
  </tr>
</table>

- **Eingang:** Neue Dateien ziehst du auf „Eingang“. Mycel schlägt je Datei einen Platz vor, etwa
  „Pilzkunde, Termin 5, Skript“, und legt sie erst nach deinem Klick dort ab.
- **Kalender:** Kalenderdateien (`.ics`), etwa aus dem Stundenplan, zieht man hinein; die Termine
  stehen dann als Liste, Woche oder Monat da, auch Serien und Ausfälle, zusammen mit Klausuren und
  Vorlesungen aus deinen Notizen. Über einen webcal-Link abonniert, bleibt ein Kalender von selbst
  aktuell. Eigene Termine und Serien trägst du dort auch ein.
  Ordnest du die Fächer des Stundenplans einmal deinen Ordnern zu, stehen Uhrzeit, Raum und
  Klausuren auch auf „Heute“ und auf der Seite des Fachs. Für Kalender mit anderem Aufbau gibt es
  eigene Regeln, etwa „Titel enthält BIO-204“.
- **Neu oder klassisch:** Die Bilder zeigen die neue Oberfläche, mit der neue Vaults beginnen.
  Vorhandene Vaults bleiben klassisch, bis du unter Einstellungen → Darstellung umschaltest.
  „Heute“, „Eingang“, „Karte“, Ordnerseiten und Spalten gibt es nur in der neuen.

### Für Studium und Arbeit

Beim ersten Start wählst du, wofür du Mycel nutzt. Mit dem Profil **Studium** sieht Mycel aus wie auf
den Bildern oben. Mit dem Profil **Arbeit** werden aus Fächern Projekte, aus Vorlesungen Besprechungen,
aus Mitschriften Protokolle und aus Klausuren Fristen; Lernplan und Karteikarten entfallen. Passt
beides nicht, beginnst du mit **Leer** und neutralen Begriffen oder legst ein [eigenes Profil](#eigene-profile) an.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/arbeit-heute-dunkel.png">
        <img src="docs/images/arbeit-heute-hell.png" alt="„Heute“ im Vault einer Firma: oben die Besprechung des Tages zum Projekt „Website Bäckerei Lindner“ mit dem Knopf „Protokoll beginnen“, darunter offene Aufgaben je Projekt mit Zuständigen, weitere Termine von heute, zwei Projekte mit den Tagen bis zur Frist und zuletzt bearbeitete Dateien.">
      </picture>
      <p><b>Heute bei der Arbeit:</b> alle Termine des Tages, Fristen mit den Tagen bis dahin und
      offene Aufgaben je Projekt, auch die aus den Protokollen.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/arbeit-projekt-dunkel.png">
        <img src="docs/images/arbeit-projekt-hell.png" alt="Seite des Projekts „Website Bäckerei Lindner“: je Termin eine Zeile mit Präsentation, Protokoll, Zusammenfassung und Aufgabe, darüber die Frist und wie viele Unterlagen fehlen.">
      </picture>
      <p><b>Ein Projekt auf einen Blick:</b> je Termin eine Zeile mit Präsentation und Protokoll,
      darüber die Frist. Sie steht als <code>frist</code> in der Notiz „Termine“.</p>
    </td>
  </tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/arbeit-vorlagen-dunkel.png">
  <img src="docs/images/arbeit-vorlagen-hell.png" alt="Auswahl der Vorlagen im Profil „Arbeit“: Protokoll, Projekt, Entscheidung, Anleitung und Einarbeitung, jede mit einem Satz, wofür sie da ist.">
</picture>

- **Vorlagen** für Protokoll, Projekt, Entscheidung, Anleitung und Einarbeitung bringt „Arbeit“ mit.
  Der Knopf neben „Neu“ legt eine Notiz daraus an, „Projekt“ gleich einen Ordner mit Terminen und
  Frist. „Protokoll beginnen“ nutzt die Vorlage von selbst. Zum Ändern kopierst du sie unter
  Einstellungen → Vorlagen in den Vault.
- **Zuständige** stehen mit <kbd>@</kbd> in der Aufgabe: `- [ ] Angebot senden @Anna bis 24.12.2026`,
  Namen mit Leerzeichen als Link: `@[[Anna Berger]]`. Beim Tippen schlägt Mycel bekannte Namen und
  Notizen aus dem Ordner „Personen“ vor. Eintragen kannst du sie auch per Rechtsklick auf die Aufgabe. Danach zeigen „Heute“ und die Projektseiten auf Wunsch nur die Aufgaben einer Person.

Das Profil gilt je Vault und lässt sich unter Einstellungen → Profil jederzeit wechseln. Deine
Dateien ändert der Wechsel nicht. Nutzt du Mycel schon, bleibt es beim Studium, bis du umstellst.

### Eigene Profile

„Studium“, „Arbeit“ und „Leer“ sind Vorlagen. Unter Einstellungen → Profil machst du daraus eigene
Profile, etwa „Baustellen“ mit Begehungen und Abnahmen statt Besprechungen und Fristen.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/profil-editor-dunkel.png">
        <img src="docs/images/profil-editor-hell.png" alt="Editor des Profils „Baustellen“: Name, Begriffe in Einzahl und Mehrzahl wie Baustelle, Begehung und Abnahme, darunter die Unterlagen mit „Bericht“ statt „Protokoll“.">
      </picture>
      <p><b>Eigene Begriffe:</b> Leere Felder heißen wie in der Vorlage. „Übernehmen“ prüft die
      Eingaben und lädt den Vault neu.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/profil-liste-dunkel.png">
        <img src="docs/images/profil-liste-hell.png" alt="Einstellungen, Tab „Profil“: die Vorlagen Studium, Arbeit und Leer mit dem Knopf „Verwenden“, darunter das eigene Profil „Baustellen“ mit Knöpfen zum Bearbeiten, Duplizieren, Sichern als Vorlage, Exportieren und Löschen.">
      </picture>
      <p><b>Mehrere Profile je Vault:</b> wechseln, duplizieren, als Vorlage sichern
      oder als Datei weitergeben.</p>
    </td>
  </tr>
</table>

- **Eigene Spalten:** Neben Skript, Mitschrift, Zusammenfassung und Übung führt ein Profil auf Wunsch
  weitere Unterlagen, etwa „Rechnung“. Ordnerseiten zeigen sie je Termin, und Mycel erkennt sie an
  Dateinamen. Was du nicht brauchst, blendest du aus; die Dateien stehen dann unter „Weitere Dateien“.
- **Bausteine** schaltest du einzeln an und aus: Lernplan und Karteikarten, Zuständige, Aufgaben nach
  Bereich, alle Termine des Tages und die mitgelieferten Notizvorlagen.
- **Umbenennen und löschen** ändert keine Notiz. Mycel erkennt weiter, was mit den früheren Begriffen
  entstanden ist.
- **Für andere Vaults auf diesem Gerät:** „Als Vorlage sichern“ legt das Profil unter „Neues Profil“
  bereit. Einen neuen Vault beginnst du damit über „Neuer Vault mit …“ auf der Startseite oder im Menü
  zum Wechseln des Vaults. Jeder Vault bekommt eine eigene Kopie.
- **Für andere Geräte und Personen:** „Exportieren …“ speichert das Profil als JSON-Datei mit Namen,
  Begriffen, Spalten und Bausteinen, ohne Notizen. „Importieren …“ zeigt es zuerst im Editor; es gilt, sobald
  du es übernimmst.

### Schreiben

Der Editor zeigt Markdown in einer **Live Preview**: Überschriften, Links, Tags, Listen, Aufgaben,
Callouts, Formeln, Diagramme und eingebettete Bilder erscheinen formatiert, der Quelltext kommt
zurück, sobald der Cursor darin steht. Umbrochene Listenpunkte rücken sauber ein.

- **Formatierungsleiste** über der Notiz: Fett, Überschriften, Listen, Zitate, Links, Bilder, Tabellen
  und Formeln per Klick, auch in Tabellenzellen. Was gerade gilt, ist hervorgehoben. Knöpfe,
  Reihenfolge und Position legst du unter Einstellungen → Formatierungsleiste fest; auf Wunsch
  schwebt sie am markierten Text. Dazu kommen eigene Knöpfe: Befehle, auch von Plugins, und
  Bausteine, die deinen Text vor und hinter das Markierte setzen.
- **Vorschläge beim Tippen:** <kbd>[[</kbd> bietet Notizen und ihre Überschriften an, <kbd>#</kbd>
  die Tags des Vaults.
- **Bilder** fügst du aus der Zwischenablage ein oder ziehst sie in die Notiz. Den Ordner dafür
  legst du unter Einstellungen → Anhänge fest, auf Wunsch getrennt nach Semester und Fach oder nach
  Projekt.
- **Tabellen** bearbeitest du direkt in den Zellen, mit Griffen für Zeilen und Spalten und
  Leisten zum Anhängen, die erscheinen, sobald die Maus über der Tabelle steht oder der Cursor
  darin. Am Griff ziehst du Zeilen und Spalten an eine andere Stelle; ein Klick darauf oder ein
  Rechtsklick in der Zelle öffnet das Menü zum Sortieren, Ausrichten und Löschen. Markierte Zellen
  kopierst du nach Excel, Calc oder Google Sheets und fügst sie von dort ein.
- **Eigenschaften** aus dem Frontmatter stehen als Formular über der Notiz; Links darin lassen sich
  anklicken.
- **Rechtschreibprüfung** mit Vorschlägen im Kontextmenü. Code, Links, Formeln und Frontmatter
  bleiben ungeprüft; Sprachen und eigene Wörter stehen unter Einstellungen → Rechtschreibung.
- **Gespeichert wird automatisch**, beim Beenden noch einmal, und eine Notiz, die sich nicht
  speichern lässt, meldet sich mit „Erneut versuchen“.
- Dazu tägliche Notizen, Vorlagen, Wortzähler, Fußnoten, Dateiwiederherstellung sowie Notizen
  teilen und zusammenführen.

### Lesen

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/leseansicht-dunkel.png">
  <img src="docs/images/leseansicht-hell.png" alt="Leseansicht einer Notiz mit Mermaid-Diagramm, nummerierter Liste und Callout; rechts das Umfeld mit kleiner Karte und den Erwähnungen samt Textstelle.">
</picture>

Die Leseansicht (<kbd>Strg</kbd>+<kbd>E</kbd>) rendert Callouts, Fußnoten, Formeln (MathJax),
Diagramme (Mermaid), farbigen Code und eingebettete Notizen, Bilder und PDFs. Das
„Umfeld“ rechts zeigt Gliederung, Links und wo eine Notiz erwähnt wird, mit der Textstelle dazu.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/nebeneinander-dunkel.png">
  <img src="docs/images/nebeneinander-hell.png" alt="Links die Mitschrift zur vierten Vorlesung, rechts daneben die Folien derselben Vorlesung als PDF.">
</picture>

Links öffnen sich als Spalte daneben, auch PDFs: Mitschrift und Folien stehen so nebeneinander.
Ältere Dateien des Wegs bleiben als schmale Streifen stehen und kommen mit einem Klick zurück.

- **Zitieren:** Markierst du Text im PDF, setzt „Zitieren“ ihn mit Seitenzahl in die Notiz daneben.
  Der Link darunter führt zurück und hebt die Stelle hervor.
- **draw.io-Diagramme** (`.drawio`) öffnen sich mit Zoom und Seitenwahl und erscheinen eingebettet
  in der Notiz. Bearbeiten lassen sie sich weiter in draw.io.
- **PDF und Druck:** „Notiz als PDF speichern …“ und „Notiz drucken …“ geben eine Notiz so aus, wie
  die Leseansicht sie zeigt, in hellen Farben und mit aufgeklappten Callouts.

### Lernen

Lernplan und Karteikarten gehören zum Profil „Studium“.

- **Heute lernen:** Notizen, deren Name mit „Lernplan“ beginnt, bestimmen, was auf „Heute“ steht.
  Eine Einheit ist eine Aufgabe mit Datum am Anfang: `- [ ] **2026-12-23 (Mi) · 45 min** — Termin 4`.
- **Karteikarten:** Mycel fragt Karten aus Notizen und CSV-Dateien ab, deren Name mit „Karteikarten“
  beginnt. In Notizen ist eine Karte ein Callout `> [!question] Frage` mit der Antwort in einem
  Callout darin, in CSV-Dateien eine Zeile `Frage,Antwort`. Was du weißt, kommt nach immer längerem
  Abstand wieder.

### Finden

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/suche-dunkel.png">
        <img src="docs/images/suche-hell.png" alt="Suchfeld mit der Eingabe „myzel“: oben passende Dateien, darunter Treffer in Notizen mit markierter Textstelle; die Auswahl lässt sich auf Dateien, Notizen, PDFs, Ordner oder Befehle eingrenzen.">
      </picture>
      <p><b>Ein Suchfeld für alles</b> (<kbd>Strg</kbd>+<kbd>Umschalt</kbd>+<kbd>O</kbd>):
      Dateien, Ordner, Befehle und der Text in Notizen und PDFs. Ein Treffer im PDF öffnet gleich
      die richtige Seite.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/befehlspalette-dunkel.png">
        <img src="docs/images/befehlspalette-hell.png" alt="Dasselbe Suchfeld, auf Befehle eingestellt, mit der Eingabe „öffnen“ und den Tastenkürzeln der Treffer.">
      </picture>
      <p><b>Befehlspalette</b> (<kbd>Strg</kbd>+<kbd>P</kbd>): Jede Funktion ist ein Befehl,
      auffindbar mit unscharfer Suche und mit <kbd>/</kbd> direkt im Editor. Nur Dateien sucht
      <kbd>Strg</kbd>+<kbd>O</kbd>.</p>
    </td>
  </tr>
</table>

Für genaue Abfragen gibt es weiter die **Volltextsuche** in der Seitenleiste
(<kbd>Strg</kbd>+<kbd>Umschalt</kbd>+<kbd>F</kbd>) mit Operatoren wie `path:`, `tag:`, `line:` und
`task:`.

### Verknüpfen und ordnen

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/karte-dunkel.png">
        <img src="docs/images/karte-hell.png" alt="Karte der Mitschrift „4. Vorlesung Sporen“: in der Mitte die Notiz, daneben verlinkte Notizen, das Skript und die Übung desselben Termins, außen deren Verbindungen.">
      </picture>
      <p><b>Karte</b> (<kbd>Strg</kbd>+<kbd>G</kbd>). Womit die offene Notiz verbunden ist: über
      Links und über den gemeinsamen Termin, also auch mit Skript und Übung. Ein Klick rückt eine
      andere Datei in die Mitte.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/graph-dunkel.png">
        <img src="docs/images/graph-hell.png" alt="Graph-Ansicht: Notizen als Kreise, nach Ordnern eingefärbt, mit Linien für Links.">
      </picture>
      <p><b>Graph.</b> Alle Notizen des Vaults und ihre Links, gezeichnet mit WebGL, mit
      Farbgruppen und Filter über die Suche. In der neuen Oberfläche liegt er unter „Mehr“, in der
      klassischen auf <kbd>Strg</kbd>+<kbd>G</kbd>.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/canvas-dunkel.png">
        <img src="docs/images/canvas-hell.png" alt="Canvas mit Textkarten, Notizkarten, einer Gruppe und beschrifteten Verbindungen.">
      </picture>
      <p><b>Canvas.</b> Karten mit Text, Notizen, Bildern und Weblinks auf einer freien Fläche,
      im offenen Format <a href="https://jsoncanvas.org/">JSON Canvas</a>.</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/bases-dunkel.png">
        <img src="docs/images/bases-hell.png" alt="Bases-Tabelle mit fünf Notizen, ihren Eigenschaften, einer Formelspalte und einem Mittelwert.">
      </picture>
      <p><b>Bases.</b> <code>.base</code>-Dateien zeigen Notizen als Tabelle, mit Filtern,
      Formeln, Sortierung, Gruppen und Zusammenfassungen.</p>
    </td>
  </tr>
</table>

Und außerdem:

- Wiki-Links, Backlinks und ausgehende Links
- Tags, auch verschachtelt, und alle Eigenschaften des Vaults
- Gliederung mit Filter, Lesezeichen mit Gruppen
- PDF-Ansicht mit Seitenlinks (`[[Datei.pdf#page=3]]`)
- Tabs, Teilungen und eigene Fenster; <kbd>Strg</kbd>+<kbd>Tab</kbd> wechselt
- Arbeitsbereiche zum Speichern ganzer Layouts
- Dateien ohne eigene Ansicht öffnet das Standardprogramm des Systems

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

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/einstellungen-dunkel.png">
  <img src="docs/images/einstellungen-hell.png" alt="Einstellungen mit der Eingabe „schrift“ im Suchfeld: Treffer aus mehreren Tabs, nach Tab gegliedert, jeweils mit Erklärung.">
</picture>

- **Einstellungen durchsuchen:** Das Suchfeld findet Einstellungen in allen Tabs, auch über ihre
  Erklärung, und springt mit einem Klick zur richtigen Zeile.
- **Fehler in Klartext** mit dem nächsten Schritt: Nimmt der Papierkorb eine Datei nicht an, sagt
  Mycel das und wie du sie trotzdem loswirst, statt eine technische Meldung zu zeigen.
- **Alles per Tastatur**, mit sichtbarem Fokus; Kontraste nach WCAG AA; „Bewegung reduzieren“ des
  Systems gilt in der ganzen App.
- **Deutsch oder Englisch:** Mycel folgt der Sprache des Systems; umstellen lässt es sich unter
  Einstellungen → Darstellung. Was schon im Vault steht, etwa die Notiz „Termine“, bleibt, wie es
  ist, und gilt in beiden Sprachen.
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
Sechs Farbthemes bringt Mycel mit; eigene legst du ohne CSS unter Einstellungen → Darstellung an.
Alle Farben der Oberfläche laufen über dieselben CSS-Variablen; eine Vorschauseite zeigt jede
Farbrolle mit ihrem aktuellen Wert.

### Wann Mycel ins Netz geht

Notizen, Suche und Index bleiben auf deinem Rechner, außer du synchronisierst den Vault in dein
eigenes Git-Repository. Mycel sendet sonst nichts über dich oder deinen Vault. Verbindungen gibt es
nur in diesen Fällen:

| Anlass                                                | Ziel                                                                                  | Wann                                                                                                                                                                | Abschalten                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Hinweis auf neue Versionen                            | öffentliche Release-Liste auf GitHub, bei einer neuen Version auch deren Update-Datei | beim Start, höchstens einmal am Tag                                                                                                                                 | Einstellungen → Über Mycel                    |
| Neue Version laden (Windows und AppImage unter Linux) | Release auf GitHub                                                                    | nur auf deinen Klick                                                                                                                                                | –                                             |
| Wörterbuch der Rechtschreibprüfung (Windows, Linux)   | Server von Google, über Chromium                                                      | einmal je Sprache, die erste schon beim ersten Start                                                                                                                | Einstellungen → Rechtschreibung               |
| Vault verbinden                                       | die Adresse, die du eingibst; für die Anmeldung GitHub                                | nur auf deinen Klick; eine Anmeldung bei GitHub erneuert Mycel beim Synchronisieren                                                                                 | –                                             |
| Vault synchronisieren                                 | das Git-Repository, das im Vault als Remote eingetragen ist                           | auf deinen Klick; wenn du es für den Vault einschaltest, auch beim Öffnen, in Schreibpausen, bei Rückkehr ins Fenster, sonst etwa halbstündlich und vor dem Beenden | Einstellungen → Synchronisierung, anfangs aus |
| Plugin installieren oder nach Updates suchen          | öffentliche API von GitHub                                                            | nur auf deinen Klick                                                                                                                                                | –                                             |
| Community-Plugins                                     | was das Plugin selbst anfragt                                                         | wenn du dem Vault vertraust                                                                                                                                         | eingeschränkter Modus                         |

Der Hinweis auf neue Versionen kommt ohne Anmeldung aus. Die kleine Update-Datei nennt Version und
Prüfsummen und ist mit einem Schlüssel signiert, der nicht auf GitHub liegt. Stimmt die Signatur
nicht, weist Mycel nicht auf die Version hin und sagt das unter „Über Mycel“. Die Rechtschreibprüfung ist die von Chromium: Nach dem Download prüft es
offline, Mycel selbst sendet keinen Text, und deine eigenen Wörter bleiben im Profil der App.
Unter macOS prüft das System, dort lädt Mycel nichts.

## Installieren

Die Pakete stehen auf der [Seite der Releases](https://github.com/BitShiftDev/mycel/releases).
Nimm die Datei für dein System:

| System                       | Datei                                                               | Hinweis                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Windows (x64)                | `Mycel-Setup-<Version>-x64.exe`                                     | Installation je Nutzer, ohne Administratorrechte; den Ordner wählst du selbst.                                             |
| macOS (Apple Silicon, Intel) | `Mycel-<Version>-arm64.dmg`, `Mycel-<Version>-x64.dmg`              | Die App aus dem Image nach „Programme“ ziehen.                                                                             |
| Linux (x64, arm64)           | `Mycel-<Version>-x86_64.AppImage`, `Mycel-<Version>-arm64.AppImage` | Ausführbar machen (`chmod +x`) und starten. Fehlt `libfuse2`, installiere es oder starte mit `--appimage-extract-and-run`. |

Die Pakete haben **kein Zertifikat von Microsoft oder Apple**. Beim ersten Start erscheint deshalb
eine Warnung:

- **Windows:** SmartScreen meldet „Der PC wurde durch Windows geschützt“. Klicke auf „Weitere
  Informationen“ und dann auf „Trotzdem ausführen“.
- **macOS:** Gatekeeper lehnt das erste Öffnen ab. Öffne Systemeinstellungen → Datenschutz &
  Sicherheit und wähle bei Mycel „Dennoch öffnen“.
- **Linux:** Es gibt keine Warnung.

### Android

Mycel läuft auf Handys und Tablets ab Android 11, erstmals mit der Version nach 0.1.0. Im Play Store
steht es nicht:

1. Lade `Mycel-<Version>-android.apk` auf dem Handy von der Seite der Releases und öffne sie.
2. Android fragt, ob der Browser Apps installieren darf. Erlaube es; danach kannst du es wieder
   ausschalten.
3. Erlaube Mycel beim ersten Start den Zugriff auf alle Dateien. Dein Vault ist ein gewöhnlicher
   Ordner, und nur so kommt die App an ihn heran.

Deine Notizen holst du [über Git](docs/sync.md#android-handy) aufs Handy. Git bringt die App mit.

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

### Aktualisieren

Unter **Windows** und **Linux** aktualisiert sich Mycel selbst, aber nie ungefragt: Der Hinweis auf
eine neue Version bietet „Herunterladen“ an, den Fortschritt zeigt Einstellungen → Über Mycel. Danach
wählst du „Neu starten und aktualisieren“ oder „Beim Beenden aktualisieren“. Mycel sichert erst deine
Notizen und installiert nur, was zur signierten Update-Datei passt.

**Windows:** Nach dem Beenden arbeitet der Installer ohne Fenster, meist unter einer Minute, auf
langsamen Rechnern ein paar Minuten. Er behält den Ordner und deine Verknüpfungen und braucht keine
Administratorrechte. Gebraucht wird rund 1 GB freier Platz. Startet Windows den Installer nicht,
etwa wegen Smart App Control, läuft die bisherige Version weiter und nennt den Grund. Hast du Mycel
für alle Nutzer installiert oder den Programmordner kopiert, bleibt es beim Link zum Release.

**Linux:** Der Dateiname der AppImage bleibt gleich, damit eigene Starter weiter funktionieren. Bis
die neue Version das erste Mal gestartet ist, liegt die alte als `<Name>.vorher.AppImage` daneben.
Startet die neue nicht, öffne diese Datei. Darf Mycel in den Ordner der AppImage nicht schreiben,
bleibt es beim Link zum Release.

Unter **macOS** und **Android** lädst du neue Versionen von der Seite des Release und installierst sie
wie beim ersten Mal. Auf dem Handy bleiben Vaults und Einstellungen dabei erhalten. Das gilt auf jedem System auch für den Umstieg von 0.1.0-beta.1, das noch keine Updates laden
kann.

### Der erste Start

Beim ersten Start wählst du einen Ordner als Vault oder legst einen neuen an.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/startseite-erststart-dunkel.png">
        <img src="docs/images/startseite-erststart-hell.png" alt="Startseite beim ersten Start: Myko, ein kleiner Pixel-Pilz, winkt über dem Namen; darunter die Frage „Wofür nutzt du Mycel?“ mit Studium, Arbeit und Leer, dann zwei große Karten „Vault öffnen …“ und „Neuen Vault anlegen …“, darunter vier Stichpunkte, was Mycel ausmacht.">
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

| Ort                             | Was Mycel dort schreibt                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notizen und Dateien             | Änderungen im Editor, automatisch 2 Sekunden nach der letzten Eingabe und beim Schließen. Beim Umbenennen und Verschieben passt Mycel Links in anderen Notizen an, solange `alwaysUpdateLinks` in `.obsidian/app.json` nicht `false` ist. Hat ein anderes Programm dieselbe Stelle geändert, legt Mycel dessen Fassung als „Notiz (Konflikt, Gerät, Datum)“ daneben. Gelöscht wird in den Papierkorb des Systems, auf Android nach `.trash` im Vault. |
| `.mycel/`                       | Alle eigenen Einstellungen und Zustände (Darstellung, Profil, eigene Farbthemes, Tastenkürzel, Layout, Lesezeichen, Arbeitsbereiche, Stand der Karteikarten, Herkunft installierter Plugins). Der Ordner lässt sich löschen, ohne dass Notizen verloren gehen.                                                                                                                                                                                        |
| `.obsidian/`                    | Nur `community-plugins.json`, die `data.json` der Plugins und die Plugin-Ordner, die du in Mycel installierst, aktualisierst oder entfernst. Benutzt du denselben Vault weiter mit Obsidian, behält es seine Einstellungen.                                                                                                                                                                                                                           |
| Profil der App (nicht im Vault) | Snapshots der Dateiwiederherstellung, die Liste der zuletzt geöffneten Vaults, die Sprache der Oberfläche, als Vorlage gesicherte Profile, wann bearbeitete Notizen entstanden sind, das Vertrauen in Plugins je Vault, verschlüsselte Geheimnisse von Plugins, der Stand der Versionsabfrage und die Rechtschreibprüfung samt Wörterbüchern und eigenen Wörtern. Diese Einstellungen gelten für jeden Vault auf diesem Rechner.                      |

**Mach vor dem ersten Öffnen eines wichtigen Vaults ein Backup** (Ordner kopieren oder in ein
Versionsverwaltungssystem legen). Das gilt für jede neue Software, die Dateien umschreibt. Plugins
laufen mit vollem Zugriff auf deinen Rechner; Mycel fragt deshalb vorher, ob du einem Vault traust.

### Bekannte Einschränkungen

- **Zwei Sprachen.** Die Oberfläche gibt es auf Deutsch und Englisch. Die Anleitung zum Sync, das
  Changelog, CONTRIBUTING und die Formulare für Fehlermeldungen auf GitHub sind bisher nur deutsch.
- **Nicht alle Plugins laufen.** Die 100 meistgeladenen Community-Plugins laden alle. Im Testlauf
  ohne Internet bestehen 88. Die übrigen 12 scheitern nur daran, dass der Testumgebung etwas fehlt:
  Internet, ein Zusatzprogramm (Agent Client, Media Extended) oder eine Einrichtung (LiveSync). Von
  Hand geprüft ist das alles noch nicht. „Fehler melden“ nimmt fehlende Funktionen eines Plugins in
  den Bericht auf.
- **Bases:** `.base`-Dateien lassen sich lesen, filtern und als Tabelle ansehen. Zellen bearbeiten,
  Karten- und Listenansicht und die Plugin-Schnittstelle für Bases fehlen.
- **Rechtschreibprüfung:** Sie prüft nur die Schreibweise, keine Grammatik. Chromium markiert
  Fehler im Absatz, in dem der Cursor steht, und in jedem weiteren, den du betrittst, nicht sofort
  im ganzen Dokument. „Für diese Sitzung ignorieren“ gibt es nicht, nur „Zum Wörterbuch
  hinzufügen“ (mit „Rückgängig“). Das Kontextmenü mit Vorschlägen gibt es im Editor der Notizen,
  noch nicht in Canvas-Karten, Tabellenzellen, Eigenschaften-Feldern und der Leseansicht. Block-IDs
  (`^abc123`) und der Typ im Kopf eines Callouts (`[!tip]`) werden mitgeprüft. Unter Windows und
  macOS ist die Funktion noch nicht ausprobiert.
- **Große Vaults:** Mit 10.000 Notizen ist ein Vault nach rund zwei Sekunden bedienbar. Der Index
  für Backlinks, Suche und Graph baut sich danach im Hintergrund auf (gemessen etwa 15 Sekunden);
  bis dahin fehlen dort Treffer, und die Suche sagt das. Mit 100.000 Notizen dauert das Öffnen etwa
  16 Sekunden und der Index rund drei Minuten; der Graph ist dann kaum benutzbar. Gemessen ist das
  nur unter Linux.
- **Sync nur über Git.** Auf dem Rechner muss Git ab Version 2.38 installiert sein. Unter
  „Einstellungen → Synchronisierung“ verbindest du einen Vault mit einem Repository, etwa einem
  privaten auf GitHub; [Sync einrichten](docs/sync.md) erklärt den Weg, auch fürs Handy. Dateien über
  100 MB und Git-Repositorys innerhalb des Vaults überträgt der Sync nicht und sagt es; leere Ordner kennt Git nicht. Welche Tabs offen
  sind, bleibt je Gerät. Von selbst läuft der Sync nur, solange Mycel offen ist.
- **Android ist neu.** Plugins, die ein Programm des Rechners brauchen, laufen dort nicht. Drucken,
  PDF-Ausgabe, eigene Fenster und Mycels Rechtschreibprüfung fehlen, und der Sync läuft nur, solange
  die App offen ist. Eine App für iPhone und iPad gibt es nicht.
- **Kein Veröffentlichen von Notizen.** Das kommt [später oder gar nicht](ROADMAP.de.md#später).
- **Unter macOS und Android keine Updates in der App.** Mycel weist dort auf neue Versionen hin und prüft ihre
  Signatur; laden und installieren musst du sie selbst.
- **Plugins aus einem Verzeichnis** gibt es nicht; installiert wird aus dem neuesten Release eines
  GitHub-Repos. Plugins ohne Release lassen sich nicht so installieren.
- **`obsidian://`-Links** öffnen Mycel nicht.
- **Unter Linux ohne Schlüsselbund** speichert Mycel keine Geheimnisse für Plugins und keine Links
  abonnierter Kalender (`safeStorage` braucht dort einen Schlüsselbunddienst) und sagt es.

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
wieder entladen. Stand Dezember 2026 laden alle 100. Ohne Internet bestehen **88**, die übrigen 12
scheitern nur an der Testumgebung (Internet, Zusatzprogramm, Einrichtung).

Version 0.1.0 ist die erste nach der Beta. Version 1.0 ist erreicht, wenn 85 % der 100
meistgeladenen Plugins den Test bestehen und die 20 wichtigsten von Hand geprüft sind. Die erste
Bedingung ist erfüllt, die zweite noch offen.

Woran gerade gearbeitet wird und was danach kommt, steht in der [Roadmap](ROADMAP.de.md), was sich
zwischen den Versionen ändert, im [CHANGELOG](CHANGELOG.md).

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

Es landet in `release/`. Gebaut wird immer für das System, auf dem der Befehl läuft. Die APK für Android
baut `npm run package:android`, siehe [docs/android.md](docs/android.md).

## Technik

Electron, auf Android eine WebView, mit Angular im Renderer (ohne zone.js, mit Signals), CodeMirror 6 als Editor, eine eigene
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
  main["desktop-main<br>Electron"] --> host["host<br>Dateien, Sync, Netzwerk"]
  android["android<br>Java, WebView"] --> host
  host --> core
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

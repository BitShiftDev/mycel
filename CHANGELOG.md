# Änderungen

Alle nennenswerten Änderungen an Mycel stehen hier, die neueste Version zuerst. Das Format folgt
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionen
[Semantic Versioning](https://semver.org/lang/de/).

## [Unveröffentlicht]

- Mycel gibt es als App für Android ab Version 11. Sie öffnet denselben Vault wie der Rechner, zeigt eine
  Notiz auf ganzer Breite mit Navigation und Umfeld als Schubladen und bringt über der Tastatur eine
  Leiste zum Formatieren mit. Die APK steht auf der Seite der Releases.
- Auf dem Handy folgt die ganze Oberfläche der Schriftgröße von Android. Tippen auf den Titel benennt
  eine Notiz um, langes Drücken auf „Neu“ bietet Vorlage, Tagesnotiz und Ordner an.
- Breite Tabellen und lange Formeln scrollen in der Leseansicht für sich, statt die ganze Notiz zu
  verschieben. In schmalen Fenstern stehen Fächer und Termine auf Ordnerseiten untereinander.
- „Frühere Versionen“ und „Konflikte“ stehen in schmalen Fenstern untereinander statt in gequetschten
  Spalten.
- Auf dem Handy gleicht Mycel den Vault über Git ab, ohne weitere App: beim Öffnen, beim Zurückkehren und
  sobald du zu einer anderen App wechselst. [Sync einrichten](docs/sync.md#android-handy) erklärt den Weg.
- Community-Plugins laufen auch auf dem Handy, außer sie brauchen ein Programm des Rechners. Die
  Einstellungen nennen dann den Grund.
- Die Einstellungen sind in Gruppen geordnet: Allgemein, Editor, Dateien, Notizen und Aufgaben, Sync
  und Sicherung, Plugins, ganz unten „Über Mycel“. Plugins stehen nach Namen sortiert. Beim Suchen
  zeigt die Liste nur Tabs mit Treffern. „Note Composer“ heißt auf Deutsch jetzt „Notizen teilen und
  zusammenführen“.
- Profile lassen sich selbst anlegen: Unter „Einstellungen → Profil“ beginnt ein neues mit einer
  Vorlage und bekommt eigene Begriffe, etwa „Baustelle“ statt „Projekt“. Bausteine wie Karteikarten
  oder Zuständige schaltest du einzeln an und aus. „Übernehmen“ prüft die Eingaben und lädt den Vault
  neu; Löschen lässt sich rückgängig machen.
- Ein eigenes Profil kann weitere Spalten für Unterlagen haben, etwa „Rechnung“ neben „Protokoll“.
  Mycel zeigt sie auf Ordnerseiten, trägt Dateien dafür in „Termine“ ein und erkennt sie an Datei- und
  Ordnernamen.
- Spalten lassen sich ausblenden, auch die vier mitgelieferten. „Termine“ bleibt, wie es ist, und
  Dateien aus ausgeblendeten Spalten stehen auf der Ordnerseite unter „Weitere Dateien“.
- Heißt ein Begriff später anders oder ist das Profil gelöscht, erkennt Mycel vorhandene Notizen
  weiter und benennt nichts um. Ältere Versionen zeigen statt eines eigenen Profils seine Vorlage.
- Neben „Studium“ und „Arbeit“ gibt es die Vorlage „Leer“ mit neutralen Begriffen: Bereiche, Treffen
  und Stichtage, ohne Lernplan und Karteikarten.
- Ein eigenes Profil lässt sich „Als Vorlage sichern“. Es steht dann in allen Vaults auf diesem Gerät
  unter „Neues Profil“ bereit, und ein neuer Vault kann damit beginnen: über die Startseite oder das
  Menü zum Wechseln des Vaults. Der Vault bekommt eine eigene Kopie, die sich nicht mehr ändert, wenn
  du die Vorlage löschst oder neu sicherst.
- Eigene Profile lassen sich als Datei weitergeben: „Exportieren …“ speichert Begriffe und Bausteine,
  „Importieren …“ zeigt sie in einem anderen Vault zuerst im Editor. Fehler in der Datei berichtigst
  du dort, bevor das Profil gilt.
- Die Startseite bietet beim ersten Start auch „Leer“ und deine gesicherten Vorlagen an.
- Das Profil wechselst du jetzt im eigenen Tab „Profil“ statt unter „Darstellung“.
- Aufgeklappte Auswahllisten, etwa in den Einstellungen, sehen aus wie die Menüs und folgen Theme
  und Farbschema. Bisher zeichnete sie das Betriebssystem in eigenen Farben.
- Von den 100 meistgeladenen Plugins bestehen jetzt 88 den Test ohne Internet statt 84, damit ist das
  Ziel von 85 für Version 1.0 erreicht. An Mycel selbst hat sich dafür nichts geändert: Der Test
  öffnet Ansichten von Copilot, Git, TagFolder und Terminal jetzt mit den Daten, die das Plugin
  selbst mitgibt, und sein Vault enthält die Notiz, die Homepage erwartet. Die übrigen 12 scheitern
  nur daran, dass der Testumgebung Internet, ein Zusatzprogramm oder eine Einrichtung fehlt.
- Boards des Plugins Kanban öffnen als Board statt als Markdown-Notiz.
- In Excalidraw öffnen sich der Exportdialog und die Einstellungen für Rahmen.
- Excalidraw ist von Hand geprüft: Zeichnungen mit verlinkten Elementen lassen sich einbetten und
  exportieren, ein Klick auf so ein Element öffnet die Notiz. Notizen und PDFs auf Karten füllen
  ihren Rahmen, die Rückseite einer Zeichnung lässt sich als Karte einfügen und in eine Notiz
  umwandeln, und der Export als Screenshot geht. Die Ergebnisse stehen in
  [docs/plugins.md](docs/plugins.md).
- Notizen auf Karten in Excalidraw bearbeitest du direkt in der Zeichnung, auch den Text auf ihrer
  Rückseite. Ändert der Sync die Datei beim Tippen, bleiben beide Fassungen erhalten.
- Markdown-Bilder in Excalidraw lassen sich einfügen und in der Seitenleiste bearbeiten, mit
  demselben Editor wie Notizen.
- Aufzählungen und Zitate behalten beim Bearbeiten auf Canvas-Karten ihren Einzug; bisher war der
  Punkt am Rand der Karte abgeschnitten.
- Ändert sich eine offene Zeichnung außerhalb von Mycel, etwa durch den Sync, entsteht keine unnötige
  Konfliktkopie mehr.
- Abonnierte Kalender lösen keinen unnötigen Sync mehr aus, wenn der Anbieter seinen Terminen bei jedem
  Abruf neue Kennungen gibt. Mycel schreibt die Datei nur noch, wenn sich an den Terminen etwas ändert.
- Schaltest du ein Plugin ab, aktualisierst oder löschst du es, speichert Mycel vorher seine offenen
  Dateien. Bei Excalidraw gingen sonst die letzten Striche verloren.
- Templater, Dataview, Tasks, Git und Advanced Tables sind von Hand geprüft. Die ersten vier laufen
  ganz, Advanced Tables bis auf das Ausrichten beim Tippen. Die Ergebnisse stehen in
  [docs/plugins.md](docs/plugins.md).
- Codeblöcke von Plugins, etwa Abfragen von Dataview und Tasks, zeigen ihr Ergebnis schon in der Live
  Preview statt nur in der Leseansicht. Zum Quelltext führt der Knopf über der rechten Ecke. Auch
  Abfragen von Dataview in der Zeile gehen dort.
- Hakst du in der Live Preview eine Aufgabe ab, ergänzt Tasks das Erledigt-Datum und die nächste
  Wiederholung.
- Knöpfe von Plugins wirken in der Tabellenzelle, in der du gerade schreibst, und der Cursor kehrt
  danach dorthin zurück. Advanced Tables lässt sich so aus der Seitenleiste bedienen.
- Git zeigt seine Änderungszeichen direkt neben dem Text und merkt, wenn du im selben Tab eine andere
  Notiz öffnest.
- Dialoge und Ansichten von Plugins sehen aus wie der Rest von Mycel: Eingabefelder, Knöpfe und
  Listen folgen dem Farbschema, und fehlende Symbole sind ergänzt. Das Feld für eine neue Karte in
  Kanban ist nur noch so hoch wie sein Text.
- Der Titel des gewählten Tabs bleibt in schmalen Seitenleisten sichtbar.
- Copilot, Calendar, Claudian und TaskNotes sind von Hand geprüft. Die ersten drei laufen ganz,
  TaskNotes bis auf seine eigenen Ansichten wie Kanban und Agenda, die als Tabelle erscheinen. Die
  Ergebnisse stehen in [docs/plugins.md](docs/plugins.md).
- Ansichten von Plugins behalten nach einem Neustart ihre Einstellungen. Bisher setzte Mycel etwa die
  Wochennummern in Calendar zurück, weil die Ansicht vor den gespeicherten Einstellungen startete.
- Plugins erfahren, in welcher Sprache Mycel läuft. TaskNotes und Calendar erscheinen damit auf
  Deutsch.
- Strg und Überfahren zeigt auch bei Einträgen von Plugins die Vorschau der Notiz, etwa bei den Tagen
  in Calendar. Sie schließt sich, wenn der Eintrag verschwindet.
- Claudian zeigt seinen Zen-Modus, und TaskNotes setzt die Karte der Aufgabe in ihre Notiz.
- Datum und Uhrzeit in den Eigenschaften einer Notiz richten sich nach dem Wert, solange du der
  Eigenschaft keinen Typ gibst. Bisher fehlte die Uhrzeit, wenn der Name zuerst nur mit einem Datum
  vorkam.
- Änderst du mehrere Einstellungen schnell nacheinander, etwa Farben eines Farbthemes, geht keine
  davon mehr verloren.
- Beim Start erscheint Mycel gleich in deinem Theme und Farbschema. Bisher blitzte vorher ein weißes
  Fenster und dann das grüne Standard-Theme auf.
- Wechselst du den Vault, bleibt das alte Theme stehen, bis das neue geladen ist. Bisher war
  dazwischen kurz das Standard-Theme zu sehen.
- 31 weitere Symbole sind ergänzt, und Dialoge und Einstellungen von Plugins behalten ihre eigenen
  Knöpfe, Schalter und Auswahlkästchen.

## [0.1.0] – 2026-12-23

Die erste Version, die keine Beta mehr ist. Neu sind vor allem Sync über Git, ein Profil für die
Arbeit, Englisch als zweite Sprache, eine Formatierungsleiste und Tabellen, die sich mit der Maus
bearbeiten lassen. Wer 0.1.0-beta.2 unter Windows oder Linux nutzt, bekommt die Version in der App
angeboten; unter macOS und mit 0.1.0-beta.1 installiert man sie von Hand.

### Studium oder Arbeit

- Mycel passt sich an, wofür man es nutzt: Beim ersten Start wählt man „Studium“ oder „Arbeit“. Mit
  „Arbeit“ stehen Projekte, Besprechungen, Protokolle und Fristen da statt Fächer, Vorlesungen,
  Mitschriften und Klausuren, und Lernplan und Karteikarten sind ausgeblendet.
- Das Profil gilt je Vault und lässt sich unter „Einstellungen → Darstellung“ wechseln. Wer
  Mycel schon nutzt, bleibt bei „Studium“, und alles sieht aus wie bisher.
- Dateien ändert der Wechsel nicht. Mycel liest `klausur` und `frist` in beiden Profilen und schreibt
  mit dem Wort weiter, das in der Notiz schon steht.

### Arbeitsalltag

Alles hier gehört zum Profil „Arbeit“; „Studium“ bleibt, wie es war.

- Vorlagen für Protokoll, Projekt, Entscheidung, Anleitung und Einarbeitung sind dabei. „Neue Notiz
  aus Vorlage …“ gibt es als Knopf neben „Neu“, als Befehl und im Menü jedes Ordners; „Projekt“ legt
  einen Ordner mit Terminen und Frist an, „Protokoll beginnen“ füllt das Protokoll vor.
- Die Vorlagen lassen sich unter „Einstellungen → Vorlagen“ in den Vault kopieren und dort ändern.
  Eigene Vorlagen gehen vor. Mit eigenem Vorlagenordner steht der neue Befehl auch im Profil
  „Studium“ bereit.
- „Heute“ ordnet offene Aufgaben nach Projekt, das Dringendste zuerst, und zeigt auch Termine aus dem
  Kalender, die zu keinem Projekt gehören.
- Aufgaben haben Zuständige: `@Anna` oder `@[[Anna Berger]]` in der Aufgabe, eingetragen von Hand oder
  per Rechtsklick. „Heute“ und Projektseiten zeigen auf Wunsch nur die Aufgaben einer Person; die
  Auswahl merkt sich Mycel je Gerät. Beim Tippen schlägt `@` alle vor, die schon in Aufgaben stehen
  oder eine Notiz haben, etwa im Ordner „Personen“.

### Sprache

- Mycel gibt es auf Englisch: Unter „Einstellungen → Darstellung“ stehen „Wie das System“, „Deutsch“
  und „English“. Die Wahl gilt für alle Vaults auf dem Gerät, nach einem Neustart, den Mycel per Knopf
  anbietet. Neue Installationen folgen dem System; ist dessen Sprache nicht dabei, gilt Englisch. Wer
  Mycel schon nutzt, bleibt bei Deutsch. Die Rechtschreibprüfung behält ihre eigenen Sprachen.
- Was im Vault steht, bleibt beim Wechsel der Sprache unverändert. Mycel liest „Termine“ und
  „Sessions“, `klausur` und `exam` oder „Eingang“ und „Inbox“ immer in beiden Sprachen und schreibt
  in der weiter, die schon da ist.
- Die README ist englisch, die deutsche Fassung steht in [README.de.md](README.de.md).

### Lernen

- „Heute“ zeigt in der neuen Oberfläche, was der Lernplan für den Tag vorsieht, mit Dauer und
  Verweisen. Mycel liest dafür Notizen, deren Name mit „Lernplan“ beginnt. Abhaken geht gleich dort,
  frühere offene Einheiten stehen darunter, und an freien Tagen steht da, wann es weitergeht.
- Karteikarten abfragen: Mycel findet Karten in Notizen und CSV-Dateien, deren Name mit
  „Karteikarten“ beginnt, und fragt sie ab, auch nur mit der Tastatur. Gewusste Karten kommen nach
  immer längerem Abstand wieder, nicht gewusste am selben Tag. Der Stand liegt in
  `.mycel/flashcards.json` und zieht beim Synchronisieren mit um.
- Aus dem Skript zitieren: Text im PDF markieren und „Zitieren“ wählen. Das Zitat landet mit
  Seitenzahl in der Notiz daneben, und der Link darunter führt zurück und hebt die Stelle hervor.
  Ist keine Notiz daneben offen, liegt es in der Zwischenablage.

### Ansehen und ausgeben

- Notiz als PDF speichern oder drucken, über das Menü der Datei oder die Befehle „Notiz als PDF
  speichern …“ und „Notiz drucken …“. Formeln, Diagramme und Bilder kommen mit, immer in hellen
  Farben, und zugeklappte Callouts sind auf dem Papier offen.
- draw.io-Diagramme (`.drawio`) öffnen sich in Mycel, mit Zoom und Seitenwahl, und erscheinen als
  Bild, wenn eine Notiz sie einbettet. Bearbeitet werden sie weiter in draw.io. Formen aus
  Bibliotheken, die Mycel nicht kennt, stehen als Rechteck da, mit Hinweis.

### Sync

- Bei GitHub anmelden: Fehlen Git die Zugangsdaten, meldet man sich direkt in Mycel an, mit einem
  Code im Browser. Den Zugriff gibt man nur für die Repositorys frei, die man auswählt.
- Vaults, die ein Git-Repository mit einem Remote sind, synchronisiert Mycel auf Knopfdruck:
  „Synchronisieren“ sichert die eigenen Änderungen, holt die der anderen Geräte, führt beides
  zusammen und lädt es hoch. Mycel nutzt dafür das installierte Git (ab 2.38) mit dessen Anmeldung
  und fragt vor dem ersten Mal, ob das Ziel stimmt.
- Vault verbinden: Unter „Einstellungen → Synchronisierung“ verbindet ein Assistent einen Vault mit
  einem Repository, ohne Terminal. Er prüft die Adresse, zeigt vorher, was passiert, und führt auch
  einen gefüllten Vault mit einem gefüllten Repository zusammen. Knopf und Stand erscheinen sofort.
  [Sync einrichten](docs/sync.md) beschreibt den Weg, auch für Android mit GitSync und Obsidian.
- Haben zwei Geräte dieselbe Stelle geändert, bleibt die eigene Fassung, und die andere liegt als
  „Notiz (Konflikt, Gerät, Datum)“ daneben, auch bei Bildern, PDFs und anderen Binärdateien.
- Automatischer Sync: Unter „Einstellungen → Synchronisierung“ lässt sich je Vault und Rechner
  einschalten, dass Mycel beim Öffnen, in Schreibpausen und vor dem Beenden von selbst abgleicht.
  Während der Arbeit liegen anfangs mindestens zehn Minuten zwischen zwei Abgleichen. Ohne Netz holt Mycel
  das nach. Beim Beenden wartet es höchstens eine Minute auf den Upload; „Nicht warten“ beendet
  sofort.
- Mehr in „Einstellungen → Synchronisierung“: Der Tab zeigt den letzten Abgleich, das Repository, was
  noch nicht hochgeladen ist, offene Konflikte und nicht übertragene Dateien. Dazu kommen Statistiken
  (Dateien, Speicherplatz, Abgleiche der letzten 30 Tage), die beteiligten Geräte und ein Verlauf, in
  dem auch gescheiterte Abgleiche mit Grund stehen. Neu einstellbar sind der Abstand während der
  Arbeit, wie oft Mycel nach fremden Änderungen sieht, das Hochladen vor dem Beenden und der Name des
  Geräts.
- Neue Ansicht „Konflikte“: Die Statusleiste zählt Dateien mit zwei Fassungen, ein Klick zeigt beide
  nebeneinander. Einzelne Stellen oder die ganze andere Fassung lassen sich übernehmen, jeweils mit
  „Rückgängig“.
- Vor dem ersten Commit oder ohne aktiven Branch steht der Grund oben in „Einstellungen →
  Synchronisierung“, und „Jetzt synchronisieren“ ist gesperrt statt anklickbar und wirkungslos.
- Bleibt nach einem Absturz eine Sperre von Git liegen, bietet Mycel an, sie zu entfernen, sobald sie
  älter als fünf Minuten ist.
- Einstellungen in `.mycel/` und `.obsidian/` führt der Sync Eintrag für Eintrag zusammen. Nur wenn
  zwei Geräte denselben Eintrag geändert haben, entsteht ein Konflikt; die Ansicht „Konflikte“ zeigt
  auch diese.
- Kalender-Abos geraten nicht mehr in Konflikt, wenn sich nur ihr Zeitstempel unterscheidet.

### Schreiben

- Formatierungsleiste über der Notiz: Ein Klick macht die Auswahl fett, kursiv, durchgestrichen,
  markiert oder zu Code, die Zeile zu Überschrift, Liste, Aufgabe oder Zitat; ein zweiter nimmt es
  zurück. Dazu kommen Link, Bild, Tabelle, Formel und Trennlinie. Was am Cursor gilt, ist
  hervorgehoben, was dort nicht geht, gesperrt. In schmalen Fenstern steht der Rest unter „Mehr“.
- Unter „Einstellungen → Formatierungsleiste“ bestimmst du, ob die Leiste fest über oder unter der
  Notiz steht, am markierten Text schwebt oder ganz fehlt. Knöpfe lassen sich ausblenden, per Ziehen
  oder mit den Pfeiltasten sortieren und mit Trennern gliedern, dazu gibt es die Vorlagen „Schlank“
  und „Alles“. Die Wahl gilt für alle Vaults auf dem Gerät.
- Eigene Knöpfe für die Leiste: jeder Befehl aus der Befehlspalette, auch von Plugins, etwa „Vorlage
  einfügen“, und eigene Bausteine, die Text vor und hinter das Markierte setzen, zum Beispiel einen
  Hinweiskasten. Bausteine stehen auch in der Befehlspalette und nach `/` und können ein eigenes
  Tastenkürzel bekommen.
- Alles aus der Leiste gibt es auch als Befehl, etwa „Überschrift 2“ oder „Aufgabenliste“: in der
  Befehlspalette, nach `/` und mit eigenem Tastenkürzel. Bilder und andere Dateien lassen sich vom
  Computer auswählen, statt sie hineinzuziehen.
- Vorschläge beim Tippen: Nach `[[` erscheinen Notizen, Aliasse und andere Dateien, nach
  `[[Notiz#` deren Überschriften und nach `#` die Tags des Vaults.
- Fett (Strg+B), Kursiv (Strg+I), Markieren, Link (Strg+K) und Link zu einer Notiz gibt es als
  Befehle. Strg+N legt eine neue Notiz an, Strg+W schließt den Tab.
- Bilder, Audio, Video und PDFs aus der Zwischenablage oder dem Dateimanager landen im Vault und
  stehen eingebettet in der Notiz. Den Ordner bestimmt „Einstellungen → Anhänge“; Platzhalter
  richten ihn nach der Notiz, `images/{1}/{2}` etwa nach Semester und Fach.
- Suchen und Ersetzen in der Notiz (Strg+F) ist deutsch, passt zur App und zählt die Treffer.
- Tabellen im Editor sind ruhiger: Griffe, Plus-Knöpfe und „Quelltext“ erscheinen erst, wenn die Maus
  über der Tabelle steht oder der Cursor darin, und nur an der Zeile und Spalte, um die es geht.
  Markierte Zeilen und Spalten sind zart hinterlegt, ohne Fokusring dazu.
- Ein Klick auf den Griff einer Zeile oder Spalte öffnet ein Menü, auch per Rechtsklick in der Zelle:
  einfügen, duplizieren, verschieben, ausrichten, sortieren, leeren und löschen, auf Wunsch für
  mehrere zugleich. Der Griff an der Ecke kopiert die ganze Tabelle, als Markdown oder für eine
  Tabellenkalkulation. Die Leiste unter der Tabelle gibt es nicht mehr.
- Alt+Pfeil verschiebt in einer Tabelle die Zeile oder Spalte, in der der Cursor steht.
- Zeilen und Spalten lassen sich am Griff an eine andere Stelle ziehen, auch mehrere markierte
  zusammen. Nah an der Kante zwischen zweien erscheint eine Linie mit einem Plus zum Einfügen, und
  die Leisten rechts und unten hängen eine Spalte oder Zeile an.
- Ziehen über Zellen oder Umschalt+Pfeil am Rand einer Zelle markiert ein Rechteck. Strg+C kopiert es
  für Tabellenkalkulationen und als Markdown, Strg+X schneidet es aus, Entf leert es.
- Zellen aus Excel, Calc oder Google Sheets füllen beim Einfügen die Tabelle ab der Zelle mit dem
  Cursor; reicht der Platz nicht, wächst sie.
- Umschalt+Enter bricht in einer Zelle um. Mehrzeiliger Text behält beim Einfügen seine Umbrüche.
- Klassische Oberfläche: Strg+Klick öffnet einen Link in einer Tabelle, ein einfacher Klick
  bearbeitet die Zelle.
- Wörter in Tabellen brechen nicht mehr mittendrin um. Jede Spalte ist so breit wie ihr längstes Wort;
  nur überlange wie Webadressen laufen über mehrere Zeilen. Der Rollbalken erscheint nur noch, wenn
  die Tabelle wirklich nicht passt.
- Breite Tabellen reichen im Editor über die Textspalte hinaus. Passen sie auch dann nicht, blendet
  der Rand ab, an dem es weitergeht.
- In Tabellenzellen funktionieren Fett, Kursiv, Link und die Suche per Kürzel, nach `[[`, `#` und `@`
  erscheinen Vorschläge, und eingefügte oder hineingezogene Bilder landen in der Zelle.
- Eine kopierte Tabelle aus Excel, Calc oder Google Sheets wird auch im Text daneben eine Tabelle.
  „Als Text einfügen“ im Hinweis oder Strg+Z macht daraus wieder den kopierten Text.
- Tabellen in Zitaten, Callouts und Listen lassen sich wie alle anderen bearbeiten. Beginnt eine Notiz
  mit einer Tabelle, öffnet sie nicht mehr als Quelltext.
- In Tabellen mit hunderten Zeilen geht das Tippen deutlich schneller.

### Oberfläche

- „Heute“ und die Ordnerseiten ordnen offene Aufgaben nach Fälligkeit: überfällig, heute, demnächst,
  ohne Datum. Das Datum steht am Anfang der Aufgabe, hinter 📅 oder nach „bis“. Aufgaben aus
  `_Archiv`, Feynman-Aufträgen und Probeklausuren sind ausgeblendet; „Einstellungen → Aufgaben“ und
  ein Rechtsklick auf eine Aufgabe ändern das. „Weitere anzeigen“ klappt die Liste auf, statt die
  Suche zu öffnen.
- Begonnene Aufgaben (`- [/]`) stehen mit in den Aufgabenlisten, gekennzeichnet als „In Arbeit“.
- Auf Englisch erkennt Mycel auch `12/24/2026`, `Dec 24, 2026` und `24 December 2026` als Frist.
- Neue Oberfläche: In den Seitenleisten zeigt nur der aktive Tab seinen Namen, die übrigen ihr
  Symbol mit Tooltip. Abgeschnittene Namen wie „Lesezeich…“ gibt es nicht mehr.
- Diagramme zeichnet Mermaid 13.
- Eigene Farbthemes: Unter „Einstellungen → Darstellung“ legt man Themes an und wählt für 24 Bereiche
  selbst eine Farbe, etwa Hintergrund, Navigation, Text, Links und Akzent, getrennt für Hell und
  Dunkel. Die App färbt sich beim Auswählen sofort um. Was man nicht festlegt, bleibt wie eingebaut,
  und Schrift mit zu wenig Kontrast bekommt einen Hinweis. Themes lassen sich umbenennen, duplizieren
  und löschen; sie liegen je Vault in `.mycel/color-themes.json`.
- Sechs Farbthemes sind dabei: Meer, Lavendel, Heide, Pergament, Schiefer und Hoher Kontrast, jedes
  für Hell und Dunkel. „Anpassen“ legt eine eigene Kopie an, die man weiter verändern kann.
- In den Einstellungen erscheinen Hinweise wie „Rückgängig“ unten in der Mitte und verdecken nicht
  mehr die Auswahllisten am rechten Rand.
- Namen, die Windows für Geräte reserviert, etwa `CON` oder `AUX`, nimmt Mycel für Notizen und Ordner
  nicht mehr an und sagt, warum. Abgeleitete Namen, etwa von Anhängen, bekommen einen Unterstrich.

### Behoben

- In Notizen mit Eigenschaften setzte ein Klick in den Text den Cursor oft eine Zeile zu tief.
- Große Vaults sind viel schneller bereit: Mit 10.000 Notizen war der Index in der Messung nach etwa
  15 statt 45 Sekunden fertig, und der Vault ist in der halben Zeit offen. Kommen nach einem Sync viele
  Dateien auf einmal an, hängt Mycel nicht mehr minutenlang nach.
- Nach dem Menü der rechten Maustaste sprang der Cursor an den Anfang der Notiz, etwa nach
  „Kopieren“. Er bleibt jetzt, wo er war, und die Auswahl mit ihm.
- Die Suchleiste der Notiz liegt nicht mehr über Menüs und Hinweisen.
- Direkt nach dem Wechsel zur neuen Oberfläche ging verloren, was man gleich nach Strg+P oder
  Strg+O tippte. Das Suchfeld ist jetzt sofort bereit.
- Tabellen im Editor verlieren keinen Text mehr. Hat eine Zeile mehr Zellen als die Kopfzeile, etwa
  durch `[[Ziel|Alias]]` ohne `\` vor dem Strich, stehen die überzähligen in eigenen Spalten. Bisher
  fehlten sie und verschwanden beim nächsten Tippen aus der Datei.
- Formeln und eingebettete Bilder erscheinen in Tabellen auch beim Bearbeiten, und markierter Text,
  Code und Durchgestrichenes sehen dort aus wie in der Leseansicht.
- Nach Escape in einer Tabellenzelle geht es mit der Tastatur weiter: Die Zelle bleibt markiert,
  Pfeile und Tab gehen zur nächsten, Enter und Tippen zurück in den Text.
- Ein Klick in das Feld einer Tabellenzelle setzt den Cursor dorthin, statt ans Ende zu springen, und
  mit der Maus markierter Text bleibt markiert.
- Tabellen sortieren Datumsangaben nach dem Tag, in deutscher und englischer Schreibweise.
- Ordnerseiten zeigen Einheiten aus dem Lernplan und Aufgaben aus Vorlagen nicht mehr als offene
  Aufgaben, so wie „Heute“.
- Ein unmögliches Datum wie „bis 31.02.2027“ gilt nicht mehr als Frist am 3. März.
- Zuständige, deren Notiz in einem Ordner liegt oder deren Link einen Anzeigetext hat, stehen nur mit
  ihrem Namen in den Aufgabenlisten und sind hervorgehoben.
- Callouts bekommen im Editor unter der Maus keine grauen Balken mehr.
- Ein Klick auf „Kalender“ direkt nach dem Öffnen eines Vaults geht nicht mehr verloren. Bisher
  wartete der Kalender, bis „Heute“ fertig geladen war.
- Einstellungen im schmalen Fenster: Breite Bedienelemente rutschen unter die Beschreibung, statt sie
  zu überdecken, etwa bei den Tastenkürzeln und unter „Über Mycel“.
- Treffer in PDFs mit Formeln zeigen keine Kästchen mehr für Zeichen, die keine Schrift kennt.
- Neue Oberfläche: Tooltips sind im hellen Modus wieder lesbar, ebenso die Schrift auf der roten
  Fehlerleiste.
- Nach „Neu“, „Neue Notiz“ und „Anlegen“ steht der Cursor in der Notiz, man kann gleich
  losschreiben.
- Die Live Preview zeigt `---` als Trennlinie und blendet das `>` von Zitaten aus, bis der Cursor in
  der Zeile steht.
- Mycel überschreibt keine Änderungen anderer Programme mehr. Ändert sich eine Notiz auf der
  Festplatte, während man darin schreibt, führt das Speichern beide Fassungen zusammen. Haben beide
  dieselbe Zeile geändert, bleibt die eigene, und die andere liegt als „Notiz (Konflikt, Gerät,
  Datum)“ daneben; ein Hinweis öffnet sie. Canvas gleicht Karte für Karte ab. Bei Bases und
  Ansichten von Plugins entsteht immer eine Konfliktkopie.
- Dateien werden erst vollständig geschrieben und dann ausgetauscht. Andere Programme sehen so nie
  einen halben Stand, und nach einem Absturz ist die alte Fassung noch da.
- Löscht ein anderes Programm eine Notiz, in der gerade ungespeicherter Text steht, speichert Mycel
  sie wieder, statt den Tab zu schließen und den Text zu verlieren.
- Notizen in älteren Kodierungen (Windows-1252, Latin-1, UTF-16) behalten ihre Umlaute. Beim nächsten
  Speichern werden sie zu UTF-8.
- Windows-Zeilenenden bleiben beim Bearbeiten erhalten, und Notizen mit BOM zeigen ihre
  Eigenschaften.
- Ein Vault öffnet auch, wenn darin Namen mit zerlegten Umlauten (etwa von einem Mac), nicht lesbare
  Ordner oder Links auf sich selbst liegen.
- „Neue Notiz“ und „Anlegen“ überschreiben keine Datei mehr, die ein anderes Programm gerade erst
  angelegt hat.
- Konfliktkopien zählen in „Heute“, auf Ordnerseiten, im Eingang und im Kalender nicht mehr doppelt.
- Der Editor zeigt auch Bilder in der Schreibweise `![Text](Bild.png)`, und mehrzeilige Callouts haben
  keine Leerzeilen mehr zwischen ihren Zeilen.
- Nach dem Öffnen einer Notiz steht der Cursor im Text. Strg+E und Strg+G wirken unabhängig davon, wo
  der Fokus liegt; im Text sucht F3 weiter.
- Neue Oberfläche: Suchtreffer in der Seitenleiste sind im hellen Modus lesbar.

## [0.1.0-beta.2] – 2026-12-22

Die zweite Beta bringt eine eigene Oberfläche, einen Kalender, eine Suche auch in PDFs und Updates
in der App unter Windows und Linux. Wer 0.1.0-beta.1 nutzt, installiert diese Version noch einmal
von Hand.

### Oberfläche

- Mycel hat eine eigenständige Oberfläche: Unter „Einstellungen → Darstellung → Oberfläche“ lässt
  sich zwischen „Mycel (neu)“ und „Klassisch“ wählen, auch per Befehl. Die neue Oberfläche bringt
  eigene Farben und Schriften mit (Figtree und Familjen Grotesk, beide mitgeliefert). Neue Vaults
  beginnen damit, bestehende bleiben klassisch, bis man umschaltet; Mycel bietet das in jedem Vault
  einmal an. Community-Themes sehen in beiden Fällen gleich aus.
- Neue Oberfläche: Links steht eine dunkelgrüne Navigation mit Text statt nur mit Symbolen. Sie
  vereint Vault-Wechsel, Suche, neue Notiz, „Heute“, die ersten sechs Lesezeichen als „Angeheftet“,
  den Dateibaum und die Knöpfe der Plugins. Mycels seltenere Knöpfe wie Graph und Canvas liegen
  unter „Mehr“. Eingeklappt bleibt die schmale Leiste mit Symbolen.
- Neue Oberfläche: „Umfeld“ rechts zeigt Gliederung, Erwähnungen, Links und Fußnoten der offenen
  Notiz untereinander statt in vier Tabs. Die einzelnen Ansichten öffnen weiterhin per Befehl.
- Neue Oberfläche: Links öffnen sich als Spalte neben der aktuellen Notiz, auch PDFs. Zwei Spalten
  sind offen, ältere Dateien des Wegs stehen als schmale Streifen daneben und kommen mit einem
  Klick zurück; auf schmalen Fenstern bleibt eine Spalte. Die Grenze lässt sich ziehen. Wer eine
  Datei im Dateibaum oder über die Suche öffnet, beginnt neu; angeheftete Tabs bleiben. „Rechts
  öffnen“ im Dateibaum stellt jede Datei daneben. Mit Strg geht ein Link wie bisher in einen
  neuen Tab, und was Plugins öffnen, verhält sich wie zuvor.
- Neue Oberfläche: Ein Klick auf einen Ordner öffnet seine Seite. Gehören die Dateien darin zu
  Terminen, etwa in einem Modul an der Uni, steht jeder Termin in einer Zeile mit Skript,
  Mitschrift, Zusammenfassung und Übung. Man sieht, was bis heute fehlt, und legt fehlende Notizen
  dort an; sie heißen wie die vorhandenen, und das Skript öffnet sich daneben. Andere Ordner zeigen
  eine Liste ihrer Dateien. Daneben stehen offene Aufgaben aus den Notizen des Ordners.
- Mycel erkennt Termine an Ordner- und Dateinamen wie „Skripte/Pilzkunde_04.pdf“ oder „3. Vorlesung
  03.11.2026“. Alles andere steht lesbar in der Notiz „Termine“ im Ordner: Datum und Thema je
  Termin, der Tag der Klausur und Dateien, die man von Hand zuordnet.
- Neue Oberfläche: „Eingang“ nimmt neue Dateien an. Man zieht sie auf die Seite oder auf die Zeile
  links, Mycel kopiert sie in den Ordner „Eingang“ und schlägt je Datei einen Platz vor, etwa
  „Pilzkunde, Termin 5, Skript“, samt Grund. Abgelegt wird erst mit einem Klick, einzeln oder alle
  zusammen, und „Rückgängig“ nimmt es zurück. Passt nichts eindeutig, wählt man den Ort selbst. Ein
  vorhandener Ordner „Inbox“ oben im Vault dient ebenfalls als Eingang.
- Neue Oberfläche: „Heute“ ist die Startansicht. Sie zeigt die nächste Vorlesung mit „Mitschrift
  beginnen“, Klausuren mit den Tagen bis dahin und fehlenden Unterlagen, offene Aufgaben aus allen
  Notizen zum Abhaken, die Tagesnotiz und zuletzt bearbeitete Dateien. Ein Gedanke im Feld oben
  landet in der Tagesnotiz. Waren beim letzten Mal Dateien offen, kommen stattdessen diese wieder.
- Neue Oberfläche: Ein Suchfeld findet Dateien, Ordner, Befehle und Text in Notizen und PDFs
  (Knopf „Suchen“ oder Strg+Umschalt+O). Strg+O und Strg+P öffnen dasselbe Feld, auf Dateien oder
  Befehle eingestellt; Tab wechselt die Auswahl.
- Neue Oberfläche: Die „Karte“ (Strg+G) zeigt, womit die offene Notiz verbunden ist: über Links und
  über den gemeinsamen Termin, also auch Skripte und Übungen als PDF. Ein Klick rückt eine Datei in
  die Mitte, „+3“ klappt ihre übrigen Verbindungen aus, „Einen Schritt weiter“ zeigt die Umgebung
  aller Nachbarn. Eine kleine Karte steht im „Umfeld“ unter „Verbunden mit“. Der Graph über den
  ganzen Vault bleibt unter „Mehr“.
- Die Einstellungen haben ein Suchfeld über der Liste. Es findet Einstellungen in allen Tabs, auch
  über ihre Erklärung oder die Auswahl einer Liste, und Befehle unter „Tastenkürzel“. Ein Klick
  öffnet den Tab und hebt die Zeile hervor. Einstellungen eines Plugins findet es, sobald dessen Tab
  einmal offen war.
- Neue Oberfläche: Links lassen sich im Editor anklicken, auch in Tabellen. Zum Ändern eines Links
  setzt man den Cursor daneben und geht mit den Pfeiltasten hinein.
- Neuer Befehl „Neue Notiz“, noch ohne Tastenkürzel.
- Feinschliff: Links in Tabellen haben im Editor die Farbe der übrigen Links statt Blau. Im dunklen
  Farbschema leuchten Dialoge und Menüs nicht mehr am Rand. Vor „Eigenschaften“ steht nur noch ein
  Pfeil, und die Tab-Leiste rechts bleibt stehen, wenn man das Fenster verkleinert. Die neue
  Oberfläche unterstreicht Links auch im Editor und markiert Textstellen in einem hellen Gelb.
- Die Startseite hat die Farben und Schriften der neuen Oberfläche und folgt dem hellen oder dunklen
  Farbschema des Systems.

### Kalender

- Neuer Kalender, links unter „Heute“, klassisch über den Knopf in der Leiste oder den Befehl
  „Kalender öffnen“. Er zeigt Termine als Liste nach Tagen, auch Serien, Ausfälle und verlegte
  Termine, in deiner Zeitzone. Kalenderdateien (.ics) wählt man aus oder zieht sie hinein; Mycel
  legt eine Kopie in den Ordner „Kalender“. Ein zweiter Import derselben Quelle ergänzt neue und
  ersetzt geänderte Termine, statt sie zu verdoppeln, und „Rückgängig“ nimmt ihn zurück.
- Kalender abonnieren: Unter „Kalender abonnieren“ einen Link mit webcal:// oder https:// einfügen.
  Mycel ruft die Termine beim Start, danach stündlich und auf Knopfdruck ab; ohne Netz siehst du den
  letzten Stand. Der Link bleibt im Schlüsselbund des Geräts und kommt nicht in den Vault.
- Eigene Termine: „Neuer Termin“ im Kalender trägt Termine ein, auch ganztägig und als Serie. Ändern
  und löschen geht für einen einzelnen Tag oder die ganze Serie, mit „Rückgängig“. Sie stehen als
  gewöhnliche Kalenderdatei in „Kalender/Eigene Termine.ics“. Abonnierte Kalender bleiben
  unverändert.
- Kalender als Woche und Monat: Oben rechts im Kalender wechselst du zwischen Liste, Woche und Monat.
  Ein Klick auf einen Tag oder eine Uhrzeit beginnt dort einen neuen Termin, ein Klick auf einen
  Termin zeigt seine Einzelheiten daneben. Vorlesungen und Klausuren aus den „Termine“-Notizen der
  Fächer und die Tagesnotizen stehen in allen drei Ansichten dabei und lassen sich wie Kalender
  ausblenden.
- Neue Oberfläche: Der Kalender kennt deine Fächer. Er schlägt zu jedem Fach aus dem Stundenplan
  einen Ordner vor, du bestätigst einmal. Danach stehen Vorlesungen mit Uhrzeit und Raum, Klausuren
  und Abgaben auf „Heute“ und auf der Seite des Fachs. Einträge in der Notiz „Termine“ gehen vor;
  geändert wird sie erst mit „In Termine übernehmen“, auch das lässt sich rückgängig machen. Steht
  eine Vorlesung in beiden, zeigt der Kalender sie nur noch einmal.
- Fächer lassen sich für jeden Kalender selbst zuordnen, gleich wie er aufgebaut ist. Nach dem
  Hinzufügen und später über „Fächer zuordnen“ legst du je Titel den Ordner fest und ob es Vorlesung,
  Klausur, Abgabe oder ein anderer Termin ist. Lauten die Titel jede Woche anders, helfen eigene
  Regeln wie „Titel enthält BIO-204“ oder „jeder Termin in diesem Kalender“; Mycel zeigt gleich, auf
  wie viele Termine sie passen.

### Schreiben und Lesen

- Die Suche findet Text in PDFs, in beiden Oberflächen, und ein Klick öffnet die Seite. Mycel liest
  die PDFs nach dem Start im Hintergrund und merkt sich den Text auf diesem Gerät, nicht im Vault.
  Eingescannte Seiten ohne Text und PDFs mit Passwort findet sie nicht.
- Überschriften und Listenpunkte lassen sich im Editor zuklappen: über den Pfeil links im Rand,
  der beim Überfahren erscheint, oder mit den Befehlen „Abschnitt auf- oder zuklappen“, „Alle
  Abschnitte zuklappen“ und „Alle Abschnitte aufklappen“. Der Platzhalter nennt, wie viele Zeilen
  verborgen sind. Mycel merkt sich die Faltung je Notiz auf diesem Gerät, nicht im Vault.
- Ein Klick auf einen Knopf in einem Hinweis nimmt einem offenen Dialog nicht mehr den Fokus. Bisher
  ließ sich etwa im Quick Switcher danach nicht weitertippen.

### Neue Versionen

- Mycel prüft neue Versionen auf Echtheit, bevor es darauf hinweist. Releases bekommen eine
  signierte Update-Datei; der Schlüssel dafür liegt nicht auf GitHub. Stimmt die Signatur nicht oder
  gilt sie für eine andere oder ältere Version, erscheint kein Hinweis, und unter „Einstellungen →
  Über Mycel“ steht eine Warnung.
- Unter Windows und Linux aktualisiert sich Mycel selbst: „Herunterladen“ im Hinweis oder unter „Über
  Mycel“, dann „Neu starten und aktualisieren“ oder „Beim Beenden aktualisieren“. Ohne Klick lädt
  und installiert Mycel nichts. Vor dem Neustart sichert es alle Notizen; scheitert das und du gehst
  zurück zu Mycel, entfällt das Update. Unter macOS bleibt es beim Link zum Release.
- Unter Windows installiert der Installer nach dem Beenden ohne Fenster in denselben Ordner, das
  dauert je nach Rechner bis zu ein paar Minuten. Unter Linux bleibt die alte AppImage daneben
  liegen, bis die neue einmal gestartet ist.

### Plugins

- Tägliche Notizen aus Plugins wie Calendar, Periodic Notes, Day Planner und Natural Language Dates
  entstehen wieder mit der eingestellten Vorlage; vorher blieb die Notiz leer, und das Plugin
  meldete „Unable to create new file“. Calendar öffnet die neue Notiz jetzt auch.
- Weitere Teile der Plugin-API: Tabs duplizieren und in eigene Fenster verschieben, Kontextmenüs
  für Links, Löschen mit „Rückgängig“ statt Rückfrage, Umbenennen im Dateibaum, Dateien im
  Standardprogramm öffnen, `file://`-Adressen von Dateien, ausgeschlossene Dateien und das
  Ereignis beim Beenden, mit dem Plugins wie Terminal ihre Prozesse aufräumen.
- Eigene Tastenkürzel: Mycel übernimmt die Kürzel aus `.obsidian/hotkeys.json`, auch die für
  Befehle von Community-Plugins, und der neue Tab „Tastenkürzel“ in den Einstellungen legt sie für
  jeden Befehl fest. Doppelt belegte Kürzel stehen mit dem anderen Befehl in Klartext da, Suche
  geht auch per Tastendruck, Entfernen lässt sich zurücknehmen. Gespeichert wird in
  `.mycel/hotkeys.json`; Obsidians Datei bleibt unverändert. Plugins wie Commander, Iconic und
  PDF++ sehen die Kürzel über `app.hotkeyManager`.
- Untermenüs in Kontextmenüs (`setSubmenu`): Bei Plugins wie Note Toolbar, Better Export PDF,
  Image Converter oder Copilot ging das Menü vorher gar nicht auf. Untermenüs öffnen beim
  Überfahren, per Klick und mit Pfeil nach rechts.
- Die Ereignisse `editor-paste` und `editor-drop` kommen an; Plugins wie Auto Link Title, Image
  Converter und Linter können Einsetzen und Ablegen im Editor übernehmen.
- Datums- und Wochentagsnamen erscheinen deutsch, und die Woche beginnt am Montag (Moment folgt
  der Sprache der Oberfläche).
- Alle Laufzeit-Exporte der Plugin-API außer den Bases-Werten und den Teilen nur für Mobilgeräte:
  `htmlToMarkdown` (genutzt etwa von QuickAdd, Kanban, Linter, Importer, Excalidraw und Obsidian
  Git), `displayTooltip`, `stripHeading`, `stripHeadingForLink`, `iterateRefs`,
  `iterateCacheRefs`, `getBlobArrayBuffer`, `parsePropertyId`, `TExternalFile`, `PopoverState`
  und `livePreviewState`, über das Latex Suite erkennt, ob gerade mit der Maus markiert wird.
- Hover Editor lädt seine Editor-Erweiterungen wieder: Views haben jetzt `headerEl`,
  `titleContainerEl` und `actionsEl`, und eigene Popovers dürfen ihren Zustand selbst setzen.
- Entprellte Funktionen (`debounce`) laufen mit dem `this` ihres Aufrufs. File Color färbte den
  Dateibaum vorher nicht und meldete bei jedem Start einen Fehler.
- Plugins, die `original-fs` laden (Citations), starten wieder.
- Templater und Media Extended können ihre Ereignis-Listener wieder abmelden (`ref.e.offref(ref)`);
  vorher brach das Aufräumen mit „reading 'offref'“ ab.
- 95 weitere Icons, damit Plugin-Knöpfe, Menüs und Befehle ein Bild zeigen statt des leeren
  Platzhalters: unter anderem Filter, Textmarker, Radierer, Zwischenablage, Kalender-Varianten,
  Stern, Glocke, Ebenen, Datenbank und Schraubenschlüssel. Ältere Icon-Namen, die Plugins noch
  verwenden (`home`, `filter`, `wrap-text`, `hashtag`, `sync` …), führen zum passenden Icon.
- Weitere inoffizielle Teile der Plugin-API, hergeleitet aus dem öffentlichen Code der 100
  meistgeladenen Plugins:
  - Ziehen und Ablegen über `app.dragManager` (Kanban, Notebook Navigator, make.md) und
    Tastenauswahl in eigenen Vorschlagslisten.
  - Der Schnellwechsler als erweiterbarer Dialog: Quick Switcher++ öffnet seine Listen, Another
    Quick Switcher seine Suche.
  - Formatieren im Editor durch Plugins: Fett, Kursiv, Listen, Aufgaben, Zitate und Einrücken
    (Editing Toolbar). Eingebettete Editoren wie in den Dialogen von TaskNotes entstehen wieder.
  - Tabs wandern zwischen Arbeitsbereich und schwebenden Fenstern, ohne ihre Ansicht zu verlieren
    (Hover Editor); eigene Fenster melden sich mit `window-open` und `window-close`.
  - Suche, gespeicherte Arbeitsbereiche und Seitenvorschau lassen sich von Plugins aus öffnen.
- Dateien, die ein Plugin direkt über `vault.adapter` schreibt, umbenennt oder löscht, kennt der
  Vault sofort statt erst nach einem Moment. Find Unlinked Files brach daran mit „existiert
  bereits“ ab.
- Ansichten räumen beim Schließen in der Reihenfolge auf, die Plugins erwarten; Excalidraw meldete
  vorher bei jedem geschlossenen Tab einen Fehler.
- 22 weitere Icons für Plugins, darunter Bausteine, Fahne, Tacho, Stoppuhr, Pause, Fett und Kursiv.
  Smart Connections zeigte seine Seitenleiste ohne sie gar nicht an.
- Der Test über die 100 meistgeladenen Plugins läuft jetzt ohne Internet und zählt deshalb anders als
  bei 0.1.0-beta.1 (damals 91): Alle 100 laden, 84 bestehen, 12 weitere scheitern nur an der
  Testumgebung und 4 an einzelnen Ansichten.

## [0.1.0-beta.1] – 2026-12-20

Die erste öffentliche Beta. Sie ist nicht signiert; wie du die Warnung von Windows und macOS
übergehst, steht in der [README](README.de.md#installieren).

### Schreiben und Lesen

- Editor mit Live Preview für Überschriften, Links, Tags, Listen, Aufgaben, Callouts, Formeln,
  Diagramme und eingebettete Bilder, Notizen und PDFs; umbrochene Listenpunkte rücken hängend ein.
  Leseansicht mit Fußnoten, Mermaid, MathJax, farbigem Code und Einbettungen.
- Tabellen lassen sich direkt in den Zellen bearbeiten, mit sichtbaren Griffen für Zeilen und
  Spalten.
- Rechtschreibprüfung (Chromium): Fehler werden im Editor markiert, das Kontextmenü bietet
  Vorschläge und „Zum Wörterbuch hinzufügen“. Code, Links, Formeln und Frontmatter bleiben
  ungeprüft. Schalter, Sprachen und eigene Wörter stehen unter Einstellungen → Rechtschreibung,
  dazu der Befehl „Rechtschreibprüfung umschalten“. Unter Windows und Linux lädt Chromium das
  Wörterbuch einer Sprache einmalig vom Server von Google.
- Eigenschaften aus dem Frontmatter als Formular über der Notiz; Wiki-Links in Werten lassen sich
  anklicken.
- Automatisches Speichern; eine Notiz, die sich nicht speichern lässt, meldet sich mit „Erneut
  versuchen“, und beim Beenden fragt Mycel nach, statt Änderungen zu verwerfen.
- Tabs, Teilungen und eigene Fenster, Wechsel mit Strg+Tab und Strg+Umschalt+Tab; Layout und
  letzter Vault bleiben beim Beenden erhalten.
- Tägliche Notizen, Vorlagen, Dateiwiederherstellung, Arbeitsbereiche und Note Composer.

### Verknüpfen und ordnen

- Wiki-Links, Backlinks, ausgehende Links, Tags, Gliederung, Fußnoten, Wortzähler und Lesezeichen.
- Volltextsuche mit Operatoren, auch bei Tausenden Treffern flüssig; Befehlspalette (auch mit `/`
  im Editor) und Quick Switcher.
- Graph und lokaler Graph (WebGL), Canvas (JSON Canvas), PDF-Ansicht und Bases-Tabellen
  (`.base`-Dateien).
- Dateibaum mit Umbenennen, Verschieben und Löschen, jeweils mit „Rückgängig“; Links ziehen mit.
  Er zeigt nur Formate, mit denen Mycel etwas anfangen kann; weitere blendest du je Format unter
  Einstellungen → Dateibaum ein. Dateiformate ohne Ansicht öffnet das Standardprogramm des Systems.
- Auf Wunsch folgt der Dateiname der ersten Überschrift einer Notiz und umgekehrt (Einstellungen →
  Dateibaum).

### Plugins und Themes

- Community-Plugins aus `.obsidian/plugins/` laufen über eine eigene Kompatibilitätsschicht
  (API 1.16.0), standardmäßig im eingeschränkten Modus. Vorher zeigt Mycel, worauf ein Plugin
  zugreift.
- Plugins installieren und aktualisieren aus dem neuesten Release eines GitHub-Repos
  (Einstellungen → Community-Plugins), Deinstallieren mit „Rückgängig“.
- Einstellungsseiten von Plugins, die ihre Optionen beschreiben statt sie selbst zu zeichnen
  (`getSettingDefinitions`), erscheinen samt Gruppen, Listen und Unterseiten.
- Themes und CSS-Snippets aus `.obsidian/` wirken wie gewohnt. Alle Farben laufen über Rollen, eine
  Vorschauseite zeigt sie.
- Im Smoke-Test über die 100 meistgeladenen Plugins bestehen 91, von den 20 wichtigsten 18.

### App

- Startseite: Beim ersten Start zwei große Karten („Vault öffnen …“, „Neuen Vault anlegen …“) mit
  einer Leiste, was Mycel ausmacht. Danach zeigt sie die zuletzt geöffneten Vaults als Karten mit
  Pfad und der Zeit des letzten Öffnens; Entfernen aus der Liste geht sofort, „Rückgängig“ stellt den
  Eintrag wieder her, und alles lässt sich per Tastatur bedienen. Fehlt ein Ordner, steht seine
  Karte ausgegraut mit „Ordner nicht gefunden“ da. Beim Start öffnet Mycel den jüngsten Vault, dessen
  Ordner noch da ist, statt mit einer Fehlermeldung zu scheitern; während es öffnet, zeigt die Seite
  „Wird geöffnet …“.
- Myko, ein kleiner Pilz in Pixelkunst, ist das Maskottchen: Auf der Startseite winkt er beim
  ersten Start, blinzelt neben der Liste und denkt, solange ein Vault aufgeht. Leere Stellen
  (neuer Tab, leerer Vault, Suche ohne Treffer, Lesezeichen, Graph) zeigen ihn mit dem nächsten
  Schritt, Hinweise und Fehler mit passender Miene. Bei reduzierter Bewegung steht er still;
  abschalten lässt er sich unter Einstellungen → Darstellung.
- Fensterrahmen ohne Systemleiste, eigenes App-Icon, Hell und Dunkel, sichtbarer Fokus und
  Rücksicht auf reduzierte Bewegung.
- „Fehler melden“ stellt einen Bericht zusammen, den du vorher siehst und bearbeitest; Mycel sendet
  nichts selbst.
- Hinweis auf neue Versionen: beim Start höchstens einmal am Tag eine Abfrage der öffentlichen
  Release-Liste auf GitHub, abschaltbar unter Einstellungen → Über Mycel. Mycel lädt nichts selbst
  herunter.
- Pakete: AppImage (Linux x64, arm64), Installer (Windows x64), DMG (macOS arm64, x64).

### Bekannt

Die Einschränkungen stehen in der [README](README.de.md#bekannte-einschränkungen): nur deutsche
Oberfläche, neun der 100 getesteten Plugins bestehen den Test nicht, Bases ohne Bearbeiten und ohne
Plugin-Schnittstelle, Rechtschreibprüfung nur im Editor der Notizen und nur unter Linux
ausprobiert, Messungen mit 10.000 Notizen nur unter Linux.

[Unveröffentlicht]: https://github.com/BitShiftDev/mycel/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/BitShiftDev/mycel/compare/v0.1.0-beta.2...v0.1.0
[0.1.0-beta.2]: https://github.com/BitShiftDev/mycel/compare/v0.1.0-beta.1...v0.1.0-beta.2
[0.1.0-beta.1]: https://github.com/BitShiftDev/mycel/releases/tag/v0.1.0-beta.1

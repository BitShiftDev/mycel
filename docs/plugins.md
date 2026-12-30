# Community-Plugins von Hand geprüft

Der Smoke-Test (`npm run smoke`) zeigt, ob ein Plugin lädt, seine Ansichten öffnet und seine Befehle
anlaufen. Ob man damit arbeiten kann, zeigt er nicht. Dafür führen wir je Plugin die wichtigsten
Handgriffe aus seiner Anleitung in der laufenden App aus und halten das Ergebnis hier fest.

- **läuft:** Alle geprüften Handgriffe gehen.
- **läuft mit Einschränkung:** Die Haupthandgriffe gehen, einzelne Funktionen fehlen.
- **läuft nicht:** Ein Haupthandgriff scheitert an Mycel.

| Plugin                              | Version | Ergebnis                | Geprüft am |
| ----------------------------------- | ------- | ----------------------- | ---------- |
| [Excalidraw](#excalidraw)           | 2.30.1  | läuft                   | 2026-12-26 |
| [Templater](#templater)             | 2.27.0  | läuft                   | 2026-12-26 |
| [Dataview](#dataview)               | 0.5.68  | läuft                   | 2026-12-26 |
| [Tasks](#tasks)                     | 8.8.0   | läuft                   | 2026-12-26 |
| [Git](#git)                         | 2.45.0  | läuft                   | 2026-12-26 |
| [Advanced Tables](#advanced-tables) | 0.23.2  | läuft mit Einschränkung | 2026-12-26 |
| [Copilot](#copilot)                 | 4.2.0   | läuft                   | 2026-12-26 |
| [Calendar](#calendar)               | 2.0.0   | läuft                   | 2026-12-26 |
| [Claudian](#claudian)               | 2.3.64  | läuft                   | 2026-12-26 |
| [TaskNotes](#tasknotes)             | 5.2.0   | läuft mit Einschränkung | 2026-12-26 |

Geprüft ist das alles am Rechner. Auf dem Handy steht der Handtest noch aus.

## Excalidraw

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                                                                    | Ergebnis |
| ---------------------------------------------------------------------------------------------------------------------------- | -------- |
| Zeichnung anlegen, mit der Maus zeichnen und beschriften, speichern                                                          | geht     |
| Element mit einer Notiz verlinken, Vorschau zeigen, mit Strg+Klick öffnen                                                    | geht     |
| Zeichnung in eine Notiz einbetten, in Live Preview und Leseansicht; ein Klick auf ein verlinktes Element öffnet dessen Notiz | geht     |
| Notiz oder PDF als Karte in die Zeichnung legen, darin scrollen und blättern                                                 | geht     |
| Notiz auf ihrer Karte bearbeiten, auch den Text auf der Rückseite der Zeichnung                                              | geht     |
| Rückseite der Zeichnung als Karte einfügen und in eine eigene Notiz umwandeln                                                | geht     |
| Markdown-Bild einfügen und in der Seitenleiste bearbeiten                                                                    | geht     |
| Zuletzt gezeigte PDF-Seite als Bild einfügen                                                                                 | geht     |
| Als PNG und SVG exportieren, auch als Screenshot samt dem Inhalt der Karten                                                  | geht     |

**Gut zu wissen:** Zeigt eine Karte nur einen Abschnitt, lässt sich dort sein Text bearbeiten, nicht
seine Überschrift. An ihr hängt, welchen Abschnitt die Karte zeigt.

**Das liegt nicht an Mycel:**

- LaTeX-Formeln und der Export als PDF brauchen das Begleit-Plugin „Excalidraw Extras“.
- „Insert active PDF page as image“ bleibt ohne Wirkung, weil das Plugin für das PDF einen eigenen Tab
  erwartet, es selbst aber als Karte einbettet. Der Befehl für die zuletzt gezeigte PDF-Seite geht.

## Templater

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                                              | Ergebnis |
| ------------------------------------------------------------------------------------------------------ | -------- |
| Notiz aus einer Vorlage anlegen, der Cursor springt an die vorgesehene Stelle                          | geht     |
| Vorlage in eine Notiz einfügen, mit Eingabe und Auswahlliste                                           | geht     |
| Befehle in der offenen Notiz ersetzen                                                                  | geht     |
| Ordnervorlage beim Anlegen einer Notiz anwenden, samt eigenem Skript                                   | geht     |
| Notiz aus der Vorlage heraus umbenennen und verschieben, andere Notizen einbinden, Eigenschaften lesen | geht     |
| Dynamischer Befehl in der Leseansicht                                                                  | geht     |
| Eigener Befehl je Vorlage, Vorschläge beim Tippen, Einstellungen                                       | geht     |

**Gut zu wissen:** Ordnervorlagen wirken erst, wenn in den Einstellungen von Templater „Trigger Templater
on new file creation“ an ist.

## Dataview

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                 | Ergebnis |
| ------------------------------------------------------------------------- | -------- |
| Abfragen als Tabelle, Liste und Aufgaben, in Live Preview und Leseansicht | geht     |
| Abfragen und JavaScript in der Zeile                                      | geht     |
| DataviewJS in Live Preview und Leseansicht                                | geht     |
| Aufgabe im Ergebnis abhaken, das Häkchen steht danach in der Notiz        | geht     |
| Ergebnis aktualisiert sich, wenn sich Notizen ändern oder neue dazukommen | geht     |
| Link im Ergebnis öffnen und beim Überfahren als Vorschau zeigen           | geht     |
| Kalender anzeigen, ein Klick auf einen Punkt öffnet die Notiz             | geht     |

**Gut zu wissen:** In der Live Preview gehört ein Klick auf das Ergebnis dem Plugin. Zum Quelltext der
Abfrage führt der Knopf, der beim Überfahren über der rechten Ecke steht.

**Das liegt nicht an Mycel:** Fehlt einer Notiz das Datum, nach dem der Kalender sortiert, zeigt
Dataview statt des Kalenders einen Fehler. Die Abfrage braucht dann eine Bedingung wie `WHERE gelesen`.

## Tasks

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                                        | Ergebnis |
| ------------------------------------------------------------------------------------------------ | -------- |
| Aufgabe im Dialog anlegen und bearbeiten                                                         | geht     |
| Aufgabe mit Wiederholung per Befehl abhaken, die nächste entsteht                                | geht     |
| Kästchen in Live Preview und Leseansicht anklicken, das Erledigt-Datum kommt dazu                | geht     |
| Abfragen in Live Preview und Leseansicht                                                         | geht     |
| Im Ergebnis abhaken, bearbeiten, verschieben und das Datum wählen, auch über das Rechtsklickmenü | geht     |
| Rücklink zur Notiz öffnen                                                                        | geht     |
| Vorschläge beim Tippen                                                                           | geht     |

**Das liegt nicht an Mycel:** Das Menü per Rechtsklick auf ein Kästchen gibt es nur in der Leseansicht
und in den Ergebnissen einer Abfrage. In der Live Preview legt Tasks keines an.

## Git

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                                                | Ergebnis |
| -------------------------------------------------------------------------------------------------------- | -------- |
| Geänderte Dateien ansehen, vormerken und wieder herausnehmen                                             | geht     |
| Änderungszeichen neben dem Text, zur nächsten Änderung springen, sie ansehen, vormerken und zurücksetzen | geht     |
| Unterschiede einer Datei ansehen                                                                         | geht     |
| Committen, auch zusammen mit Pull und Push                                                               | geht     |
| Pull und Push einzeln                                                                                    | geht     |
| Verlauf ansehen                                                                                          | geht     |
| Verfasser je Zeile anzeigen                                                                              | geht     |
| Zweig anlegen                                                                                            | geht     |

**Gut zu wissen:** Die Befehle für einzelne Änderungen (Hunks) starten nur, wenn die offene Notiz
Änderungen hat. Geprüft ist mit einem Repository auf demselben Gerät, nicht mit einer Anmeldung bei
einem Dienst wie GitHub.

## Advanced Tables

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                                    | Ergebnis                               |
| -------------------------------------------------------------------------------------------- | -------------------------------------- |
| In der Seitenleiste Spalten ausrichten, Zeilen und Spalten verschieben, einfügen und löschen | geht                                   |
| Nach einer Spalte sortieren, Tabelle drehen                                                  | geht                                   |
| Formeln auswerten                                                                            | geht                                   |
| Tabelle als CSV exportieren                                                                  | geht                                   |
| Seitenleiste nach einem Klick in eine Zelle benutzen, der Cursor kehrt in die Zelle zurück   | geht                                   |
| Mit Tab und Enter durch die Zellen gehen                                                     | geht, mit dem Tabelleneditor von Mycel |
| Tabelle als Text tippen und beim Drücken von Tab ausrichten lassen                           | geht nicht                             |

**Das fehlt in Mycel:** Das Plugin belegt Tab und Enter nur im Quelltextmodus, und den hat Mycel nicht.
In der Live Preview bearbeitest du Tabellen stattdessen direkt in ihren Zellen.

## Copilot

Geprüft unter Linux in der neuen Oberfläche. Statt eines echten Modells antwortete ein nachgebauter
Dienst auf demselben Gerät, für den Agent-Chat zusammen mit dem echten Programm `claude`.

| Handgriff                                                                                    | Ergebnis |
| -------------------------------------------------------------------------------------------- | -------- |
| Anbieter mit eigenem Schlüssel eintragen und testen, Modell wählen                           | geht     |
| Im Quick Chat fragen, eine Notiz mit `[[` mitgeben, Links in der Antwort öffnen              | geht     |
| Chat als Notiz speichern                                                                     | geht     |
| Quick Ask im Editor, die Auswahl durch die Antwort ersetzen                                  | geht     |
| Eigenen Befehl anlegen und über das Rechtsklickmenü ausführen                                | geht     |
| Markierten Text in den Chat übernehmen                                                       | geht     |
| Agent-Chat mit Claude Code: anmelden, fragen, das Schreiben einer Datei erlauben             | geht     |
| Änderung des Agents als Vergleich ansehen, von Änderung zu Änderung springen, im Chat suchen | geht     |

**Gut zu wissen:**

- Die Befehle zum Springen zwischen Änderungen starten nur im offenen Vergleich, die Suche nur im
  Agent-Chat.
- Eigene Befehle brauchen ein gewähltes Modell, entweder am Befehl oder als Standard unter „Commands“.
- In einer sehr schmalen Seitenleiste schneidet das Plugin die Leiste unter dem Eingabefeld ab.

**Noch offen:** Antworten echter Anbieter, Copilot Plus, Miyo und die Agents OpenCode und Codex. Sie
brauchen einen eigenen Zugang oder einen Download.

## Calendar

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                          | Ergebnis |
| ------------------------------------------------------------------ | -------- |
| Tag anklicken: vorhandene Notiz öffnen oder nach Rückfrage anlegen | geht     |
| Mit Strg+Klick in einer geteilten Ansicht öffnen                   | geht     |
| Punkte für Umfang und offene Aufgaben                              | geht     |
| Wochennummern zeigen und Wochennotiz anlegen                       | geht     |
| Monat wechseln und zu heute zurückkehren                           | geht     |
| Vorschau beim Überfahren mit Strg, Rechtsklickmenü                 | geht     |
| Einstellungen ändern, sie gelten auch nach einem Neustart          | geht     |

**Gut zu wissen:** Der Befehl zum Öffnen der Ansicht erscheint nur, solange der Kalender in keiner
Seitenleiste steht.

**Das liegt nicht an Mycel:** „Reveal active note“ bleibt ohne Wirkung, weil das Plugin den gezeigten
Monat dabei nicht umstellt.

## Claudian

Geprüft unter Linux in der neuen Oberfläche, mit dem echten Programm `claude` und einem nachgebauten
Dienst auf demselben Gerät.

| Handgriff                                                                | Ergebnis |
| ------------------------------------------------------------------------ | -------- |
| Im Chat fragen, eine Notiz mit `@` mitgeben, Links in der Antwort öffnen | geht     |
| Schreiben einer Datei erlauben                                           | geht     |
| Tabs anlegen, umbenennen, schließen und wieder öffnen                    | geht     |
| Frühere Sitzung aus dem Verlauf öffnen                                   | geht     |
| Text im Editor bearbeiten lassen, den Vergleich ansehen und annehmen     | geht     |
| Zen-Modus: weiterschreiben, während die Seitenleiste zu ist              | geht     |

**Gut zu wissen:**

- Claudian braucht Claude Code auf demselben Gerät. Fehlt es oder ist es nicht angemeldet, steht im
  Chat nur „Claude Code process exited with code 1“.
- „Reopen closed tab“ öffnet nur Tabs, in denen schon etwas stand. Der Befehl für den Verlauf im
  Zen-Modus startet nur, solange der Zen-Modus zu sehen ist.

**Noch offen:** Antworten mit eigener Anmeldung und die anderen Anbieter, etwa Codex.

## TaskNotes

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                       | Ergebnis                              |
| ------------------------------------------------------------------------------- | ------------------------------------- |
| Aufgabe im Dialog anlegen, Datum, Kontext und Tag aus dem Text übernehmen       | geht                                  |
| Aufgabe bearbeiten, Status weiterschalten                                       | geht                                  |
| Kästchen in einer Notiz in eine Aufgabe umwandeln, sie erscheint dort als Karte | geht                                  |
| Zeit erfassen, Pomodoro-Timer                                                   | geht                                  |
| Karte der Aufgabe in ihrer eigenen Notiz                                        | geht                                  |
| Aufgabenliste, Kanban, Kalender, Agenda und Beziehungen öffnen                  | als Tabelle, nicht in eigener Ansicht |

**Das fehlt in Mycel:**

- Aufgabenliste, Kanban, Kalender, Agenda und Beziehungen sind eigene Ansichten für Bases. Die nimmt
  Mycel noch nicht an und zeigt die Aufgaben stattdessen als Tabelle. Das gehört zum Punkt „Bases“ in
  der [Roadmap](../ROADMAP.md).
- In der Live Preview steht die Karte der Aufgabe über den Eigenschaften oder unter dem Text. In der
  Leseansicht steht sie richtig unter den Eigenschaften.

**Gut zu wissen:** Das Plugin versteht Angaben wie „tomorrow at 9am“ zuerst nur auf Englisch. Die
Sprache dafür steht in seinen Einstellungen unter „Aufgabenerstellung“.

**Noch offen:** Der Abgleich mit Google Kalender braucht einen eigenen Zugang.

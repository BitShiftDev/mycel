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

# Community-Plugins von Hand geprüft

Der Smoke-Test (`npm run smoke`) zeigt, ob ein Plugin lädt, seine Ansichten öffnet und seine Befehle
anlaufen. Ob man damit arbeiten kann, zeigt er nicht. Dafür führen wir je Plugin die wichtigsten
Handgriffe aus seiner Anleitung in der laufenden App aus und halten das Ergebnis hier fest.

- **läuft:** Alle geprüften Handgriffe gehen.
- **läuft mit Einschränkung:** Die Haupthandgriffe gehen, einzelne Funktionen fehlen.
- **läuft nicht:** Ein Haupthandgriff scheitert an Mycel.

| Plugin                    | Version | Ergebnis                | Geprüft am |
| ------------------------- | ------- | ----------------------- | ---------- |
| [Excalidraw](#excalidraw) | 2.30.1  | läuft mit Einschränkung | 2026-12-26 |

## Excalidraw

Geprüft unter Linux in der neuen Oberfläche.

| Handgriff                                                                                                                    | Ergebnis                    |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Zeichnung anlegen, mit der Maus zeichnen und beschriften, speichern                                                          | geht                        |
| Element mit einer Notiz verlinken, Vorschau zeigen, mit Strg+Klick öffnen                                                    | geht                        |
| Zeichnung in eine Notiz einbetten, in Live Preview und Leseansicht; ein Klick auf ein verlinktes Element öffnet dessen Notiz | geht                        |
| Notiz oder PDF als Karte in die Zeichnung legen, darin scrollen und blättern                                                 | geht, Notizen nur zum Lesen |
| Rückseite der Zeichnung als Karte einfügen und in eine eigene Notiz umwandeln                                                | geht                        |
| Zuletzt gezeigte PDF-Seite als Bild einfügen                                                                                 | geht                        |
| Als PNG und SVG exportieren, auch als Screenshot samt dem Inhalt der Karten                                                  | geht                        |

**Das fehlt in Mycel:**

- Notizen auf Karten lassen sich in der Zeichnung nicht bearbeiten. Öffne die Notiz dafür über das
  Link-Symbol an der Karte.
- „Insert editable Markdown image“ und „Edit Markdown image“ öffnen keinen Editor.

**Das liegt nicht an Mycel:**

- LaTeX-Formeln und der Export als PDF brauchen das Begleit-Plugin „Excalidraw Extras“.
- „Insert active PDF page as image“ bleibt ohne Wirkung, weil das Plugin für das PDF einen eigenen Tab
  erwartet, es selbst aber als Karte einbettet. Der Befehl für die zuletzt gezeigte PDF-Seite geht.

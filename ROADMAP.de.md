# Roadmap

[English](ROADMAP.md) · **Deutsch**

Woran an Mycel gearbeitet wird und was danach kommt. Termine stehen hier bewusst nicht, und die
Reihenfolge kann sich ändern. Was fertig ist, steht im [CHANGELOG](CHANGELOG.md).

## Jetzt

Der Weg zu Version 1.0.

- **Handtest:** Die 20 wichtigsten Plugins werden einzeln von Hand geprüft. Der automatische Test
  zeigt nur, dass sie starten und ihre Ansichten öffnen; wie viele ihn bestehen, steht in der
  [README](README.de.md#stand).
- **Bases:** Zellen bearbeiten, dazu die Karten- und die Listenansicht und die Schnittstelle für
  Plugins.
- **Android:** Die App ist neu. Als Nächstes werden die wichtigsten Plugins auf dem Handy einzeln
  geprüft.
- **Windows und macOS:** Ausprobiert ist Mycel vor allem unter Linux. Die Funktionen sollen auf allen
  drei Systemen geprüft sein, etwa die Rechtschreibprüfung.

## Als Nächstes

- **Plugins finden:** ein Verzeichnis zum Stöbern, statt die Adresse des GitHub-Repositorys zu kennen.
- **Rechtschreibung überall:** Vorschläge auch in Tabellenzellen, Canvas-Karten und Eigenschaften.
- **Updates in der App unter macOS**, wie es sie unter Windows und Linux schon gibt.
- **Sehr große Vaults:** Mit 100.000 Notizen dauert der Index rund drei Minuten, und der Graph ist
  kaum benutzbar. Beides soll besser werden.
- **Anleitungen auf Englisch:** bisher gibt es die Anleitung zum Sync und die Formulare für
  Fehlermeldungen nur auf Deutsch.

## Später

Ideen, bei denen noch offen ist, ob und in welcher Form sie kommen.

- Notizen veröffentlichen
- Eine Kommandozeile für Mycel
- Eine App für iPhone und iPad

## Nicht geplant

- **Konto oder eigene Cloud.** Mycel gleicht Vaults über dein eigenes Git-Repository ab.
- **Code aus Obsidian.** Die Kompatibilität bleibt eine eigene Implementierung, siehe
  [CONTRIBUTING](CONTRIBUTING.md#clean-room-regel). Deshalb öffnet Mycel auch keine
  `obsidian://`-Links.

## Mitreden

Fehlt dir etwas, oder ist dir ein Punkt besonders wichtig? Dann
[beschreibe es in einem Issue](https://github.com/BitShiftDev/mycel/issues/new?template=feature.yml).
Läuft ein Plugin nicht, hilft
[dieser Bericht](https://github.com/BitShiftDev/mycel/issues/new?template=plugin.yml) am meisten.

# Sicherheit

## Lücken melden

Bitte melde Sicherheitslücken **privat** über
[Security Advisories](https://github.com/BitShiftDev/mycel/security/advisories/new) dieses
Repositorys, nicht als öffentliches Issue. Beschreibe, was sich ausnutzen lässt, wie man es
nachstellt und welche Version betroffen ist. Wir antworten so bald wie möglich und sprechen mit
dir ab, wann die Lücke öffentlich wird.

## Was als Lücke gilt

Mycel öffnet Vaults, die aus fremder Hand stammen können, und führt Community-Plugins mit vollem
Zugriff auf Node.js aus. Wichtig sind deshalb vor allem Wege, auf denen ein Vault **ohne
Zustimmung** etwas ausführt oder Daten nach außen gibt, zum Beispiel:

- Code aus einer Notiz, einem Canvas, einer Base, einem Theme oder CSS-Snippet läuft im Renderer
  (etwa über HTML in der Leseansicht, Mermaid, MathJax oder PDF).
- Plugins laden, obwohl der eingeschränkte Modus für den Vault gilt, oder ein Vault gibt sich
  selbst frei.
- Ein Klick im Vault startet ein Programm oder Skript, oder das eigene Protokoll
  (`mycel-file://`) liefert Dateien außerhalb des geöffneten Vaults aus.
- Die Installation aus einem GitHub-Release lädt von anderen Hosts als GitHub oder schreibt
  außerhalb des Plugin-Ordners.
- Mycel hält eine gefälschte, veränderte oder ältere Version für ein gültiges Update, etwa ohne
  Signatur eines der eingebauten Schlüssel, oder installiert eine Datei, deren Größe oder Prüfsumme
  nicht zur signierten Update-Datei passt.

Was ein Plugin tut, nachdem du ihm vertraut hast, ist keine Lücke in Mycel: Plugins haben
absichtlich denselben Zugriff wie in Obsidian. Melde Schadcode in einem Plugin bitte dem Autor und
den Betreibern des Plugin-Verzeichnisses.

## Unterstützte Versionen

Solange Mycel in der Beta ist, bekommt nur die neueste Version Korrekturen.

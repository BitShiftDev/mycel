# Mitarbeit an Mycel

## Clean-Room-Regel

Mycel ist kompatibel mit Obsidian-Plugins, enthält aber keinen Code von Obsidian. Diese Regel gilt
für jeden Beitrag, ohne Ausnahme.

**Erlaubte Quellen** für die Implementierung:

- die Typdefinitionen `obsidian.d.ts` aus dem npm-Paket `obsidian` (MIT-Lizenz); sie sind die Spezifikation
- die öffentliche Entwicklerdokumentation von Obsidian
- offene Quelltexte von Community-Plugins, im Rahmen ihrer Lizenz
- beobachtetes Verhalten über die öffentliche API, etwa Differenztests mit einem eigenen Plugin

**Verboten:**

- Code aus Obsidians `app.js` oder einem anderen Teil der Obsidian-App kopieren, abschreiben,
  übersetzen oder umformuliert übernehmen
- Obsidian-Binaries, -Assets, das Logo oder das URI-Schema `obsidian://` verwenden
- Lucide-Icon-Pfade übernehmen oder nachzeichnen (eigenes Icon-Set, siehe `libs/icons/README.md`)
- das Verzeichnis community.obsidian.md scrapen

**Wer `app.js` oder dekompilierten Obsidian-Code gelesen hat, schreibt Spezifikationen, keinen Code.**
Solche Spezifikationen beschreiben beobachtbares Verhalten in eigenen Worten (Eingabe, Ausgabe,
Randfälle) und enthalten keine Codeauszüge. Implementiert wird danach von jemandem, der den Code nicht
gesehen hat, oder ausschließlich anhand der Spezifikation.

Klassennamen, Methodensignaturen und CSS-Klassen der öffentlichen API dürfen gleich heißen, weil
Plugins und Themes sie als Schnittstelle nutzen. Die Implementierung dahinter ist immer eigene.

## Marke

„Obsidian“ nur beschreibend verwenden: „kompatibel mit Obsidian-Plugins“. Kein Obsidian-Logo, keine
Formulierung, die eine Verbindung zu Obsidian nahelegt.

## Vor jedem Pull Request

```bash
npm run check
```

Das prüft Schichtgrenzen, Typen und alle Tests. Neue Logik in `libs/` bekommt Unit-Tests neben der
Quelldatei (`*.spec.ts`).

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

## Tests

**Vitest** ist das Standardwerkzeug für Unit-Tests. Neue Logik bekommt Tests neben der Quelldatei
(`*.spec.ts`):

- `libs/` (ohne `ui`), Main-Prozess und `tools/`: `npm run test:libs`, konfiguriert in
  `vitest.config.mts`; `npx vitest` startet den Watch-Modus
- Angular-Code (Renderer, `libs/ui`): `npm run test:renderer`, `ng test` mit Vitest als Runner

**Playwright** kommt bei Bedarf dazu, wenn etwas nur in der laufenden Desktop-App prüfbar ist:
Fenster, Main-Prozess, Zusammenspiel von Renderer und Electron, später Plugin-Smoke-Tests. Die Tests
liegen in `apps/desktop-e2e/src/` (`*.e2e.ts`) und nutzen die Fixtures aus `fixtures.ts`, die
Electron mit dem letzten Build starten.

```bash
npm run test:e2e
```

Das baut die App und startet Playwright im Electron-Modus; einen Browser-Download per
`npx playwright install` braucht es dafür nicht. Electron benötigt ein Display (unter Linux ohne
Desktop etwa über `xvfb-run`). Diese Tests laufen nicht in `npm test`, weil sie deutlich langsamer
sind.

Der **Smoke-Test** über die meistgeladenen Community-Plugins misst, wie viele davon in Mycel
laufen. Er braucht vorher die Korpus-Analyse, die die Plugins herunterlädt:

```bash
npm run corpus
npm run smoke
```

Der Bericht landet in `.cache/smoke/report.md`. Dabei läuft fremder Plugin-Code mit vollem
Node-Zugriff, jeweils mit frischem Profil und Test-Vault im Temp-Ordner.

## Vor jedem Pull Request

```bash
npm run check
```

Das prüft Schichtgrenzen, Farbrollen, Icons, Typen und alle Unit-Tests; für die Icon-Prüfung
braucht es Python 3. Wer an Main-Prozess oder App-Start arbeitet, lässt zusätzlich
`npm run test:e2e` laufen.

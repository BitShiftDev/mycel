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

## Aufbau

```text
apps/
  desktop-main/       Electron-Main-Prozess, gebündelt mit esbuild
  desktop-renderer/   Angular-App (zoneless): Shell, Standard-Theme, Web Worker
  desktop-e2e/        End-to-End-Tests mit Playwright (Electron)
  android/            Android-App: Java und der Unterbau in der WebView, siehe docs/android.md
libs/
  i18n/               Texte der Oberfläche je Sprache, Formate für Zahlen und Daten
  core/               Vault, Metadaten-Index, Workspace-Modell, Suche, Graph-Daten, Bases
  host/               Unterbau hinter der Oberfläche: Dateien, Sync, Netzwerk (Desktop und Android)
  markdown/           Lezer-Grammatik, Live Preview, Renderer der Leseansicht
  api-v2/             eigene Plugin-API: Views, Editor, Dateibaum, Canvas, PDF, Dialoge
  compat-obsidian/    Kompatibilitätsschicht und Plugin-Loader (Modul `obsidian`)
  worker/             Index, Volltextsuche und Graph-Layout im Worker
  ui/                 Angular-Komponenten und interne Plugins
  icons/              eigenes Icon-Set
tools/                Build-, Prüf- und Messskripte (Korpus, Smoke-Test, Icons, Bilder)
```

Jede eigene Funktion ist ein internes Plugin auf der eigenen API (API v2); Community-Plugins sehen
nur die Kompatibilitätsschicht darüber. Bibliotheken werden über `@mycel/<name>` importiert, und
`npm run check:boundaries` prüft, wer was importieren darf:

| Projekt           | darf importieren          | Angular | electron | Node |
| ----------------- | ------------------------- | ------- | -------- | ---- |
| `i18n`            | –                         | nein    | nein     | nein |
| `core`            | i18n                      | nein    | nein     | nein |
| `host`            | i18n, core                | nein    | nein     | ja   |
| `markdown`        | i18n, core                | nein    | nein     | nein |
| `api-v2`          | i18n, core, markdown      | nein    | nein     | nein |
| `compat-obsidian` | i18n, api-v2              | nein    | nein     | nein |
| `worker`          | i18n, core, markdown      | nein    | nein     | ja   |
| `icons`           | –                         | nein    | nein     | nein |
| `ui`              | i18n, core, api-v2, icons | ja      | nein     | nein |
| `desktop-main`    | i18n, core, host          | nein    | ja       | ja   |
| `android`         | i18n, core, host          | nein    | nein     | ja   |

Kommentare verweisen in der Form `(Bauplan 6.1, Schritt 3)` auf den internen Projektplan, der
nicht im Repository liegt. Der Verweis nennt nur, aus welcher Überlegung eine Entscheidung stammt;
das Warum steht im Kommentar selbst.

Drei Regeln, die leicht übersehen werden:

- **Angular rendert nie in DOM, das ein Plugin bekommt** (`containerEl`, Modal, Menü, Einstellungen
  …). Dort bleibt es reines DOM mit den Klassen, die Themes und Plugins erwarten.
- **Farben nur über Rollenvariablen** (`--background-primary`, `--text-muted` …), Ecken nur über
  `--radius-*`. Feste Werte stehen allein in den Paletten `theme/palette.css` (klassische Oberfläche)
  und `theme/waldboden.css` (neue Oberfläche) und in den mitgelieferten Farbthemes
  (`libs/api-v2/src/appearance/preset-themes.ts`); `npm run check` scheitert sonst.
- **Texte der Oberfläche stehen in `libs/i18n`**, nicht im Code, siehe „Texte und Sprachen“.

Die neue Oberfläche ordnet das DOM nur per CSS um (`apps/desktop-renderer/src/design.css`, Klasse
`mycel-design` am `body`). Klassen und Aufbau von Workspace, Tabs und Ribbon-Leiste bleiben in beiden
Oberflächen gleich, denn Plugins und Themes bauen darauf.

Öffnet ein Klick des Nutzers eine Datei, entscheidet der Weg über die Methode am `Workspace`:
`followFile` für alles, was von der offenen Notiz ausgeht (Links, Erwähnungen), `showFile` für
Auswahl von außerhalb (Dateibaum, Suche). In der neuen Oberfläche bilden sie den Pfad aus Spalten,
klassisch verhalten sich beide wie `openFileOrSystem`. Die Plugin-API nutzt immer `openFile`. Seiten
von Ordnern öffnet `showFolder`, den Eingang `showInbox`, die Startansicht „Heute“ `showToday`, die
Karte `showMap`; alle gibt es nur in der neuen Oberfläche. Den Kalender zeigt dort `showCalendar`,
klassisch steht er in einem eigenen Tab.

## Texte und Sprachen

Mycel gibt es auf Deutsch und Englisch. Jeder Bereich hat je Sprache eine Datei,
etwa `libs/i18n/src/de/welcome.ts` und `libs/i18n/src/en/welcome.ts`. Deutsch ist die Vorlage: Fehlt
ein Schlüssel auf Englisch, scheitert die Typprüfung. Der Code holt Texte mit `t()`:

```ts
import { formatDate, t } from '@mycel/i18n';

t('welcome.open'); // Vault öffnen …
t('welcome.openingNamed', { name }); // „{{name}}“ wird geöffnet …
```

- **Mehrzahl** entscheidet die Sprache, nicht der Code: `notes_one: 'Eine Notiz'` und
  `notes_other: '{{count, number}} Notizen'` ergeben `t('….notes', { count })`. `number` setzt die
  Trennzeichen der Sprache.
- **Zahlen, Daten und Sortierung** laufen über `formatNumber`, `formatDate`, `formatTime`,
  `formatRelativeTime` und `textComparer`, nie über ein festes `'de'`.
- **Wörter, die im Vault stehen**, etwa `Termine.md`, der Ordner „Eingang“ oder die Eigenschaft
  `klausur`, sind Daten und stehen in `profile-words.ts`. Mycel liest sie in allen Sprachen, egal
  welche die Oberfläche hat, schreibt in der Sprache weiter, die schon da ist, und benennt nichts um.
  Nur Neues folgt der Oberfläche (`newVaultWords()`).
- **Ein Profil besteht aus Daten** (`libs/i18n/src/profile.ts`): der Vorlage, aus der die Texte
  kommen, den Wörtern für den Vault (`profile-words.ts`), den Bausteinen (`features`) und dem, was es
  in Dateinamen und Kalendern erkennt. „Studium“, „Arbeit“ und „Leer“ sind die mitgelieferten
  Vorlagen; „Leer“ hat eigene Begriffe je Sprache und zeigt immer die neutralen Sätze. Der Code fragt nach dem Baustein, etwa `currentProfile().features.assignees`, nie nach
  einem bestimmten Profil; jeder Baustein muss auch ohne die anderen funktionieren.
- **Die Vorlage „Arbeit“ tauscht Texte aus**: `de/work.ts` und `en/work.ts` enthalten nur, was anders
  heißt als im Studium, etwa „Projekt“ statt „Fach“. `VaultSession` ruft beim Öffnen eines Vaults
  `useProfile()` auf, danach liefert `t()` die passenden Texte. Texte, die dort stehen, holt deshalb
  erst der Aufruf, nie das Laden des Moduls. Wörter im Vault liest Mycel in allen Profilen;
  mehrdeutige wie „Präsentation“ zählen nur mit `recognizesMeetings`.
- **Eigene Begriffe passen nur in neutrale Sätze.** Hat ein Profil eigene Begriffe (`terms`, siehe
  `profile-terms.ts`), kommen alle Texte, die sonst ein Wort aus Studium oder Arbeit nennen, aus
  `de/neutral.ts` und `en/neutral.ts`. `{{area}}`, `{{meetings}}` und die übrigen Begriffe füllt
  `useProfile()`, der Aufruf von `t()` bleibt gleich. Mycel kennt das Geschlecht eines Begriffs nicht:
  „{{area}} öffnen“ geht, „Kein {{area}}“ nicht. Ein neuer Text mit „Fach“ oder „Projekt“ braucht
  dort einen Eintrag, sonst schlägt der Test mit den „Baustellen“ in `texts.spec.ts` fehl.
- **Eigene Begriffe stehen auch im Vault**: `vaultWords()` setzt sie in die Spalten von `Termine.md`,
  in die Eigenschaft für den Stichtag (aus „Abnahme“ wird `abnahme`) und in Namen neuer Notizen ein.
  Benennt jemand einen Begriff um, bleiben die Notizen, wie sie sind. `useProfile()` bekommt deshalb
  als zweites Argument alle weiteren Profile, deren Wörter im Vault stehen können, auch gelöschte und
  frühere Fassungen; eine frühere Fassung hat dieselbe `id` und die alten `terms`. Wer Wörter im Vault
  liest, fragt `knownProfiles()`, nie nur `currentProfile()`. Muster für Dateinamen und Kalendertitel
  baut `libs/core/src/lessons/own-words.ts`.
- **Eigene Spalten für Unterlagen** hat ein Profil unter `columns`, je Schlüssel ein Name:
  `"columns": { "c3f9a2c1": "Rechnung" }`. Der Schlüssel bleibt beim Umbenennen, so erkennt Mycel
  die Spalte in alten Notizen wieder. Welche Arten es gibt, sagt `materialKinds()`
  (`libs/core/src/lessons/material-kinds.ts`): die vier mit Begriffen in `terms`, dann die eigenen
  als `own:<Schlüssel>`. Haben zwei Profile eine Spalte mit demselben Namen, gilt sie als dieselbe.
- **Ausgeblendete Spalten** stehen unter `hidden`, benannt wie die Arten im Code:
  `"hidden": { "exercise": true, "own:c3f9a2c1": true }`. Das ändert nur die Anzeige. Mycel liest und
  erkennt die Art weiter, zählt sie aber nicht als fehlend (`isHiddenKind()`), und ihre Dateien stehen
  zusätzlich in `others` des `LessonPlan`, damit die Ordnerseite sie zeigt. Was Spalten anbietet, fragt
  `visibleKinds()`, nicht `materialKinds()`.
- **Eigene Profile stehen in `.mycel/profile.json`** unter `profiles`, je Kennung mit `name`,
  `template` und dem, was von der Vorlage abweicht: `terms`, `columns`, `hidden`, `features`,
  `recognizesMeetings`. `active` nennt das gewählte, `profile` dessen Vorlage, denn mehr lesen ältere
  Versionen nicht. Nennt `profile` eine andere Vorlage, hat zuletzt eine ältere Version gewählt, und
  `active` zählt nicht.
  Unter `former` stehen frühere Fassungen und gelöschte Profile, die neueste zuletzt; ihre Schlüssel
  beginnen mit einem Buchstaben, weil JSON reine Zahlen nach vorn sortiert. `profilesFromJson()`
  (`libs/core/src/config/profiles.ts`) liest und prüft alles, `termProblems()` nur die Begriffe;
  unbekannte Schlüssel übergehen beide, damit ein Vault auch aus einer neueren Version kommen kann.
- **Der Editor für Profile** (`libs/api-v2/src/profile`) prüft Entwürfe mit `checkProfile()` und
  schreibt mit `profileToJson()` nur, was von der Vorlage abweicht; Schlüssel einer neueren Version
  bleiben stehen, auch beim Duplizieren und beim Anlegen aus einer gesicherten Vorlage (`source`).
  `saveOwnProfile()` und `removeOwnProfile()` (`libs/ui/src/session/own-profiles.ts`) legen die
  bisherigen Begriffe und Spalten vorher in `former` ab. All das lädt erst mit dem Tab „Profil“, auch
  seine Texte (`profile-editor.ts` je Sprache, `loadProfileEditorTexts()`); was jeder Start braucht,
  steht in `profiles.ts` und `vault-profile.ts`.
- **Eine Datei zum Weitergeben** enthält genau den Eintrag aus `profiles`, ohne Kennung und frühere
  Fassungen (`profileToFile()`, `profileFromFile()`). Der Import vergibt eine neue Kennung und öffnet
  den Editor; Schlüssel einer neueren Version kommen beim Übernehmen mit in den Vault.
- **Vorlagen auf dem Gerät** (`libs/ui/src/session/device-profiles.ts`) liegen in `localStorage`:
  `mycel.profiles` ist aufgebaut wie `profiles` in der Datei, `mycel.profile` nennt die Wahl auf der
  Startseite. Sie gilt für neue Vaults und solche ohne eigene Wahl; ein Vault bekommt immer eine
  Kopie. Gilt ein Profil nur durch das Gerät, schreibt `recordDeviceProfile()` beim Öffnen dessen
  Begriffe in den Vault („Leer“ unter `former`, eigene unter `profiles`), aber nie die Wahl: Auf einem
  anderen Gerät kann derselbe Vault als „Studium“ laufen.
- **Die mitgelieferten Notizvorlagen** stehen in `de/work-templates.ts` und `en/work-templates.ts`
  und laden erst bei Bedarf (`loadWorkTemplates()`). „Protokoll“ und „Projekt“ heißen dabei wie im
  Profil. Kopien unter einem früheren Namen erkennt Mycel an `otherNames`.
- **`main.ts` lädt erst die Texte, dann die App** (`app/start-app.ts`). Texte dürfen deshalb schon
  beim Laden eines Moduls feststehen, und `main.ts` darf nichts aus der App statisch importieren.
- **In `libs/core`, `libs/markdown` und `desktop-main` holt erst der Aufruf den Text**, nie das Laden
  des Moduls: Main-Prozess und Index-Worker laden die Texte beim Start neben sich her. Die Sprache
  steht im Namen des Workers (`app/index-worker.ts`); der Graph-Worker hat keine Texte.
- **Kommentare und Meldungen, die nur in der Konsole stehen**, bleiben deutsch.

`npm run check:texts` schlägt fehl, sobald ein deutscher Text fest im Code steht. Es erkennt sie an
Umlauten und häufigen Wörtern, also nicht jeden. Sind die Wörter Daten, etwa zum Erkennen von
Dateinamen, steht vor der Anweisung ein Kommentar `// check:texts Daten:` mit dem Grund.

Die Sprache wählt man unter „Einstellungen → Darstellung“; `language.json` im Profil merkt sie sich
(`libs/host/src/language`). `MYCEL_LANGUAGE=en npm run dev` geht der Wahl vor, die Tests laufen so
fest auf Deutsch. Eine weitere Sprache braucht ihre Textdateien, einen Eintrag in `LANGUAGES` und
`LANGUAGE_NAMES`, Wörter in `profile-words.ts` und die Sprachdatei von Moment
(`app/moment-locale.ts`).

## Befehle

Voraussetzung: Node.js 22.22 oder neuer, für die Icon-Prüfung Python 3. Paketmanager ist npm.

| Befehl                          | Wirkung                                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                   | Renderer und Main-Prozess im Watch-Modus, dann Electron                                                              |
| `npm run build`                 | Renderer nach `dist/desktop-renderer`, Main-Prozess nach `dist/desktop-main`                                         |
| `npm run package`               | App bauen, dann Paket des laufenden Systems nach `release/`                                                          |
| `npm test`                      | Unit-Tests für Bibliotheken, Main-Prozess, `tools/` und Renderer                                                     |
| `npm run test:e2e`              | App bauen, dann Playwright-Tests gegen Electron (unter Linux unsichtbar, `test:e2e:headed` mit Fenstern)             |
| `npm run package:android`       | APK nach `release/`, siehe [docs/android.md](docs/android.md)                                                        |
| `npm run test:android`          | Unterbau der Android-App über ihre Java-Brücke testen (braucht ein JDK)                                              |
| `npm run test:android:e2e`      | Android-App in Chromium testen, mit den Maßen eines Handys                                                           |
| `npm run test:update`           | zwei Pakete bauen und vom einen auf das andere aktualisieren (Linux, unter Windows nur in der CI)                    |
| `npm run check`                 | Schichtgrenzen, Farbrollen, Radien, feste Texte, Icons, Typprüfung und alle Unit-Tests                               |
| `npm run corpus`                | die 100 meistgeladenen Community-Plugins laden und auswerten                                                         |
| `npm run smoke`                 | Kompatibilität über diese Plugins messen, Bericht in `.cache/smoke/`                                                 |
| `npm run load`                  | Lasttest: Vault mit 10.000 Notizen erzeugen, Start, Tippen, Suche, Bases und Graph messen, Bericht in `.cache/load/` |
| `npm run screenshots`           | App bauen, dann die Bilder für README und Doku neu aufnehmen                                                         |
| `npm run gifs`                  | App bauen, dann die GIFs für die README neu aufnehmen (braucht `ffmpeg`)                                             |
| `npm run video`                 | App bauen, dann das Demo-Video nach `.cache/video/` aufnehmen (braucht `ffmpeg`)                                     |
| `npm run release:sign -- <Tag>` | Release-Entwurf prüfen und seine Update-Datei signieren, siehe „Eine Version veröffentlichen“                        |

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
`npx playwright install` braucht es dafür nicht. Unter Linux laufen die Tests standardmäßig
unsichtbar in einem X-Server ohne Bildschirm (`xvfb-run`, Paket `xvfb`, unter Arch
`xorg-server-xvfb`), so wie in der CI; ohne `xvfb-run` bricht der Lauf mit einem Hinweis ab.
`npm run test:e2e:headed` zeigt die Fenster. Unter macOS und Windows erscheinen sie immer.
Argumente gehen an Playwright weiter, etwa `npm run test:e2e -- welcome-screen`. Diese Tests
laufen nicht in `npm test`, weil sie deutlich langsamer sind.

Der **Update-Test** baut zwei Pakete, die aktuelle Version und eine höhere, signiert die höhere mit
einem Wegwerf-Schlüssel und aktualisiert vom einen auf das andere, unter Linux mit AppImages, unter
Windows mit Installern:

```bash
npm run test:update
```

Den Testschlüssel setzt nur dieses Skript beim Bauen ein. Im fertigen Paket lassen sich die Schlüssel
nicht austauschen, auch nicht über eine Umgebungsvariable. Der Test zur vollen Platte läuft nur, wenn
`MYCEL_UPDATE_SMALL_DISK` auf ein eigenes Dateisystem mit rund 330 MB zeigt, etwa ein `tmpfs`; in der
CI ist das so. Ohne FUSE (`libfuse2`) hilft `APPIMAGE_EXTRACT_AND_RUN=1`. Unter Windows installiert der
Test Mycel wirklich und ersetzt dabei Installation und Profil; er startet deshalb nur, wenn die
Variable `CI` gesetzt ist.

Der **Smoke-Test** über die meistgeladenen Community-Plugins misst, wie viele davon in Mycel
laufen. Er braucht vorher die Korpus-Analyse, die die Plugins herunterlädt:

```bash
npm run corpus
npm run smoke
```

Der Bericht landet in `.cache/smoke/report.md`. Dabei läuft fremder Plugin-Code mit vollem
Node-Zugriff, jeweils mit frischem Profil und Test-Vault im Temp-Ordner. Der Abschnitt
„Fehlerursachen“ ordnet jedes gescheiterte Plugin einer Ursache zu (fehlende API, Interna,
CodeMirror 5, Node, Internet, externe Dienste, View ohne Zustand …), die Regeln stehen in
`tools/smoke/causes.mjs`.

Der Test öffnet jede View leer, außer das Plugin gibt ihr selbst immer Daten mit, etwa einem Diff die
Datei. Diese Daten stehen je Plugin und View in `tools/smoke/view-states.mjs`, mit der Stelle im
Quelltext des Plugins und der Fassung, in der sie gelesen wurde. Eingetragen wird nur, was das Plugin
nachweislich selbst übergibt; der Bericht listet jede so geöffnete View unter „Views mit vorgegebenen
Daten“.

Die Zahl in der README stammt aus einem Lauf mit `--offline`. Er geht nur unter Linux und
braucht `unshare` (util-linux), Python 3 und `xvfb-run`:

```bash
npm run smoke -- --offline --strict 85
```

- **`--offline`** gibt dem Lauf kein Netz, einen leeren Heimatordner und von den Umgebungsvariablen nur
  den Suchpfad (`tools/smoke/offline.mjs`). Das Ergebnis hängt so nicht an der Verbindung des Rechners,
  und fremder Plugin-Code erreicht weder das Internet noch Zugangsdaten aus der Umgebung. Dateien
  schützt der Schalter nicht: Plugins lesen und schreiben weiter, was dein Benutzer darf.
- **`--strict 85`** beendet den Lauf mit Fehlercode, wenn weniger als 85 % der Plugins bestehen.
  Übersprungene zählen dabei als nicht bestanden.

Ob ein Plugin lädt, sagt noch nicht, ob seine Funktionen gehen. Der **Tiefentest** öffnet deshalb
zusätzlich seine Einstellungen und führt jeden seiner Befehle in einer Notiz mit markiertem Wort
aus. Braucht ein Befehl mehr, etwa eine Tabelle, ein Board oder eine Zeichnung, läuft er in der Notiz
aus `tools/smoke/command-notes.mjs`; dort steht auch der Grund, wenn einer selbst so nicht anlaufen
kann. Der Bericht zählt unter „Befehle im Tiefentest“, welche anliefen, nennt zu jedem Fehler den
Befehl und listet unter „Vermisste Teile der API“, welche Eigenschaften Plugins an Mycels Objekten
gesucht und nicht gefunden haben:

```bash
npm run smoke -- --deep
npm run smoke -- --deep --only dataview,tasknotes
```

Ob man mit einem Plugin arbeiten kann, prüfen wir von Hand; die Ergebnisse stehen in
[docs/plugins.md](docs/plugins.md). Läuft danach ein Befehl, der in `command-notes.mjs` ausgenommen
war, fällt sein Eintrag `exempt` weg.

Ab dem Umbau der Oberfläche zählt die Quote in beiden Fassungen; `--new-design` startet die
Test-Vaults mit der neuen:

```bash
npm run smoke -- --new-design --out .cache/smoke-neu --offline --strict 85
```

Gegen alle Plugins der Liste (rund 12.000, mehrere Stunden) lädt die Korpus-Analyse nur herunter,
und der Smoke-Test sichert jedes Ergebnis sofort, sodass ein abgebrochener Lauf dort weitermacht:

```bash
npm run corpus -- --top 100000 --download-only --out .cache/corpus-all
npm run build
node tools/smoke/run.mjs --plugins .cache/corpus-all/plugins --out .cache/smoke-all --resume --concurrency 6
```

Der **Lasttest** misst gegen die Budgets aus dem Projektplan (Vault in unter 3 s nutzbar, Tippen
unter 16 ms je Taste, Suche unter 100 ms), wie sich die App mit einem großen Vault verhält:

```bash
npm run load -- --notes 10000
```

Er erzeugt einen Vault mit erfundenem Text im Temp-Ordner (gleicher Startwert, gleiche Dateien),
startet die gebaute App mit eigenem Profil und schreibt Bericht und Rohdaten nach `.cache/load/`.
`--strict` beendet den Lauf mit Fehlercode, wenn ein Budget reißt. Zeiten hängen am Rechner; Läufe
sind nur auf demselben Rechner vergleichbar. `node tools/load/run.mjs --generate <leerer Ordner>`
schreibt nur den Vault, etwa zum Ausprobieren von Hand.

## Bilder für README und Doku

`README.md` und `ROADMAP.md` sind englisch, `README.de.md` und `ROADMAP.de.md` deutsch; wer eine
Fassung ändert, ändert auch die andere. Die Bilder
in `docs/images/` (deutsch) und `docs/images/en/` (englisch) entstehen mit einem Skript, nicht von
Hand:

```bash
npm run screenshots
npm run screenshots -- --language en
```

Es baut die App, startet sie mit einem Wegwerf-Profil, öffnet eine Kopie des Beispiel-Vaults aus
`tools/screenshots/vault/` oder `vault-en/` (samt kleinem Beispiel-Plugin) und nimmt jede Ansicht hell und dunkel auf.
Das Fenster erscheint dabei kurz auf dem Bildschirm. Wer eine neue Ansicht zeigen will, ergänzt den
Vault, `tools/screenshots/run.mjs` und die Wörter je Sprache in `texts.mjs`. Den Vault der Firma auf
den Bildern `arbeit-…` und `profil-…` schreibt `firma.mjs`. Nach einem Build nimmt
`node tools/screenshots/run.mjs --only editor-hell,graph-dunkel` einzelne Bilder neu auf.

Die eingecheckten Bilder haben 1440 × 900 Punkte bei Faktor 1,4 (2016 × 1260 Pixel). Unter Linux
entstehen sie in dieser Größe verlässlich in einem X-Server ohne Bildschirm:

```bash
env -u WAYLAND_DISPLAY XDG_SESSION_TYPE=x11 xvfb-run -a -s '-screen 0 2400x1500x24' \
  node tools/screenshots/run.mjs --scale 1.4
```

Die drei GIFs (Vault öffnen, Tabelle bearbeiten, Formatierungsleiste) nimmt ein zweites Skript auf,
ebenfalls je Sprache, hell und dunkel. Es braucht `ffmpeg` und einen Build:

```bash
env -u WAYLAND_DISPLAY XDG_SESSION_TYPE=x11 xvfb-run -a -s '-screen 0 2400x1500x24' \
  node tools/screenshots/gifs.mjs --language en
```

Ein GIF besteht aus einzelnen Standbildern mit fester Dauer, läuft also auf jedem Rechner gleich
schnell. Die Handgriffe stehen als Szenen in `gifs.mjs`, ihre Notizen und Knöpfe in `texts.mjs`.

Das **Demo-Video** (rund 86 Sekunden, 1920 × 1080, ohne Ton, je Sprache mit eingebrannten Untertiteln)
entsteht nach einem Build so:

```bash
env -u WAYLAND_DISPLAY XDG_SESSION_TYPE=x11 xvfb-run -a -s '-screen 0 2600x1500x24' \
  node tools/video/run.mjs --language en
```

Video und Vorschaubild landen in `.cache/video/` und gehören nicht ins Repository, damit es klein
bleibt. Die Handgriffe stehen in `tools/video/scenes.mjs`, die Untertitel in `tools/video/texts.mjs`;
Titel, Kamera, Mauszeiger und Abspann zeichnet `film.html`. `--only arbeit` nimmt nur eine Szene neu
auf, `--render` setzt den Film ohne neue Aufnahmen zusammen, und `--stills 12,40` schreibt nur
Einzelbilder zu diesen Sekunden.

## Eine Version veröffentlichen

1. Auf dem Stand von `main` die Plugin-Quote in beiden Oberflächen messen:

   ```bash
   npm run corpus -- --refresh
   npm run smoke -- --top 100 --offline --strict 85
   npm run smoke -- --top 100 --offline --strict 85 --new-design --out .cache/smoke-neu
   ```

   Endet ein Lauf mit einem Fehler, erscheint die Version nicht. Eine neue Zahl kommt mit dem nächsten
   Schritt in beide README. In der CI läuft das nicht, weil sie bewusst keinen fremden Plugin-Code
   ausführt.

2. Per Pull Request die Version in `package.json`, `package-lock.json` und beiden README anheben, im
   CHANGELOG den Abschnitt „Unveröffentlicht“ mit Version und Datum versehen und
   `.github/release-notes.md` anpassen. In `.github/neues.yml` kommt oben ein Satz auf Deutsch und
   Englisch dazu.
3. Nach dem Merge den Workflow „Paket“ einmal von Hand auf `main` starten und die Pakete ausprobieren,
   die APK auf einem echten Handy ([docs/android.md](docs/android.md#testen)).
   Tags `v*` lassen sich weder verschieben noch löschen; scheitert einer, braucht es eine neue Nummer.
4. Den Commit auf `main` taggen und nur den Tag pushen (`git push origin v0.2.0`).
5. Den Release-Entwurf mit `npm run release:sign` signieren, dann veröffentlichen.

Danach öffnet das Repository der Website von selbst einen Pull Request mit Version, Datum und dem
Satz aus `neues.yml`, spätestens am nächsten Morgen. Betas übernimmt es nicht.

Ein Tag `v*` baut die Pakete und legt einen Release-Entwurf an (`.github/workflows/package.yml`).
Vor dem Veröffentlichen kommt die signierte Update-Datei dazu. Den Schlüssel dafür hat nur der
Herausgeber auf seinem Rechner, GitHub kennt ihn nicht: Wer nur das GitHub-Konto übernimmt, kann so
kein Update fälschen. Gebraucht wird die [GitHub CLI](https://cli.github.com/), angemeldet mit
Schreibrecht.

```bash
npm run release:sign -- v0.2.0
```

Der Befehl prüft, dass der Commit auf `main` liegt und die Pakete für Linux und Windows zu
`SHA256SUMS.txt` und zum Herkunftsnachweis passen. Erst dann fragt er nach der Passphrase, signiert
`mycel-update.json` und lädt die Datei samt Signatur in den Entwurf. Mit `--check` prüft er nur, auch
ein schon veröffentlichtes Release. Die Reihenfolge zählt: Ein veröffentlichtes Release ist
unveränderlich, eine vergessene Signatur lässt sich nicht nachreichen.

Die Schlüssel entstehen einmalig mit `npm run release:keys` in `~/.config/mycel-release/`, der
aktive und ein Reserveschlüssel, beide mit Passphrase verschlüsselt. Ihre öffentlichen Teile stehen
in `libs/host/src/app-update/update-keys.json` und sind fest in die App eingebaut. Der
Reserveschlüssel gehört auf ein Medium, das nicht am Rechner bleibt. Ist der aktive Schlüssel
verloren oder gestohlen, signiert der Reserveschlüssel (`--key <Datei>`) die nächste Version, die
neue Schlüssel mitbringt.

## Vor jedem Pull Request

```bash
npm run check
```

Das prüft Schichtgrenzen, Farbrollen, Radien, feste Texte, Icons, Typen und alle Unit-Tests; für die
Icon-Prüfung braucht es Python 3. Wer an Main-Prozess oder App-Start arbeitet, lässt zusätzlich
`npm run test:e2e` laufen. Wer die Oberfläche sichtbar ändert, nimmt die Bilder neu auf.

Kommentare, Fehlermeldungen, Commit-Nachrichten und Doku sind auf Deutsch (nur `README.md` und `ROADMAP.md` sind englisch), Bezeichner im Code auf Englisch.
Commit-Betreffzeilen enden mit dem Infinitiv („Tabellen im Editor ergänzen“), darunter ein kurzer
Absatz zum Warum.

# Android-App

Die Android-App zeigt dieselbe Oberfläche wie der Desktop. Statt Electron trägt sie eine kleine
Java-App mit einer WebView.

```mermaid
flowchart TB
  ui["Oberfläche<br>apps/desktop-renderer"] -- "Kanäle wie ipcRenderer" --> host["Unterbau<br>libs/host, apps/android/src"]
  host -- "MycelNative.call" --> java["Java<br>Dateien, Netzwerk, Schlüssel"]
  java --> git["git<br>eigener Prozess"]
```

- **Oberfläche und Unterbau laufen in derselben Seite.** `apps/android/src` lädt vor der Oberfläche
  und stellt ihr unter `mycelHost` dieselben Kanäle bereit wie Electrons `ipcRenderer`. Dahinter
  arbeitet `libs/host`, derselbe Code wie im Main-Prozess des Desktops.
- **Node gibt es nicht.** esbuild tauscht `node:fs`, `node:crypto` und die übrigen Module gegen kleine
  Fassungen in `apps/android/src/node`, die über die Brücke auf Java zugreifen. Sie können nur, was
  der Unterbau braucht.
- **Die Brücke** nimmt Aufrufe nur mit einem Schlüssel an, der allein in der Hauptseite steht. Eine
  eingebettete Webseite kommt so nicht an die Dateien. Bilder und Videos aus dem Vault liefert
  `Site.java` unter einer eigenen Adresse aus.
- **Der Vault ist ein gewöhnlicher Ordner.** Mycel braucht deshalb die Berechtigung „Zugriff auf alle
  Dateien“ und mindestens Android 11. Gelöschtes landet im Ordner `.trash` des Vaults, weil Android
  keinen Papierkorb für Dateien hat.

## Bauen

Nötig sind ein JDK ab 17 und das Android-SDK mit Plattform 36, Build-Tools 36.0.0 und NDK
28.2.13676358 (`ANDROID_HOME`). Gradle braucht es nicht.

```bash
npm run package:android                              # für Handys
npm run package:android -- --abi arm64-v8a,x86_64    # auch für den Emulator
```

Die Datei liegt danach in `release/`. Ohne eigenen Schlüssel unterschreibt das Skript mit einem
Testschlüssel aus `~/.android`. Android installiert ein Update nur, wenn beide Fassungen denselben
Schlüssel haben.

Git baut `tools/android/build-git.mjs` aus den Quellen von git, curl und Mbed TLS. Versionen und
Prüfsummen stehen fest im Skript. Git steht unter der GPLv2, deshalb gehören die Quellen und der
Bauplan zu jedem Release: `node tools/android/build-git.mjs --sources <Ordner>` legt sie ab.

## Unterschreiben

Der Schlüssel der App entsteht einmal und muss für immer erhalten bleiben. Geht er verloren, können
alle nur noch neu installieren, statt zu aktualisieren.

1. Schlüssel anlegen, außerhalb des Repositorys:

   ```bash
   keytool -genkeypair -keystore mycel.jks -alias mycel -keyalg RSA -keysize 4096 \
     -validity 10000 -dname "CN=Mycel"
   ```

2. Datei und Passwort an zwei Orten sichern, einer davon nicht am Rechner.
3. Beides als Secret hinterlegen, damit der Workflow „Paket“ unterschreiben kann:

   ```bash
   base64 -w0 mycel.jks | gh secret set ANDROID_KEYSTORE --repo BitShiftDev/mycel
   gh secret set ANDROID_KEYSTORE_PASSWORD --repo BitShiftDev/mycel
   ```

Ohne diese Secrets baut der Workflow nur eine APK mit Testschlüssel als Artefakt, und das Release
erscheint ohne Android. Auf dem eigenen Rechner nimmt `npm run package:android` den Schlüssel aus
`MYCEL_ANDROID_KEYSTORE` und `MYCEL_ANDROID_KEYSTORE_PASSWORD`.

Google verlangt für Apps außerhalb des Play Store nach und nach
[geprüfte Entwickler](https://developer.android.com/developer-verification). Ohne Anmeldung der App
`de.bitshiftdev.mycel` und ihres Schlüssels lässt sie sich dann nur noch über Umwege installieren. Den
Fingerabdruck dafür zeigt `keytool -list -v -keystore mycel.jks`.

## Testen

Beides läuft ohne Android-Gerät und ohne SDK, ein JDK genügt. Der Java-Code läuft dafür als eigener
Prozess auf dem Rechner (`apps/android/test`).

| Befehl                     | prüft                                                                      |
| -------------------------- | -------------------------------------------------------------------------- |
| `npm run test:android`     | den Unterbau über die Java-Brücke, mit denselben Tests wie auf dem Desktop |
| `npm run test:android:e2e` | die ganze App in Chromium, mit den Maßen und Fingern eines Handys          |

### Oberfläche prüfen

`apps/android/e2e/views.e2e.ts` öffnet jede Ansicht, jede Seite der Einstellungen, die Menüs und alles,
was ein Befehl auf den Bildschirm bringt. Das läuft auf mehreren Handygrößen, hell und dunkel, quer, mit
großer Schrift und auf einem Tablet. Auf jeden Bildschirm wendet `audit.ts` dieselben Regeln an, etwa:

- Nichts ist am Rand abgeschnitten, und die App lässt sich nicht als Ganzes verschieben.
- Texte überlappen sich nicht, sind groß genug, haben genug Kontrast und zerbrechen nicht mitten im Wort.
- Knöpfe haben einen Namen, sind mindestens 40 px groß und nicht verdeckt.
- Bilder laden und sind nicht verzerrt.

Bilder ansehen muss dafür niemand. Jeder Fehler ist eine Zeile mit Regel, Element, Maß und Ansicht:

```
Knopf zu klein | li.mycel-today-task > input | 38 × 38 px, „… abhaken“ | in heute
```

Nur diese Prüfung, nach `npm run test:android:e2e` ohne neuen Build:

```sh
npx playwright test -c playwright.android.config.ts --trace off views
```

Zu jeder Ansicht mit einem neuen Fehler liegt ein Bild in `test-results/android/`. `audit.e2e.ts` zeigt
zu jeder Regel, dass sie ihren Fehler erkennt; eine neue Regel braucht dort ein kaputtes Beispiel. Eine
neue Ansicht mit eigenem Befehl wird von selbst geprüft, andere gehören in `views.e2e.ts`. Ob etwas
schön aussieht, sagen die Regeln nicht.

Was nur Android selbst kann, prüfen diese Tests nicht. Das gehört vor einem Release auf ein echtes
Handy, mit einer Kopie eines Vaults:

- Berechtigung erteilen, Ordner wählen und einen neuen Vault anlegen
- schreiben mit Autokorrektur, die Leiste über der Tastatur, Bild aus der Galerie einfügen
- in den Einstellungen von Android Schrift und Anzeige größer stellen; Text und Knöpfe wachsen zusammen
- während des Schreibens die App wechseln und sie aus der Übersicht wischen; nichts darf fehlen
- Vault mit einem Repository verbinden und in beide Richtungen abgleichen
- die neue APK über die vorige installieren; Vaults und Anmeldung bleiben

## Grenzen

- Mycel gleicht nur ab, solange die App offen ist, und kurz nach dem Verlassen.
- Plugins, die Node oder ein Programm des Rechners brauchen, laufen nicht. Welche von Hand auf dem
  Handy geprüft sind, steht in [plugins.md](plugins.md); bisher keins.
- Drucken, PDF-Ausgabe, eigene Fenster und Mycels Rechtschreibprüfung fehlen. Rechtschreibung prüft
  die Tastatur.

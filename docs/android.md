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
npm run package:android                       # alle Prozessoren
npm run package:android -- --abi arm64-v8a    # nur für Handys, geht schneller
```

Die Datei liegt danach in `release/`. Ohne eigenen Schlüssel unterschreibt das Skript mit einem
Testschlüssel aus `~/.android`. Android installiert ein Update nur, wenn beide Fassungen denselben
Schlüssel haben.

Git baut `tools/android/build-git.mjs` aus den Quellen von git, curl und Mbed TLS. Versionen und
Prüfsummen stehen fest im Skript. Git steht unter der GPLv2, deshalb gehören die Quellen und der
Bauplan zu jedem Release: `node tools/android/build-git.mjs --sources <Ordner>` legt sie ab.

## Testen

Beides läuft ohne Android-Gerät und ohne SDK, ein JDK genügt. Der Java-Code läuft dafür als eigener
Prozess auf dem Rechner (`apps/android/test`).

| Befehl                     | prüft                                                                      |
| -------------------------- | -------------------------------------------------------------------------- |
| `npm run test:android`     | den Unterbau über die Java-Brücke, mit denselben Tests wie auf dem Desktop |
| `npm run test:android:e2e` | die ganze App in Chromium, mit den Maßen und Fingern eines Handys          |

Was nur Android selbst kann, prüfen diese Tests nicht: Berechtigung, Ordnerauswahl, Tastatur,
Beenden im Hintergrund und das mitgelieferte Git. Das gehört vor einem Release auf ein echtes Handy.

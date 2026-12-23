# Sync einrichten

Mycel gleicht einen Vault über ein Git-Repository mit deinen anderen Geräten ab. Ein privates
Repository auf GitHub genügt, einen eigenen Server brauchst du nicht.

## Am Rechner

1. Installiere [Git](https://git-scm.com) ab Version 2.38. Unter Windows ist der Git Credential
   Manager dabei; er öffnet zum Anmelden den Browser.
2. Öffne in Mycel „Einstellungen → Synchronisierung → Verbinden …“.
3. Füge die Adresse des Repositorys ein. Hast du noch keins, legt der Link im Dialog auf GitHub eins
   an. Lass es leer, also ohne README.
4. Lies die Zusammenfassung und klicke auf „Verbinden und synchronisieren“.

Auf einem weiteren Rechner öffnest du einen **leeren Ordner** als Vault und verbindest ihn mit
derselben Adresse. Ein gefüllter Ordner geht auch: Was nur auf einer Seite liegt, kommt auf beide,
und bei gleichnamigen Dateien mit anderem Inhalt bleiben beide Fassungen. Was du auf dem anderen Gerät
schon gelöscht hattest, kommt dabei zurück.

### Einstellungen und Statistik

Unter „Einstellungen → Synchronisierung“ siehst du, wann der letzte Abgleich lief und was noch aussteht,
dazu Statistiken, die beteiligten Geräte und einen Verlauf mit den Gründen gescheiterter Abgleiche.
Verlauf und Zähler gelten nur für diesen Rechner und beginnen mit dem ersten Abgleich nach dem Update.

Ist der automatische Sync an, wählst du dort auch, wie viel Zeit zwischen zwei Abgleichen liegt, wie
oft Mycel nach fremden Änderungen sieht und ob es vor dem Beenden noch hochlädt. Der Name des Geräts
steht in Konfliktkopien; gib deinen Rechnern verschiedene Namen, damit du sie auseinanderhältst.

### Anmeldung

Mycel nutzt zuerst die Zugangsdaten, die Git auf dem Rechner schon kennt. Fehlen sie, hängt es vom
System ab:

- **Windows:** Der Git Credential Manager öffnet den Browser und merkt sich die Anmeldung.
- **Linux und macOS:** Richte die Anmeldung einmal ein, mit dem
  [Git Credential Manager](https://github.com/git-ecosystem/git-credential-manager), der
  [GitHub CLI](https://cli.github.com) (`gh auth login`, danach `gh auth setup-git`) oder einem
  SSH-Schlüssel. Bei SSH beginnt die Adresse mit `git@github.com:`.

Vorbereitet, aber noch nicht eingeschaltet ist eine eigene Anmeldung bei GitHub mit einem Code im
Browser. Sie braucht eine registrierte GitHub App (`apps/desktop-main/src/sync/github-app.ts`).

## Android-Handy

Eine Mycel-App fürs Handy gibt es nicht. Stattdessen überträgt
[GitSync](https://github.com/ViscousPot/GitSync) das Repository in einen Ordner auf dem Handy, und
Obsidian öffnet diesen Ordner als Vault. Probiere das zuerst mit einer Kopie deines Vaults.

1. Installiere GitSync (Google Play, F-Droid) und Obsidian.
2. Melde GitSync bei GitHub an. „OAuth (Eingeschränkt)“ gibt nur die Repositorys frei, die du
   auswählst.
3. Klone das Repository in einen Ordner im Gerätespeicher, etwa `Documents`.
4. Öffne diesen Ordner in Obsidian als Vault.
5. Wähle in GitSync unter „App-Sync-Einstellungen“ Obsidian aus und schalte den Sync beim Öffnen und
   beim Schließen ein. Android fragt dafür nach der Bedienungshilfe, mit der GitSync erkennt, welche
   App offen ist.

Gut zu wissen:

- **Erst abgleichen, dann schreiben.** Warte nach dem Öffnen auf die Meldung von GitSync.
- **Konflikte löst GitSync anders als Mycel.** Ändern Rechner und Handy dieselbe Stelle, kann GitSync
  Konfliktmarken (`<<<<<<<`, `>>>>>>>`) in die Notiz schreiben und fragt, was gelten soll. Löse das
  gleich dort. Eine Kopie „(Konflikt, …)“ entsteht nur, wenn Mycel zusammenführt.
- **`.obsidian/` überträgt sich mit**, wenn es nicht in `.gitignore` steht. Trage dort mindestens
  `.obsidian/workspace*.json` ein, sonst stören sich die Fensterlayouts der Geräte.

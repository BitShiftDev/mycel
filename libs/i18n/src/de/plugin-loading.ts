/** Gründe, aus denen ein Community-Plugin nicht lädt oder sich nicht installieren lässt. */
export const pluginLoading = {
  failed: 'Plugin "{{id}}" konnte nicht geladen werden: {{reason}}',
  cancelled: 'wurde während des Ladens entladen.',
  invalidFolder: 'ungültiger Ordnername.',
  needsApi: 'benötigt API {{needed}}, Mycel entspricht API {{provided}}.',
  fileMissing: '{{file}} fehlt.',
  folderMissing: 'Ordner {{folder}} fehlt.',
  threw: '{{place}} warf: {{reason}}',
  constructorName: 'Konstruktor',
  alreadyLoaded: 'ist bereits geladen.',
  alreadyLoading: 'lädt bereits.',
  noPluginClass: 'main.js exportiert keine Unterklasse von Plugin.',
  packageNotProvided: 'Mycel stellt dieses Paket nicht bereit.',
  needsModule: 'Plugin "{{id}}" verlangt Modul "{{module}}": {{reason}}',
  mustBundle: 'Plugins müssen solche Abhängigkeiten selbst in main.js bündeln.',
  notOnPhone: '„{{module}}“ gibt es nur am Computer, nicht auf dem Handy.',
  desktopOnly: 'läuft laut seinem Autor nur am Computer.',
  fieldMissing: 'Feld "{{field}}" fehlt oder ist leer.',
  invalidJson: 'kein gültiges JSON ({{reason}}).',
  expectsObject: 'erwartet ein JSON-Objekt.',
  invalidId: 'ungültige ID "{{id}}".',
  expectsIds: 'erwartet eine Liste von Plugin-IDs.',
  cannotInstallHere: 'Mycel kann hier keine Plugins installieren.',
  originUnknown: 'Mycel weiß nicht, woher dieses Plugin stammt, und kann es nicht aktualisieren.',
  manifestOf: 'manifest.json von {{repo}}',
  invalidManifest: 'Das Manifest am Release {{tag}} ist ungültig: {{reason}}',
  needsNewerApi:
    '„{{name}}“ {{version}} braucht die Plugin-API {{needed}}, Mycel bietet {{provided}}. Eine ältere Version des Plugins läuft vielleicht; installieren lässt sie sich noch nicht.',
  requestMissing: 'Anfrage fehlt.',
  notARepository: 'Kein Repository der Form owner/repo: {{repo}}',
  withCodeMissing: 'Angabe withCode fehlt.',
  notARelease: 'Antwort ist kein Release.',
  wrongAssetAddress: '{{asset}} liegt nicht unter den Releases von {{repo}}.',
  invalidRepository:
    'Das ist kein Repository auf GitHub. Gib es als owner/repo oder als Adresse auf github.com an, etwa https://github.com/owner/repo.',
  repositoryNotFound:
    'Das Repository {{repo}} gibt es auf GitHub nicht, oder es ist privat. Prüfe die Schreibweise.',
  noRelease:
    '{{repo}} hat keinen veröffentlichten Release. Mycel installiert nur Plugins mit Release; Vorabversionen und reiner Quelltext gehen noch nicht.',
  assetMissing:
    'Am Release {{tag}} von {{repo}} hängt keine {{asset}}. So lässt sich das Plugin nicht installieren; frage beim Autor nach.',
  tooLarge: '{{asset}} ist größer als {{limit}}. So große Dateien installiert Mycel nicht.',
  rateLimited:
    'GitHub nimmt gerade keine Anfragen mehr an (ohne Anmeldung 60 je Stunde). Versuche es in einer Stunde noch einmal.',
  offline:
    'GitHub ist nicht erreichbar ({{reason}}). Prüfe die Internetverbindung und versuche es noch einmal.',
  downloadFailed: 'Das Herunterladen ist fehlgeschlagen: {{reason}}',
} as const;

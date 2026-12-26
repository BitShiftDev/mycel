import { bootstrapApplication } from '@angular/platform-browser';
import { captureErrors, MascotSetting } from '@mycel/api-v2';
import { App } from './app';
import { appConfig } from './app.config';
import { applyMomentLocale, publishLanguage } from './moment-locale';
import { ignoreResizeObserverNoise } from './resize-observer-noise';
import { sessionErrors } from './session-errors';

/** Startet die App. `main.ts` lädt dieses Modul, sobald die Texte der Sprache da sind. */
export async function startApp(): Promise<void> {
  // Vor Angular, damit dessen globale Fehler-Listener die harmlosen Meldungen nicht sehen.
  ignoreResizeObserverNoise(window);
  // Danach, damit das Fehlerprotokoll die harmlosen Meldungen übergeht, und vor Angular, damit es
  // auch Fehler beim Start enthält (Bauplan 9.2, Zeile 5).
  captureErrors(window, sessionErrors);

  // Vor dem ersten Bild, damit Myko nicht kurz erscheint, wenn der Nutzer ihn ausgeschaltet hat.
  new MascotSetting(document, window.localStorage).apply();

  // Vor Angular und vor den Plugins, die beim Laden `moment.locale()` lesen.
  applyMomentLocale(document);
  publishLanguage(document, window.localStorage);

  await bootstrapApplication(App, appConfig);
}

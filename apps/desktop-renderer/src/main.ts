import { bootstrapApplication } from '@angular/platform-browser';
import { captureErrors, MascotSetting } from '@mycel/api-v2';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { applyMomentLocale } from './app/moment-locale';
import { ignoreResizeObserverNoise } from './app/resize-observer-noise';
import { sessionErrors } from './app/session-errors';

// Vor Angular, damit dessen globale Fehler-Listener die harmlosen Meldungen nicht sehen.
ignoreResizeObserverNoise(window);
// Danach, damit das Fehlerprotokoll die harmlosen Meldungen übergeht, und vor Angular, damit es
// auch Fehler beim Start enthält (Bauplan 9.2, Zeile 5).
captureErrors(window, sessionErrors);

// Vor dem ersten Bild, damit Myko nicht kurz erscheint, wenn der Nutzer ihn ausgeschaltet hat.
new MascotSetting(document, window.localStorage).apply();

// Vor Angular und vor den Plugins, die beim Laden `moment.locale()` lesen.
applyMomentLocale(document);

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

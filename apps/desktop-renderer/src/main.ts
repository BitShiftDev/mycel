import { bootstrapApplication } from '@angular/platform-browser';
import { captureErrors } from '@mycel/api-v2';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { ignoreResizeObserverNoise } from './app/resize-observer-noise';
import { sessionErrors } from './app/session-errors';

// Vor Angular, damit dessen globale Fehler-Listener die harmlosen Meldungen nicht sehen.
ignoreResizeObserverNoise(window);
// Danach, damit das Fehlerprotokoll die harmlosen Meldungen übergeht, und vor Angular, damit es
// auch Fehler beim Start enthält (Bauplan 9.2, Zeile 5).
captureErrors(window, sessionErrors);

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

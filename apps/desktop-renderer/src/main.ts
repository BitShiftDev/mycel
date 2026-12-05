import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { ignoreResizeObserverNoise } from './app/resize-observer-noise';

// Vor Angular, damit dessen globale Fehler-Listener die harmlosen Meldungen nicht sehen.
ignoreResizeObserverNoise(window);

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';

/** Zoneless ist Standard seit Angular 21; zone.js wird bewusst nicht geladen (Bauplan 4.1, Regel 1). */
export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners()],
};

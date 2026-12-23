import { languageFromArguments, loadLanguage } from '@mycel/i18n';

/** Startargumente aus dem Main-Prozess; im Browser gibt es keine. */
const args = (globalThis as { process?: { argv?: string[] } }).process?.argv ?? [];
const language = languageFromArguments(args);

// Danach richten sich Moment und die Plugins (`getLanguage`).
document.documentElement.lang = language;

// Erst die Texte, dann die App: Viele Module legen ihre Texte schon beim Laden fest. Deshalb darf
// hier nichts aus der App statisch importiert sein.
loadLanguage(language)
  .then(() => import('./app/start-app'))
  .then(({ startApp }) => startApp())
  .catch((error: unknown) => console.error(error));

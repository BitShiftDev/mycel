import { languageFromArguments, loadLanguage, parseLanguage } from '@mycel/i18n';

/** Startargumente aus dem Main-Prozess; im Browser gibt es keine. */
const args = (globalThis as { process?: { argv?: string[] } }).process?.argv ?? [];

/**
 * Auf dem Handy läuft der Unterbau in dieser Seite (`MobileHost` in `@mycel/core`) und braucht vor
 * der Oberfläche einen Moment; von ihm kommt dort die Sprache.
 */
const mobileHost = (globalThis as { mycelHost?: { start(): Promise<string> } }).mycelHost;

async function prepare(): Promise<void> {
  const language = mobileHost
    ? (parseLanguage(await mobileHost.start()) ?? languageFromArguments([]))
    : languageFromArguments(args);
  // Danach richten sich Moment und die Plugins (`getLanguage`).
  document.documentElement.lang = language;
  await loadLanguage(language);
}

// Erst die Texte, dann die App: Viele Module legen ihre Texte schon beim Laden fest. Deshalb darf
// hier nichts aus der App statisch importiert sein.
prepare()
  .then(() => import('./app/start-app'))
  .then(({ startApp }) => startApp())
  .catch((error: unknown) => console.error(error));

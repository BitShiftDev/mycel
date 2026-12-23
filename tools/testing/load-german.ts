import { loadLanguage } from '@mycel/i18n';

// Unit-Tests laufen auf Deutsch. Vor jeder Testdatei, weil manche Module ihre Texte beim Laden
// festlegen.
await loadLanguage('de');

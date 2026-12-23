import { ErrorLog } from '@mycel/core';

/**
 * Die letzten Fehler dieser Sitzung für „Fehler melden“ (Bauplan 9.2, Zeile 5). Entsteht vor
 * Angular, damit `start-app.ts` es schon vor dem Start füllt; die App bekommt es als `ERROR_LOG`.
 */
export const sessionErrors = new ErrorLog();

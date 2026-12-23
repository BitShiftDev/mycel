import { t } from '@mycel/i18n';
import { formatLogArguments, type ErrorLog } from '@mycel/core';
import { toDisposable, type Disposable } from '../lifecycle/disposable';

/** Das Fenster, soweit {@link captureErrors} es braucht; in Tests nachgebaut. */
export interface ErrorSourceWindow extends EventTarget {
  readonly console: Pick<Console, 'error'>;
}

function reasonOf(event: Event): unknown {
  if ('error' in event && (event as ErrorEvent).error !== undefined) {
    return (event as ErrorEvent).error ?? (event as ErrorEvent).message;
  }
  if ('reason' in event) return (event as PromiseRejectionEvent).reason;
  return (event as ErrorEvent).message;
}

/**
 * Schreibt nicht abgefangene Fehler, abgelehnte Promises und `console.error` ins Fehlerprotokoll
 * für Fehlerberichte (Bauplan 9.2, Zeile 5). Mycel und Plugins melden ihre Fehler fast immer über
 * `console.error`; die Konsole selbst bleibt unverändert.
 *
 * Vor anderen Listenern anmelden: Angulars Fehlerbehandlung gibt dasselbe Fehlerobjekt danach noch
 * einmal mit `console.error` aus, das zählt dann nicht doppelt.
 */
export function captureErrors(window: ErrorSourceWindow, log: ErrorLog): Disposable {
  const seen = new WeakSet<object>();
  const remember = (value: unknown) => {
    if (typeof value === 'object' && value !== null) seen.add(value);
  };
  const onEvent = (event: Event) => {
    // Schon behandelt, etwa die harmlosen Meldungen des `ResizeObserver`.
    if (event.defaultPrevented) return;
    const reason = reasonOf(event);
    remember(reason);
    const prefix = event.type === 'unhandledrejection' ? t('issueReport.uncaught') : '';
    log.add(formatLogArguments(prefix ? [prefix, reason] : [reason]));
  };
  window.addEventListener('error', onEvent);
  window.addEventListener('unhandledrejection', onEvent);

  const { console } = window;
  const original = console.error;
  const patched = function (this: unknown, ...args: unknown[]) {
    const repeated = args.some((arg) => typeof arg === 'object' && arg !== null && seen.has(arg));
    if (!repeated) {
      try {
        log.add(formatLogArguments(args));
      } catch {
        // Das Protokoll darf die Ausgabe nie verhindern.
      }
    }
    return original.apply(this, args);
  };
  console.error = patched;

  return toDisposable(() => {
    window.removeEventListener('error', onEvent);
    window.removeEventListener('unhandledrejection', onEvent);
    if (console.error === patched) console.error = original;
  });
}

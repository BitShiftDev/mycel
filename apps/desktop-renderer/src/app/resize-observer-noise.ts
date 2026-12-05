/**
 * Meldungen, mit denen Chromium nur sagt, dass ein `ResizeObserver` seine Benachrichtigungen erst
 * im nächsten Bild zustellt. Plugins, die in ihrem Beobachter das Layout ändern, lösen sie laufend
 * aus; es ist nichts kaputt.
 */
const RESIZE_OBSERVER_MESSAGES = [
  'ResizeObserver loop completed with undelivered notifications.',
  'ResizeObserver loop limit exceeded',
];

/**
 * Hält diese Meldungen von den globalen Fehler-Listenern fern, damit sie weder in der Konsole noch
 * in Fehlerberichten erscheinen (Bauplan 5, P5). Muss vor Angulars Listenern angemeldet werden,
 * also vor `bootstrapApplication`.
 */
export function ignoreResizeObserverNoise(target: EventTarget): void {
  target.addEventListener('error', (event) => {
    if (!RESIZE_OBSERVER_MESSAGES.includes((event as ErrorEvent).message)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  });
}

/**
 * Ein Teil der Obsidian-API, den Mycel noch nicht umsetzt.
 *
 * Wirft mit Symbolnamen statt still nichts zu tun: So landet das Symbol in der Fehlerliste des
 * Smoke-Tests und im Fehlerbericht der Nutzer (Bauplan 10, Schritt 2; Bauplan 11).
 */
export class NotSupportedError extends Error {
  constructor(readonly symbol: string) {
    super(`"${symbol}" wird von Mycel noch nicht unterstützt.`);
    this.name = 'NotSupportedError';
  }
}

export function notSupported(symbol: string): never {
  throw new NotSupportedError(symbol);
}

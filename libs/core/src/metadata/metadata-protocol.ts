import type { CachedMetadata } from './cached-metadata';

/**
 * Nachrichten zwischen Renderer und Index-Worker. Der Renderer liest die Dateien (der Worker hat
 * keinen Zugriff auf IPC) und schickt nur den Text; zurück kommen reine JSON-Daten.
 */
export interface ParseRequest {
  readonly kind: 'mycel:parse';
  readonly id: number;
  readonly text: string;
}

export type ParseResponse =
  | { readonly kind: 'mycel:parsed'; readonly id: number; readonly metadata: CachedMetadata }
  | { readonly kind: 'mycel:parse-failed'; readonly id: number; readonly error: string };

/**
 * Was beide Seiten zum Senden und Empfangen brauchen: erfüllt von `Worker`, vom globalen
 * `self` im Worker und von `MessagePort`.
 */
export interface MessageEndpoint {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  /** Nur `MessagePort`: Nachrichten fließen erst nach `start()`. */
  start?(): void;
}

export function isParseRequest(value: unknown): value is ParseRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: unknown }).kind === 'mycel:parse' &&
    typeof (value as { id?: unknown }).id === 'number' &&
    typeof (value as { text?: unknown }).text === 'string'
  );
}

export function isParseResponse(value: unknown): value is ParseResponse {
  const kind = (value as { kind?: unknown } | null)?.kind;
  return (
    (kind === 'mycel:parsed' || kind === 'mycel:parse-failed') &&
    typeof (value as { id?: unknown }).id === 'number'
  );
}

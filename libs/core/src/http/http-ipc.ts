import { t } from '@mycel/i18n';

/**
 * IPC-Vertrag für HTTP-Anfragen aus dem Renderer, die der Main-Prozess ausführt (Bauplan 6.2,
 * Stufe 1: `requestUrl` „ohne CORS-Beschränkung“). Beide Seiten importieren diese Namen.
 */
export const HTTP_CHANNELS = {
  /** Renderer → Main: eine {@link HttpRequest} ausführen, Antwort als {@link HttpResponse}. */
  request: 'mycel:http:request',
} as const;

export interface HttpRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
}

export interface HttpResponse {
  readonly status: number;
  /** Kopfzeilen mit kleingeschriebenen Namen. */
  readonly headers: Record<string, string>;
  readonly body: Uint8Array;
}

/**
 * Prüft eine Anfrage aus dem Renderer, bevor der Main-Prozess sie ausführt: nur `http:` und
 * `https:`, Kopfzeilen als Text, Körper als Text oder Bytes.
 * @throws Error mit Klartext, wenn die Anfrage so nicht ausgeführt wird
 */
export function parseHttpRequest(value: unknown): HttpRequest {
  if (typeof value !== 'object' || value === null)
    throw new Error(t('internalErrors.requestMissing'));
  const { url, method, headers, body } = value as Record<string, unknown>;
  if (typeof url !== 'string') throw new Error(t('internalErrors.requestWithoutUrl'));
  let protocol: string;
  try {
    protocol = new URL(url).protocol;
  } catch {
    throw new Error(t('internalErrors.invalidUrl', { url }));
  }
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error(t('internalErrors.onlyHttp', { protocol }));
  }
  if (typeof method !== 'string' || !/^[A-Za-z]+$/.test(method)) {
    throw new Error(t('internalErrors.invalidMethod', { method: String(method) }));
  }
  const headerRecord: Record<string, string> = {};
  if (headers !== undefined) {
    if (typeof headers !== 'object' || headers === null)
      throw new Error(t('internalErrors.invalidHeaders'));
    for (const [name, headerValue] of Object.entries(headers)) {
      if (typeof headerValue !== 'string')
        throw new Error(t('internalErrors.headerNotText', { name }));
      headerRecord[name] = headerValue;
    }
  }
  if (body !== undefined && typeof body !== 'string' && !(body instanceof Uint8Array)) {
    throw new Error(t('internalErrors.invalidBody'));
  }
  return {
    url,
    method: method.toUpperCase(),
    headers: headerRecord,
    ...(body === undefined ? {} : { body }),
  };
}

import { t } from '@mycel/i18n';

/** Parameter für {@link requestUrl}, wie `RequestUrlParam` in `obsidian.d.ts`. */
export interface RequestUrlParam {
  url: string;
  method?: string;
  contentType?: string;
  body?: string | ArrayBuffer;
  headers?: Record<string, string>;
  /** Bei Status 400 und mehr werfen; Standard `true`. */
  throw?: boolean;
}

export interface RequestUrlResponse {
  status: number;
  headers: Record<string, string>;
  arrayBuffer: ArrayBuffer;
  json: unknown;
  text: string;
}

export interface RequestUrlResponsePromise extends Promise<RequestUrlResponse> {
  arrayBuffer: Promise<ArrayBuffer>;
  json: Promise<unknown>;
  text: Promise<string>;
}

/** Eine Anfrage, wie sie zum Main-Prozess geht (`HttpRequest` in `@mycel/core`). */
export interface HttpTransportRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string | Uint8Array;
}

export interface HttpTransportResponse {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
}

/** Führt eine Anfrage aus; in der App über IPC im Main-Prozess, ohne CORS. */
export type HttpTransport = (request: HttpTransportRequest) => Promise<HttpTransportResponse>;

/** Ohne Main-Prozess, etwa in Tests: `fetch` des Fensters, mit den Grenzen von CORS. */
const fetchTransport: HttpTransport = async (request) => {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    ...(request.body === undefined ? {} : { body: request.body as BodyInit }),
  });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    headers[name.toLowerCase()] = value;
  });
  return { status: response.status, headers, body: new Uint8Array(await response.arrayBuffer()) };
};

let transport: HttpTransport = fetchTransport;

/** Setzt den Weg für `requestUrl`; der Renderer übergibt hier die IPC-Brücke. `null` setzt zurück. */
export function setHttpTransport(next: HttpTransport | null): void {
  transport = next ?? fetchTransport;
}

/** Fehler bei Status 400 und mehr; Plugins lesen `status` und `headers`. */
export class RequestUrlError extends Error {
  constructor(
    readonly status: number,
    readonly headers: Record<string, string>,
    readonly text: string,
    url: string,
  ) {
    super(t('pluginErrors.requestFailed', { url, status }));
    this.name = 'RequestUrlError';
  }
}

function toResponse(response: HttpTransportResponse): RequestUrlResponse {
  const bytes = response.body;
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  let text: string | undefined;
  const readText = () => (text ??= new TextDecoder().decode(bytes));
  return {
    status: response.status,
    headers: response.headers,
    arrayBuffer: arrayBuffer as ArrayBuffer,
    // Erst beim Lesen umwandeln: Viele Antworten sind kein JSON, und dann soll nur `json` werfen.
    get text() {
      return readText();
    },
    get json(): unknown {
      return JSON.parse(readText()) as unknown;
    },
  };
}

async function send(param: RequestUrlParam): Promise<RequestUrlResponse> {
  const headers: Record<string, string> = { ...(param.headers ?? {}) };
  const hasContentType = Object.keys(headers).some((name) => name.toLowerCase() === 'content-type');
  if (param.contentType && !hasContentType) headers['content-type'] = param.contentType;
  const body =
    param.body === undefined
      ? undefined
      : typeof param.body === 'string'
        ? param.body
        : new Uint8Array(param.body);
  const response = toResponse(
    await transport({
      url: param.url,
      method: param.method ?? 'GET',
      headers,
      ...(body === undefined ? {} : { body }),
    }),
  );
  if (param.throw !== false && response.status >= 400) {
    throw new RequestUrlError(response.status, response.headers, response.text, param.url);
  }
  return response;
}

/**
 * HTTP-Anfrage ohne CORS-Beschränkung (Bauplan 6.2, Stufe 1). Das Ergebnis ist ein Promise mit
 * den Abkürzungen `arrayBuffer`, `json` und `text`; sie entstehen erst beim Zugriff, damit ein
 * Fehler nicht als unbehandelte Ablehnung in der Konsole landet.
 */
export function requestUrl(request: RequestUrlParam | string): RequestUrlResponsePromise {
  const param = typeof request === 'string' ? { url: request } : request;
  const promise = send(param);
  const shortcut = <T>(read: (response: RequestUrlResponse) => T) => ({
    get: () => promise.then(read),
    configurable: true,
  });
  return Object.defineProperties(promise, {
    arrayBuffer: shortcut((response) => response.arrayBuffer),
    json: shortcut((response) => response.json),
    text: shortcut((response) => response.text),
  }) as RequestUrlResponsePromise;
}

/** Wie {@link requestUrl}, liefert nur den Text. */
export async function request(param: RequestUrlParam | string): Promise<string> {
  return (await requestUrl(param)).text;
}

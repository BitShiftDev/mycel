import { Buffer } from 'buffer';
import { native } from './native';

interface RawResponse {
  readonly status: number;
  readonly url: string;
  readonly headers: readonly [name: string, value: string][];
  readonly body: string | { readonly file: string };
}

/** Diese Antworten haben nie einen Körper, und `Response` lehnt ihn ab. */
const WITHOUT_BODY = new Set([101, 204, 205, 304]);

let nextId = 1;

interface Init {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array | undefined;
  readonly signal?: AbortSignal;
}

/** `fetch` am Browser vorbei, ohne CORS; Gegenstück zu `net.fetch` auf dem Desktop. */
export async function nativeFetch(url: string, init: Init = {}): Promise<Response> {
  const id = String(nextId++);
  const { signal } = init;
  signal?.throwIfAborted();
  const cancel = () => void native().call('cancel', id);
  signal?.addEventListener('abort', cancel);
  try {
    const raw = await native().call<RawResponse>(
      'request',
      id,
      init.method ?? 'GET',
      url,
      Object.entries(init.headers ?? {})
        .flat()
        .join('\0'),
      init.body ? Buffer.from(init.body as Uint8Array).toString('base64') : '',
    );
    const bytes = await native().bytes(raw.body);
    const response = new Response(
      WITHOUT_BODY.has(raw.status) ? null : new Uint8Array(bytes).buffer,
      { status: raw.status, headers: raw.headers as [string, string][] },
    );
    Object.defineProperty(response, 'url', { value: raw.url });
    return response;
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

import { HTTP_CHANNELS, parseHttpRequest, type HttpResponse } from '@mycel/core';

/** Der Teil von `ipcMain`, den die HTTP-Brücke braucht. */
export interface HttpIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** `fetch` des Main-Prozesses, in Electron `net.fetch` (Netzwerk und Proxy von Chromium). */
export type MainFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string | Uint8Array },
) => Promise<Response>;

/**
 * Führt HTTP-Anfragen aus dem Renderer im Main-Prozess aus (Bauplan 6.2, Stufe 1): `requestUrl`
 * von Plugins kennt keine CORS-Beschränkung. Neue Rechte entstehen dadurch nicht, Plugins haben
 * ohnehin Node-Zugriff; die Prüfung lässt trotzdem nur `http:` und `https:` durch.
 */
export function registerHttpIpc(options: { ipcMain: HttpIpcMain; fetch: MainFetch }): void {
  options.ipcMain.handle(HTTP_CHANNELS.request, async (_event, value): Promise<HttpResponse> => {
    const request = parseHttpRequest(value);
    const response = await options.fetch(request.url, {
      method: request.method,
      headers: { ...request.headers },
      ...(request.body === undefined ? {} : { body: request.body }),
    });
    const headers: Record<string, string> = {};
    response.headers.forEach((headerValue, name) => {
      headers[name.toLowerCase()] = headerValue;
    });
    return {
      status: response.status,
      headers,
      body: new Uint8Array(await response.arrayBuffer()),
    };
  });
}
